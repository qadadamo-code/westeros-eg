// 🔁 **متى نعيد محاولة الحفظ تلقائياً، وبعد كم** — منطقٌ خالص يشترك فيه الترقيع والإلحاق.
//
// عواصف ازدحام التخزين (429/5xx من Supabase عبر مساراتنا) وانقطاعات الجوال اللحظية تمرّ
// في ثوانٍ. كان أوّل فشلٍ يُعيد الشاشة ويقول «تعذّر الحفظ» فيعيد المستخدم بنفسه — أو لا
// يلاحظ فيضيع تعديله. محاولتان متباعدتان قبل الإبلاغ تكفيان، **للكتابات متساوية الأثر
// وحدها** (ترقيعٌ بالمعرّف · إلحاقٌ بمعرّفٍ يتجاهله الخادم إن وُجد مطابقاً).
// ولا أثر على السرعة: لا شيء يحدث إلا بعد فشل.

/** مهلتا الانتظار قبل المحاولتين الثانية والثالثة */
export const SAVE_RETRY_DELAYS = [1500, 4000] as const

/**
 * عطلٌ عابر يستحقّ إعادة: ازدحام · خادمٌ تعثّر · مهلة بوابة. **لا 409**: هو رفضُ حارسٍ
 * (نسخة أقدم · نقاشٌ مغلق · إصدارٌ تغيّر) — إعادته بنفس الحمولة لن تغيّر الجواب.
 */
export function isTransientStatus(status: number): boolean {
  return status === 429 || status === 408 || status === 500 || status === 502 || status === 503 || status === 504
}

/**
 * الانتظار قبل المحاولة رقم `attempt + 1`. يحترم `Retry-After` (ثوانٍ) حتى ٨ ثوانٍ،
 * مع رعشةٍ صغيرة كي لا تعود كل التبويبات في اللحظة نفسها.
 */
export function retryDelayMs(attempt: number, retryAfter?: string | null, rand: () => number = Math.random): number {
  const base = SAVE_RETRY_DELAYS[Math.min(attempt, SAVE_RETRY_DELAYS.length - 1)]
  const ra = Number(retryAfter)
  const fromHeader = Number.isFinite(ra) && ra > 0 ? Math.min(8000, ra * 1000) : 0
  return Math.max(base, fromHeader) + Math.round(rand() * 400)
}
