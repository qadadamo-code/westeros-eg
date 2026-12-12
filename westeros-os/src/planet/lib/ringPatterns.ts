import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
import { aT } from '@planet/lib/assistI18n'
import { fmtTime } from '@planet/lib/intlLocale'
// 🎼 أنماط الرنين — منطقٌ خالص بلا متصفّح ولا WebAudio، فيُختبر مباشرة
// (`scratchpad/ring-patterns-test.ts`). التشغيل الفعلي في `lib/ringtone`،
// والتنسيق بين التبويبات في `lib/ringBus`.
//
// لماذا نغمةٌ لكل نوع؟ «يرنّ» وحده لا يكفي: الموظف يعرف من الأذن قبل الشاشة
// أهي مكالمة صوت أم فيديو أم «تعال عندي» أم نداءٌ عاجل — كما يميّز رنّة أمّه
// من رنّة العمل. وكلّها **مُركَّبة** (WebAudio) لا ملفات صوت: لا ترخيص مملوكٌ
// لغيرنا، ولا تنزيل يؤخّر الرنين، وتعمل بلا اتصال.

export type RingProfile = 'audio' | 'video' | 'summon' | 'summon-urgent' | 'directive'

export type RingWave = 'sine' | 'triangle'
/** `pluck` = هجومٌ سريع وتلاشٍ أُسّي (ماريمبا/جرس) · `pad` = صعودٌ وثبات ثم هبوط */
export type RingEnvelope = 'pluck' | 'pad'

export interface RingNote {
  /** بداية النغمة بالثواني من بداية الدورة */
  at: number
  freq: number
  dur: number
  wave: RingWave
  env: RingEnvelope
  peak: number
}

export interface RingPattern {
  label: string
  notes: RingNote[]
  /** كل كم تتكرّر الدورة */
  periodMs: number
  /** نمط الاهتزاز على الجوال — يختلف بالنوع فيُعرف والجهاز في الجيب */
  vibrate: number[]
}

const n = (at: number, freq: number, dur: number, wave: RingWave = 'sine', env: RingEnvelope = 'pluck', peak = 0.16): RingNote =>
  ({ at, freq, dur, wave, env, peak })

export const RING_PATTERNS: Record<RingProfile, RingPattern> = {
  // 📞 صوتية — ماريمبا دافئة: أربع نغمات صاعدة (مي · صول# · سي · مي) مرّتين
  audio: {
    get label() { return aT('assistRingPat.k0') },
    notes: [
      n(0, 659.25, 0.32), n(0.16, 830.61, 0.32), n(0.32, 987.77, 0.32), n(0.48, 1318.51, 0.5),
      n(1.1, 659.25, 0.32), n(1.26, 830.61, 0.32), n(1.42, 987.77, 0.32), n(1.58, 1318.51, 0.5),
    ],
    periodMs: 3200,
    vibrate: [400, 200, 400, 200, 400],
  },
  // 🎥 فيديو — أنصع (موجة مثلثية) بجملتين متقابلتين، فلا تُخلَط بالصوتية
  video: {
    get label() { return aT('assistRingPat.k1') },
    notes: [
      n(0, 523.25, 0.22, 'triangle'), n(0.15, 783.99, 0.22, 'triangle'), n(0.3, 1046.5, 0.3, 'triangle'),
      n(0.85, 659.25, 0.22, 'triangle'), n(1.0, 880, 0.22, 'triangle'), n(1.15, 1318.51, 0.42, 'triangle'),
    ],
    periodMs: 2900,
    vibrate: [600, 250, 600, 250],
  },
  // 📣 «تعال عندي» — جرس باب (دينغ-دونغ): نغمتان هابطتان طويلتان
  summon: {
    get label() { return aT('assistRingPat.k2') },
    notes: [n(0, 783.99, 0.75, 'sine', 'pluck', 0.2), n(0.55, 659.25, 1.1, 'sine', 'pluck', 0.2)],
    periodMs: 3600,
    vibrate: [200, 100, 200, 100, 600],
  },
  // 🚨 نداءٌ عاجل — نبضاتٌ سريعة متناوبة؛ إلحاحٌ يُسمع لا يُقرأ
  'summon-urgent': {
    get label() { return aT('assistRingPat.k3') },
    notes: [0, 1, 2, 3, 4, 5].map(i => n(i * 0.17, i % 2 ? 659.25 : 880, 0.13, 'triangle', 'pad', 0.13)),
    periodMs: 1700,
    vibrate: [150, 80, 150, 80, 150, 80, 150],
  },
  // 📋 طلبٌ إداري/تذكير — ثلاثية جرسٍ قصيرة
  directive: {
    get label() { return aT('assistRingPat.k4') },
    notes: [n(0, 880, 0.5), n(0.12, 1108.73, 0.5), n(0.24, 1318.51, 0.7)],
    periodMs: 4000,
    vibrate: [300, 150, 300],
  },
}

export const RING_PROFILES = Object.keys(RING_PATTERNS) as RingProfile[]

/**
 * 📡 **نغمة البثّ المباشر** — تُعزف **مرّةً** لحظة أخذ البثّ الشاشة، ولا يستعملها
 * شيءٌ غيره: «فانفار» قصير صاعد (دو · مي · صول · دو العليا) بموجةٍ مثلثية ثم نغمةٌ
 * مستمرّة — لا يشبه جرس الإشعار (نغمتان) ولا أي رنين مكالمة/نداء. ليست `RingProfile`
 * لأنها لا تتكرّر ولا تدخل أولوية الرنين.
 */
export const BROADCAST_CHIME: RingPattern = {
  get label() { return aT('assistRingPat.k5') },
  notes: [
    n(0, 523.25, 0.16, 'triangle', 'pluck', 0.15), n(0.11, 659.25, 0.16, 'triangle', 'pluck', 0.15),
    n(0.22, 783.99, 0.16, 'triangle', 'pluck', 0.15), n(0.33, 1046.5, 0.7, 'triangle', 'pad', 0.12),
    n(0.33, 1567.98, 0.55, 'sine', 'pluck', 0.05),
  ],
  periodMs: 0,
  vibrate: [120, 60, 120, 60, 360],
}

/** أيّ رنينٍ يُسمَع حين يتزامن اثنان — المكالمة أولاً، ثم العاجل، ثم البقية */
export const RING_PRIORITY: Record<RingProfile, number> = {
  video: 50, audio: 50, 'summon-urgent': 40, summon: 30, directive: 20,
}

/** آخر لحظة صوتٍ في الدورة (ث) — لا تتجاوز الدورة نفسها فلا تتراكب النغمات */
export function patternSoundSec(p: RingPattern): number {
  return p.notes.reduce((m, x) => Math.max(m, x.at + x.dur), 0)
}

export interface ActiveRing { key: string; profile: RingProfile; at: number }

/** الرنين الذي يُسمَع الآن من بين الجارية: الأعلى أولوية، ثم الأحدث */
export function pickActiveRing(list: ActiveRing[]): ActiveRing | null {
  let best: ActiveRing | null = null
  for (const r of list) {
    if (!best) { best = r; continue }
    const d = RING_PRIORITY[r.profile] - RING_PRIORITY[best.profile]
    if (d > 0 || (d === 0 && r.at > best.at)) best = r
  }
  return best
}

// ── 🔒 تبويبٌ واحد يرنّ ─────────────────────────────────────────────────────
// خمسة تبويبات مفتوحة = خمس نغمات متداخلة متأخّرة عن بعضها بأجزاء ثانية —
// نشازٌ يُفهم عطلاً. القفل في `localStorage` (يراه كل تبويب فوراً)، ويُجدَّد
// بنبضةٍ أقصر من عمره؛ فإن أُغلق التبويب المالك انتهى القفل وتسلّم غيره.

export interface RingLock { key: string; tab: string; at: number; visible: boolean }

export const RING_LOCK_TTL_MS = 4000

/** هل يملك هذا التبويب صوت هذا الرنين؟ */
export function shouldOwnRing(
  lock: RingLock | null, me: { tab: string; key: string; visible: boolean }, now: number,
): boolean {
  if (!lock || lock.key !== me.key) return true
  if (now - lock.at > RING_LOCK_TTL_MS) return true
  if (lock.tab === me.tab) return true
  // التبويب الظاهر أولى من مخفيّ: الصوت يخرج من حيث ينظر صاحبه
  return me.visible && !lock.visible
}

// ── 🔕 لا تزعجني ─────────────────────────────────────────────────────────────

/** خيارات الكتم السريعة — بالدقائق (`-1` = حتى نهاية اليوم) */
export const DND_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 30, get label() { return aT('assistRingPat.k6') } },
  { minutes: 60, get label() { return aT('assistRingPat.k7') } },
  { minutes: 120, get label() { return aT('assistRingPat.k8') } },
  { minutes: -1, get label() { return aT('assistRingPat.k9') } },
]

/** لحظة انتهاء الكتم لخيارٍ مختار */
export function dndUntilFor(minutes: number, now = Date.now()): number {
  if (minutes === -1) {
    const d = new Date(now)
    d.setHours(23, 59, 59, 999)
    return d.getTime()
  }
  return now + Math.max(1, minutes) * 60_000
}

export const isDndActive = (untilMs: number | null | undefined, now = Date.now()): boolean =>
  !!untilMs && Number.isFinite(untilMs) && untilMs > now

/** «حتى ٣:٤٥ م» — للعرض */
export function dndLabel(untilMs: number | null | undefined, now = Date.now()): string {
  if (!isDndActive(untilMs, now)) return ''
  const t = fmtTime(new Date(untilMs!), { hour: 'numeric', minute: '2-digit' })
  return aT('assistRingPat.k10', { v1: t })
}
