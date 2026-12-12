'use client'
// ✍️ كتابة نبضة المحادثة — معزولة عن المنطق النقيّ كي يبقى ذاك قابلاً للاختبار.
import { CHAT_PINGS_KEY, withPing, withoutPing, markConvSeen, type PingMap } from './chatPings'

/**
 * يضع نبضة عند المستقبِل. `updateSharedList` لا تصلح: هذه **خريطة لا قائمة**،
 * فنقرأ الحالي ونكتب فوقه — والخريطة صغيرة (سطر لكل محادثة مفتوحة).
 */
export async function pingPeer(to: string, convKey: string, fromId: string, fromName: string): Promise<void> {
  if (!to || !convKey) return
  try {
    const cur = await readPings()
    await writePings(withPing(cur, to, convKey, fromId, fromName))
  } catch { /* النبضة تحسين لا شرط — لا تُفشل إرسال الرسالة أبداً */ }
}

/** يمسح نبضة محادثةٍ فتحتُها — الشارة تنطفئ عند القراءة لا عند الردّ */
export async function clearPing(me: string, convKey: string): Promise<void> {
  markConvSeen(me, convKey)
  try {
    const cur = await readPings()
    if (!cur?.[me]?.[convKey]) return
    await writePings(withoutPing(cur, me, convKey))
  } catch { /* الشارة المحلية انطفأت أصلاً */ }
}

/**
 * `poll: true` = نبضة عرضٍ دوريّة (شارة غير المقروء) ⇒ الخادم يقدّمها من كاش القراءة
 * القصير (`lib/storeReadCache`). القراءة قبل الكتابة (`clearPing`) تبقى طازجة.
 */
export async function readPings(opts: { poll?: boolean } = {}): Promise<PingMap> {
  const d = await (await fetch(`/api/store?key=${CHAT_PINGS_KEY}${opts.poll ? '&poll=1' : ''}`, { cache: 'no-store' })).json()
  return (d.value && typeof d.value === 'object' && !Array.isArray(d.value)) ? d.value : {}
}

async function writePings(value: PingMap): Promise<void> {
  await fetch('/api/store', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: CHAT_PINGS_KEY, value }),
  })
}
