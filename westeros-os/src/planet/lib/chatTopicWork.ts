// i18n-keep-file: stored fallbacks (task description back-link line · client-file note) stay Arabic like every stored system text; the UI renders via t()
// 🧰 **الموضوع يصير شغلاً** (المرحلة ٤ من ٤ — بموافقة المالك) — منطقٌ خالص بلا `'use client'` ولا خادم،
// فيُختبَر مباشرة (`scratchpad/chat-phase4-test.ts`).
//
// ثلاث قطع، كلها **إضافية** بلا ترحيل ولا حذف:
//  ① ✅ **رسالة ← مهمّة**: «حوّلها لمهمة» في قائمة الرسالة تفتح نافذةً مُعبّأة (العنوان من نصّ الرسالة،
//     المسؤول = صاحب الرسالة، اليوم، والعميل/السجلّ من ربط الموضوع). لا إنشاء صامت: المستخدم يضغط «أنشئ».
//     الخادم (`/api/chat/topic-task`) يقرأ الرسالة والموضوع **المخزَّنين** — لا يصدّق ربطاً من المتصفّح —
//     ويحكم الإسناد للغير بنفس صلاحية صفحة المهام (`voiceServer.canAssignTasks`)، ويكتب في `day_tasks`
//     عبر مسار الإضافة القائم بحرّاسه. المهمّة تحمل `sourceChat` (رابطٌ عميق للرسالة) ورسالة نظام في الموضوع.
//  ② 📎 **ملفات موضوعٍ مربوطٍ بعميل ⇒ في ملفّات العميل بالمرجع** (لا نسخ بايتات): مفتاحٌ مستقلّ
//     `client_chatfiles_<معرّف الكارد>` يكتبه الخادم وحده بعد التحقّق من عضوية الرافع وأن الموضوع المخزَّن
//     مربوطٌ فعلاً بهذا العميل. **لا** في `client_files_<id>`: تلك يقرؤها العميل من بوابته كما هي، فكانت
//     ستُسرّب مرفقات محادثات الفريق الداخلية إليه. التكرار يُمنع بالرابط، وحذف الرسالة (الناعم) لا يحذف
//     المرجع — يوسمه «حُذفت في المحادثة».
//  ③ ⏳ **«مستني رد» ⇒ «بانتظاري»**: فهرس خادمٍ `chat_topic_waits` (عنصرٌ لكل موضوعٍ ينتظر أحداً) يُبنى
//     من الموضوع المخزَّن، و`/api/store` يرفضه. يُقرأ **لكل مشاهدٍ ما ينتظره هو وحده** — فعنوان موضوعٍ
//     في محادثةٍ فردية لا يصل غير طرفها المنتظَر.
import type { WaMessage } from './waChat'
import type { TopicLink, ConvViewer, ChatGroupLike } from './chatTopicLinks'
import { canSeeConv } from './chatTopicLinks'
import { dmBodyOf, isDmParticipant } from './ownerOnly'

const oneLine = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const isGeneralId = (id: string | undefined | null) => !id || id === 'general'
const YMD = /^\d{4}-\d{2}-\d{2}$/

// ── 🧭 الرابط العميق إلى رسالة ───────────────────────────────────────────────
/** `/chats?chat=<المحادثة>&topic=<الموضوع>&m=<الرسالة>` — «عام» بلا `topic` */
export function chatMessageHref(convKey: string, topicId: string, msgId: string): string {
  const p = new URLSearchParams({ chat: convKey })
  if (!isGeneralId(topicId)) p.set('topic', topicId)
  if (msgId) p.set('m', msgId)
  return `/chats?${p.toString()}`
}

/** نصّ الرسالة الصافي (بلا رموز المنشن الخام) — للعنوان والوصف */
export function messagePlainText(m: Pick<WaMessage, 'content' | 'fileName' | 'attachments' | 'poll' | 'contact'>): string {
  const raw = String(m?.content || '')
    // `@[الاسم](id)` (MentionInput) ⇒ `@الاسم`
    .replace(/@\[([^\]]{1,80})\]\([^)]{1,80}\)/g, '@$1')
  const t = raw.replace(/\s+/g, ' ').trim()
  if (t) return t
  if (m?.poll?.question) return oneLine(m.poll.question, 300)
  if (m?.fileName) return oneLine(m.fileName, 200)
  const a = Array.isArray(m?.attachments) ? m.attachments.find(x => x && x.name) : null
  if (a?.name) return oneLine(a.name, 200)
  if (m?.contact?.name) return oneLine(m.contact.name, 120)
  return ''
}

// ── ✅ ① رسالة ← مهمّة ──────────────────────────────────────────────────────
export const TASK_TITLE_MAX = 160
export const TASK_DESC_MAX = 4000

/** مرجع المهمّة إلى رسالتها — يُخزَّن على المهمّة (`DayTask.sourceChat`) */
export interface ChatTaskRef {
  convKey: string
  topicId: string
  msgId: string
  href: string
  /** السجلّ المربوط بالموضوع وقت التحويل (غير العميل — العميل في `client` نفسه) */
  record?: { type: string; id: string; name: string }
}

export interface TaskPrefill {
  title: string
  desc: string
  /** المسؤول المقترح — صاحب الرسالة إن كان زميلاً معروفاً ويحقّ لي الإسناد له، وإلا أنا */
  assigneeId: string
  date: string
  /** العميل من ربط الموضوع (معرّف الكارد واسمه) */
  client?: { id: string; name: string }
  /** سجلٌّ آخر مربوط (موظف · مهمة · فاتورة …) */
  record?: { type: string; id: string; name: string }
}

/**
 * 📝 تعبئة النافذة — نقيّة. `canAssign` = يحقّ لي الإسناد للغير (الخادم يعيد الحكم)، و`teamIds` الزملاء
 * المعروفون (لا يُقترح معرّفٌ ليس في القائمة).
 */
export function taskPrefillFromMessage(
  m: Pick<WaMessage, 'id' | 'fromId' | 'fromName' | 'content' | 'fileName' | 'attachments' | 'poll' | 'contact' | 'system'>,
  opts: { me: string; canAssign: boolean; teamIds: string[]; today: string; link?: TopicLink | null; topicTitle?: string },
): TaskPrefill {
  const text = messagePlainText(m)
  const title = oneLine(text, 110) || oneLine(opts.topicTitle, 110)
  const author = String(m?.fromId || '')
  const assigneeId = author && author !== opts.me && opts.canAssign && opts.teamIds.includes(author) ? author : opts.me
  const out: TaskPrefill = { title, desc: text.slice(0, TASK_DESC_MAX), assigneeId, date: YMD.test(opts.today) ? opts.today : '' }
  const l = opts.link
  if (l && l.id && l.name) {
    if (l.type === 'client') out.client = { id: l.id, name: l.name }
    else out.record = { type: l.type, id: l.id, name: l.name }
  }
  return out
}

/** سطر الرجوع في وصف المهمّة — نصٌّ مخزَّن (كل قارئٍ للوصف يراه بلا واجهةٍ خاصّة) */
export function taskBackLinkLine(href: string, fromName: string, topicTitle: string): string {
  const where = topicTitle ? ` · «${oneLine(topicTitle, 80)}»` : ''
  return `— من رسالة ${oneLine(fromName, 60) || ''} في الدردشة${where}\n${href}`
}

export interface ChatTaskInput {
  title: string
  desc?: string
  date?: string
  today: string
  assignee: { id: string; name: string }
  createdBy: string
  clientName?: string
  ref: ChatTaskRef
  fromName: string
  topicTitle: string
  now?: string
  id?: string
}

/**
 * 🧱 المهمّة نفسها — **بنفس شكل `newTask`** حرفياً (`lib/dayTasks`، ونفس ما يكتبه `/api/voice/execute`)
 * زائد `assigneeIds` و`sourceChat`. لا مهامّ في الماضي: يومٌ قبل اليوم = اليوم. `null` = عنوانٌ فارغ.
 */
export function buildChatTask(i: ChatTaskInput): Record<string, unknown> | null {
  const title = oneLine(i.title, TASK_TITLE_MAX)
  if (!title || !i.assignee?.name) return null
  const now = i.now || new Date().toISOString()
  const date = i.date && YMD.test(i.date) && i.date >= i.today ? i.date : i.today
  const body = String(i.desc || '').trim().slice(0, TASK_DESC_MAX)
  const desc = [body, taskBackLinkLine(i.ref.href, i.fromName, i.topicTitle)].filter(Boolean).join('\n\n')
  return {
    id: i.id || `dt-${Date.parse(now) || Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date,
    title,
    desc,
    assignees: [i.assignee.name],
    ...(i.assignee.id ? { assigneeIds: [i.assignee.id] } : {}),
    client: i.clientName || '',
    priority: 'normal',
    status: 'todo',
    value: 3,
    deadline: '',
    deadlineRequired: false,
    checklist: [],
    attachments: [],
    comments: [],
    notes: [],
    createdBy: i.createdBy,
    createdAt: now,
    sourceChat: i.ref,
  }
}

// ── 📎 ② ملفات الموضوع ⇒ ملفّات العميل (بالمرجع) ─────────────────────────────
export const CLIENT_CHATFILES_PREFIX = 'client_chatfiles_'
export const clientChatFilesKey = (clientId: string) => `${CLIENT_CHATFILES_PREFIX}${clientId}`
export const isClientChatFilesKey = (k: string) => String(k || '').startsWith(CLIENT_CHATFILES_PREFIX)
/** معرّف كارد عميلٍ آمن كجزءٍ من مفتاح */
export const isSafeClientId = (id: string) => /^[\w-]{1,120}$/.test(String(id || ''))

export interface ClientChatFile {
  /** `ccf-<الرسالة>-<رقم>` */
  id: string
  url: string
  name: string
  kind: 'image' | 'video' | 'audio' | 'file'
  addedBy: string
  addedById: string
  createdAt: string
  convKey: string
  topicId: string
  msgId: string
  /** «من محادثة: <الموضوع>» — والمحادثة الفردية بلا عنوان (`chatFileNote`) */
  note: string
  href: string
  /** حُذفت الرسالة في المحادثة (حذفاً ناعماً) — المرجع باقٍ موسوماً */
  chatDeletedAt?: string
}

type FileMsg = Pick<WaMessage, 'id' | 'fileUrl' | 'fileName' | 'fileKind' | 'attachments'>

/** ملفات الرسالة (المفرد والمتعدّد) بلا تكرار — `data:` والروابط غير الآمنة تُسقط */
export function chatFilesOf(m: FileMsg): { url: string; name: string; kind: ClientChatFile['kind'] }[] {
  const out: { url: string; name: string; kind: ClientChatFile['kind'] }[] = []
  const seen = new Set<string>()
  const kindOf = (k: unknown): ClientChatFile['kind'] => (k === 'image' || k === 'video' || k === 'audio' ? k : 'file')
  const push = (url: unknown, name: unknown, kind: unknown) => {
    const u = String(url || '').trim()
    if (!/^https:\/\/[^\s]{4,2000}$/.test(u) || seen.has(u)) return
    seen.add(u)
    out.push({ url: u, name: oneLine(name, 200) || u.split('/').pop()?.split('?')[0]?.slice(0, 120) || 'file', kind: kindOf(kind) })
  }
  if (m?.fileUrl) push(m.fileUrl, m.fileName, m.fileKind)
  for (const a of Array.isArray(m?.attachments) ? m.attachments : []) {
    if (a && typeof a === 'object') push((a as any).url, (a as any).name, (a as any).kind)
  }
  return out
}

/** الملاحظة — الفردية لا يُكتب عنوان موضوعها (ملفّات العميل يراها كل الفريق) */
export function chatFileNote(topicTitle: string, convKey: string): string {
  if (dmBodyOf(convKey)) return 'من محادثة خاصة'
  const t = oneLine(topicTitle, 80)
  return t ? `من محادثة: ${t}` : 'من محادثة'
}

/** عناصر المرجع لرسالةٍ — نقيّة */
export function clientChatFileEntries(
  m: FileMsg & Pick<WaMessage, 'fromId' | 'fromName' | 'createdAt'>,
  ctx: { convKey: string; topicId: string; topicTitle: string },
): ClientChatFile[] {
  const href = chatMessageHref(ctx.convKey, ctx.topicId, m.id)
  const note = chatFileNote(ctx.topicTitle, ctx.convKey)
  return chatFilesOf(m).map((f, i) => ({
    id: `ccf-${m.id}-${i}`, url: f.url, name: f.name, kind: f.kind,
    addedBy: oneLine(m.fromName, 80), addedById: String(m.fromId || ''), createdAt: m.createdAt || new Date().toISOString(),
    convKey: ctx.convKey, topicId: ctx.topicId || 'general', msgId: m.id, note, href,
  }))
}

/** يضيف ما ليس في القائمة **بالرابط** — `null` = لا جديد */
export function mergeClientChatFiles(list: ClientChatFile[], add: ClientChatFile[]): ClientChatFile[] | null {
  const cur = (Array.isArray(list) ? list : []).filter(x => x && typeof x.url === 'string')
  const have = new Set(cur.map(x => x.url))
  const fresh: ClientChatFile[] = []
  for (const f of add) if (f && f.url && !have.has(f.url)) { have.add(f.url); fresh.push(f) }
  return fresh.length ? [...cur, ...fresh] : null
}

/** حذفٌ ناعم للرسالة ⇒ يُوسم مرجعها (لا يُحذف). `null` = لا تغيير */
export function markClientChatFilesDeleted(list: ClientChatFile[], convKey: string, msgId: string, at: string): ClientChatFile[] | null {
  let changed = false
  const next = (Array.isArray(list) ? list : []).map(x => {
    if (!x || x.convKey !== convKey || x.msgId !== msgId || x.chatDeletedAt) return x
    changed = true
    return { ...x, chatDeletedAt: at }
  })
  return changed ? next : null
}

/** 🛡️ هل يُضاف مرجع ملفات هذه الرسالة؟ — الرافع نفسه، رسالةٌ حيّة بملف، وموضوعٌ مربوطٌ بعميل */
export function chatFileRefVerdict(
  m: (FileMsg & Pick<WaMessage, 'fromId' | 'system' | 'deletedAt' | 'topicId'>) | null | undefined,
  topic: { id: string; link?: TopicLink; archivedAt?: string } | null | undefined,
  uploaderId: string,
): { ok: true; clientId: string } | { ok: false; error: 'message_not_found' | 'not_uploader' | 'no_files' | 'not_client_topic' } {
  if (!m || m.system) return { ok: false, error: 'message_not_found' }
  if (m.deletedAt) return { ok: false, error: 'message_not_found' }
  if (!uploaderId || m.fromId !== uploaderId) return { ok: false, error: 'not_uploader' }
  if (!chatFilesOf(m).length) return { ok: false, error: 'no_files' }
  const l = topic?.link
  if (!topic || isGeneralId(topic.id) || !l || l.type !== 'client' || !isSafeClientId(l.id)) return { ok: false, error: 'not_client_topic' }
  if ((m.topicId || 'general') !== topic.id) return { ok: false, error: 'not_client_topic' }
  return { ok: true, clientId: l.id }
}

// ── ⏳ ③ «مستني رد» ⇒ «بانتظاري» ─────────────────────────────────────────────
export const CHAT_TOPIC_WAITS_KEY = 'chat_topic_waits'

/** عنصر الفهرس — `id` = `<المحادثة>|<الموضوع>` */
export interface TopicWaitEntry {
  id: string
  convKey: string
  topicId: string
  title: string
  waitingOn: string
  waitingOnName?: string
  by?: string
  since: string
  link?: { type: string; id: string; name: string }
}

export interface WaitableTopic {
  id: string; title: string; status?: string; waitingOn?: string; waitingOnName?: string
  statusAt?: string; statusBy?: string; createdAt?: string; archivedAt?: string; link?: TopicLink
}

/** عنصر الموضوع في الفهرس — `null` = لا ينتظر أحداً (مفتوح · مغلق · مؤرشف · «عام») */
export function waitEntryOf(convKey: string, t: WaitableTopic | null | undefined): TopicWaitEntry | null {
  if (!t || !t.id || isGeneralId(t.id) || !convKey || t.archivedAt) return null
  if (t.status !== 'waiting' || !t.waitingOn) return null
  return {
    id: `${convKey}|${t.id}`, convKey, topicId: t.id, title: oneLine(t.title, 120),
    waitingOn: String(t.waitingOn), ...(t.waitingOnName ? { waitingOnName: oneLine(t.waitingOnName, 80) } : {}),
    ...(t.statusBy ? { by: String(t.statusBy) } : {}),
    since: String(t.statusAt || t.createdAt || ''),
    ...(t.link?.type && t.link.id ? { link: { type: t.link.type, id: t.link.id, name: oneLine(t.link.name, 120) } } : {}),
  }
}

/** يطبّق عنصر موضوعٍ على الفهرس. `null` = لا تغيير */
export function applyWaitEntry(list: TopicWaitEntry[], convKey: string, topicId: string, entry: TopicWaitEntry | null): TopicWaitEntry[] | null {
  const id = `${convKey}|${topicId}`
  const cur = (Array.isArray(list) ? list : []).filter(e => e && typeof e.id === 'string')
  const i = cur.findIndex(e => e.id === id)
  if (!entry) return i < 0 ? null : cur.filter((_, j) => j !== i)
  if (i >= 0 && JSON.stringify(cur[i]) === JSON.stringify(entry)) return null
  if (i >= 0) { const n = cur.slice(); n[i] = entry; return n }
  return [...cur, entry]
}

/**
 * 🛡️ ما ينتظرني **أنا** — والمحادثة ما زلت عضواً فيها (الفردية: طرفها؛ الجروب: عضوه …). لا ثغرة
 * للمالك ولا للمراقب هنا: المنتظَر هو صاحب الصفّ، ولا يُعرض صفّ غيره لأحد.
 */
export function myTopicWaits(list: TopicWaitEntry[], v: ConvViewer, groups: ChatGroupLike[]): TopicWaitEntry[] {
  if (!v?.id) return []
  return (Array.isArray(list) ? list : [])
    .filter(e => e && e.waitingOn === v.id && e.by !== v.id)
    .filter(e => (dmBodyOf(e.convKey) ? isDmParticipant(e.convKey, v.id) : canSeeConv(e.convKey, v, groups, 'write')))
    .sort((a, b) => String(a.since).localeCompare(String(b.since)))
}

/** الصفّ كما يصل المتصفّح — لا `waitingOn` ولا معرّفات زائدة */
export function waitRowOf(e: TopicWaitEntry, fromName: string) {
  return {
    convKey: e.convKey, topicId: e.topicId, title: e.title, since: e.since,
    from: fromName || '', href: chatMessageHref(e.convKey, e.topicId, ''),
    ...(e.link?.type === 'client' ? { clientId: e.link.id, client: e.link.name } : {}),
  }
}
