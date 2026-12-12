// 🔴 **تعريفٌ واحد لغير المقروء في الدردشات** — منطقٌ خالص (بلا `'use client'`)
// فيُختبَر مباشرة (`scratchpad/chat-unread-test.ts`).
//
// العَرَض بنصّ ما رآه موظف: شارةٌ خضراء «2» على أيقونة الدردشات (والهيدر والمرسى
// وشريط «الدردشات» العائم)، وفلتر «غير مقروءة» فارغ تماماً، وفوق الصفحة شريط
// «محمد قدادة يتصل بك (2) — مكالمة فيديو — آية العشي · منذ 4 أيام».
//
// 🧭 **السبب:** الشارة = كل إشعارٍ غير مقروء رابطه تحت `/chats`
// (`unreadUnder('/chats')`)، أما السطر فكان يعدّ **فقط** ما رابطه حرفياً
// `/chats?chat=<المفتاح>` (`unreadForLink`). وإشعار المكالمة رابطه
// `/chats?call=<الغرفة>` (`CallEngine.ring`) — فيدخل الشارة ولا يطابق أيّ سطر،
// ولا يُقرأ بفتح أيّ محادثة، فيبقى رقماً يتيماً للأبد. ومثله: إشعار محادثةٍ لم تعد
// في قائمتك (جروب حُذف · عميل موقوف) ورابطٌ مُرمَّزٌ بغير ترميز `chatNotifLink`،
// ومحادثةٌ مؤرشفة (فلتر «غير مقروءة» كان يستثني المؤرشف والشارة تعدّه).
//
// ✅ **الحلّ:** كل إشعار تحت `/chats` يُنسَب هنا مرّةً واحدة:
//  • `?chat=<مفتاح>` ⇒ تلك المحادثة (المفتاح مفكوك الترميز لا مقارنة نصّ الرابط).
//  • `?call=<غرفة>` ⇒ المحادثة التي تخصّها الغرفة (`dm-<أ>-<ب>` ⇒ الفردية مع
//    الطرف الآخر · `ch-<مفتاح>` ⇒ القناة) — فالمكالمة الفائتة **رقمٌ على سطر
//    المتّصل** يُقرأ بفتح محادثته، كما في واتساب.
//  • ما لا يُنسَب لمحادثةٍ ظاهرة ⇒ «سائب» يُعرض صراحةً تحت «غير مقروءة».
// والمجموع = عدد الإشعارات نفسها حرفياً، فرقم الهيدر لا يتغيّر ولا يُفقَد شيء —
// لا هجرة بيانات، والقراءة ما زالت بمعرّفات الإشعارات كما كانت.

export interface ChatNotifLike {
  id: string
  link?: string | null
  created_at?: string
  title?: string
  body?: string
  fromName?: string
}

const query = (link: string | null | undefined): { path: string; params: URLSearchParams } => {
  let raw = String(link || '').trim()
  const abs = raw.match(/^https?:\/\/[^/?#]+(.*)$/i)
  if (abs) raw = abs[1] || '/'
  const [beforeHash] = raw.split('#')
  const [p, q = ''] = beforeHash.split('?')
  const path = (p.length > 1 ? p.replace(/\/+$/, '') : p) || '/'
  let params: URLSearchParams
  try { params = new URLSearchParams(q) } catch { params = new URLSearchParams() }
  return { path, params }
}

/** هل الرابط داخل صفحة الدردشات (هي أو ما تحتها)؟ — نفس قاعدة `isUnder` */
export function isChatLink(link: string | null | undefined): boolean {
  const { path } = query(link)
  return path === '/chats' || path.startsWith('/chats/')
}

/** مفتاح المحادثة الفردية — نفس `dmKeyOf` في `useWaChat` */
const dmKey = (a: string, b: string) => `chat_${[a, b].sort().join('-')}`

/**
 * غرفة المكالمة ⇒ مفتاح المحادثة. `dm-<أ>-<ب>` (معرّفان مرتّبان) و`ch-<مفتاح>`
 * (`lib/webrtc`). المعرّفات قد تحوي «-» فلا نقسم الغرفة، بل نبحث عن معرّفي أنا
 * في أحد طرفيها. غرفةٌ لا نعرفها ⇒ ''.
 */
export function convKeyOfCallRoom(room: string, me: string): string {
  const r = String(room || '').trim()
  if (!r) return ''
  if (r.startsWith('ch-')) return r.slice(3)
  if (r.startsWith('dm-') && me) {
    const pair = r.slice(3)
    if (pair.startsWith(`${me}-`) && pair.length > me.length + 1) return dmKey(me, pair.slice(me.length + 1))
    if (pair.endsWith(`-${me}`) && pair.length > me.length + 1) return dmKey(me, pair.slice(0, pair.length - me.length - 1))
  }
  return ''
}

export type ChatNotifTarget =
  | { kind: 'conv'; key: string; call: boolean }
  | { kind: 'loose'; call: boolean }

/** لأيّ محادثةٍ يعود هذا الإشعار؟ (بلا اعتبارٍ للظهور — ذاك في `summarizeChatUnread`) */
export function chatNotifTarget(link: string | null | undefined, me: string): ChatNotifTarget {
  const { params } = query(link)
  const chat = (params.get('chat') || '').trim()
  if (chat) return { kind: 'conv', key: chat, call: false }
  const room = (params.get('call') || '').trim()
  if (room) {
    const key = convKeyOfCallRoom(room, me)
    return key ? { kind: 'conv', key, call: true } : { kind: 'loose', call: true }
  }
  return { kind: 'loose', call: false }
}

export interface ChatUnreadSummary {
  /** معرّفات الإشعارات غير المقروءة لكل محادثة ظاهرة (رسائل ومكالمات) */
  byKey: Record<string, string[]>
  /** كم منها مكالماتٌ فائتة — لأيقونة الهاتف على السطر */
  callsByKey: Record<string, number>
  /** ما يدخل الشارة ولا سطرَ له — يُعرض صراحةً تحت «غير مقروءة» */
  loose: ChatNotifLike[]
  /** = عدد إشعارات `/chats` غير المقروءة حرفياً = رقم الهيدر والقائمة والمرسى */
  total: number
}

/**
 * `unread`: الإشعارات غير المقروءة (أيّاً كانت — يُصفّى منها ما تحت `/chats`).
 * `visibleKeys`: مفاتيح المحادثات الظاهرة للمستخدم؛ بدونها كل مفتاحٍ يُعدّ ظاهراً.
 */
export function summarizeChatUnread(
  unread: ChatNotifLike[], me: string, visibleKeys?: Iterable<string> | null,
): ChatUnreadSummary {
  const visible = visibleKeys ? new Set(visibleKeys) : null
  const byKey: Record<string, string[]> = {}
  const callsByKey: Record<string, number> = {}
  const loose: ChatNotifLike[] = []
  let total = 0
  const seen = new Set<string>()
  for (const n of unread || []) {
    if (!n || !n.id || seen.has(n.id) || !isChatLink(n.link)) continue
    seen.add(n.id)
    total++
    const t = chatNotifTarget(n.link, me)
    if (t.kind === 'conv' && (!visible || visible.has(t.key))) {
      ;(byKey[t.key] ||= []).push(n.id)
      if (t.call) callsByKey[t.key] = (callsByKey[t.key] || 0) + 1
    } else loose.push(n)
  }
  loose.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  return { byKey, callsByKey, loose, total }
}

/** سطرٌ «غير مقروء» — **القاعدة الوحيدة** لشارته ولفلتر «غير مقروءة» (الصفحة والمرسى) */
export function isRowUnread(r: { unread: number; manualUnread?: boolean }): boolean {
  return (r?.unread || 0) > 0 || !!r?.manualUnread
}

/**
 * أسطر فلتر «غير مقروءة» — **تشمل المؤرشفة**: الشارة تعدّها، فإخفاؤها هنا
 * كان يُنتج بالضبط «رقمٌ بلا دردشة».
 */
export function unreadFilterRows<R extends { unread: number; manualUnread?: boolean }>(rows: R[]): R[] {
  return (rows || []).filter(isRowUnread)
}
