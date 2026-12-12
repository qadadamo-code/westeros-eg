// 📎 مرفقاتٌ متعدّدة في رسالةٍ/تعليقٍ/منشورٍ واحد — منطقٌ خالص (بلا `'use client'`)
// فيُختبَر مباشرةً ويُستورَد من الخادم والمتصفح معاً.
//
// بنصّ المستخدم: «بالمحادثات أو بأي منشور أو كومنت أو أي مكان، لازم يكون عند
// الموظف أو العميل القدرة إنه يرفع أكثر من صورة أو أكثر من ملف مرة وحدة — وطبقها
// كمان في بوابة العملاء».
//
// 🧷 **التوافق مع القديم شرطٌ لا تفصيل.** السجلّ القديم يحمل مرفقاً واحداً في
// `fileUrl · fileName · fileKind` (أو `imageUrl`). والسجلّ الجديد:
//   • يُبقي **الحقول المفردة = المرفق الأول** — فأيّ شاشةٍ/إشعارٍ/فهرسٍ قديم
//     يقرأ `fileUrl` يرى شيئاً صحيحاً (صورةً على الأقل) لا فراغاً.
//   • ويضيف `attachments: Attachment[]` **فقط حين يكون أكثر من واحد** — فرسالةٌ
//     بمرفقٍ واحد تُخزَّن بالشكل القديم حرفياً، ولا يتغيّر شيءٌ لمن لم يستعمل الجديد.
// والقراءة (`normalizeAttachments`) تقبل الشكلين: القائمة إن وُجدت، وإلا المفرد.

export type AttachKind = 'image' | 'video' | 'audio' | 'file'

export interface Attachment {
  url: string
  name?: string
  kind?: AttachKind
  /** الحجم بالبايت — للعرض فقط */
  size?: number
}

/** أقصى عدد مرفقات في رسالةٍ/تعليقٍ/منشورٍ واحد */
export const MAX_ATTACHMENTS = 10

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|heif|avif|bmp|svg)$/i
const VIDEO_EXT = /\.(mp4|mov|webm|m4v|ogv)$/i
const AUDIO_EXT = /\.(mp3|m4a|ogg|oga|wav|aac|opus)$/i

/** نوع ملفٍ مختار من المتصفح — بالـMIME أوّلاً ثم الامتداد */
export function kindOfFile(type: string | undefined, name?: string): AttachKind {
  const t = String(type || '')
  if (t.startsWith('image/')) return 'image'
  if (t.startsWith('video/')) return 'video'
  if (t.startsWith('audio/')) return 'audio'
  const n = String(name || '').toLowerCase()
  if (IMAGE_EXT.test(n)) return 'image'
  if (VIDEO_EXT.test(n)) return 'video'
  if (AUDIO_EXT.test(n)) return 'audio'
  return 'file'
}

/** نوع مرفقٍ محفوظ — من الحقل الصريح، وإلا من الرابط واسم الملف (السجلات القديمة) */
export function inferAttachKind(url: string, name?: string, hint?: string): AttachKind {
  if (hint === 'image' || hint === 'video' || hint === 'audio' || hint === 'file') return hint
  const u = String(url || '')
  if (u.startsWith('data:image')) return 'image'
  if (u.startsWith('data:video')) return 'video'
  if (u.startsWith('data:audio')) return 'audio'
  const bare = u.split(/[?#]/)[0].toLowerCase()
  const n = String(name || '').toLowerCase()
  if (IMAGE_EXT.test(n) || IMAGE_EXT.test(bare)) return 'image'
  if (/voice-.*\.webm$/.test(bare) || /voice-.*\.webm$/.test(n)) return 'audio'
  if (VIDEO_EXT.test(n) || VIDEO_EXT.test(bare)) return 'video'
  if (AUDIO_EXT.test(n) || AUDIO_EXT.test(bare)) return 'audio'
  return 'file'
}

/** الحقول التي قد يحملها أيّ سجلٍّ (رسالة · تعليق · منشور) */
export interface AttachFields {
  attachments?: unknown
  fileUrl?: string
  fileName?: string
  fileKind?: string
}

function cleanOne(raw: unknown): Attachment | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const url = typeof r.url === 'string' ? r.url.trim() : ''
  if (!url) return null
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 240) : undefined
  const size = typeof r.size === 'number' && Number.isFinite(r.size) && r.size >= 0 ? Math.round(r.size) : undefined
  const kind = inferAttachKind(url, name, typeof r.kind === 'string' ? r.kind : undefined)
  return { url, ...(name ? { name } : {}), kind, ...(size !== undefined ? { size } : {}) }
}

/**
 * 🔁 كل مرفقات السجلّ بالترتيب — القديم والجديد معاً:
 *   • `attachments` (القائمة) إن وُجدت وفيها عنصرٌ صالح،
 *   • وإلا المرفق المفرد `fileUrl/fileName/fileKind` كما كان.
 * لا تكرار بالرابط، ولا عناصر تالفة.
 */
export function normalizeAttachments(rec: AttachFields | null | undefined): Attachment[] {
  if (!rec) return []
  const out: Attachment[] = []
  const seen = new Set<string>()
  const push = (a: Attachment | null) => { if (a && !seen.has(a.url)) { seen.add(a.url); out.push(a) } }
  if (Array.isArray(rec.attachments)) for (const x of rec.attachments) push(cleanOne(x))
  if (!out.length && rec.fileUrl) {
    push(cleanOne({ url: rec.fileUrl, name: rec.fileName, kind: rec.fileKind }))
  }
  return out
}

/**
 * 📦 الحقول التي تُحفَظ — المفرد = الأول دائماً (لأيّ قارئٍ قديم)، و`attachments`
 * فقط حين يكون أكثر من واحد. قائمةٌ فارغة ⇒ `{}`.
 */
export function packAttachments(list: Attachment[]): {
  fileUrl?: string; fileName?: string; fileKind?: AttachKind; attachments?: Attachment[]
} {
  const clean = normalizeAttachments({ attachments: list }).slice(0, MAX_ATTACHMENTS)
  if (!clean.length) return {}
  const first = clean[0]
  return {
    fileUrl: first.url,
    ...(first.name ? { fileName: first.name } : {}),
    fileKind: first.kind,
    ...(clean.length > 1 ? { attachments: clean } : {}),
  }
}

/** عدد المرفقات في سجلّ (قديم أو جديد) */
export const attachmentCount = (rec: AttachFields | null | undefined) => normalizeAttachments(rec).length

/**
 * 🏷️ وصفٌ قصير للإشعار والمعاينة: «📷 3 صور» · «🎬 2 فيديو» · «📎 4 مرفقات».
 * مرفقٌ واحد ⇒ نفس الصيغة القديمة («📷 صورة» · «📄 اسم الملف»).
 */
export function attachmentsLabel(list: Attachment[]): string {
  if (!list.length) return ''
  if (list.length === 1) {
    const a = list[0]
    return a.kind === 'image' ? '📷 صورة' : a.kind === 'video' ? '🎬 فيديو'
      : a.kind === 'audio' ? '🎤 رسالة صوتية' : `📄 ${a.name || 'ملف'}`
  }
  const n = list.length
  const kinds = new Set(list.map(a => a.kind))
  if (kinds.size === 1) {
    const k = list[0].kind
    if (k === 'image') return `📷 ${n} ${n <= 10 ? 'صور' : 'صورة'}`
    if (k === 'video') return `🎬 ${n} فيديو`
    if (k === 'audio') return `🎤 ${n} مقاطع صوتية`
    return `📄 ${n} ملفات`
  }
  return `📎 ${n} مرفقات`
}

/** حجمٌ مقروء: 820 KB · 3.4 MB */
export function formatBytes(n?: number): string {
  if (!n || n < 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

// ── 🛡️ التحقّق على الخادم ───────────────────────────────────────────────────

/** بادئة روابط باكت الرفع العامّ في مشروعنا — نفس قاعدة `/api/files/html` */
export const uploadUrlPrefix = (supabaseUrl: string) =>
  supabaseUrl ? `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/uploads/` : ''

/** هل هذا الرابط من باكت رفعنا (لا موقعاً خارجياً ولا `data:` ولا `javascript:`)؟ */
export function isOurUploadUrl(url: string, supabaseUrl: string): boolean {
  const prefix = uploadUrlPrefix(supabaseUrl)
  if (!prefix || typeof url !== 'string') return false
  if (!url.startsWith(prefix)) return false
  const rest = url.slice(prefix.length)
  // `..` حرفيّاً **أو مرمَّزاً** (`%2e%2e` · `.%2E`) — محلّل الروابط يفكّه ثم يصعد به خارج الباكت
  return !!rest && !/(^|\/)(\.|%2e){2}(\/|$)|%2f|%5c|[\s<>"'\\]/i.test(rest)
}

export type AttachVerdict =
  | { ok: true; attachments?: Attachment[] }
  | { ok: false; error: 'attachments_not_array' | 'too_many_attachments' | 'attachment_bad_url' | 'attachment_bad_item' }

/**
 * يتحقّق من حقل `attachments` في عنصرٍ وارد من المتصفح:
 *   • غيابه مقبول (رسالة قديمة الشكل) — لا تغيير.
 *   • مصفوفةٌ بحدٍّ أقصى `MAX_ATTACHMENTS`، كل عنصرٍ برابطٍ من باكت رفعنا.
 * يُرجع القائمة **منظّفة** (حقولٌ معروفة فقط) لتُحفَظ بدل ما أرسله المتصفح.
 */
export function validateAttachments(raw: unknown, supabaseUrl: string, max = MAX_ATTACHMENTS): AttachVerdict {
  if (raw === undefined || raw === null) return { ok: true }
  if (!Array.isArray(raw)) return { ok: false, error: 'attachments_not_array' }
  if (raw.length > max) return { ok: false, error: 'too_many_attachments' }
  const out: Attachment[] = []
  for (const x of raw) {
    const a = cleanOne(x)
    if (!a) return { ok: false, error: 'attachment_bad_item' }
    if (!isOurUploadUrl(a.url, supabaseUrl)) return { ok: false, error: 'attachment_bad_url' }
    out.push(a)
  }
  return { ok: true, attachments: out }
}
