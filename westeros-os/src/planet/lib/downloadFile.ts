// ⬇️ تنزيلٌ فعلي لملفٍّ من رابطٍ (غالباً تخزين Supabase — نطاقٌ آخر).
//
// خاصية `download` في `<a>` **تُتجاهَل** عبر النطاقات، فكان زرّ التنزيل في
// عارض صور الدردشة يفتح الصورة في تبويبٍ جديد بدل تنزيلها. الحلّ هنا:
//   ١. iOS (Safari/Capacitor): نجلب الملف ونمرّره لـ `navigator.share({ files })`
//      — ورقة المشاركة فيها «حفظ الصورة» — إن دعمه الجهاز.
//   ٢. نجلبه blob ⇒ object URL ⇒ `<a download=الاسم>` ⇒ نقرة ⇒ نحرّر الرابط.
//   ٣. إن فشل الجلب (CORS/شبكة): رابط تخزين Supabase ⇒ `?download=<الاسم>`
//      فيرسل الخادم `Content-Disposition: attachment` ويُنزَّل بلا فتح.
//   ٤. الملاذ الأخير: فتح الأصل في تبويب جديد.
// المنطق الخالص مُصدَّر ويُختبَر في `scratchpad/download-file-test.ts`.

import { downloadUrlFor } from '@planet/lib/fileView'

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/heic': 'heic',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/webm': 'webm',
  'application/pdf': 'pdf',
}

const hasExt = (n: string) => /\.[a-z0-9]{2,5}$/i.test(n)

/** أحرف ممنوعة في أسماء الملفات على الأنظمة الشائعة */
const sanitize = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^\.+/, '').trim().slice(0, 180)

/**
 * اسم الملف المُنزَّل: الاسم المعطى (اسم المرفق في الرسالة) وإلا آخر مقطعٍ من
 * مسار الرابط (بلا الاستعلام، مفكوك الترميز). يُكمَل الامتداد من نوع المحتوى إن غاب.
 */
export function downloadFileName(url: string, name = '', mime = ''): string {
  let base = sanitize(name || '')
  if (!base && !/^(data|blob):/i.test(url)) {
    let seg = ''
    try { seg = new URL(url, 'http://local.invalid').pathname.split('/').filter(Boolean).pop() || '' }
    catch { seg = (url.split(/[?#]/)[0] || '').split('/').pop() || '' }
    try { seg = decodeURIComponent(seg) } catch { /* يبقى كما هو */ }
    base = sanitize(seg)
  }
  if (!base) base = 'file'
  const ext = EXT_BY_MIME[(mime || '').split(';')[0].trim().toLowerCase()]
  if (ext && !hasExt(base)) base = `${base}.${ext}`
  return base
}

/** جهاز iOS/iPadOS (iPadOS 13+ يتنكّر كـ Mac لكن بلمس متعدّد) */
export function isIOSLike(ua: string, platform = '', maxTouchPoints = 0): boolean {
  if (/iPad|iPhone|iPod/i.test(ua) || /iPad|iPhone|iPod/i.test(platform)) return true
  return /Macintosh|MacIntel/i.test(`${ua} ${platform}`) && maxTouchPoints > 1
}

export type DownloadStep = 'share' | 'blob' | 'storage-attachment' | 'open'

/**
 * ترتيب المحاولات. `storage-attachment` لروابط تخزين Supabase العامّة فقط
 * (غيرها لا يفهم `?download=`)، و`share` على iOS حين يدعم مشاركة الملفات.
 */
export function downloadPlan(url: string, opts: { ios: boolean; canShareFiles: boolean }): DownloadStep[] {
  const steps: DownloadStep[] = []
  const storage = downloadUrlFor(url, 'x') !== url
  if (opts.ios && opts.canShareFiles) steps.push('share')
  // ⚡ (المالك ٣/١٢: «لما بضغط تنزيل على فيديو بيطوّل لما ياخد قرار») كان `blob` أوّلاً دائماً: المتصفّح يجلب الملف
  // **كاملاً** في الذاكرة (فيديو عشرات الميغابايت = ثوانٍ طويلة بلا أيّ إشارة) ثم يبدأ الحفظ. رابط تخزيننا يفهم
  // `?download=` فيردّ `Content-Disposition: attachment` ⇒ التنزيل يبدأ **فوراً** بشريط المتصفّح نفسه وبلا ذاكرة.
  // iOS يبقى على المشاركة/‏blob (ورقة «حفظ الفيديو» تحتاج الملف نفسه).
  if (storage && !opts.ios) steps.push('storage-attachment')
  steps.push('blob')
  if (storage && opts.ios) steps.push('storage-attachment')
  steps.push('open')
  return steps
}

function clickAnchor(href: string, fileName?: string, newTab = false) {
  const a = document.createElement('a')
  a.href = href
  if (fileName !== undefined) a.download = fileName
  if (newTab) { a.target = '_blank'; a.rel = 'noopener noreferrer' }
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/**
 * يُنزّل الملف فوراً. يُستدعى من نقرة المستخدم مباشرةً (بلا انتظارٍ قبله) كي
 * تبقى «إيماءة المستخدم» صالحة لـ `navigator.share` على iOS.
 */
/** هل يبدأ التنزيل فوراً (بلا جلبٍ مسبق للملف)؟ — وإلا تعرض الواجهة «جارٍ تحضير التنزيل…» */
export function downloadIsInstant(url: string, opts: { ios: boolean; canShareFiles: boolean }): boolean {
  const first = downloadPlan(url, opts)[0]
  return first === 'storage-attachment' || first === 'open'
}

/** بيئة المتصفّح الحالية لقرار خطة التنزيل */
export function downloadEnv(): { ios: boolean; canShareFiles: boolean } {
  if (typeof navigator === 'undefined') return { ios: false, canShareFiles: false }
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  return {
    ios: isIOSLike(nav.userAgent || '', nav.platform || '', nav.maxTouchPoints || 0),
    canShareFiles: typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File === 'function',
  }
}

export async function downloadFile(url: string, name = ''): Promise<void> {
  if (!url || typeof window === 'undefined') return
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  const ios = isIOSLike(nav.userAgent || '', nav.platform || '', nav.maxTouchPoints || 0)
  const canShareFiles = typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File === 'function'
  const plan = downloadPlan(url, { ios, canShareFiles })

  let blob: Blob | null = null
  const getBlob = async (): Promise<Blob> => {
    if (blob) return blob
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    blob = await res.blob()
    return blob
  }

  for (const step of plan) {
    try {
      if (step === 'share') {
        const b = await getBlob()
        const file = new File([b], downloadFileName(url, name, b.type), { type: b.type || 'application/octet-stream' })
        if (!nav.canShare!({ files: [file] })) continue
        try { await nav.share({ files: [file] }); return }
        catch (e) {
          // ألغاها المستخدم ⇒ لا نفتح شيئاً آخر. انتهت صلاحية الإيماءة ⇒ نكمل بـ blob.
          if ((e as { name?: string })?.name === 'AbortError') return
          continue
        }
      }
      if (step === 'blob') {
        const b = await getBlob()
        const href = URL.createObjectURL(b)
        clickAnchor(href, downloadFileName(url, name, b.type))
        setTimeout(() => URL.revokeObjectURL(href), 30_000)
        return
      }
      if (step === 'storage-attachment') {
        clickAnchor(downloadUrlFor(url, downloadFileName(url, name)), downloadFileName(url, name))
        return
      }
      if (step === 'open') { clickAnchor(url, undefined, true); return }
    } catch { /* المحاولة التالية */ }
  }
}
