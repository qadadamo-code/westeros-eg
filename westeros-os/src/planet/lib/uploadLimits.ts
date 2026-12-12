// 📏 حدود الرفع — مكانٌ واحد يقرؤه الخادم والمتصفح معاً، فلا يعد زرٌّ بحجمٍ
// يرفضه الخادم بعد دقيقة رفع.

/** الباكت العام الذي تُرفع إليه ملفات النظام كلها */
export const UPLOAD_BUCKET = 'uploads'

/**
 * سقف جسم الطلب عبر دالّة Vercel (`/api/upload`) — ٤٫٥ ميجا يرفضها Vercel
 * نفسه قبل الكود. نترك هامشاً، وما فوقه يذهب **مباشرةً** إلى التخزين.
 */
export const PROXY_UPLOAD_MAX_BYTES = 3.5 * 1024 * 1024

/** سقف الرفع المباشر (رابطٌ موقَّع من `/api/upload/sign`) — فيديو ستوري أو ريل كامل */
export const DIRECT_UPLOAD_MAX_MB = 500
export const DIRECT_UPLOAD_MAX_BYTES = DIRECT_UPLOAD_MAX_MB * 1024 * 1024

/**
 * 🎬 سقف الرفع **القابل للاستئناف** (TUS على قطع) — ملفات «زُحل» الكبيرة. يطابق حدّ المشروع العامّ
 * في Supabase («Upload file size limit») الذي رفعه المالك إلى ٥ جيجا (٣٠ نوفمبر). الرفع العادي يبقى ٥٠٠MB.
 */
export const RESUMABLE_UPLOAD_MAX_MB = 5 * 1024
export const RESUMABLE_UPLOAD_MAX_BYTES = RESUMABLE_UPLOAD_MAX_MB * 1024 * 1024

/** مسارٌ صادرٌ من هنا سابقاً (YYYY-MM/وقت-٢٤hex-الاسم المنظَّف نفسه) */
export function isResumablePath(p: unknown, safe: string): string | null {
  if (typeof p !== 'string' || p.length > 400) return null
  const m = /^(\d{4}-\d{2})\/(\d{10,16})-([0-9a-f]{24})-(.+)$/.exec(p)
  return m && m[4] === safe ? p : null
}

/**
 * 🪣 سقف الملف على **الباكت نفسه** (`openBucket`) — كان يُضبط ٥٠٠MB مع كل توقيع، فيغلب حدّ المشروع (٥ جيجا) ويرفض
 * التخزينُ رفعَ «زُحل» القابل للاستئناف فوقه (بلاغ ٧/١٢: «حدا بيحاول يرفع ملف كبير على زُحل، مش راضي يترفع»).
 * الآن الباكت بسقف الرفع القابل للاستئناف، وسقف كل طريقة يُفحص في مسارها (`/api/upload/sign` · `/api/upload`).
 */
export const BUCKET_FILE_LIMIT_BYTES = RESUMABLE_UPLOAD_MAX_BYTES
