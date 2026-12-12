// i18n-keep-file: system-message fallback text is stored Arabic (old clients · previews); the UI renders `system` via t()
// 🔗 **ربط موضوع الدردشة بسجلّ** (المرحلة ٢ من ٤ — بموافقة المالك) — منطقٌ خالص بلا `'use client'`
// ولا خادم، فيُختبَر مباشرة (`scratchpad/chat-topic-links-test.ts`).
//
// • الموضوع (`lib/chatTopics.ChatTopic`) يحمل `link` **اختيارياً**: عميل · موظف · مهمة · فاتورة ·
//   عقد · حملة · منشور استوديو — أو لا شيء. كل تغييرٍ للربط (ربط · تغيير · فكّ) يكتب رسالة نظام.
// • 🗂️ **الفهرس** `chat_topic_links` (عنصرٌ لكل موضوعٍ مربوط) يقول «أي مواضيع مربوطة بهذا السجلّ في
//   كل المحادثات». يكتبه الخادم وحده من الموضوع المخزَّن نفسه (`/api/chat/topic-links` POST) —
//   و`/api/store` يرفضه قراءةً وكتابةً (`storeAccess`): فيه عناوين مواضيع المحادثات الفردية، فلا
//   يُقرأ إلا مصفّىً بعضوية القارئ (`visibleLinksFor`).
// • 🛡️ **الربط ليس باباً خلفياً**: تفاصيل السجلّ تُبنى على الخادم **بصفة القارئ** (`/api/chat/link-details`)
//   وما لا يحقّ له يُحذف (`stripDetails`) — المالية لمن يملكها، والعقد بقواعد الخزنة، وإلا الاسم وحده.
//
// ⚠️ لا ترحيل ولا حذف: موضوعٌ بلا `link` = غير مربوط، والفهرس يُبنى عند أول ربط.
import { dmBodyOf, isDmParticipant } from './ownerOnly'
import type { WaSystemEvent } from './waChat'

export const LINK_TYPES = ['client', 'employee', 'task', 'invoice', 'contract', 'campaign', 'post'] as const
export type LinkType = typeof LINK_TYPES[number]
export const isLinkType = (v: unknown): v is LinkType => typeof v === 'string' && (LINK_TYPES as readonly string[]).includes(v)

export const CHAT_TOPIC_LINKS_KEY = 'chat_topic_links'
export const LINK_NAME_MAX = 120
export const LINK_ID_MAX = 200

export interface TopicLink {
  type: LinkType
  /** معرّف السجلّ الخام (العميل · الموظف · المهمة …) — للمنشور: `<الشيت>-<الصف>` */
  id: string
  /** الاسم وقت الربط — يُعرض وحده لمن لا يرى السجلّ */
  name: string
  /** رابط السجلّ وقت الربط (مسارٌ داخليّ) */
  href?: string
  by?: string
  byName?: string
  at?: string
}

/** عنصر الفهرس — `id` = `<المحادثة>|<الموضوع>` */
export interface TopicLinkIndexEntry {
  id: string
  convKey: string
  topicId: string
  title: string
  type: LinkType
  recId: string
  recName: string
  by?: string
  at?: string
  archived?: boolean
  status?: string
}

const oneLine = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/** مسارٌ داخليّ وحده — لا `//host` ولا `javascript:` */
export const safeHref = (h: unknown): string | undefined => {
  const s = String(h ?? '').trim()
  return /^\/(?!\/)[^\s]*$/.test(s) && s.length <= 500 ? s : undefined
}

/** ربطٌ نظيف من مدخلٍ غير موثوق — `null` = غير صالح */
export function sanitizeLink(raw: unknown): TopicLink | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isLinkType(r.type)) return null
  const id = oneLine(r.id, LINK_ID_MAX)
  const name = oneLine(r.name, LINK_NAME_MAX)
  if (!id || !name || /[|]/.test(id)) return null
  const out: TopicLink = { type: r.type, id, name }
  const href = safeHref(r.href)
  if (href) out.href = href
  if (typeof r.by === 'string' && r.by) out.by = oneLine(r.by, 80)
  if (typeof r.byName === 'string' && r.byName) out.byName = oneLine(r.byName, 80)
  if (typeof r.at === 'string' && r.at) out.at = oneLine(r.at, 40)
  return out
}

export const sameLink = (a: Pick<TopicLink, 'type' | 'id'> | null | undefined, b: Pick<TopicLink, 'type' | 'id'> | null | undefined) =>
  !!a && !!b && a.type === b.type && a.id === b.id

/** الموضوع الذي يحمل `link` اختيارياً (شكلٌ أدنى — لا يربط هذا الملف بـ`chatTopics`) */
export interface LinkableTopic { id: string; title: string; link?: TopicLink; archivedAt?: string; status?: string }

/**
 * يربط/يغيّر/يفكّ — نقيّ. `null` = لا تغيير (نفس السجلّ · فكّ غير المربوط · «عام»).
 * يُرجع الموضوع الجديد ورسالة النظام التي تُكتب معه.
 */
export function setTopicLink<T extends LinkableTopic>(
  t: T, link: TopicLink | null, by: { id: string; name: string }, at = new Date().toISOString(),
): { topic: T; event: WaSystemEvent } | null {
  if (!t || !t.id || t.id === 'general') return null
  const prev = t.link
  if (!link) {
    if (!prev) return null
    const next = { ...t }
    delete next.link
    return { topic: next, event: { kind: 'topic_unlinked', topicId: t.id, topicTitle: t.title, linkType: prev.type, linkName: prev.name } }
  }
  const clean = sanitizeLink(link)
  if (!clean) return null
  if (sameLink(prev, clean)) return null
  const stamped: TopicLink = { ...clean, by: by.id, byName: by.name, at }
  return {
    topic: { ...t, link: stamped },
    event: {
      kind: 'topic_linked', topicId: t.id, topicTitle: t.title, linkType: clean.type, linkName: clean.name,
      ...(prev ? { prevLinkName: prev.name, prevLinkType: prev.type } : {}),
    },
  }
}

// ── 🗂️ الفهرس ────────────────────────────────────────────────────────────────
export const linkIndexId = (convKey: string, topicId: string) => `${convKey}|${topicId}`

/** عنصر الفهرس لموضوعٍ مخزَّن — `null` = غير مربوط */
export function indexEntryOf(convKey: string, t: LinkableTopic | null | undefined): TopicLinkIndexEntry | null {
  if (!t || !t.id || !convKey) return null
  const link = t.link ? sanitizeLink(t.link) : null
  if (!link) return null
  return {
    id: linkIndexId(convKey, t.id), convKey, topicId: t.id, title: oneLine(t.title, 120),
    type: link.type, recId: link.id, recName: link.name,
    ...(t.link?.by ? { by: t.link.by } : {}), ...(t.link?.at ? { at: t.link.at } : {}),
    ...(t.archivedAt ? { archived: true } : {}), ...(t.status ? { status: t.status } : {}),
  }
}

/** يطبّق عنصر موضوعٍ على الفهرس (إضافة · تحديث · حذف بـ`null`). `null` = لا تغيير */
export function applyIndexEntry(list: TopicLinkIndexEntry[], convKey: string, topicId: string, entry: TopicLinkIndexEntry | null): TopicLinkIndexEntry[] | null {
  const id = linkIndexId(convKey, topicId)
  const cur = (Array.isArray(list) ? list : []).filter(e => e && typeof e.id === 'string')
  const i = cur.findIndex(e => e.id === id)
  if (!entry) return i < 0 ? null : cur.filter((_, j) => j !== i)
  if (i >= 0 && JSON.stringify(cur[i]) === JSON.stringify(entry)) return null
  if (i >= 0) { const n = cur.slice(); n[i] = entry; return n }
  return [...cur, entry]
}

// ── 🛡️ من يرى المحادثة ───────────────────────────────────────────────────────
export interface ConvViewer {
  id: string
  /** المالك (`lib/ownerOnly`) — قراءة كل المحادثات */
  owner: boolean
  /** الإدارة بدورها (غير مقيَّدة) — ترى كل الأقسام والجروبات كما في دليل المحادثات */
  mgmt: boolean
  department: string
  /** فريلانسر · مورّد — لا قنوات الفريق العامّة */
  restricted: boolean
}
export interface ChatGroupLike { id: string; members?: string[]; deletedAt?: string }

/**
 * نفس دليل المحادثات (`useChatDirectory`) على الخادم: الفردية لطرفيها (والمالك قراءةً) · «كل الفريق» ·
 * القسم لأهله (والإدارة) · قنوات العملاء للفريق · الجروب لأعضائه (والإدارة). `write` = الربط نفسه.
 */
export function canSeeConv(convKey: string, v: ConvViewer, groups: ChatGroupLike[], op: 'read' | 'write' = 'read'): boolean {
  const k = String(convKey || '')
  if (!k || !v || !v.id) return false
  if (dmBodyOf(k)) return isDmParticipant(k, v.id) || (op === 'read' && v.owner)
  if (!k.startsWith('grp_')) return false
  if (op === 'read' && v.owner) return true
  if (k.startsWith('grp_custom_')) {
    const gid = k.slice('grp_custom_'.length)
    const g = (groups || []).find(x => x && String(x.id) === gid)
    if (!g || g.deletedAt) return false
    return (v.mgmt && !v.restricted) || (g.members || []).map(String).includes(v.id)
  }
  if (v.restricted) return false
  if (k === 'grp_all') return true
  if (k.startsWith('grp_dept_')) return v.mgmt || (!!v.department && k === `grp_dept_${v.department}`)
  if (k.startsWith('grp_client_')) return true
  return false
}

/** مواضيع هذا السجلّ التي يحقّ للقارئ رؤيتها — والموضوع الحاليّ (`exclude`) خارجها */
export function visibleLinksFor(
  list: TopicLinkIndexEntry[], type: LinkType, recId: string, v: ConvViewer, groups: ChatGroupLike[], exclude = '',
): TopicLinkIndexEntry[] {
  return (Array.isArray(list) ? list : [])
    .filter(e => e && e.type === type && e.recId === recId && e.id !== exclude && canSeeConv(e.convKey, v, groups, 'read'))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
}

// ── 🧭 الروابط ───────────────────────────────────────────────────────────────
/** رابطٌ يفتح الدردشة على الموضوع نفسه */
export const chatTopicHref = (convKey: string, topicId: string) =>
  `/chats?${new URLSearchParams({ chat: convKey, ...(topicId && topicId !== 'general' ? { topic: topicId } : {}) }).toString()}`

/** `?chat=…&topic=…&m=…` (و`?c=` اختصاراً) ⇒ المحادثة والموضوع والرسالة (✅ المرحلة ٤: `m` يقفز إليها) */
export function parseChatDeepLink(search: string): { chat: string; topic: string; m: string } {
  let p: URLSearchParams
  try { p = new URLSearchParams(String(search || '')) } catch { return { chat: '', topic: '', m: '' } }
  const chat = (p.get('chat') || p.get('c') || '').trim()
  const topic = (p.get('topic') || '').trim()
  const m = (p.get('m') || '').trim()
  return { chat, topic: chat && /^[\w-]{1,80}$/.test(topic) ? topic : '', m: chat && /^[\w-]{1,100}$/.test(m) ? m : '' }
}

/** صفحة السجلّ القانونية — «افتح الملف» */
export function recordHref(l: Pick<TopicLink, 'type' | 'id' | 'href'>): string {
  const own = safeHref(l.href)
  if (own) return own
  const id = encodeURIComponent(l.id)
  switch (l.type) {
    case 'client': return `/clients/${id}`
    case 'employee': return `/team/${id}`
    case 'task': return `/tasks?task=${id}`
    case 'invoice': return '/finance/billing'
    case 'contract': return '/vault?tab=contracts'
    case 'campaign': return '/ads'
    case 'post': return '/content-studio'
  }
}

// ── 🔎 البحث الشامل ↔ الربط ──────────────────────────────────────────────────
/** بادئة معرّف البحث الشامل (`lib/globalSearch/core`) لكل نوعٍ يغطّيه */
export const SEARCH_PREFIX: Partial<Record<LinkType, string>> = {
  client: 'client-', employee: 'emp-', task: 'task-', invoice: 'inv-', post: 'studio-',
}
export const SEARCH_KIND: Partial<Record<LinkType, 'client' | 'employee' | 'task' | 'invoice' | 'studio'>> = {
  client: 'client', employee: 'employee', task: 'task', invoice: 'invoice', post: 'studio',
}
export const searchIdOf = (type: LinkType, id: string) => (SEARCH_PREFIX[type] ? `${SEARCH_PREFIX[type]}${id}` : '')
export function recIdFromSearchId(type: LinkType, hitId: string): string {
  const pre = SEARCH_PREFIX[type]
  return pre && String(hitId || '').startsWith(pre) ? String(hitId).slice(pre.length) : ''
}

// ── 📋 التفاصيل (تُبنى على الخادم بصفة القارئ) ───────────────────────────────
export interface DetailField { label?: string; k?: string; value: string; kind?: string }
export interface DetailSection { title?: string; k?: string; fields: DetailField[]; finance?: boolean }
export interface LinkDetails {
  type: LinkType
  id: string
  name: string
  href: string
  /** لا يحقّ للقارئ رؤية السجلّ — الاسم وحده */
  restricted: boolean
  sections: DetailSection[]
}

/** 🛡️ يُسقط ما لا يراه القارئ — دفاعٌ ثانٍ بعد البناء بصفته */
export function stripDetails(d: LinkDetails, can: { finance: boolean }): LinkDetails {
  if (d.restricted) return { ...d, sections: [] }
  return { ...d, sections: d.sections.filter(s => !s.finance || can.finance).filter(s => s.fields.length > 0) }
}

/** 💰 فواتير العميل والمستحقّ (غير مدفوعة · جزئية) — للمالية وحدها */
export function clientInvoiceSummary(invoices: unknown[], clientName: string): { count: number; openCount: number; dueEgp: number } {
  const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const want = norm(clientName)
  let count = 0, openCount = 0, dueEgp = 0
  if (!want) return { count, openCount, dueEgp }
  for (const x of Array.isArray(invoices) ? invoices : []) {
    if (!x || typeof x !== 'object') continue
    const inv = x as Record<string, any>
    if (norm(inv.clientName) !== want || inv.deletedAt || inv.documentType === 'payment_notice') continue
    if (inv.status === 'cancelled') continue
    count++
    if (inv.status === 'unpaid' || inv.status === 'partial') {
      openCount++
      const n = Number(inv.amount_egp)
      if (Number.isFinite(n)) dueEgp += n
    }
  }
  return { count, openCount, dueEgp: Math.round(dueEgp) }
}

// ── 🧾 نصّ رسالة النظام الاحتياطي ────────────────────────────────────────────
const TYPE_AR: Record<LinkType, string> = {
  client: 'العميل', employee: 'الموظف', task: 'المهمة', invoice: 'الفاتورة', contract: 'العقد', campaign: 'الحملة', post: 'المنشور',
}
export function linkFallbackText(s: WaSystemEvent, who: string): string {
  const type = isLinkType(s.linkType) ? TYPE_AR[s.linkType] : ''
  if (s.kind === 'topic_unlinked') return `${who} فكّ ربط الموضوع بـ${type} «${s.linkName || ''}»`
  if (s.prevLinkName) return `${who} غيّر ربط الموضوع من «${s.prevLinkName}» إلى ${type} «${s.linkName || ''}»`
  return `${who} ربط الموضوع بـ${type} «${s.linkName || ''}»`
}
