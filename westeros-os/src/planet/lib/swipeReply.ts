// ↩️ **الردّ كواتساب: سحب الفقاعة يميناً أو يساراً · نقرتان** — منطقٌ خالص بلا DOM
// يستعمله `Bubble` في `components/chat/wa/ChatThread`. حارسه:
// `npx tsx scratchpad/swipe-reply-test.ts`.
//
// قرارات:
//  • **المحور يُحسم مرّةً واحدة** بعد أن يتحرّك الإصبع `SWIPE_SLOP`: أفقيٌّ صريح
//    (|dx| أكبر من |dy| بـ`AXIS_RATIO`) ⇒ سحب ردّ؛ وغير ذلك ⇒ تمريرٌ رأسيّ نتركه
//    للمتصفّح حتى يرفع الإصبع. فالتمرير لا يهتزّ أفقياً أبداً.
//  • **الاتجاهان** (طلب المالك «يمين أو يسار») — الإزاحة بإشارتها.
//  • **مطاطيّة بعد العتبة** كواتساب: خطّيٌّ حتى `SWIPE_TRIGGER` ثم مقاومة، وسقفٌ
//    `SWIPE_MAX` فلا تخرج الفقاعة من الشاشة.
//  • **النقرتان** تُحسبان يدوياً على اللمس (سفاري لا يُطلق `dblclick` للّمس بثبات)،
//    و`dblclick` الأصليّ للفأرة.

export const SWIPE_SLOP = 10
export const AXIS_RATIO = 1.3
export const SWIPE_TRIGGER = 64
export const SWIPE_MAX = 96
export const RUBBER = 0.35
export const DOUBLE_TAP_MS = 320
export const DOUBLE_TAP_SLOP = 24
/** حركةٌ أكبر من هذا ليست «نقرة» */
export const TAP_MOVE_SLOP = 10

export type SwipeAxis = 'x' | 'y' | null

/** null = لم يتحرّك بما يكفي للحسم بعد */
export function lockAxis(dx: number, dy: number, slop = SWIPE_SLOP): SwipeAxis {
  const ax = Math.abs(dx), ay = Math.abs(dy)
  if (Math.max(ax, ay) < slop) return null
  return ax > ay * AXIS_RATIO ? 'x' : 'y'
}

/** إزاحة الفقاعة (بإشارتها) لحركة إصبعٍ أفقية `dx` */
export function swipeOffset(dx: number): number {
  if (!Number.isFinite(dx) || dx === 0) return 0
  const s = Math.sign(dx), a = Math.abs(dx)
  const v = a <= SWIPE_TRIGGER ? a : SWIPE_TRIGGER + (a - SWIPE_TRIGGER) * RUBBER
  return s * Math.min(SWIPE_MAX, v)
}

export const swipeArmed = (offset: number): boolean => Math.abs(offset) >= SWIPE_TRIGGER

/** نسبة ظهور أيقونة الردّ (0..1) — تكتمل عند العتبة */
export const swipeProgress = (offset: number): number => Math.min(1, Math.abs(offset) / SWIPE_TRIGGER)

export interface Tap { t: number; x: number; y: number }

export function isDoubleTap(prev: Tap | null | undefined, cur: Tap): boolean {
  if (!prev) return false
  const dt = cur.t - prev.t
  return dt > 0 && dt <= DOUBLE_TAP_MS
    && Math.abs(cur.x - prev.x) <= DOUBLE_TAP_SLOP && Math.abs(cur.y - prev.y) <= DOUBLE_TAP_SLOP
}

/** عناصر لها سلوكها عند النقر/النقرتين — لا تُحوَّل لردّ (روابط · أزرار · حقول · وسائط) */
export const NO_REPLY_TAP_SELECTOR =
  'a,button,input,textarea,select,label,audio,video,[role="button"],[role="slider"],[contenteditable="true"],[data-no-reply]'
/** عناصر تحتاج السحب الأفقي لنفسها */
export const NO_SWIPE_SELECTOR = 'input,textarea,select,[role="slider"],[data-no-swipe]'
