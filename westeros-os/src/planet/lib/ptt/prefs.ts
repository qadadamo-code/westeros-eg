'use client'
// ⚙️ تفضيلات «الووكي توكي» على هذا الجهاز — نفس المفتاح القديم (`ptt:prefs:v1`)
// فلا يضيع كتمٌ أو مستوى ضبطه أحدٌ قبل الترقية، وكل حقلٍ جديد له افتراضيّ.
// (تفضيلات عرضٍ وصوتٍ وحدها — لا صلاحية ولا شيء يقرّره الخادم هنا.)

export const PREFS_KEY = 'ptt:prefs:v1'
export const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const
export type Level = 'all' | 'prio' | 'mute'

export interface ChPrefs { muted?: boolean; vol?: number; level?: Level }
export interface Prefs {
  speed: number
  autoplay: boolean
  /** قديم: «مشغول» — صار حالة الحضور، ويبقى للتوافق */
  busy: boolean
  ch: Record<string, ChPrefs>
  /** 🔔 أصوات بدء/نهاية الإرسال (روجر) */
  sounds: boolean
  vibrate: boolean
  /** ⌨️ مفتاح التكلّم (`KeyboardEvent.code`) */
  hotkey: string
  /** 🎧 زرّ السمّاعة/البلوتوث (تشغيل/إيقاف) = تكلّم — حيث يدعمه المتصفّح */
  headset: boolean
  /** 💬 ترجمةٌ حيّة لكلامي تُحفظ نصّاً مع المقطع (بموافقتي) */
  captions: boolean
  /** 📉 بيانات أقلّ: معدّل بتٍّ أقلّ وبلا تنزيلٍ مسبق */
  lowData: boolean
  /** ⏩ تخطّي الصمت أثناء التشغيل */
  skipSilence: boolean
  /** 🎚️ تنقية الضجيج وإلغاء الصدى وضبط الكسب */
  noise: boolean
  /** 🌙 لا تزعج بجدول */
  dnd: { on: boolean; from: string; to: string }
  /** 🎯 وضع «قناةٌ واحدة» — لا تنبيهات ولا تشغيل إلا منها */
  solo: string | null
  /** 📡 وضع المسح: قنواتٌ بترتيب أولويتها */
  scan: string[]
  scanOn: boolean
  /** 👋 رأى التعريف */
  onboarded: boolean
}
export const DEFAULT_PREFS: Prefs = {
  speed: 1, autoplay: true, busy: false, ch: {}, sounds: true, vibrate: true, hotkey: 'Space', headset: false,
  captions: false, lowData: false, skipSilence: false, noise: true, dnd: { on: false, from: '22:00', to: '08:00' },
  solo: null, scan: [], scanOn: false, onboarded: false,
}
export function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
    if (!v || typeof v !== 'object') return DEFAULT_PREFS
    return {
      ...DEFAULT_PREFS, ...v,
      ch: v.ch && typeof v.ch === 'object' ? v.ch : {},
      dnd: { ...DEFAULT_PREFS.dnd, ...(v.dnd || {}) },
      scan: Array.isArray(v.scan) ? v.scan.map(String).slice(0, 20) : [],
      speed: (SPEEDS as readonly number[]).includes(Number(v.speed)) ? Number(v.speed) : 1,
    }
  } catch { return DEFAULT_PREFS }
}
export function savePrefs(p: Prefs) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* تفضيلُ عرضٍ فقط */ } }

/** مستوى الإشعار الفعلي لقناة: الكتم القديم يعني «كتم» */
export const levelOf = (c: ChPrefs | undefined): Level => c?.muted ? 'mute' : (c?.level || 'prio')
export const minuteNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes()

/** 📌 موضع الاستئناف لكل مقطعٍ طويل (ثوانٍ) */
const POS_KEY = 'ptt:pos'
export function loadPos(id: string): number {
  try { const m = JSON.parse(localStorage.getItem(POS_KEY) || '{}'); return Number(m?.[id]) || 0 } catch { return 0 }
}
export function savePos(id: string, sec: number) {
  try {
    const m = JSON.parse(localStorage.getItem(POS_KEY) || '{}') || {}
    if (sec > 1) m[id] = Math.round(sec * 10) / 10; else delete m[id]
    const keys = Object.keys(m)
    for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete m[k]
    localStorage.setItem(POS_KEY, JSON.stringify(m))
  } catch { /* */ }
}
