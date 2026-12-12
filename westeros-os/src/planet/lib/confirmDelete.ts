// 🗑️ تأكيد الحذف الموحّد — «وعند تأكيد الحذف لأي شيء».
//
// كل حذفٍ في النظام (الموظفين · بوابة العملاء · الضيف/المحتمل/المتقدّم) كان
// يسأل بـ`window.confirm` — نافذة المتصفح الرمادية، تُقبَل بنقرةٍ واحدة عابرة
// وتظهر بالإنجليزية أحياناً. صار السؤال نافذةً واحدة (`ConfirmDeleteDialog`)
// تقول **ماذا سيُحذف** و**هل يُستعاد**، وتأكيدها **ضغطٌ مطوّل** (حلقة تمتلئ)
// لا نقرة — فلا حذفَ بلمسةٍ خاطئة.
//
// ⚠️ هذا الملف يغيّر **خطوة السؤال فقط**: `confirmDelete` تُرجع `Promise<boolean>`
// تماماً كما كان `confirm()` يُرجع `boolean`، وكل ما بعدها (حذفٌ ناعم · سلّة ·
// صلاحيات · فحص الخادم) يبقى في موضعه كما كان حرفياً.
//
// وإن لم تُركَّب النافذة (صفحةٌ بلا `ConfirmDeleteHost` — لا يحدث في التطبيق،
// فالمضيف في `app/layout`) نعود لـ`window.confirm` — فلا يمرّ حذفٌ بلا سؤالٍ أبداً.

import '@planet/i18n/parts/staff.ar.d/staffDel'
import { tNow } from '@planet/i18n/now'

// ─── منطق الضغط المطوّل (نقيّ — مختبَر في scratchpad/ui-buttons-test.ts) ─────

/** مدّة الضغط الافتراضية لتأكيد الحذف (ms) */
export const HOLD_DURATION_MS = 1200
/** بعد التأكيد: كم يبقى الزرّ «تم الحذف» قبل أن يعود (ms) — ٠ يبقى مؤكَّداً */
export const HOLD_RESET_DELAY_MS = 1500
/** النافذة تُغلَق بعد التأكيد بهذا القدر — يكفي لرؤية علامة ✓ ولا يؤخّر شيئاً */
export const DIALOG_CLOSE_AFTER_CONFIRM_MS = 450

/** يقيّد التقدّم في [0, 1] — قيمٌ غير عددية تُعامَل صفراً */
export function clampProgress(p: number): number {
  if (!Number.isFinite(p)) return 0
  return p < 0 ? 0 : p > 1 ? 1 : p
}

/**
 * كم بقي من الضغط (ms) إن استُؤنف من تقدّمٍ جزئي — الامتلاء خطّيّ بمعدّلٍ ثابت،
 * فإفلاتٌ قصير ثم ضغطٌ جديد يكمل من حيث كانت الحلقة لا من الصفر ولا أسرع.
 */
export function remainingHoldMs(durationMs: number, progress: number): number {
  const d = Math.max(0, Number.isFinite(durationMs) ? durationMs : 0)
  return d * (1 - clampProgress(progress))
}

/** تقدّم الحلقة بعد `elapsedMs` من ضغطٍ بدأ عند `fromProgress` */
export function progressAfter(fromProgress: number, elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0) return 1
  return clampProgress(clampProgress(fromProgress) + Math.max(0, elapsedMs) / durationMs)
}

/** هل اكتمل الضغط؟ (تسامحُ فاصلةٍ عائمة صغير) */
export function isHoldComplete(progress: number): boolean {
  return clampProgress(progress) >= 1 - 1e-6
}

/** يعرض مدّة الضغط بالثواني للقارئ الصوتي: 1200 → «1.2»، 2000 → «2» */
export function holdSecondsLabel(durationMs: number): string {
  return (Math.max(0, durationMs) / 1000).toFixed(1).replace(/\.0$/, '')
}

/** هل يعود الزرّ لحالة الخمول بعد التأكيد؟ وبعد كم؟ (`null` = يبقى مؤكَّداً) */
export function resetAfterConfirm(resetDelayMs: number): number | null {
  return Number.isFinite(resetDelayMs) && resetDelayMs > 0 ? resetDelayMs : null
}

// ─── محتوى النافذة ───────────────────────────────────────────────────────────

/** هل الحذف قابل للاستعادة؟ `'unknown'` = لم يُقل — فلا نَعِد بشيء */
export type Restorability = 'restorable' | 'permanent' | 'unknown'

export interface ConfirmDeleteOptions {
  /** نصّ السؤال كما كان في `confirm()` — يُعرَض كاملاً، ومنه يُستنتج الباقي */
  message?: string
  /** عنوان النافذة. الافتراضي «تأكيد الحذف» */
  title?: string
  /** ما الذي سيُحذف (يُستخرج من «…» في السطر الأول إن لم يُمرَّر؛ `null` = بلا موضوع) */
  subject?: string | null
  /** صريحاً: هل يُستعاد؟ (وإلا يُستنتج من النصّ) */
  restorable?: boolean
  /** تسمية الزرّ قبل الضغط. الافتراضي «اضغط مطوّلاً للحذف» */
  holdLabel?: string
  /** تسميته بعد التأكيد. الافتراضي «تم الحذف» */
  confirmedLabel?: string
}

export interface ConfirmDeleteContent {
  title: string
  subject: string | null
  /** أسطر الشرح (بلا السطر الذي صار هو الموضوع/السؤال المكرَّر) */
  lines: string[]
  restore: Restorability
  restoreText: string
  holdLabel: string
  confirmedLabel: string
}

// كلماتٌ تقولها رسائل النظام نفسها حين يكون الحذف ناعماً
const RESTORABLE_HINTS = [
  'سلّة', 'سلة', 'المحذوفات', 'المحذوفة', 'يمكن استرجاع', 'يمكن استعادت', 'يُستعاد', 'يستعاد', // i18n-keep
  'يمكن التراجع', 'زرّ «تراجع»', 'بزرّ «تراجع»', 'تبقى محفوظة', 'يبقى محفوظاً', 'يبقى نسخةً', // i18n-keep
  'تبقى نسخةً', 'يُحفظ نسخةً', 'تُحفظ نسخةٌ', 'سجلّ الحركات ويمكن', 'يبقى في', 'تبقى رسائله', // i18n-keep
]
const PERMANENT_HINTS = [
  'نهائياً', 'نهائيا', 'لا يمكن التراجع', 'لا يمكن استعادت', 'بلا أي رجع', 'لن يبقى سبيل', // i18n-keep
  'محو', 'ستُفقد', 'تمسح', 'لن يظهر لأحد', // i18n-keep
]

/** يستنتج قابلية الاستعادة من نصّ الرسالة — «لا يمكن التراجع» تتقدّم على «يمكن التراجع» */
export function inferRestorability(message: string): Restorability {
  const m = message || ''
  if (PERMANENT_HINTS.some(h => m.includes(h))) return 'permanent'
  if (RESTORABLE_HINTS.some(h => m.includes(h))) return 'restorable'
  return 'unknown'
}

// أسماء أماكن/أزرار في النظام تُكتب بين «» داخل الرسائل — ليست هي المحذوف
const UI_TERMS = /المحذوف|سلّة|سلة|تراجع|تم حذف|الأرشيف|لديك فقط|يومي/

/**
 * اسم العنصر المحذوف كما كتبته الرسالة: أوّل «…» أو "…" **في سطرها الأول**
 * (السؤال نفسه) — لا اسمَ مكانٍ أو زرٍّ ذُكر في الشرح.
 */
export function extractSubject(message: string): string | null {
  const first = (message || '').split('\n')[0]
  for (const re of [/«([^»]{1,140})»/g, /"([^"]{1,140})"/g]) {
    for (const m of first.matchAll(re)) {
      const s = m[1]?.trim()
      if (s && !UI_TERMS.test(s)) return s
    }
  }
  return null
}

const RESTORE_TEXT: Record<Restorability, string> = {
  restorable: tNow('staffDel.itCanBeRestored'),
  permanent: tNow('staffDel.permanentDeletionItCan'),
  unknown: tNow('staffDel.makeSureBeforeContinuing'),
}

/** يبني محتوى النافذة من خيارات المستدعي (نقيّ — مختبَر) */
export function buildConfirmDeleteContent(input: string | ConfirmDeleteOptions): ConfirmDeleteContent {
  const opts: ConfirmDeleteOptions = typeof input === 'string' ? { message: input } : input || {}
  const message = (opts.message || '').trim()
  const restore: Restorability = opts.restorable === true ? 'restorable'
    : opts.restorable === false ? 'permanent'
    : inferRestorability(message)
  const subject = opts.subject === null ? null
    : (opts.subject && opts.subject.trim()) || extractSubject(message)
  const lines = message
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
  return {
    title: (opts.title && opts.title.trim()) || tNow('staffDel.confirmDeletion'),
    subject: subject || null,
    lines,
    restore,
    restoreText: RESTORE_TEXT[restore],
    holdLabel: opts.holdLabel || tNow('staffDel.pressAndHoldTo'),
    confirmedLabel: opts.confirmedLabel || tNow('staffDel.deleted'),
  }
}

/** النصّ الكامل لـ`window.confirm` الاحتياطي (حين لا مضيف للنافذة) */
export function fallbackConfirmText(c: ConfirmDeleteContent): string {
  return [c.title, ...c.lines, c.restoreText].filter(Boolean).join('\n')
}

// ─── الطابور: طلبٌ واحد مفتوح في كل لحظة ─────────────────────────────────────

export interface ConfirmDeleteRequest {
  id: number
  content: ConfirmDeleteContent
  resolve: (ok: boolean) => void
}

type Listener = (req: ConfirmDeleteRequest | null) => void
let listener: Listener | null = null
let current: ConfirmDeleteRequest | null = null
let seq = 0

/** المضيف (`ConfirmDeleteHost`) يسجّل نفسه هنا — مضيفٌ واحد في الصفحة */
export function registerConfirmDeleteHost(fn: Listener): () => void {
  listener = fn
  if (current) fn(current)
  return () => {
    if (listener === fn) listener = null
    // مضيفٌ أُزيل وطلبٌ معلّق ⇒ لا حذف (الأمان أولاً)
    if (current) { const c = current; current = null; c.resolve(false) }
  }
}

/** يُغلق الطلب الحاليّ بجواب — مرّةً واحدة فقط */
export function settleConfirmDelete(id: number, ok: boolean): void {
  if (!current || current.id !== id) return
  const c = current
  current = null
  // لا نُخفي النافذة من هنا: المضيف يُبقيها لحظةَ ✓ بعد التأكيد ثم يُغلقها
  c.resolve(ok)
}

/**
 * 🗑️ اسأل قبل الحذف — بديل `confirm()` لكل حذف.
 *
 * `if (!(await confirmDelete(`حذف «${x.name}»؟`))) return`
 *
 * يُرجع `true` فقط بعد ضغطٍ مطوّلٍ مكتمل؛ Escape/إلغاء/إغلاق ⇒ `false`.
 */
export function confirmDelete(input: string | ConfirmDeleteOptions): Promise<boolean> {
  const content = buildConfirmDeleteContent(input)
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (!listener) {
    try { return Promise.resolve(window.confirm(fallbackConfirmText(content))) }
    catch { return Promise.resolve(false) }
  }
  // سؤالٌ جديد فوق سؤالٍ مفتوح ⇒ القديم يُجاب «لا» (لا حذفين بضغطةٍ واحدة)
  if (current) { const c = current; current = null; c.resolve(false) }
  return new Promise<boolean>(resolve => {
    current = { id: ++seq, content, resolve }
    listener?.(current)
  })
}
