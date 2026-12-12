'use client'
// 🎧 شبكة صوتٍ صغيرة (mesh) — صوت الألعاب الجماعية و«الووكي توكي» (اللاسلكي).
//
// مبنيّةٌ على بنية المكالمات نفسها (`lib/webrtc`): نفس خوادم ICE ومسار TURN،
// ونفس قناة الإشارات بعدّادها وطابورها — والفرق أن **اسم القناة مختومٌ من
// الخادم** (`resolve`) بعد فحص العضوية، فمن لا يعرف الاسم لا يسمع شيئاً.
//
// 🔒 الميكروفون **لا يُفتح إلا بطلبٍ صريح** (`enableMic`): الانضمام وحده
// استماع — كل اتصالٍ يُبنى بمرسِلٍ صوتيّ فارغ (`sendrecv` بلا مسار) يُملأ
// بـ`replaceTrack` حين يأذن المستخدم، بلا إعادة تفاوض.
//
// 👥 سقفٌ للشبكة (افتراضياً ٨): كل مشاركٍ يرسل نسخةً لكل نظير، فما فوق ذلك
// يُثقل الأجهزة والشبكة. من يصل والغرفة ممتلئة يُقال له صراحةً ولا يتّصل.
import { aT } from '@planet/lib/assistI18n'
import '@planet/i18n/parts/assist.ar.mesh'
import {
  joinSignal, newPeer, loadIceServers, getMicTrack, isInitiator,
  type SignalChannel, type SignalMsg,
} from './webrtc'

export type MicMode = 'ptt' | 'open'
export type MeshStatus = 'idle' | 'joining' | 'live' | 'full' | 'denied' | 'error'

export interface MeshPeer {
  id: string
  name: string
  /** متّصل صوتياً (WebRTC) — وإلا حاضرٌ في القناة فقط (فوق السقف أو يتّصل الآن) */
  connected: boolean
  /** مستوى الصوت المقيس محلياً ٠..١ */
  level: number
  speaking: boolean
  /** كتمه بنفسه (أعلنه) */
  selfMuted: boolean
  /** يضغط زرّ الإرسال الآن (أعلنه) */
  talking: boolean
  busy: boolean
  /** كتمتُه أنا محلياً */
  mutedByMe: boolean
  volume: number
}

export interface MeshSnapshot {
  status: MeshStatus
  peers: MeshPeer[]
  micReady: boolean
  /** المايك يرسل الآن فعلاً */
  transmitting: boolean
  mode: MicMode
  selfMuted: boolean
  myLevel: number
  error?: string
}

export interface MeshCredentials {
  channel: string
  peerId: string
  name: string
  listenOnly?: boolean
  /** أسماء الأعضاء المعتمدة من الخادم (معرّف النظير ⇒ اسم) — تغلب الاسم المُعلَن */
  roster?: Record<string, string>
  /** سقف الغرفة من الخادم (صوت الألعاب: على قد لاعبي اللعبة) — يغلب `maxPeers` */
  max?: number
}

export interface VoiceMeshOptions {
  /** مفتاح الغرفة المحلي (لا اسم القناة) — يفصل غرف الإشارات */
  room: string
  /** يطلب من الخادم اسم القناة وهويتي فيها — `'denied'` = لست عضواً */
  credentials: () => Promise<MeshCredentials | 'denied' | null>
  maxPeers?: number
  onChange?: (s: MeshSnapshot) => void
  /** رسائل خاصّة بالتطبيق (اللاسلكي: `talk` · `clip`) */
  onMessage?: (m: SignalMsg) => void
  /** كتمٌ تلقائي حين يختفي التبويب (افتراضياً نعم) */
  muteWhenHidden?: boolean
  /** 📉 خفض معدّل البتّ لكل نظير حين تكبر الغرفة (صوت الألعاب وحده — اللاسلكي كما هو) */
  bitrateFor?: (roomSize: number) => number | undefined
}

interface PeerState extends MeshPeer {
  pc: RTCPeerConnection | null
  sid: string
  gen: string
  audio: HTMLAudioElement | null
  stream: MediaStream | null
  analyser: AnalyserNode | null
  src: MediaStreamAudioSourceNode | null
  pendingIce: RTCIceCandidateInit[]
  seenAt: number
}

const rid = () => Math.random().toString(36).slice(2, 10)
const SPEAK_ON = 0.06

function rms(an: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  an.getByteTimeDomainData(buf)
  let sum = 0
  for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v }
  return Math.min(1, Math.sqrt(sum / buf.length) * 3)
}

export class VoiceMesh {
  private o: Required<Pick<VoiceMeshOptions, 'maxPeers' | 'muteWhenHidden'>> & VoiceMeshOptions
  private sig: SignalChannel | null = null
  private creds: MeshCredentials | null = null
  private sid = rid()
  private peers = new Map<string, PeerState>()
  private track: MediaStreamTrack | null = null
  private status: MeshStatus = 'idle'
  private error = ''
  private mode: MicMode = 'ptt'
  private selfMuted = true
  private holding = false
  private ctx: AudioContext | null = null
  private myAnalyser: AnalyserNode | null = null
  private myLevel = 0
  private meter: ReturnType<typeof setInterval> | null = null
  private fullTimer: ReturnType<typeof setTimeout> | null = null
  private prefs = new Map<string, { muted: boolean; volume: number }>()
  private left = false
  private buf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512))

  constructor(opts: VoiceMeshOptions) {
    this.o = { ...opts, maxPeers: opts.maxPeers || 8, muteWhenHidden: opts.muteWhenHidden ?? true }
  }

  // ── 📸 الحالة ─────────────────────────────────────────────────────────────
  snapshot(): MeshSnapshot {
    return {
      status: this.status,
      peers: [...this.peers.values()].map(p => ({
        id: p.id, name: p.name, connected: p.connected, level: p.level, speaking: p.speaking,
        selfMuted: p.selfMuted, talking: p.talking, busy: p.busy, mutedByMe: p.mutedByMe, volume: p.volume,
      })),
      micReady: !!this.track,
      transmitting: this.isTransmitting(),
      mode: this.mode,
      selfMuted: this.selfMuted,
      myLevel: this.myLevel,
      error: this.error || undefined,
    }
  }
  private emit() { try { this.o.onChange?.(this.snapshot()) } catch { /* واجهةٌ تالفة لا تُسقط الشبكة */ } }
  get me(): string { return this.creds?.peerId || '' }
  get myName(): string { return this.creds?.name || '' }

  private isTransmitting(): boolean {
    if (!this.track || this.creds?.listenOnly) return false
    return this.mode === 'open' ? !this.selfMuted : this.holding
  }
  private applyTrack() {
    if (this.track) this.track.enabled = this.isTransmitting()
  }

  // ── 🚪 الدخول والخروج ─────────────────────────────────────────────────────
  async join(): Promise<MeshStatus> {
    if (this.status === 'joining' || this.status === 'live') return this.status
    this.left = false
    this.status = 'joining'; this.error = ''; this.emit()
    let c: MeshCredentials | 'denied' | null = null
    try { c = await this.o.credentials() } catch { c = null }
    if (this.left) return 'idle'
    if (c === 'denied') { this.status = 'denied'; this.emit(); return 'denied' }
    if (!c || !c.channel) { this.status = 'error'; this.error = aT('assistMesh.k0'); this.emit(); return 'error' }
    this.creds = c
    if (typeof c.max === 'number' && c.max > 0) this.o.maxPeers = Math.floor(c.max)
    void loadIceServers()
    this.sig = joinSignal(`vm:${this.o.room}`, m => this.onSignal(m), () => this.hello(),
      { resolve: async () => c && typeof c === 'object' ? c.channel : null })
    this.status = 'live'
    this.startMeter()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVis)
    if (typeof window !== 'undefined') window.addEventListener('pagehide', this.onHide)
    // ⏳ بعد لحظة: إن كانت الغرفة ممتلئة قبلي أغادر وأقول ذلك
    this.fullTimer = setTimeout(() => {
      if (this.left) return
      const present = [...this.peers.values()].length
      if (present >= this.o.maxPeers) { this.leave('full') }
    }, 2500)
    this.emit()
    return 'live'
  }

  leave(reason: MeshStatus = 'idle'): void {
    if (this.left) return
    this.left = true
    if (this.fullTimer) clearTimeout(this.fullTimer)
    try { this.sig?.send({ t: 'bye', from: this.me, sid: this.sid }) } catch { /* */ }
    this.sig?.leave(); this.sig = null
    for (const p of this.peers.values()) this.dropPeer(p, false)
    this.peers.clear()
    this.track?.stop(); this.track = null
    if (this.meter) clearInterval(this.meter); this.meter = null
    try { void this.ctx?.close() } catch { /* */ }
    this.ctx = null; this.myAnalyser = null
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVis)
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', this.onHide)
    this.status = reason
    this.sid = rid()
    this.emit()
  }

  private onHide = () => { try { this.sig?.send({ t: 'bye', from: this.me, sid: this.sid }) } catch { /* */ } }
  private onVis = () => {
    if (document.visibilityState !== 'hidden' || !this.o.muteWhenHidden) return
    // 🙊 تبويبٌ مخفي = لا إرسال (لا يُعاد فتحه تلقائياً عند العودة)
    if (this.holding || !this.selfMuted) {
      this.holding = false; this.selfMuted = true
      this.applyTrack(); this.announce(); this.emit()
    }
  }

  // ── 🎤 المايك ─────────────────────────────────────────────────────────────
  async enableMic(): Promise<boolean> {
    if (this.creds?.listenOnly) return false
    if (this.track && this.track.readyState === 'live') return true
    try {
      const t = await getMicTrack()
      if (this.left) { t.stop(); return false }
      this.track = t
      t.enabled = false
      for (const p of this.peers.values()) this.attachTrack(p)
      this.meterLocal()
      t.onended = () => { if (this.track === t) { this.track = null; this.emit() } }
      this.emit()
      return true
    } catch {
      this.error = aT('assistMesh.k1')
      this.emit()
      return false
    }
  }
  /**
   * 🎚️ تبديل جهاز المايك (حيث يدعم المتصفّح) — بلا إعادة تفاوض (`replaceTrack`). حالة
   * الإرسال (مكتوم/مفتوح) تبقى كما هي، والمسار القديم يُغلق.
   */
  async switchMic(deviceId: string): Promise<boolean> {
    if (this.creds?.listenOnly || !deviceId) return false
    try {
      const t = await getMicTrack(deviceId)
      if (this.left) { t.stop(); return false }
      const old = this.track
      t.enabled = old ? old.enabled : false
      this.track = t
      for (const p of this.peers.values()) this.attachTrack(p)
      old?.stop()
      this.meterLocal()
      t.onended = () => { if (this.track === t) { this.track = null; this.emit() } }
      this.emit()
      return true
    } catch {
      this.error = aT('assistMesh.k2')
      this.emit()
      return false
    }
  }
  /** 🎙️ المسار الحيّ (لتسجيل مقطع اللاسلكي من الصوت نفسه) */
  micTrack(): MediaStreamTrack | null { return this.track }

  setMode(mode: MicMode) {
    this.mode = mode
    this.holding = false
    if (mode === 'ptt') this.selfMuted = true
    this.applyTrack(); this.announce(); this.emit()
  }
  setSelfMuted(muted: boolean) {
    this.selfMuted = muted
    this.applyTrack(); this.announce(); this.emit()
  }
  /**
   * اضغط-لتتكلّم: `true` عند الضغط، `false` عند الإفلات. `meta` (اللاسلكي): لحظة
   * طلب الدور (`at`) ونصّ تطبيقٍ (`text`: طارئ · طابور) — يُحكم بها على الدور عند الجميع.
   */
  setHolding(on: boolean, meta?: { at?: string; text?: string }) {
    if (this.holding === on && !meta?.text) return
    this.holding = on
    this.applyTrack()
    try { this.sig?.send({ t: 'talk', from: this.me, fromName: this.myName, sid: this.sid, talking: on, ...(meta?.at ? { at: meta.at } : {}), ...(meta?.text ? { text: meta.text } : {}) }) } catch { /* */ }
    this.emit()
  }
  /** 🎚️ تنقية الضجيج/الصدى/الكسب على المسار الحيّ نفسه (بلا إعادة طلب المايك) */
  async setProcessing(on: boolean): Promise<boolean> {
    const t = this.track
    if (!t) return false
    try { await t.applyConstraints({ echoCancellation: on, noiseSuppression: on, autoGainControl: on }); return true } catch { return false }
  }
  setBusy(busy: boolean) { this.busy = busy; this.announce() }
  private busy = false

  private masterVol = 1
  private masterMuted = false
  /** 🔈 مستوى/كتم القناة كلّها (اللاسلكي: لكل قناة) — فوق إعداد كل مشارك */
  setMaster(volume: number, muted: boolean) {
    this.masterVol = Math.max(0, Math.min(1, volume)); this.masterMuted = muted
    for (const p of this.peers.values()) this.applyAudio(p)
  }
  private applyAudio(p: PeerState) {
    if (!p.audio) return
    p.audio.muted = p.mutedByMe || this.masterMuted
    p.audio.volume = Math.max(0, Math.min(1, p.volume * this.masterVol))
  }
  setPeerMuted(id: string, muted: boolean) {
    const p = this.peers.get(id); const pref = { ...(this.prefs.get(id) || { muted: false, volume: 1 }), muted }
    this.prefs.set(id, pref)
    if (p) { p.mutedByMe = muted; this.applyAudio(p) }
    this.emit()
  }
  setPeerVolume(id: string, volume: number) {
    const v = Math.max(0, Math.min(1, volume))
    const pref = { ...(this.prefs.get(id) || { muted: false, volume: 1 }), volume: v }
    this.prefs.set(id, pref)
    const p = this.peers.get(id)
    if (p) { p.volume = v; this.applyAudio(p) }
    this.emit()
  }
  /** إرسال رسالة تطبيقٍ لكل من في القناة (اللاسلكي: وصل مقطع) */
  send(msg: Omit<SignalMsg, 'from' | 'sid'>) {
    try { this.sig?.send({ ...msg, from: this.me, fromName: this.myName, sid: this.sid } as SignalMsg) } catch { /* */ }
  }

  // ── 📡 الإشارات ───────────────────────────────────────────────────────────
  private hello() {
    this.sig?.send({ t: 'hello', from: this.me, fromName: this.myName, sid: this.sid, muted: !this.isTransmitting(), busy: this.busy })
  }
  private announce() {
    this.sig?.send({ t: 'state', from: this.me, sid: this.sid, muted: !this.isTransmitting(), talking: this.holding, busy: this.busy })
  }
  private nameOf(id: string, declared?: string): string {
    const r = this.creds?.roster?.[id]
    return String(r || declared || aT('assistMesh.k3')).slice(0, 40)
  }
  private connectedCount(): number {
    let n = 0
    for (const p of this.peers.values()) if (p.pc) n++
    return n
  }

  private ensurePeer(id: string, name?: string, sid = ''): PeerState {
    let p = this.peers.get(id)
    if (!p) {
      const pref = this.prefs.get(id)
      p = {
        id, name: this.nameOf(id, name), connected: false, level: 0, speaking: false, selfMuted: true,
        talking: false, busy: false, mutedByMe: !!pref?.muted, volume: pref?.volume ?? 1,
        pc: null, sid, gen: '', audio: null, stream: null, analyser: null, src: null, pendingIce: [], seenAt: Date.now(),
      }
      this.peers.set(id, p)
    }
    p.seenAt = Date.now()
    if (name) p.name = this.nameOf(id, name)
    return p
  }

  private onSignal(m: SignalMsg) {
    if (this.left || !m || !m.from || m.from === this.me) return
    if (m.to && m.to !== this.me) return
    switch (m.t) {
      case 'hello':
      case 'welcome': {
        const p = this.ensurePeer(m.from, m.fromName, m.sid)
        if (m.sid && p.sid && p.sid !== m.sid && p.pc) this.dropPeer(p, true)
        if (m.sid) p.sid = m.sid
        p.selfMuted = m.muted !== false
        p.busy = !!m.busy
        if (m.t === 'hello') this.sig?.send({ t: 'welcome', from: this.me, fromName: this.myName, to: m.from, sid: this.sid, muted: !this.isTransmitting(), busy: this.busy, full: this.connectedCount() >= this.o.maxPeers - 1 })
        if (!p.pc && isInitiator(this.me, m.from) && this.connectedCount() < this.o.maxPeers - 1) void this.call(p)
        this.emit()
        break
      }
      case 'offer': {
        if (!m.sdp) return
        const p = this.ensurePeer(m.from, m.fromName, m.sid)
        if (!p.pc && this.connectedCount() >= this.o.maxPeers - 1) return
        void this.answer(p, m)
        break
      }
      case 'answer': {
        const p = this.peers.get(m.from)
        if (!p?.pc || !m.sdp || (m.ack && m.ack !== p.gen)) return
        void p.pc.setRemoteDescription(m.sdp).then(() => this.flushIce(p)).catch(() => { /* */ })
        break
      }
      case 'ice': {
        const p = this.peers.get(m.from)
        if (!p || !m.candidate) return
        if (p.pc?.remoteDescription) void p.pc.addIceCandidate(m.candidate).catch(() => { /* */ })
        else p.pendingIce.push(m.candidate)
        break
      }
      case 'state': {
        const p = this.peers.get(m.from)
        if (!p) return
        p.selfMuted = m.muted !== false; p.talking = !!m.talking; p.busy = !!m.busy
        this.emit()
        break
      }
      case 'talk': {
        const p = this.ensurePeer(m.from, m.fromName, m.sid)
        p.talking = !!m.talking
        this.emit()
        this.o.onMessage?.(m)
        break
      }
      case 'bye': {
        const p = this.peers.get(m.from)
        if (p && (!m.sid || !p.sid || p.sid === m.sid)) { this.dropPeer(p, false); this.peers.delete(p.id); this.tuneBitrate(); this.emit() }
        break
      }
      default:
        this.o.onMessage?.(m)
    }
  }

  private buildPc(p: PeerState, offerer: boolean): RTCPeerConnection {
    const pc = newPeer()
    p.pc = pc
    p.gen = rid()
    // المُجيب لا يضيف مرسِلاً قبل العرض: العرض يُنشئ خطّه، ثم نُفعّل الإرسال عليه (`setupAnswerer`)
    if (offerer) {
      const tr = pc.addTransceiver('audio', { direction: 'sendrecv' })
      if (this.track && !this.creds?.listenOnly) void tr.sender.replaceTrack(this.track).catch(() => { /* */ })
    }
    const gen = p.gen
    pc.onicecandidate = e => {
      if (e.candidate) this.sig?.send({ t: 'ice', from: this.me, to: p.id, sid: this.sid, gen, candidate: e.candidate.toJSON() })
    }
    pc.ontrack = e => {
      const stream = e.streams[0] || new MediaStream([e.track])
      p.stream = stream
      if (!p.audio) {
        const a = new Audio()
        a.autoplay = true
        ;(a as any).playsInline = true
        p.audio = a
      }
      p.audio.srcObject = stream
      this.applyAudio(p)
      void p.audio.play().catch(() => { /* يحتاج نقرة — الانضمام نفسه نقرة */ })
      this.meterPeer(p)
    }
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState
      p.connected = st === 'connected'
      if (st === 'failed') { try { pc.restartIce() } catch { /* */ } }
      this.tuneBitrate()
      if (p.connected) this.applyBitrate(p)
      this.emit()
    }
    return pc
  }

  /** 📉 معدّل بتّ الإرسال لكل نظير حسب حجم الغرفة — لا يمسّ شيئاً بلا `bitrateFor` */
  private appliedBitrate: number | undefined = undefined
  private tuneBitrate() {
    if (!this.o.bitrateFor) return
    const br = this.o.bitrateFor(this.connectedCount() + 1)
    if (br === this.appliedBitrate) return
    this.appliedBitrate = br
    for (const p of this.peers.values()) this.applyBitrate(p)
  }
  private applyBitrate(p: PeerState) {
    if (!this.o.bitrateFor || !p.pc) return
    for (const s of p.pc.getSenders()) {
      if (s.track && s.track.kind !== 'audio') continue
      try {
        const params = s.getParameters()
        if (!params.encodings?.length) continue
        const br = this.appliedBitrate
        const cur = params.encodings[0].maxBitrate
        if (cur === br) continue
        if (br) params.encodings[0].maxBitrate = br
        else delete params.encodings[0].maxBitrate
        void s.setParameters(params).catch(() => { /* متصفّحٌ لا يدعمها — يبقى الافتراضي */ })
      } catch { /* */ }
    }
  }

  private attachTrack(p: PeerState) {
    if (!p.pc || !this.track || this.creds?.listenOnly) return
    const tr = p.pc.getTransceivers().find(t => t.receiver.track?.kind === 'audio')
    if (tr) void tr.sender.replaceTrack(this.track).catch(() => { /* */ })
  }
  private setupAnswerer(p: PeerState) {
    const tr = p.pc?.getTransceivers().find(t => t.receiver.track?.kind === 'audio')
    if (!tr) return
    try { tr.direction = this.creds?.listenOnly ? 'recvonly' : 'sendrecv' } catch { /* */ }
    if (this.track && !this.creds?.listenOnly) void tr.sender.replaceTrack(this.track).catch(() => { /* */ })
  }

  private async call(p: PeerState) {
    const pc = this.buildPc(p, true)
    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.sig?.send({ t: 'offer', from: this.me, fromName: this.myName, to: p.id, sid: this.sid, gen: p.gen, sdp: pc.localDescription!.toJSON() })
    } catch { this.dropPeer(p, false) }
  }

  private async answer(p: PeerState, m: SignalMsg) {
    if (p.pc) this.dropPeer(p, false)
    const pc = this.buildPc(p, false)
    try {
      await pc.setRemoteDescription(m.sdp!)
      this.setupAnswerer(p)
      await this.flushIce(p)
      const ans = await pc.createAnswer()
      await pc.setLocalDescription(ans)
      this.sig?.send({ t: 'answer', from: this.me, to: p.id, sid: this.sid, ack: m.gen, sdp: pc.localDescription!.toJSON() })
    } catch { this.dropPeer(p, false) }
  }

  private async flushIce(p: PeerState) {
    const list = p.pendingIce.splice(0)
    for (const c of list) { try { await p.pc?.addIceCandidate(c) } catch { /* */ } }
  }

  private dropPeer(p: PeerState, keep: boolean) {
    try { p.pc?.close() } catch { /* */ }
    p.pc = null; p.connected = false
    try { p.src?.disconnect() } catch { /* */ }
    p.src = null; p.analyser = null
    if (p.audio) { try { p.audio.srcObject = null } catch { /* */ } }
    if (!keep) p.audio = null
    p.stream = null; p.pendingIce = []; p.level = 0; p.speaking = false
  }

  // ── 📈 قياس الصوت (مؤشّر من يتكلّم) ───────────────────────────────────────
  private audioCtx(): AudioContext | null {
    if (this.ctx) return this.ctx
    try {
      const C = (window as any).AudioContext || (window as any).webkitAudioContext
      this.ctx = C ? new C() : null
    } catch { this.ctx = null }
    return this.ctx
  }
  private meterPeer(p: PeerState) {
    const ctx = this.audioCtx()
    if (!ctx || !p.stream) return
    try {
      try { p.src?.disconnect() } catch { /* */ }
      const src = ctx.createMediaStreamSource(p.stream)
      const an = ctx.createAnalyser(); an.fftSize = 512
      src.connect(an)
      p.src = src; p.analyser = an
    } catch { /* المتصفّح لا يدعم — يبقى المؤشّر من إعلان «يتكلّم» */ }
  }
  private meterLocal() {
    const ctx = this.audioCtx()
    if (!ctx || !this.track) return
    try {
      const src = ctx.createMediaStreamSource(new MediaStream([this.track]))
      const an = ctx.createAnalyser(); an.fftSize = 512
      src.connect(an)
      this.myAnalyser = an
    } catch { /* */ }
  }
  private startMeter() {
    if (this.meter) return
    // ⏱️ ثماني مرّات في الثانية تكفي مؤشّراً — ويتوقّف القياس والتبويب مخفي
    this.meter = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      let changed = false
      for (const p of this.peers.values()) {
        const lv = p.analyser && !p.mutedByMe ? rms(p.analyser, this.buf) : 0
        const sp = lv > SPEAK_ON
        if (Math.abs(lv - p.level) > 0.02 || sp !== p.speaking) { p.level = lv; p.speaking = sp; changed = true }
      }
      const mine = this.myAnalyser && this.isTransmitting() ? rms(this.myAnalyser, this.buf) : 0
      if (Math.abs(mine - this.myLevel) > 0.02) { this.myLevel = mine; changed = true }
      if (changed) this.emit()
    }, 125)
  }
}
