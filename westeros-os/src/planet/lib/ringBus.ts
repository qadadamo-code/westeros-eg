'use client'
// 🔔 منسّق الرنين — نقطةٌ واحدة يمرّ بها كل رنينٍ وارد (مكالمة · نداء · طلب).
//
// ثلاث مشكلات كانت تتكرّر حين يرنّ كل محرّكٍ بنفسه:
//   1. **رنينٌ مكرّر**: إعادة بثّ الدعوة نفسها، أو محرّكان يرنّان معاً، فيبدأ
//      الصوت من أوّله أو يتداخل. هنا الرنين **بمفتاح** — المفتاح الجاري لا يُعاد.
//   2. **خمسة تبويبات = خمس نغمات**: تبويبٌ واحد يملك الصوت (قفلٌ في
//      `localStorage` بنبضة — `shouldOwnRing`)، والبقية تعرض الشاشة صامتة.
//   3. **الردّ في تبويبٍ لا يُسكت الآخر**: `BroadcastChannel` يُسكت كل
//      تبويبات الجهاز فوراً — بلا انتظار الشبكة ولا Supabase.
//
// وهنا أيضاً إشعار النظام حين يكون التبويب مخفياً، و«لا تزعجني» (`ringDnd`)
// يمرّ عبر `ringtone` نفسه فيحترمه كل رنين.
import { startRinging, stopRinging, buzz, type RingProfile } from './ringtone'
import { onDndChange } from './ringDnd'
import { pickActiveRing, shouldOwnRing, RING_LOCK_TTL_MS, type ActiveRing, type RingLock } from './ringPatterns'

const TAB = typeof window !== 'undefined'
  ? `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  : 'ssr'
const LOCK_PREFIX = 'planet-ring-lock:'

interface Entry extends ActiveRing {
  /** 🎵 «رنّة» زميلٍ وافقتُ عليها — بلا ⇒ نغمة النوع */
  soundUrl?: string
  maxTimer?: ReturnType<typeof setTimeout>
  notice?: Notification | null
}

const active = new Map<string, Entry>()
let playingKey = ''
let heartbeat: ReturnType<typeof setInterval> | null = null
let bc: BroadcastChannel | null = null
const remoteStopListeners = new Set<(key: string) => void>()
let titleFlash: { timer: ReturnType<typeof setInterval>; orig: string } | null = null

function channel(): BroadcastChannel | null {
  if (bc || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return bc
  try {
    bc = new BroadcastChannel('planet-ring')
    bc.onmessage = (e: MessageEvent) => {
      const m = e.data || {}
      if (m.t === 'stop' && typeof m.key === 'string') {
        if (active.has(m.key)) {
          drop(m.key)
          remoteStopListeners.forEach(cb => { try { cb(m.key) } catch { /* مستمعٌ معطوب لا يوقف البقية */ } })
        }
      } else if (m.t === 'takeover' && m.tab !== TAB) {
        // تبويبٌ ظاهر تسلّم الصوت ⇒ نسكت فوراً بلا انتظار النبضة
        evaluate()
      }
    }
  } catch { bc = null }
  return bc
}

const post = (msg: Record<string, unknown>) => { try { channel()?.postMessage({ ...msg, tab: TAB }) } catch { /* مغلقة */ } }

function readLock(key: string): RingLock | null {
  try { return JSON.parse(localStorage.getItem(LOCK_PREFIX + key) || 'null') } catch { return null }
}
function writeLock(key: string): void {
  try {
    const lock: RingLock = { key, tab: TAB, at: Date.now(), visible: !document.hidden }
    localStorage.setItem(LOCK_PREFIX + key, JSON.stringify(lock))
  } catch { /* تخزينٌ محجوب ⇒ كل تبويبٍ يرنّ — أسوأ من المثالي لا أسوأ من قبل */ }
}
function clearLock(key: string): void {
  try { if (readLock(key)?.tab === TAB) localStorage.removeItem(LOCK_PREFIX + key) } catch { /* */ }
}

/** يقرّر من يُسمَع الآن في هذا التبويب — يُستدعى عند كل تغيّر وبنبضة دورية */
function evaluate(): void {
  const winner = pickActiveRing([...active.values()])
  if (!winner) {
    if (playingKey) { stopRinging(); playingKey = '' }
    if (heartbeat) { clearInterval(heartbeat); heartbeat = null }
    return
  }
  const visible = typeof document !== 'undefined' ? !document.hidden : true
  const prevLock = readLock(winner.key)
  const own = shouldOwnRing(prevLock, { tab: TAB, key: winner.key, visible }, Date.now())
  if (own) {
    const wasOther = !!prevLock && prevLock.tab !== TAB && Date.now() - prevLock.at <= RING_LOCK_TTL_MS
    writeLock(winner.key)
    if (wasOther) post({ t: 'takeover', key: winner.key })
    if (playingKey !== winner.key) {
      startRinging(winner.profile, (winner as Entry).soundUrl)
      buzz(winner.profile)
      playingKey = winner.key
    }
  } else if (playingKey) {
    stopRinging()
    playingKey = ''
  }
  if (!heartbeat) heartbeat = setInterval(evaluate, Math.floor(RING_LOCK_TTL_MS / 2.5))
}

function drop(key: string): void {
  const e = active.get(key)
  if (!e) return
  if (e.maxTimer) clearTimeout(e.maxTimer)
  try { e.notice?.close() } catch { /* أُغلق */ }
  active.delete(key)
  clearLock(key)
  if (playingKey === key) { stopRinging(); playingKey = '' }
  if (!active.size) stopTitleFlash()
  evaluate()
}

function startTitleFlash(text: string): void {
  if (titleFlash || typeof document === 'undefined') return
  const orig = document.title
  let flip = false
  const timer = setInterval(() => { flip = !flip; document.title = flip ? text : orig }, 1000)
  titleFlash = { timer, orig }
}
function stopTitleFlash(): void {
  if (!titleFlash) return
  clearInterval(titleFlash.timer)
  document.title = titleFlash.orig
  titleFlash = null
}

export interface RingOptions {
  /** سقفٌ يُسكت الرنين وحده (مللي ثانية) — لا رنين إلى الأبد إن ضاع الإغلاق */
  maxMs?: number
  /** إشعار النظام ووميض العنوان حين يكون التبويب مخفياً */
  notice?: { title: string; body?: string; tag?: string }
  /** يُستدعى عند انتهاء السقف */
  onTimeout?: () => void
  /** 🎵 صوتٌ مخصّص وافق عليه المستلَم (رابطٌ سلّمه الخادم) — النغمة تبقى احتياطاً */
  soundUrl?: string
}

/** يبدأ رنيناً بمفتاحه — **المفتاح الجاري لا يُعاد** (لا رنين مكرّر لنفس الحدث) */
export function ringStart(key: string, profile: RingProfile, opts: RingOptions = {}): boolean {
  if (!key || typeof window === 'undefined') return false
  if (active.has(key)) return false
  channel()
  const e: Entry = { key, profile, at: Date.now(), ...(opts.soundUrl ? { soundUrl: opts.soundUrl } : {}) }
  if (opts.maxMs && opts.maxMs > 0) {
    e.maxTimer = setTimeout(() => { drop(key); opts.onTimeout?.() }, opts.maxMs)
  }
  if (opts.notice && typeof document !== 'undefined' && document.hidden) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(opts.notice.title, {
          body: opts.notice.body, tag: opts.notice.tag || key, requireInteraction: true,
        })
        n.onclick = () => { try { window.focus() } catch { /* */ } n.close() }
        e.notice = n
      }
    } catch { /* أندرويد يمنع الإنشاء المباشر — الإشعار المدفوع يغطيه */ }
    startTitleFlash(`🔔 ${opts.notice.title}`)
  }
  active.set(key, e)
  evaluate()
  return true
}

/**
 * يوقف رنيناً. `broadcast` (افتراضياً نعم) يُسكته في كل تبويبات الجهاز —
 * **لا** عند تفكيك المكوّن (مغادرة صفحة/إغلاق تبويب): ذاك لا يعني أن الرنين حُسم.
 */
export function ringStop(key: string, opts: { broadcast?: boolean } = {}): void {
  if (!key) return
  const had = active.has(key)
  drop(key)
  if (had && opts.broadcast !== false) post({ t: 'stop', key })
}

/** يُسكت كل ما في هذا التبويب بلا بثّ — للتفكيك */
export function ringStopAllLocal(): void {
  for (const k of [...active.keys()]) drop(k)
}

export const isRingActive = (key: string): boolean => active.has(key)

/**
 * 🎵 يبدّل صوت رنينٍ جارٍ — حين يؤكّد الخادم موافقةً لم تكن في المخبّأ بعد.
 * إن كان هذا الرنين هو المسموع الآن يُعاد بالصوت الجديد فوراً.
 */
export function ringSetSound(key: string, soundUrl: string): void {
  const e = active.get(key)
  if (!e || !soundUrl || e.soundUrl === soundUrl) return
  e.soundUrl = soundUrl
  if (playingKey === key) { stopRinging(); playingKey = ''; evaluate() }
}

/** يُبلَّغ حين يُسكت تبويبٌ آخر رنيناً جارياً هنا (ردّ أو رفض هناك) */
export function onRemoteRingStop(cb: (key: string) => void): () => void {
  channel()
  remoteStopListeners.add(cb)
  return () => { remoteStopListeners.delete(cb) }
}

// التبويب عاد للواجهة ⇒ إشعار النظام لم يعد لازماً، والصوت ينتقل إليه
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      for (const e of active.values()) { try { e.notice?.close() } catch { /* */ } e.notice = null }
      stopTitleFlash()
    }
    if (active.size) evaluate()
  })
}

// 🔕 تغيّر «لا تزعجني» أثناء رنين ⇒ يُعاد التقييم فوراً (يسكت أو يعود)
if (typeof window !== 'undefined') {
  onDndChange(() => {
    if (!active.size) return
    stopRinging()
    playingKey = ''
    evaluate()
  })
}
