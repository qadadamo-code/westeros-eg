// 📨 نبضة «وصلتك رسالة» — **بلا إشعار في الجرس**.
//
// حذفنا الإشعار لكل رسالة (كان يجعل الجرس سجلَّ محادثة)، فبقيت المشكلة: كيف
// يعرف المستقبِل أن رسالة وصلته قبل أن يحين تذكيرُ الساعتين؟ الجواب ليس إشعاراً
// — شارةُ الدردشة تكفي تماماً، والجرس لِما يحتاج قراراً.
//
// فمفتاحٌ واحد صغير يحمل: لكل مستقبِل، آخرُ لحظةِ رسالة في كل محادثة. يكتبه
// المرسِل، ويقرؤه المستقبِل مع نبضة المزامنة القائمة (كل عشر ثوانٍ) فتظهر
// الشارة فوراً بلا أي إشعار.

export const CHAT_PINGS_KEY = 'chat_pings'

/** `{ [مُستقبِل]: { [مفتاح المحادثة]: { at, from, name } } }` */
export type PingMap = Record<string, Record<string, { at: string; from: string; name: string }>>

/** ما قرأه هذا الجهاز من كل محادثة — محلّي: «قرأتُ» فعلٌ على جهازٍ لا على خادم */
const seenKey = (me: string) => `chat_seen_${me}`

export function readSeenMap(me: string): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(seenKey(me)) || '{}') || {} } catch { return {} }
}
export function markConvSeen(me: string, convKey: string, at = new Date().toISOString()): void {
  try {
    const m = readSeenMap(me)
    m[convKey] = at
    localStorage.setItem(seenKey(me), JSON.stringify(m))
  } catch { /* quota */ }
}

/**
 * المحادثات التي فيها جديدٌ لم يُقرأ.
 * تُقارَن لحظةُ آخر رسالة بلحظة آخر فتحٍ للمحادثة على هذا الجهاز.
 */
export function unreadConvs(pings: PingMap, me: string, seen: Record<string, string>):
  { key: string; from: string; name: string; at: string }[] {
  const mine = pings?.[me] || {}
  const out: { key: string; from: string; name: string; at: string }[] = []
  for (const [key, p] of Object.entries(mine)) {
    if (!p?.at) continue
    const s = seen[key] || ''
    if (s && s >= p.at) continue
    out.push({ key, from: p.from, name: p.name, at: p.at })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** يضع نبضة لمستقبِل واحد داخل الخريطة (دالة نقيّة — الكتابة خارجها) */
export function withPing(
  map: PingMap, to: string, convKey: string, fromId: string, fromName: string,
  at = new Date().toISOString(),
): PingMap {
  const next: PingMap = { ...map }
  next[to] = { ...(next[to] || {}), [convKey]: { at, from: fromId, name: fromName } }
  return next
}

/** ينظّف نبضات محادثةٍ قرأها صاحبها — كي لا تنمو الخريطة بلا حدّ */
export function withoutPing(map: PingMap, me: string, convKey: string): PingMap {
  const mine = { ...(map?.[me] || {}) }
  delete mine[convKey]
  return { ...map, [me]: mine }
}
