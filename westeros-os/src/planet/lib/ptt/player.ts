// i18n-keep-file: text sent to other people (WhatsApp/Slack/notifications/emails) or stored values compared by code
'use client'
// ▶️ مشغّل «الووكي توكي» — **واحدٌ للتطبيق كلّه** (لا يموت بإغلاق الصفحة): تتنقّل داخل
// النظام والرسائل تكمل، وشريطٌ صغير في القشرة يعرض ما يُسمع (`PttMiniPlayer`).
//
//   • المقطع يُجلب مرّةً (رابطٌ موقّع ٦٠ث) ويُحفظ في الذاكرة ⇒ «أعد آخر رسالة» فوري،
//     والتالي يُجلب مسبقاً (إلا في «بيانات أقلّ»)
//   • تطبيع الصوت: WebAudio (تكبير محسوب + ضاغط) — على عنصرٍ يشغّل `blob:` وحده،
//     فرابطٌ خارجي بلا CORS لا يصير صامتاً أبداً (عنصرٌ ثانٍ مباشر احتياطاً)
//   • قصّ الصمت وتخطّيه من قمم الموجة · سرعات ٠٫٧٥–٢ مع حفظ طبقة الصوت
//   • طابور غير المسموع بالترتيب (التالي/السابق) · استئناف موضع المقاطع الطويلة
//   • Media Session: أزرار السمّاعة وشاشة القفل (تشغيل/إيقاف/التالي/السابق)
import { peaksToArray, silentSpans } from './model'
import { audioCtx, playTone } from './audio'
import { loadPos, savePos } from './prefs'

export interface PlayClip {
  id: string; name: string; at: string; ms: number; prio?: boolean; mine?: boolean; heard?: boolean
  peaks?: string; trim?: [number, number]; gain?: number; type?: string
}
export interface PlayItem { api: string; ch: string; chName: string; clip: PlayClip }
export interface PlayerState {
  cur: PlayItem | null
  playing: boolean
  loading: boolean
  /** ثوانٍ */
  pos: number
  dur: number
  queue: PlayItem[]
  history: PlayItem[]
  speed: number
}
type Listener = (s: PlayerState) => void

const W = (typeof window !== 'undefined' ? window : {}) as any

class Player {
  private s: PlayerState = { cur: null, playing: false, loading: false, pos: 0, dur: 0, queue: [], history: [], speed: 1 }
  private ls = new Set<Listener>()
  private proc: HTMLAudioElement | null = null
  private plain: HTMLAudioElement | null = null
  private el: HTMLAudioElement | null = null
  private gain: GainNode | null = null
  private cache = new Map<string, string>()
  private ticker: ReturnType<typeof setInterval> | null = null
  private volume = 1
  private skipSilence = false
  private lowData = false
  private spans: [number, number][] = []
  private endAt = 0
  private onHeard: ((it: PlayItem) => void) | null = null
  private token = 0

  get state() { return this.s }
  subscribe(fn: Listener) { this.ls.add(fn); fn(this.s); return () => { this.ls.delete(fn) } }
  private emit(patch: Partial<PlayerState>) {
    this.s = { ...this.s, ...patch }
    for (const f of this.ls) { try { f(this.s) } catch { /* */ } }
    try { window.dispatchEvent(new CustomEvent('ptt:player', { detail: { active: !!this.s.cur } })) } catch { /* */ }
  }
  setOptions(o: { volume?: number; skipSilence?: boolean; lowData?: boolean; speed?: number; onHeard?: (it: PlayItem) => void }) {
    if (o.volume !== undefined) { this.volume = Math.max(0, Math.min(1, o.volume)); this.applyVolume() }
    if (o.skipSilence !== undefined) this.skipSilence = o.skipSilence
    if (o.lowData !== undefined) this.lowData = o.lowData
    if (o.onHeard) this.onHeard = o.onHeard
    if (o.speed !== undefined) { this.emit({ speed: o.speed }); if (this.el) this.el.playbackRate = o.speed }
  }

  // ── العناصر ──
  private elements() {
    if (!this.plain) {
      this.plain = new Audio(); this.plain.preload = 'auto'
      this.proc = new Audio(); this.proc.preload = 'auto'
      for (const a of [this.plain, this.proc]) {
        ;(a as any).preservesPitch = true; (a as any).webkitPreservesPitch = true
        a.onended = () => void this.ended()
        a.onloadedmetadata = () => this.emit({ dur: Number.isFinite(a.duration) ? a.duration : (this.s.cur?.clip.ms || 0) / 1000 })
        a.onpause = () => { if (this.el === a) this.emit({ playing: false }) }
        a.onplay = () => { if (this.el === a) this.emit({ playing: true }) }
      }
      // 🎚️ سلسلة التطبيع على عنصر `blob:` وحده
      const c = audioCtx()
      if (c && this.proc) {
        try {
          const src = c.createMediaElementSource(this.proc)
          const g = c.createGain()
          const comp = c.createDynamicsCompressor()
          comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2
          src.connect(g).connect(comp).connect(c.destination)
          this.gain = g
        } catch { this.gain = null }
      }
    }
  }
  private applyVolume(clipGain = this.s.cur?.clip.gain || 1) {
    if (!this.el) return
    if (this.el === this.proc && this.gain) { this.el.volume = 1; this.gain.gain.value = Math.min(4, clipGain) * this.volume }
    else this.el.volume = this.volume
  }

  private async fetchBlob(it: PlayItem): Promise<string | null> {
    const hit = this.cache.get(it.clip.id)
    if (hit) return hit
    const r = await fetch(`${it.api}?ch=${encodeURIComponent(it.ch)}&clip=${it.clip.id}`, { cache: 'no-store' })
    const d = await r.json().catch(() => null)
    if (!r.ok || !d?.url) throw new Error(String(d?.error || r.status))
    try {
      const b = await fetch(d.url)
      if (!b.ok) throw new Error('fetch')
      const url = URL.createObjectURL(await b.blob())
      this.cache.set(it.clip.id, url)
      if (this.cache.size > 24) { const [k, v] = this.cache.entries().next().value as [string, string]; URL.revokeObjectURL(v); this.cache.delete(k) }
      return url
    } catch {
      // CORS/شبكة: يُشغَّل الرابط الموقّع مباشرةً (بلا تطبيع) — أهمّ شيء أن يُسمع
      return `direct:${d.url}`
    }
  }
  /** ⏬ جلبٌ مسبق للتالي (لا في «بيانات أقلّ») */
  prefetch(it: PlayItem | undefined) {
    if (!it || this.lowData || this.cache.has(it.clip.id)) return
    void this.fetchBlob(it).catch(() => {})
  }

  async play(it: PlayItem, opts: { queue?: PlayItem[]; resume?: boolean } = {}) {
    this.elements()
    const my = ++this.token
    if (this.s.cur && this.s.cur.clip.id !== it.clip.id) this.remember()
    this.emit({ cur: it, loading: true, pos: 0, dur: it.clip.ms / 1000, ...(opts.queue ? { queue: opts.queue } : {}) })
    try {
      const src = await this.fetchBlob(it)
      if (my !== this.token || !src) return
      const c = audioCtx()
      const direct = src.startsWith('direct:')
      const useProc = !direct && !!this.gain && !!c && c.state === 'running'
      if (c && c.state === 'suspended') void c.resume().catch(() => {})
      const el = useProc ? this.proc! : this.plain!
      const other = el === this.proc ? this.plain! : this.proc!
      other.pause()
      this.el = el
      el.src = direct ? src.slice(7) : src
      el.playbackRate = this.s.speed
      this.applyVolume(it.clip.gain || 1)
      // ✂️ القصّ والاستئناف
      const trim = it.clip.trim
      const resumeAt = opts.resume !== false ? loadPos(it.clip.id) : 0
      const start = Math.max(trim ? trim[0] / 1000 : 0, resumeAt)
      this.endAt = trim ? trim[1] / 1000 : 0
      this.spans = this.skipSilence ? silentSpans(peaksToArray(it.clip.peaks), it.clip.ms) : []
      if (start > 0) { try { el.currentTime = start } catch { /* بعد التحميل */ el.addEventListener('loadedmetadata', () => { try { el.currentTime = start } catch { /* */ } }, { once: true }) } }
      await el.play()
      if (my !== this.token) return
      this.emit({ loading: false, playing: true })
      this.startTicker()
      this.mediaSession(it)
      this.prefetch(this.s.queue[0])
    } catch {
      if (my !== this.token) return
      this.emit({ loading: false, playing: false })
      playTone('error', 0.08)
      throw new Error('play_failed')
    }
  }
  toggle() {
    const el = this.el
    if (!el || !this.s.cur) return
    if (el.paused) { void el.play().catch(() => {}); this.startTicker() } else { el.pause(); this.remember() }
  }
  pause() { this.el?.pause(); this.remember() }
  stop() {
    this.token++
    this.remember()
    for (const a of [this.proc, this.plain]) { if (a) { a.pause(); a.removeAttribute('src'); a.load() } }
    this.stopTicker()
    this.emit({ cur: null, playing: false, loading: false, pos: 0, dur: 0, queue: [] })
    try { (navigator as any).mediaSession && ((navigator as any).mediaSession.playbackState = 'none') } catch { /* */ }
  }
  seek(frac: number) {
    const el = this.el
    if (!el || !this.s.dur) return
    try { el.currentTime = Math.max(0, Math.min(this.s.dur - 0.05, frac * this.s.dur)) } catch { /* */ }
    this.emit({ pos: el.currentTime })
  }
  skip(sec: number) { const el = this.el; if (el) { try { el.currentTime = Math.max(0, el.currentTime + sec) } catch { /* */ } } }
  async next() {
    const [n, ...rest] = this.s.queue
    if (!n) { this.stop(); return }
    if (this.s.cur) this.emit({ history: [this.s.cur, ...this.s.history].slice(0, 30) })
    this.emit({ queue: rest })
    await this.play(n).catch(() => {})
  }
  async prev() {
    const el = this.el
    if (el && el.currentTime > 2.5) { this.seek(0); return }
    const [p, ...rest] = this.s.history
    if (!p) { this.seek(0); return }
    this.emit({ history: rest, queue: this.s.cur ? [this.s.cur, ...this.s.queue] : this.s.queue })
    await this.play(p, { resume: false }).catch(() => {})
  }
  /** «أعد آخر رسالة» */
  async replay(it: PlayItem) { await this.play(it, { resume: false }) }
  isCurrent(id: string) { return this.s.cur?.clip.id === id }

  private remember() {
    const el = this.el, cur = this.s.cur
    if (!el || !cur || cur.clip.ms < 15_000) return
    const left = (el.duration || 0) - el.currentTime
    savePos(cur.clip.id, left > 2 ? el.currentTime : 0)
  }
  private async ended() {
    const cur = this.s.cur
    this.stopTicker()
    if (cur) { savePos(cur.clip.id, 0); try { this.onHeard?.(cur) } catch { /* */ } }
    if (this.s.queue.length) { await new Promise(r => setTimeout(r, 300)); await this.next() }
    else this.stop()
  }
  private startTicker() {
    if (this.ticker) return
    // ١٠ مرّات/ث أثناء التشغيل وحده: التقدّم + تخطّي الصمت + نهاية القصّ
    this.ticker = setInterval(() => {
      const el = this.el
      if (!el || el.paused) { this.stopTicker(); return }
      const t = el.currentTime
      if (this.endAt && t >= this.endAt) { el.pause(); void this.ended(); return }
      if (this.spans.length) {
        const ms = t * 1000
        const sp = this.spans.find(([a, b]) => ms >= a && ms < b - 150)
        if (sp) { try { el.currentTime = sp[1] / 1000 } catch { /* */ } }
      }
      if (Math.abs(t - this.s.pos) > 0.08) this.emit({ pos: t })
    }, 100)
  }
  private stopTicker() { if (this.ticker) clearInterval(this.ticker); this.ticker = null }

  private mediaSession(it: PlayItem) {
    const ms = (navigator as any).mediaSession
    if (!ms) return
    try {
      const MM = (window as any).MediaMetadata
      if (MM) ms.metadata = new MM({ title: `${it.clip.prio ? '🚨 ' : ''}${it.clip.name}`, artist: `الووكي توكي · ${it.chName}`, album: 'Planet' })
      ms.playbackState = 'playing'
      ms.setActionHandler('play', () => this.toggle())
      ms.setActionHandler('pause', () => this.toggle())
      ms.setActionHandler('nexttrack', () => void this.next())
      ms.setActionHandler('previoustrack', () => void this.prev())
      ms.setActionHandler('seekbackward', () => this.skip(-5))
      ms.setActionHandler('seekforward', () => this.skip(5))
      ms.setActionHandler('stop', () => this.stop())
    } catch { /* متصفّحٌ لا يدعم بعض الأفعال */ }
  }
}

/** المشغّل الواحد — على `window` كي يبقى عبر انتقالات الصفحات وتحديث الوحدات */
export function pttPlayer(): Player {
  if (!W.__pttPlayer) W.__pttPlayer = new Player()
  return W.__pttPlayer as Player
}
export type { Player }
