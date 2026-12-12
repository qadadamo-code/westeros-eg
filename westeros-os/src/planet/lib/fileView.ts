// 👁️ عرض الملفات المرفوعة داخل النظام بدل تنزيلها.
//
// Supabase Storage يقدّم HTML كنص خام (`text/plain`) **عمداً** — حماية من
// استضافة صفحات احتيالية على نطاقه. فأي ملف HTML يُفتح من رابط التخزين
// مباشرةً يظهر كوداً لا صفحة. المسار `/api/files/html` يعيده بنوعه الصحيح
// داخل حاجز عزل (`CSP: sandbox`)، ولا يقبل إلا ملفات باكت `uploads` عندنا.

export type ViewKind = 'pdf' | 'html' | 'image' | 'other'

/** يُعرض داخل النظام؟ يُحدَّد بالامتداد — لا نثق بنوع يذكره المُرسِل */
export function viewKindOf(url: string, name = ''): ViewKind {
  const hay = `${name} ${url}`.toLowerCase().split('?')[0]
  if (/\.pdf(\b|$)/.test(hay)) return 'pdf'
  if (/\.html?(\b|$)/.test(hay)) return 'html'
  if (/\.(png|jpe?g|gif|webp|svg|avif)(\b|$)/.test(hay)) return 'image'
  return 'other'
}

/** رابط عرض HTML عبر مسارنا لا التخزين مباشرة */
export const inlineHtmlUrl = (url: string) => `/api/files/html?u=${encodeURIComponent(url)}`

/** الرابط الذي يُفتح فعلياً لهذا الملف */
export const openUrlFor = (url: string, name = ''): string =>
  viewKindOf(url, name) === 'html' ? inlineHtmlUrl(url) : url

/** هل يمكن عرضه داخل الصفحة (لا تنزيله)؟ */
export const isInlineViewable = (url: string, name = ''): boolean =>
  viewKindOf(url, name) !== 'other'

// ── 🧩 معاينة HTML (دردشة الفريق · البوابة · التعليقات · لوحات الملفات) ─────────
//
// ملف HTML مرفوع كان يُفتح برابط التخزين مباشرة ⇒ كودٌ خام (`text/plain`).
// الدوالّ هنا خالصة (تُختبَر في `scratchpad/html-preview-test.ts`) ويستعملها
// `FileViewer` و`HtmlLinkPreviewer` (الالتقاط العامّ للروابط) والمسار نفسه.

/** هل هذا المرفق صفحة HTML (بالامتداد في الاسم أو الرابط)؟ */
export const isHtmlAttachment = (url: string, name = ''): boolean => viewKindOf(url, name) === 'html'

/** رابط المعاينة/«فتح في المتصفح» — مسارنا الذي يقدّمها صفحةً لا كوداً */
export const htmlPreviewUrl = (url: string): string => inlineHtmlUrl(url)

const STORAGE_PUBLIC = '/storage/v1/object/public/'
const HAS_DOWNLOAD_PARAM = /[?&]download(=|&|$)/

/**
 * رابط تنزيلٍ فعلي. خاصية `download` في `<a>` **تُتجاهَل** عبر النطاقات
 * (التخزين نطاقٌ آخر) فيفتح المتصفح الملف كنصٍّ بدل تنزيله. Supabase يدعم
 * `?download=<الاسم>` فيرسل `Content-Disposition: attachment` باسمٍ بشري.
 * غير روابط التخزين (data: · روابط خارجية) تبقى كما هي.
 */
export function downloadUrlFor(url: string, name = ''): string {
  if (!url || !url.includes(STORAGE_PUBLIC) || HAS_DOWNLOAD_PARAM.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(name || '')}`
}

/**
 * يضمن إعلان UTF-8 في رأس الصفحة (أول ١٠٢٤ حرفاً كما تشترط المواصفة) — وإلا
 * ظهر العربي رموزاً حين تُحفَظ الصفحة أو تُفتح بلا ترويسة. ترويسة المسار تعلن
 * UTF-8 أصلاً (وهي الأعلى أولوية)؛ هذا حزامٌ ثانٍ. لا يمسّ ملفاً يعلن UTF-8 بنفسه.
 */
export function ensureHtmlCharset(html: string): string {
  const src = String(html ?? '')
  if (/<meta[^>]+charset\s*=\s*["']?\s*utf-?8/i.test(src.slice(0, 1024))) return src
  const tag = '<meta charset="utf-8">'
  const insertAfter = (re: RegExp, wrap: (t: string) => string): string | null => {
    const m = src.match(re)
    if (!m || m.index === undefined || m.index >= 1024) return null
    const at = m.index + m[0].length
    return src.slice(0, at) + wrap(tag) + src.slice(at)
  }
  return insertAfter(/<head(\s[^>]*)?>/i, t => t)
    ?? insertAfter(/<html(\s[^>]*)?>/i, t => `<head>${t}</head>`)
    ?? insertAfter(/^\s*<!doctype[^>]*>/i, t => t)
    ?? tag + src
}

/**
 * ماذا يُفعَل بنقرةٍ على رابطٍ ما؟ (للالتقاط العامّ في `HtmlLinkPreviewer`)
 *   • `preview`  — ملف HTML من باكت رفعنا ⇒ يُعرض في الكارد الكبير.
 *   • `download` — نفس الملف لكن الرابط زرّ تنزيل (`download`) ⇒ تنزيلٌ فعلي.
 *   • `null`     — غير ذلك (مواقع خارجية · مسارنا · روابط تنزيل جاهزة) ⇒ كما هو.
 */
export function htmlLinkAction(href: string, opts: { hasDownloadAttr?: boolean; name?: string; uploadPrefix: string }): 'preview' | 'download' | null {
  if (!href || !opts.uploadPrefix || !href.startsWith(opts.uploadPrefix)) return null
  if (HAS_DOWNLOAD_PARAM.test(href)) return null
  if (!isHtmlAttachment(href, opts.name || '')) return null
  return opts.hasDownloadAttr ? 'download' : 'preview'
}
