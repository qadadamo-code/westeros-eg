'use client'
// ▶️ تشغيل الفيديو في المتصفح — **قواعد المتصفحات لا ذوقنا**.
//
// ١) التشغيل التلقائي **بالصوت** يُرفض في سفاري الآيفون (وكروم أحياناً) ما لم
//    يسبقه لمسٌ في نفس اللحظة — و`autoPlay` بلا `muted` كان يترك الستوري إطاراً
//    أسود ثابتاً بلا زرّ تشغيل ولا رسالة. هنا: نحاول بالصوت، فإن رُفض نكتم
//    ونشغّل، ويظهر زرّ «🔇 اضغط للصوت» — نفس سلوك إنستغرام بالضبط.
// ٢) `playsInline` إلزامي على الآيفون وإلا فتح الفيديو مشغّل النظام بملء الشاشة
//    خارج واجهة الستوري.
// ٣) فيديو لا يُفكّ ترميزه (HEVC من الآيفون في كروم) لا يطلق خطأً دائماً: يعمل
//    الصوت وأبعاد الصورة صفر. `looksUndecodable` يلتقط الحالة فتُقال بوضوح.

export type PlayOutcome = 'sound' | 'muted' | 'blocked'

/** يشغّل بالصوت إن سُمح، وإلا مكتوماً؛ `blocked` = يحتاج لمسة (وضع توفير الطاقة مثلاً) */
export async function playWithFallback(v: HTMLVideoElement, wantSound: boolean): Promise<PlayOutcome> {
  v.muted = !wantSound
  try {
    await v.play()
    return v.muted ? 'muted' : 'sound'
  } catch (e) {
    const name = (e as DOMException)?.name
    // AbortError = استُبدل المصدر أثناء المحاولة (انتقالٌ سريع) — ليس رفضاً
    if (name === 'AbortError') return v.muted ? 'muted' : 'sound'
    if (!v.muted) {
      v.muted = true
      try { await v.play(); return 'muted' } catch { /* يبقى يحتاج لمسة */ }
    }
    return 'blocked'
  }
}

/** الصوت يعمل والصورة لا — ترميز فيديو لا يدعمه هذا المتصفح */
export const looksUndecodable = (v: HTMLVideoElement): boolean =>
  v.readyState >= 1 && v.videoWidth === 0 && v.videoHeight === 0

/** هل يستطيع هذا المتصفح تشغيل HEVC أصلاً؟ (سفاري نعم، كروم غالباً لا) */
export function canPlayHevc(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const v = document.createElement('video')
    return !!(v.canPlayType('video/mp4; codecs="hvc1"') || v.canPlayType('video/mp4; codecs="hev1"'))
  } catch { return false }
}

export const HEVC_MESSAGE =
  'هذا الفيديو مصوَّر بترميز HEVC (فيديو الآيفون ‎.MOV‎) — متصفّحك لا يشغّله. افتحه على سفاري/آيفون، أو نزّله، '
  + 'أو اضبط كاميرا الآيفون على «الأكثر توافقاً» (الإعدادات ← الكاميرا ← التنسيقات) قبل التصوير القادم.'
