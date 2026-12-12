// ↔️ **عرض قائمة المحادثات بالسحب** كواتساب سطح المكتب — منطقٌ خالص يُختبَر
// مباشرة (`scratchpad/pane-resize-test.ts`)، والمكوّن في `components/chat/wa/PaneResizer`.
//
// القواعد: أدنى ٢٨٠px، وأقصى الأصغرُ من ٥٦٠px ونصفِ الحاوية. والقائمة في
// الواجهة العربية **على اليمين** فالسحب لليسار يوسّعها، وفي LTR العكس. والعرض
// المحفوظ «تفضيلٌ» لا قيمةٌ مطلقة: يُقصّ عند كل رسمٍ بحسب الحاوية الحالية، فشاشةٌ
// أصغر لا ترث عرضاً لا يتّسع، وتكبيرها يعيده كما كان.

export const PANE_MIN = 280
export const PANE_MAX = 560
export const PANE_MAX_RATIO = 0.5
/** خطوة الأسهم — و`Shift` عشرة أضعافها تقريباً */
export const PANE_STEP = 16
export const PANE_STEP_BIG = 64

export interface PaneBounds { min: number; max: number }

export function paneBounds(containerWidth: number, min = PANE_MIN, max = PANE_MAX, ratio = PANE_MAX_RATIO): PaneBounds {
  const cw = Number(containerWidth)
  // حاويةٌ لم تُقَس بعد (أول رسم) ⇒ السقف المطلق وحده
  const byRatio = Number.isFinite(cw) && cw > 0 ? Math.floor(cw * ratio) : max
  return { min, max: Math.max(min, Math.min(max, byRatio)) }
}

export function clampPane(w: number, b: PaneBounds): number {
  if (!Number.isFinite(w)) return b.min
  return Math.round(Math.min(b.max, Math.max(b.min, w)))
}

/** العرض أثناء السحب — `rtl`: القائمة يميناً والفاصل على حافّتها اليسرى */
export function dragWidth(startWidth: number, startX: number, x: number, rtl: boolean, b: PaneBounds): number {
  const dx = x - startX
  return clampPane(startWidth + (rtl ? -dx : dx), b)
}

/**
 * لوحة المفاتيح على الفاصل (`role="separator"`): الأسهم **بصرياً** — في RTL
 * السهم الأيسر يدفع الفاصل يساراً فيوسّع القائمة — وHome/End للحدّين.
 * مفتاحٌ غير معنيّ ⇒ `null` (لا يُمنع سلوكه الافتراضي).
 */
export function keyWidth(w: number, key: string, rtl: boolean, shift: boolean, b: PaneBounds): number | null {
  const step = shift ? PANE_STEP_BIG : PANE_STEP
  const widen = rtl ? 'ArrowLeft' : 'ArrowRight'
  const narrow = rtl ? 'ArrowRight' : 'ArrowLeft'
  if (key === widen || key === 'ArrowUp') return clampPane(w + step, b)
  if (key === narrow || key === 'ArrowDown') return clampPane(w - step, b)
  if (key === 'Home') return b.min
  if (key === 'End') return b.max
  return null
}

/** قراءة القيمة المحفوظة — تالفة أو غائبة ⇒ `null` (العرض الافتراضي) */
export function parseStoredWidth(raw: string | null | undefined): number | null {
  if (raw == null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 && n < 5000 ? Math.round(n) : null
}

export const paneStorageKey = (scope: string, userId: string) => `pane_w_${scope}_${userId || 'anon'}`
