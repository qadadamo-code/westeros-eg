// 🖼️ وسائط المنشور — قائمة واحدة مرتّبة لكل ما يُعرض من صور وفيديو.
//
// المنشور يحمل وسائطه في ثلاثة حقول تاريخية: `imageUrl` (الصورة الأولى)،
// `images` (الألبوم)، و`fileUrl` + `fileKind` (مرفق «فيديو / ملف» — وقد يكون
// صورة أيضاً). كان كل حقل يُرسم بطريقته: الألبوم شبكة، والمرفق صورة صغيرة
// `max-h-56` تطفو على جانب واحد وتفتح موقعاً آخر عند الضغط. هنا تُوحَّد كلها
// في قائمة `MediaItem` واحدة يرسمها مكوّن واحد ويفتحها عارض واحد داخل التطبيق.
//
// 🔗 الروابط الخارجية (Drive / YouTube) تُحوَّل لما يُعرض داخل الصفحة:
// صورة Drive عبر رابط الـthumbnail (يعمل في `<img>`)، وفيديو Drive/YouTube
// عبر مشغّل التضمين (`iframe`). «فتح الأصل» يبقى فعلاً ثانوياً فقط.

export type MediaKind = 'image' | 'video' | 'embed'

export interface MediaItem {
  /** ما يُعرض فعلاً (قد يختلف عن الأصل: thumbnail لـDrive، رابط تضمين…) */
  src: string
  /** الرابط الأصلي كما حُفظ — لـ«فتح الأصل» و«تنزيل» */
  original: string
  kind: MediaKind
  name?: string
}

const IMAGE_RE = /^data:image|\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i
const VIDEO_RE = /^data:video|\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i

/** معرّف ملف Google Drive من أي صيغة رابط شائعة — وإلا `null` */
export function driveIdOf(url: string): string | null {
  if (!/drive\.google\.com|docs\.google\.com|googleusercontent\.com/i.test(url)) return null
  const m = url.match(/\/d\/([\w-]{10,})/) || url.match(/[?&]id=([\w-]{10,})/)
  return m ? m[1] : null
}

/** معرّف فيديو YouTube — وإلا `null` */
export function youtubeIdOf(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/i)
  return m ? m[1] : null
}

/**
 * رابطٌ واحد ← عنصر وسائط يُعرض داخل التطبيق، أو `null` إن لم يكن صورة ولا
 * فيديو (صوت، PDF، ملف — تبقى لـ`AttachmentView`).
 * `hint` نوعٌ معروف مسبقاً (`fileKind`)؛ بدونه يُستنتج من الامتداد.
 */
export function resolveMedia(url: string | undefined, hint?: string, name?: string): MediaItem | null {
  if (!url) return null
  const yt = youtubeIdOf(url)
  if (yt) return { src: `https://www.youtube.com/embed/${yt}?rel=0&playsinline=1`, original: url, kind: 'embed', name }
  const drive = driveIdOf(url)
  const kind = hint === 'image' || hint === 'video'
    ? hint
    : IMAGE_RE.test(url) || IMAGE_RE.test(name || '') ? 'image'
    : VIDEO_RE.test(url) || VIDEO_RE.test(name || '') ? 'video'
    : ''
  if (drive) {
    // صورة Drive: الـthumbnail بدقة عالية يعمل داخل <img> بلا صفحة Drive.
    // فيديو Drive (أو ملف مجهول): مشغّل التضمين الرسمي داخل iframe.
    if (kind === 'image') return { src: `https://drive.google.com/thumbnail?id=${drive}&sz=w2000`, original: url, kind: 'image', name }
    if (kind === 'video' || !kind) return { src: `https://drive.google.com/file/d/${drive}/preview`, original: url, kind: 'embed', name }
  }
  if (kind === 'image') return { src: url, original: url, kind: 'image', name }
  if (kind === 'video') return { src: url, original: url, kind: 'video', name }
  return null
}

/** كل وسائط المنشور المرئية بالترتيب، بلا تكرار */
export function postMediaItems(p: {
  imageUrl?: string; images?: string[]
  fileUrl?: string; fileName?: string; fileKind?: string
}): MediaItem[] {
  const out: MediaItem[] = []
  const seen = new Set<string>()
  const push = (m: MediaItem | null) => { if (m && !seen.has(m.original)) { seen.add(m.original); out.push(m) } }
  // صور الألبوم صورٌ بالتعريف — حتى لو لم يحمل رابطها امتداداً
  for (const u of [p.imageUrl, ...(p.images || [])]) push(resolveMedia(u, 'image'))
  if (p.fileUrl && p.fileKind !== 'audio' && p.fileKind !== 'file') push(resolveMedia(p.fileUrl, p.fileKind, p.fileName))
  return out
}

// ═══════════════════════════════════════════════════════════════════════════
// 📱 وسائط الستوري — مصغّرٌ يُرى في الخليّة، ومصدرٌ يُشغَّل في `StoryPlayer`
// ═══════════════════════════════════════════════════════════════════════════

/** مصغّر ملف Drive — يعمل للصورة **والفيديو** (Drive يولّد إطاراً من الفيديو) */
export const driveThumb = (id: string, w = 480) => `https://drive.google.com/thumbnail?id=${id}&sz=w${w}`
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

/**
 * معرّف **ملف** Drive فقط — لا مستند Docs/Sheets ولا مجلّد. رابط «فكرة» في
 * مستند جوجل ليس فيديو ستوري، وعرضه مشغّلاً كان سيُظهر مستنداً في إطار هاتف.
 */
export function driveFileIdOf(url: string): string | null {
  if (!/drive\.google\.com|drive\.usercontent\.google\.com/i.test(url)) return null
  if (/\/folders\//i.test(url)) return null
  return driveIdOf(url)
}

export type StoryMediaKind = 'image' | 'video' | 'drive' | 'youtube'

export interface StoryMedia {
  /** الرابط الأصلي كما كُتب */
  url: string
  kind: StoryMediaKind
  /** مصغّرٌ جاهز (Drive/YouTube) — الفيديو المباشر يُصغَّر من إطاره الأول */
  thumb?: string
  /** معرّف Drive/YouTube */
  id?: string
}

/**
 * رابطٌ ← وسيطُ ستوري يُعاين، أو `null` إن لم يكن صورةً ولا فيديو.
 * `hint` نوعٌ معروف مسبقاً (ستوري الفريق يعرف نوعه) — بدونه بالامتداد.
 */
export function storyMediaOf(url: string | undefined, hint?: 'image' | 'video'): StoryMedia | null {
  if (!url) return null
  const yt = youtubeIdOf(url)
  if (yt) return { url, kind: 'youtube', id: yt, thumb: youtubeThumb(yt) }
  const drive = driveFileIdOf(url)
  if (drive) {
    // صورة Drive تُعرض صورةً عبر الـthumbnail عالي الدقّة؛ وما عداها مشغّل Drive
    const img = hint === 'image' || IMAGE_RE.test(url)
    return img
      ? { url, kind: 'image', id: drive, thumb: driveThumb(drive) }
      : { url, kind: 'drive', id: drive, thumb: driveThumb(drive) }
  }
  const path = url.split(/[?#]/)[0]
  if (hint === 'video' || VIDEO_RE.test(path) || url.startsWith('blob:')) return { url, kind: 'video' }
  if (hint === 'image' || IMAGE_RE.test(path)) return { url, kind: 'image', thumb: url }
  return null
}

/**
 * 🎞️ **الإطار الأول بدل مربّعٍ أسود** — `#t=0.1` يجعل المتصفح (وسفاري الآيفون
 * خصوصاً، الذي لا يرسم شيئاً مع `preload=metadata` وحده) يجلب ويعرض الإطار عند
 * ٠٫١ ثانية، دون تنزيل الفيديو كاملاً.
 */
export const firstFrameSrc = (url: string) => (url.includes('#') || url.startsWith('blob:') ? url : `${url}#t=0.1`)

/**
 * 🎬 **ترميزٌ قد لا يعمل في كروم** — فيديو الآيفون (`.MOV`) غالباً HEVC/H.265،
 * يشغّله سفاري ولا يشغّله كروم على أغلب الأجهزة: يُسمع الصوت وتبقى الصورة
 * سوداء، أو يفشل بلا رسالة. يُستعمل لاختيار نصّ رسالة الخطأ لا للمنع.
 */
export const isHevcRisk = (urlOrName: string, mime = ''): boolean =>
  /quicktime|hevc|hvc1|h265/i.test(mime) || /\.(mov|hevc|h265)(\?|#|$)/i.test(String(urlOrName || '').split('?')[0])

/**
 * ⬇️ رابط **تنزيل** الأصل: التخزين العامّ في Supabase يقبل `?download=` فيُرسل
 * الملف مرفقاً لا صفحةً؛ وملف Drive عبر `uc?export=download` (للملفات الصغيرة —
 * الكبير يعرض صفحة تأكيد Drive، وهي أفضل من لا شيء).
 */
export function downloadHref(url: string): string {
  const drive = driveFileIdOf(url)
  if (drive) return `https://drive.google.com/uc?export=download&id=${drive}`
  if (/\/storage\/v1\/object\/public\//.test(url)) return `${url}${url.includes('?') ? '&' : '?'}download=`
  return url
}

/** هل يبقى مرفق `fileUrl` خارج القائمة المرئية (صوت/ملف) فيُعرض كمرفق؟ */
export function fileIsNonVisual(p: { fileUrl?: string; fileName?: string; fileKind?: string }): boolean {
  if (!p.fileUrl) return false
  if (p.fileKind === 'audio' || p.fileKind === 'file') return true
  return !resolveMedia(p.fileUrl, p.fileKind, p.fileName)
}
