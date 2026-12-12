import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// i18n-keep-file: message previews feed notifications sent to others, so they stay Arabic; day labels use the assist part
// 💬 نموذج الدردشة على نمط واتساب — منطقٌ خالص (بلا `'use client'`) فيُختبَر مباشرة.
//
// بطلب المستخدم: «بدي الدردشات والمحادثات تكون زي الواتساب بالضبط بنفس
// الميزات… مع إضافات النظام». وهذا الملف هو **عقد البيانات** وحده: أنواع
// الرسالة وتفضيلات المستخدم ودوال التعديل النقيّة — والواجهة تستهلكه.
//
// ⚠️ **لا تُحذف بيانات أبداً، والتخزين متوافقٌ مع القديم.** كل حقلٍ هنا إضافيٌّ
// واختياري: رسالةٌ كُتبت قبل هذا الملف (`id·fromId·fromName·content·file*·
// createdAt·reactions`) تُقرأ كما هي بلا ترحيل. و«الحذف للجميع» **حذفٌ ناعم**:
// النصّ الأصلي يُنقل إلى `deletedOriginal` ويبقى في السجل، والواجهة تعرض
// «تم حذف هذه الرسالة» مكانه. و«الحذف لديّ» لا يمسّ الرسالة إطلاقاً — يُسجَّل
// معرّفها في تفضيلات صاحبه الخاصّة فتُخفى عنه وحده.

import { aT, uiLocale } from '@planet/lib/assistI18n'
import { normalizeAttachments, attachmentsLabel, type Attachment } from './attachments'

import { orderChats } from '@planet/lib/chatOrder'
import { fmtTime } from '@planet/lib/intlLocale'
export type WaFileKind = 'image' | 'video' | 'audio' | 'file'

/** اقتباس الرسالة المردود عليها — نسخةٌ مصغّرة لا مرجعٌ حيّ، فتبقى ولو حُذف الأصل */
export interface WaReplyRef {
  id: string
  fromId: string
  fromName: string
  preview: string
  fileKind?: WaFileKind
  fileUrl?: string
}

export interface WaPollOption { id: string; text: string; votes: string[] }
export interface WaPoll { question: string; options: WaPollOption[]; multi?: boolean }

export interface WaMessage {
  id: string
  fromId: string
  fromName: string
  content: string
  fileUrl?: string
  fileName?: string
  fileKind?: WaFileKind
  /** 🎬 غلاف الفيديو (لقطة JPEG) · 🖼️ نسخة عرضٍ خفيفة للصورة الكبيرة — `lib/mediaPreview` (الأصل في `fileUrl`) */
  posterUrl?: string
  thumbUrl?: string
  /** 📎 مرفقاتٌ متعدّدة (أكثر من واحد) — المفرد أعلاه = الأول دائماً، انظر `lib/attachments` */
  attachments?: Attachment[]
  /** مدّة الرسالة الصوتية بالثواني — تُسجَّل عند التسجيل (ملفّات webm من كروم بلا مدّة) */
  durationSec?: number
  createdAt: string
  /** `{ إيموجي: [أسماء] }` — بالأسماء كما كانت منذ أول يوم */
  reactions?: Record<string, string[]>
  // ── حقولٌ إضافية (كلها اختيارية) ──
  replyTo?: WaReplyRef
  editedAt?: string
  /** النسخ السابقة قبل كل تعديل — التعديل لا يمحو ما كُتب */
  editHistory?: { content: string; at: string }[]
  deletedAt?: string
  deletedBy?: string
  deletedByName?: string
  /** الأصل المحذوف «للجميع» — مخفيٌّ عن الواجهة، باقٍ في السجل */
  deletedOriginal?: { content: string; fileUrl?: string; fileName?: string; fileKind?: WaFileKind; attachments?: Attachment[]; poll?: WaPoll; contact?: WaMessage['contact'] }
  starredBy?: string[]
  pinned?: boolean
  pinnedBy?: string
  pinnedAt?: string
  forwarded?: boolean
  forwardedFrom?: string
  poll?: WaPoll
  contact?: { id: string; name: string }
  // ── 🗂️ المواضيع (`lib/chatTopics`) — اختيارية: بلا `topicId` = «💬 عام» ──
  topicId?: string
  /** نُقلت من موضوعٍ آخر */
  movedFrom?: { topicId: string; at: string; by: string }
  /** 🧾 رسالة نظام (أُنشئ موضوع · تغيّرت حالته · أُضيف عضو…) — سطرٌ صغير في المنتصف، بلا إشعار ولا عدّ */
  system?: WaSystemEvent
}

export type WaSystemKind =
  | 'topic_created' | 'topic_renamed' | 'topic_status' | 'topic_archived' | 'topic_unarchived'
  | 'member_added' | 'member_removed' | 'message_moved'
  // 🔗 المرحلة ٢: ربط الموضوع بسجلّ (`lib/chatTopicLinks`)
  | 'topic_linked' | 'topic_unlinked'
  // ✅ المرحلة ٤: رسالة ← مهمّة (`lib/chatTopicWork`)
  | 'task_created'

export interface WaSystemEvent {
  kind: WaSystemKind
  topicId?: string
  topicTitle?: string
  /** إعادة التسمية/النقل: من → إلى (عناوين) */
  from?: string
  to?: string
  /** النقل: معرّفا الموضوعين (لعرض «عام» باللغة المختارة) */
  fromTopic?: string
  toTopic?: string
  status?: 'open' | 'waiting' | 'closed'
  resolution?: string
  waitingOnName?: string
  /** أُعيد فتحه تلقائياً برسالةٍ جديدة */
  reopened?: boolean
  /** الأعضاء المضافون/المُخرَجون */
  names?: string[]
  msgId?: string
  /** 🔗 الربط: نوع السجلّ واسمه (والسابق عند التغيير) — `lib/chatTopicLinks` */
  linkType?: string
  linkName?: string
  prevLinkType?: string
  prevLinkName?: string
  /** ✅ «اتحوّلت لمهمة»: عنوان المهمّة ومعرّفها ولمن أُسندت */
  taskTitle?: string
  taskId?: string
  assigneeName?: string
}

/** المحادثة كما تعرفها الواجهة — نفس أنواع صفحة الدردشات */
export interface WaConv {
  /** مفتاح التخزين المشترك (`chat_<a>-<b>` · `grp_*`) */
  key: string
  title: string
  type: 'client' | 'dept' | 'custom' | 'all' | 'dm'
  icon?: string
  /** المحادثة الفردية: معرّف الزميل */
  dmWith?: string
}

// ── ⚙️ تفضيلات المستخدم لكل محادثة (مساحته الخاصّة `priv_<id>_chat_prefs`) ──
export interface ChatPref {
  /** مفتاح المحادثة */
  id: string
  pinnedAt?: string
  muted?: boolean
  archived?: boolean
  fav?: boolean
  /** «تعليم كغير مقروءة» يدوياً */
  unread?: boolean
  /** آخر قراءة لهذا المستخدم */
  lastRead?: string
  /** «مسح الدردشة» لديّ — ما قبله لا يُعرض لي، ولا يُحذف من السجل */
  clearedAt?: string
  /** رسائل «حذفتُها لديّ» */
  hidden?: string[]
}

/** نسخةٌ من رسالةٍ ميّزتُها بنجمة — في مساحتي الخاصّة فتظهر في «المميّزة» بلا مسح كل المحادثات */
export interface StarredRef {
  /** `<المحادثة>|<الرسالة>` */
  id: string
  conv: string
  msgId: string
  at: string
  fromName: string
  preview: string
  createdAt: string
}

/** فهرس آخر رسالة لكل محادثة — لسطر المعاينة في القائمة بلا تحميل كل المحادثات */
export interface ChatIndexEntry {
  /** مفتاح المحادثة */
  id: string
  at: string
  msgId?: string
  fromId: string
  fromName: string
  preview: string
  /** من قرأ آخر رسالة — لعلامتي ✓✓ في القائمة */
  readBy?: string[]
}

/** آخر قراءة لكل عضو في محادثةٍ واحدة (`chatwa_reads_<المحادثة>`) — لعلامة ✓✓ الزرقاء */
export interface ChatReadMark { id: string; at: string }

// 🔴 **ليس `wa_`.** البادئة `wa_` محجوزةٌ لتكامل واتساب ومحجوبةٌ عن `/api/store`
// كلّه (`isWhatsappKey` في `storeAccess`) — فكانت كل كتابةٍ هنا تُرفض 403 بصمت:
// لا قراءةٌ تُسجَّل (✓ واحدة دائماً و«لم يقرأها أحد») ولا فهرسٌ للقائمة.
export const CHAT_INDEX_KEY = 'chatwa_index'
export const chatReadsKey = (convKey: string) => `chatwa_reads_${convKey}`
export const CHAT_PREFS_SUFFIX = 'chat_prefs'
export const CHAT_STARRED_SUFFIX = 'chat_starred'
/** واتساب يسمح بتثبيت ثلاث محادثات */
export const MAX_PINNED_CHATS = 3
/** تعديل الرسالة متاحٌ ربع ساعة كواتساب */
export const EDIT_WINDOW_MS = 15 * 60_000
/** الحذف للجميع متاحٌ يومين لصاحب الرسالة (والإدارة دائماً) */
export const DELETE_ALL_WINDOW_MS = 2 * 24 * 3600_000
/** رسالةٌ أطول من هذا تُطوى خلف «قراءة المزيد» */
export const READ_MORE_CHARS = 700
/** رسائل نفس المرسل خلال هذه المدة كتلةٌ واحدة */
export const GROUP_WINDOW_MS = 5 * 60_000

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

// ── 🕒 التواريخ ──────────────────────────────────────────────────────────────
export const ymdOf = (iso: string) => {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** فاصل التاريخ: اليوم · أمس · اسم اليوم (خلال أسبوع) · التاريخ كاملاً */
export function dayLabel(iso: string, now = Date.now()): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const k = ymdOf(iso)
  if (k === ymdOf(new Date(now).toISOString())) return aT('assistCommon.today')
  if (k === ymdOf(new Date(now - 86400000).toISOString())) return aT('assistCommon.yesterday')
  const tag = uiLocale() === 'en' ? 'en-GB' : 'ar-EG' /* i18n-keep */
  if (now - d.getTime() < 6 * 86400000) return d.toLocaleDateString(tag, { weekday: 'long' })
  return d.toLocaleDateString(tag, { day: 'numeric', month: 'long', year: 'numeric' })
}

export const clockOf = (iso: string) => {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : fmtTime(d, { hour: 'numeric', minute: '2-digit' })
}

/** وقت سطر القائمة: الساعة اليوم · أمس · اسم اليوم · التاريخ القصير */
export function listTimeLabel(iso: string, now = Date.now()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const k = ymdOf(iso)
  if (k === ymdOf(new Date(now).toISOString())) return clockOf(iso)
  if (k === ymdOf(new Date(now - 86400000).toISOString())) return aT('assistCommon.yesterday')
  const tag = uiLocale() === 'en' ? 'en-GB' : 'ar-EG' /* i18n-keep */
  if (now - d.getTime() < 6 * 86400000) return d.toLocaleDateString(tag, { weekday: 'long' })
  return d.toLocaleDateString(tag, { day: 'numeric', month: 'numeric', year: '2-digit' })
}

// ── 👁️ العرض ────────────────────────────────────────────────────────────────
export const isDeleted = (m: Pick<WaMessage, 'deletedAt'>) => !!m.deletedAt

/** سطر المعاينة للرسالة — في القائمة والاقتباس والإشعار */
export function previewOf(m: Partial<WaMessage>): string {
  if (m.deletedAt) return '🚫 تم حذف هذه الرسالة'
  if (m.poll) return `📊 ${m.poll.question}`
  if (m.contact) return `👤 ${m.contact.name}`
  const t = String(m.content || '').replace(/\s+/g, ' ').trim()
  const kind = m.fileKind
  const many = normalizeAttachments(m)
  const label = many.length > 1 ? attachmentsLabel(many)
    : kind === 'image' ? '📷 صورة' : kind === 'video' ? '🎬 فيديو'
    : kind === 'audio' ? '🎤 رسالة صوتية' : m.fileUrl ? `📄 ${m.fileName || 'ملف'}` : ''
  if (t && label) return `${label.split(' ')[0]} ${t}`
  return (t || label).slice(0, 120)
}

/** هل تُعرض هذه الرسالة لي؟ (حذفتُها لديّ · مسحتُ الدردشة بعدها) */
export function visibleFor(m: WaMessage, pref?: ChatPref): boolean {
  if (!pref) return true
  if (pref.hidden?.includes(m.id)) return false
  if (pref.clearedAt && m.createdAt <= pref.clearedAt) return false
  return true
}

// ── ✏️ تعديلاتٌ نقيّة على الرسالة (كلها تُرجع نسخةً جديدة) ─────────────────
export function softDelete(m: WaMessage, byId: string, byName: string, at = new Date().toISOString()): WaMessage {
  if (m.deletedAt) return m
  const { content, fileUrl, fileName, fileKind, attachments, poll, contact } = m
  const next: WaMessage = {
    ...m,
    content: '',
    deletedAt: at, deletedBy: byId, deletedByName: byName,
    deletedOriginal: { content, fileUrl, fileName, fileKind, ...(attachments ? { attachments } : {}), poll, contact },
  }
  delete next.fileUrl; delete next.fileName; delete next.fileKind; delete next.attachments
  delete next.poll; delete next.contact
  // رسالةٌ محذوفة لا تبقى مثبَّتة
  delete next.pinned
  return next
}

export function editMessage(m: WaMessage, content: string, at = new Date().toISOString()): WaMessage {
  const c = content.trim()
  if (!c || c === m.content || m.deletedAt) return m
  return {
    ...m, content: c, editedAt: at,
    editHistory: [...(m.editHistory || []), { content: m.content, at: m.editedAt || m.createdAt }],
  }
}

export const canEdit = (m: WaMessage, me: string, now = Date.now()) =>
  m.fromId === me && !m.deletedAt && !m.poll && !m.contact && !m.system && !!m.content
  && now - Date.parse(m.createdAt) < EDIT_WINDOW_MS

/**
 * 🔤 «حوّل اللغة» على رسالتي — **بلا مهلة التعديل** (بلاغ ٧/١٢: الرسالة قديمة فكان البند «نسخ» بدل التحويل). تصحيح لوحة
 * المفاتيح لا يغيّر المعنى، والنسخة السابقة تُحفظ في `editHistory` كأي تعديل (والمراقب يراها).
 */
export const canKbConvert = (m: WaMessage, me: string) =>
  m.fromId === me && !m.deletedAt && !m.poll && !m.contact && !m.system && !!m.content

export const canDeleteForAll = (m: WaMessage, me: string, management: boolean, now = Date.now()) =>
  !m.deletedAt && (management || (m.fromId === me && now - Date.parse(m.createdAt) < DELETE_ALL_WINDOW_MS))

export function toggleStar(m: WaMessage, me: string): WaMessage {
  const has = (m.starredBy || []).includes(me)
  return { ...m, starredBy: has ? (m.starredBy || []).filter(x => x !== me) : [...(m.starredBy || []), me] }
}

export function togglePin(m: WaMessage, me: string, at = new Date().toISOString()): WaMessage {
  if (m.pinned) {
    const next = { ...m, pinned: false }
    return next
  }
  return { ...m, pinned: true, pinnedBy: me, pinnedAt: at }
}

/** تفاعل واتساب: تفاعلٌ واحد لكل شخص — اختيارُ آخر ينقله، ونفسُه يُلغيه */
export function toggleReaction(m: WaMessage, emoji: string, name: string): WaMessage {
  const rx: Record<string, string[]> = {}
  let had = false
  for (const [e, names] of Object.entries(m.reactions || {})) {
    const rest = (names || []).filter(n => n !== name)
    if (e === emoji && rest.length !== (names || []).length) had = true
    if (rest.length) rx[e] = rest
  }
  if (!had) rx[emoji] = [...(rx[emoji] || []), name]
  return { ...m, reactions: rx }
}

export function votePoll(m: WaMessage, optionId: string, me: string): WaMessage {
  if (!m.poll) return m
  const options = m.poll.options.map(o => {
    const mine = o.votes.includes(me)
    if (o.id === optionId) return { ...o, votes: mine ? o.votes.filter(v => v !== me) : [...o.votes, me] }
    // اختيارٌ واحد ما لم يُسمح بالمتعدّد
    return m.poll!.multi ? o : { ...o, votes: o.votes.filter(v => v !== me) }
  })
  return { ...m, poll: { ...m.poll, options } }
}

export function replyRefOf(m: WaMessage): WaReplyRef {
  return {
    id: m.id, fromId: m.fromId, fromName: m.fromName, preview: previewOf(m).slice(0, 160),
    ...(m.fileKind ? { fileKind: m.fileKind } : {}),
    ...(m.fileKind === 'image' && m.fileUrl ? { fileUrl: m.fileUrl } : {}),
  }
}

/** نسخة الرسالة المُعاد توجيهها — بلا تفاعلات ولا نجوم ولا تثبيت ولا اقتباس */
export function forwardCopy(m: WaMessage, me: { id: string; name: string }, at = new Date().toISOString()): WaMessage {
  return {
    id: `gm-${Date.parse(at) || Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fromId: me.id, fromName: me.name,
    content: m.content,
    ...(m.fileUrl ? { fileUrl: m.fileUrl, fileName: m.fileName, fileKind: m.fileKind } : {}),
    ...(Array.isArray(m.attachments) && m.attachments.length > 1 ? { attachments: m.attachments } : {}),
    ...(m.contact ? { contact: m.contact } : {}),
    createdAt: at,
    forwarded: true,
    forwardedFrom: m.forwardedFrom || m.fromName,
  }
}

// ── ✓✓ إيصالات القراءة ─────────────────────────────────────────────────────
export type Receipt = 'pending' | 'failed' | 'sent' | 'delivered' | 'read'

/**
 * حالة رسالتي: ✓ لم يقرأها أحد · ✓✓ رمادية قرأها بعضهم · ✓✓ زرقاء قرأها الجميع.
 * «القراءة» = آخر قراءةٍ للعضو في هذه المحادثة لاحقةٌ لإرسال الرسالة.
 * قنواتٌ بلا عضوية مسجَّلة (العملاء) لا تصير زرقاء أبداً — لا «جميع» يُقاس.
 */
export function receiptOf(m: WaMessage, participants: string[], reads: Record<string, string>, me: string): Receipt {
  const others = participants.filter(p => p && p !== me)
  const readers = Object.entries(reads).filter(([u, at]) => u !== me && at >= m.createdAt).map(([u]) => u)
  if (others.length && others.every(u => readers.includes(u))) return 'read'
  if (readers.length) return 'delivered'
  return 'sent'
}

// ── 🔗 الروابط ──────────────────────────────────────────────────────────────
export function firstLink(text: string): string {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/i)
  return m ? m[0].replace(/[).,!؟?،]+$/, '') : ''
}
export function youtubeIdOf(url: string): string {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i)
  return m ? m[1] : ''
}
export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

// ── 🗂️ ترتيب القائمة ────────────────────────────────────────────────────────
/**
 * المثبَّت أولاً، وكلٌّ (المثبَّت وغيره) بآخر نشاطٍ — الأحدث فوق — ثم تعادلٌ حتميّ.
 * القاعدة في `lib/chatOrder` (`orderChats`).
 */
export function sortChats<T extends { key: string; title: string }>(
  list: T[], lastAt: (k: string) => string, pinnedAt: (k: string) => string,
): T[] {
  return orderChats(list, lastAt, pinnedAt)
}

/** موجاتٌ ثابتة للرسالة الصوتية حين يتعذّر فكّ الصوت — مشتقّةٌ من الرابط فلا تتبدّل */
export function pseudoWave(seed: string, bars = 36): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0
  const out: number[] = []
  for (let i = 0; i < bars; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
    out.push(0.25 + ((h % 1000) / 1000) * 0.75)
  }
  return out
}

// 🎨 لون اسم المرسل في الجروب — ثابتٌ لكل شخص كواتساب
const NAME_COLORS = ['#e542a3', '#1f7aec', '#e07b39', '#0f9b8e', '#8e5cf7', '#c0392b', '#2e8b57', '#b8860b']
export const nameColorOf = (id: string) => {
  let h = 0
  for (let i = 0; i < (id || '').length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return NAME_COLORS[h % NAME_COLORS.length]
}

export const newMsgId = () => `gm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
