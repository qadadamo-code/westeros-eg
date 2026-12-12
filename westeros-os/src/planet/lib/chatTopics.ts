// i18n-keep-file: system-message `content` is a stored Arabic fallback (old clients · previews); the UI renders `system` via t()
// 🗂️ **مواضيع داخل المحادثة** (كمحادثات ChatGPT) — منطقٌ خالص بلا `'use client'` فيُختبَر مباشرة
// (`scratchpad/chat-topics-test.ts`).
//
// بطلب المالك (المرحلة ١ من ٤): كل محادثة — فردية أو جروب أو قسم — فيها قائمة «المواضيع»،
// أوّلها الثابت «💬 عام». أي عضو يُنشئ موضوعاً، وكل رسالة تحمل `topicId` اختيارياً، وفتح الموضوع
// يعرض رسائله وحدها، ولكل موضوع عدّاد غير مقروء خاصّ بكل مستخدم.
//
// ⚠️ **لا ترحيل ولا حذف أبداً.** كل حقلٍ جديد اختياري:
//   • رسالةٌ بلا `topicId` (كل ما كُتب قبل هذه الميزة) = موضوع «عام» (`GENERAL_TOPIC_ID`).
//   • «عام» افتراضيّ لا يُخزَّن، ولا يُعاد تسميته ولا يُؤرشف ولا تتغيّر حالته.
//   • المواضيع في مفتاحٍ جديد لكل محادثة `chat_topics_<المحادثة>`، وقراءات المواضيع في
//     `chatwa_topic_reads_<المحادثة>` (معرّف العنصر `<المستخدم>|<الموضوع>`). وكلاهما يُحكَم على
//     الخادم بحكم المحادثة نفسها (`lib/ownerOnly.dmConvOfKey`: الفردية لطرفيها).
//   • «الأرشفة» حذفٌ ناعم (`archivedAt`) — الرسائل باقية.
//
// 🧾 **رسائل النظام**: `WaMessage.system` — سطرٌ صغير في منتصف المحادثة (أُنشئ موضوع · أُعيدت
// تسميته · تغيّرت حالته مع «شو انعمل» عند الإغلاق · أُضيف/أُخرج عضو · نُقلت رسالة). لا تُعدّ في
// غير المقروء ولا تُرسل إشعاراً ولا تُكتب في سطر المعاينة. و`content` نسخةٌ عربية احتياطية لمن
// يقرأ الرسالة بواجهةٍ قديمة.
import type { WaMessage, WaSystemEvent } from './waChat'
import { linkFallbackText, type TopicLink } from './chatTopicLinks'

export const GENERAL_TOPIC_ID = 'general'
export const TOPIC_TITLE_MAX = 80
export const RESOLUTION_MAX = 200

export type TopicStatus = 'open' | 'waiting' | 'closed'
export const TOPIC_STATUSES: readonly TopicStatus[] = ['open', 'waiting', 'closed']

export interface ChatTopic {
  id: string
  title: string
  createdBy: string
  createdByName: string
  createdAt: string
  /** غائبة = «مفتوح» */
  status?: TopicStatus
  /** «مستني رد» من مين */
  waitingOn?: string
  waitingOnName?: string
  /** «شو انعمل» — إلزامي عند الإغلاق، ويبقى ظاهراً على الموضوع (ولو أُعيد فتحه: «آخر حلّ») */
  resolution?: string
  closedAt?: string
  closedBy?: string
  closedByName?: string
  statusAt?: string
  statusBy?: string
  /** حذفٌ ناعم — يختفي من القائمة الرئيسية ورسائله باقية */
  archivedAt?: string
  archivedBy?: string
  renamedAt?: string
  /** آخر نشاط (رسالة) — لترتيب القائمة */
  lastAt?: string
  /** 🔗 المرحلة ٢: السجلّ المربوط (عميل · موظف · مهمة …) — اختياري (`lib/chatTopicLinks`) */
  link?: TopicLink
}

/** قراءتي لموضوعٍ في محادثة — `id` = `<المستخدم>|<الموضوع>` */
export interface TopicReadMark { id: string; at: string }

export const chatTopicsKey = (convKey: string) => `chat_topics_${convKey}`
export const chatTopicReadsKey = (convKey: string) => `chatwa_topic_reads_${convKey}`
export const topicReadId = (me: string, topicId: string) => `${me}|${topicId}`

export const isGeneral = (topicId: string | undefined | null) => !topicId || topicId === GENERAL_TOPIC_ID
/** موضوع الرسالة — بلا `topicId` = «عام» */
export const topicOf = (m: Pick<WaMessage, 'topicId'>): string => (m.topicId && m.topicId.trim()) || GENERAL_TOPIC_ID
export const inTopic = (m: Pick<WaMessage, 'topicId'>, topicId: string) => topicOf(m) === (topicId || GENERAL_TOPIC_ID)
export const isSystemMsg = (m: Pick<WaMessage, 'system'>) => !!m.system

export function filterByTopic<T extends Pick<WaMessage, 'topicId'>>(msgs: T[], topicId: string): T[] {
  return msgs.filter(m => inTopic(m, topicId))
}

export const statusOf = (t: Pick<ChatTopic, 'status'> | null | undefined): TopicStatus =>
  t?.status === 'waiting' || t?.status === 'closed' ? t.status : 'open'

/** «عام» الافتراضي — لا يُخزَّن */
export function generalTopic(): ChatTopic {
  return { id: GENERAL_TOPIC_ID, title: '💬 عام', createdBy: '', createdByName: '', createdAt: '' }
}

/** سطرٌ واحد نظيف بطولٍ أقصى */
export const oneLine = (s: string, max: number) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max)

export const newTopicId = (now = Date.now()) => `tp-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`

export function createTopic(title: string, by: { id: string; name: string }, at = new Date().toISOString(), id = newTopicId(Date.parse(at) || Date.now())): ChatTopic | null {
  const t = oneLine(title, TOPIC_TITLE_MAX)
  if (!t || !by.id) return null
  return { id, title: t, createdBy: by.id, createdByName: by.name, createdAt: at, status: 'open', lastAt: at }
}

/**
 * القائمة كما تُعرض: «عام» أوّلاً ثابتاً، ثم المواضيع غير المؤرشفة بآخر نشاط (الأحدث فوق).
 * `lastAtOf` (اختياري) آخر رسالة لكل موضوع محسوبةً من الرسائل نفسها.
 */
export function orderTopics(topics: ChatTopic[], lastAtOf: (id: string) => string = () => ''): ChatTopic[] {
  const live = topics.filter(t => t && t.id && !isGeneral(t.id) && !t.archivedAt)
  const key = (t: ChatTopic) => [lastAtOf(t.id), t.lastAt || '', t.createdAt || ''].sort().pop() || ''
  live.sort((a, b) => key(b).localeCompare(key(a)) || a.id.localeCompare(b.id))
  return [generalTopic(), ...live]
}
export const archivedTopics = (topics: ChatTopic[]) =>
  topics.filter(t => t && t.id && !isGeneral(t.id) && !!t.archivedAt)
    .sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''))

/** آخر رسالة (غير نظامية) لكل موضوع */
export function lastAtByTopic(msgs: Pick<WaMessage, 'topicId' | 'createdAt' | 'system'>[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of msgs) {
    if (!m || m.system || !m.createdAt) continue
    const k = topicOf(m)
    if ((out[k] || '') < m.createdAt) out[k] = m.createdAt
  }
  return out
}

// ── 🔴 غير المقروء لكل موضوع ────────────────────────────────────────────────
/** رسالةٌ تُعدّ «غير مقروءة» لي — لا رسالتي ولا رسالة نظام ولا محذوفة، وبعد آخر قراءة */
export function countsAsUnread(m: Pick<WaMessage, 'fromId' | 'system' | 'deletedAt' | 'createdAt'>, me: string, lastRead: string): boolean {
  return !!m && !m.system && !m.deletedAt && m.fromId !== me && !!m.createdAt && m.createdAt > (lastRead || '')
}

/**
 * عدّاد كل موضوع لي. `reads` = آخر قراءةٍ لي لكل موضوع (`{ [topicId]: at }`).
 * «عام» بلا قراءة موضوعٍ يسقط لآخر قراءةٍ للمحادثة كلّها (`generalFallback` = `ChatPref.lastRead`)
 * — فما قُرئ قبل هذه الميزة لا يعود غير مقروء. والموضوع الجديد بلا قراءة: كل رسائل غيري فيه.
 */
export function unreadByTopic(
  msgs: Pick<WaMessage, 'topicId' | 'fromId' | 'system' | 'deletedAt' | 'createdAt'>[],
  me: string, reads: Record<string, string>, generalFallback = '',
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of msgs) {
    if (!m) continue
    const k = topicOf(m)
    const lr = reads[k] ?? (k === GENERAL_TOPIC_ID ? generalFallback : '')
    if (countsAsUnread(m, me, lr)) out[k] = (out[k] || 0) + 1
  }
  return out
}
/** مجموع المواضيع = غير مقروء المحادثة (بهذا النموذج) */
export const sumUnread = (by: Record<string, number>) => Object.values(by).reduce((a, b) => a + (b || 0), 0)

/** قراءاتي من قائمة `chatwa_topic_reads_<المحادثة>` ⇒ `{ [topicId]: at }` */
export function myTopicReads(marks: Record<string, TopicReadMark | undefined> | TopicReadMark[], me: string): Record<string, string> {
  const list = Array.isArray(marks) ? marks : Object.values(marks)
  const out: Record<string, string> = {}
  const pre = `${me}|`
  for (const r of list) if (r && typeof r.id === 'string' && r.id.startsWith(pre) && r.at) out[r.id.slice(pre.length)] = r.at
  return out
}

// ── 🔐 الصلاحيات ─────────────────────────────────────────────────────────────
/** الإعادة/الأرشفة: منشئ الموضوع أو الإدارة — و«عام» لا أبداً */
export const canManageTopic = (t: Pick<ChatTopic, 'id' | 'createdBy'> | null | undefined, me: string, admin: boolean) =>
  !!t && !isGeneral(t.id) && !!me && (admin || t.createdBy === me)
/** تغيير الحالة: أي عضو — ما عدا «عام» */
export const canChangeStatus = (t: Pick<ChatTopic, 'id' | 'archivedAt'> | null | undefined) => !!t && !isGeneral(t.id) && !t.archivedAt
/** نقل رسالة لموضوعٍ آخر: صاحبها أو الإدارة — لا رسائل النظام ولا المحذوفة */
export const canMoveMessage = (m: Pick<WaMessage, 'fromId' | 'system' | 'deletedAt'>, me: string, admin: boolean) =>
  !!m && !m.system && !m.deletedAt && !!me && (admin || m.fromId === me)

// ── 🔁 الحالة ───────────────────────────────────────────────────────────────
export type StatusError = 'general_fixed' | 'archived' | 'needs_resolution' | 'needs_member' | 'same'
export interface StatusChange {
  status: TopicStatus
  by: { id: string; name: string }
  waitingOn?: { id: string; name: string } | null
  resolution?: string
  at?: string
}

/**
 * تغيير الحالة — نقيّ. الإغلاق **يشترط** «شو انعمل» بسطرٍ واحد، و«مستني رد» يشترط من يُنتظَر.
 * يُرجع الموضوع الجديد أو سبب الرفض.
 */
export function setTopicStatus(t: ChatTopic, ch: StatusChange): { ok: true; topic: ChatTopic } | { ok: false; error: StatusError } {
  if (isGeneral(t.id)) return { ok: false, error: 'general_fixed' }
  if (t.archivedAt) return { ok: false, error: 'archived' }
  const at = ch.at || new Date().toISOString()
  const cur = statusOf(t)
  const next: ChatTopic = { ...t, status: ch.status, statusAt: at, statusBy: ch.by.id }
  if (ch.status === 'closed') {
    const r = oneLine(ch.resolution || '', RESOLUTION_MAX)
    if (!r) return { ok: false, error: 'needs_resolution' }
    next.resolution = r
    next.closedAt = at; next.closedBy = ch.by.id; next.closedByName = ch.by.name
    delete next.waitingOn; delete next.waitingOnName
    return { ok: true, topic: next }
  }
  if (ch.status === 'waiting') {
    if (!ch.waitingOn?.id) return { ok: false, error: 'needs_member' }
    if (cur === 'waiting' && t.waitingOn === ch.waitingOn.id) return { ok: false, error: 'same' }
    next.waitingOn = ch.waitingOn.id; next.waitingOnName = ch.waitingOn.name
    return { ok: true, topic: next }
  }
  // open
  if (cur === 'open') return { ok: false, error: 'same' }
  delete next.waitingOn; delete next.waitingOnName
  return { ok: true, topic: next }
}

/** رسالةٌ جديدة في موضوعٍ مغلق ⇒ يُعاد فتحه («شو انعمل» السابق يبقى ظاهراً كآخر حلّ). `null` = لا تغيير */
export function reopenOnMessage(t: ChatTopic | null | undefined, m: Pick<WaMessage, 'system' | 'createdAt' | 'fromId'>): ChatTopic | null {
  if (!t || isGeneral(t.id) || m.system || statusOf(t) !== 'closed') return null
  return { ...t, status: 'open', statusAt: m.createdAt, statusBy: m.fromId, lastAt: m.createdAt }
}

export function renameTopic(t: ChatTopic, title: string, at = new Date().toISOString()): ChatTopic | null {
  if (isGeneral(t.id)) return null
  const n = oneLine(title, TOPIC_TITLE_MAX)
  if (!n || n === t.title) return null
  return { ...t, title: n, renamedAt: at }
}

export function archiveTopic(t: ChatTopic, by: string, on = true, at = new Date().toISOString()): ChatTopic | null {
  if (isGeneral(t.id)) return null
  if (on) return t.archivedAt ? null : { ...t, archivedAt: at, archivedBy: by }
  if (!t.archivedAt) return null
  const n = { ...t }
  delete n.archivedAt; delete n.archivedBy
  return n
}

// ── 🧾 رسائل النظام ─────────────────────────────────────────────────────────
const STATUS_AR: Record<TopicStatus, string> = { open: 'مفتوح', waiting: 'مستني رد', closed: 'مغلق' }

/** النسخة العربية الاحتياطية (`content`) — الواجهة تعرض `system` مترجماً */
export function systemFallbackText(s: WaSystemEvent, byName: string): string {
  const who = byName || 'النظام'
  switch (s.kind) {
    case 'topic_created': return `${who} أنشأ الموضوع «${s.topicTitle || ''}»`
    case 'topic_renamed': return `${who} غيّر اسم الموضوع من «${s.from || ''}» إلى «${s.to || ''}»`
    case 'topic_archived': return `${who} أرشف الموضوع «${s.topicTitle || ''}»`
    case 'topic_unarchived': return `${who} أعاد الموضوع «${s.topicTitle || ''}» من الأرشيف`
    case 'topic_status': {
      const st = STATUS_AR[(s.status as TopicStatus) || 'open'] || ''
      if (s.status === 'closed') return `${who} أغلق الموضوع — شو انعمل: ${s.resolution || ''}`
      if (s.status === 'waiting') return `${who} غيّر الحالة إلى «${st}» من ${s.waitingOnName || ''}`
      if (s.reopened) return `أُعيد فتح الموضوع برسالةٍ جديدة من ${who}`
      return `${who} غيّر الحالة إلى «${st}»`
    }
    case 'member_added': return `${who} أضاف ${(s.names || []).join('، ')}`
    case 'member_removed': return `${who} أخرج ${(s.names || []).join('، ')}`
    case 'message_moved': return `${who} نقل رسالة من «${s.from || ''}» إلى «${s.to || ''}»`
    case 'topic_linked': case 'topic_unlinked': return linkFallbackText(s, who)
    case 'task_created': return `اتحوّلت لمهمة: ${s.taskTitle || ''}${s.assigneeName ? ` — لـ${s.assigneeName}` : ''} (${who})`
    default: return who
  }
}

export const newSystemMsgId = (now = Date.now()) => `gm-sys-${now}-${Math.random().toString(36).slice(2, 7)}`

/** رسالة نظام جاهزة للإلحاق — في موضوعها (`topicId` غائب لـ«عام») */
export function systemMessage(ev: WaSystemEvent, by: { id: string; name: string }, topicId: string = GENERAL_TOPIC_ID, at = new Date().toISOString()): WaMessage {
  return {
    id: newSystemMsgId(Date.parse(at) || Date.now()),
    fromId: by.id, fromName: by.name,
    content: systemFallbackText(ev, by.name),
    createdAt: at,
    system: ev,
    ...(isGeneral(topicId) ? {} : { topicId }),
  }
}

/** الرسالة بعد نقلها — `topicId` الجديد (يُحذف لـ«عام») و`movedFrom` يحفظ الأصل. `null` = لا تغيير */
export function moveMessage(m: WaMessage, toTopic: string, by: string, at = new Date().toISOString()): WaMessage | null {
  const from = topicOf(m)
  const to = toTopic || GENERAL_TOPIC_ID
  if (from === to || m.system) return null
  const next: WaMessage = { ...m, movedFrom: { topicId: from, at, by } }
  if (isGeneral(to)) delete next.topicId
  else next.topicId = to
  return next
}

/** الحقل الذي يُضاف لرسالةٍ جديدة في الموضوع المفتوح (لا شيء لـ«عام» — توافقاً مع القديم) */
export const topicFieldFor = (topicId: string): Partial<WaMessage> => (isGeneral(topicId) ? {} : { topicId })

/** هل تُعدّ الرسالة لسطر المعاينة/الإشعار؟ (رسائل النظام لا) */
export const notifiable = (m: Pick<WaMessage, 'system'>) => !m.system
