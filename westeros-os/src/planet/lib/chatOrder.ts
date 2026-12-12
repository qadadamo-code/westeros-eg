// 🗂️ **ترتيب قائمة الدردشات بآخر نشاط** — منطقٌ خالص (بلا `'use client'`) فيُختبَر
// مباشرة (`scratchpad/chat-order-test.ts`).
//
// بطلب المالك: «لما يكون فيه حد كلمني أو بعتلي يكون هو اللي ظاهر اول واحد حسب
// الترتيب باخر رسالة». كانت القائمة تُرتَّب بفهرس آخر رسالة (`chatwa_index`) وحده،
// والفهرس يُكتب **بعد** الإلحاق كتعديلٍ منفصل «أطلِق وانسَ» — فإن فشلت تلك الكتابة
// (ازدحام التخزين) أو كتب أحدٌ في المحادثة من طريقٍ لا يحدّثه (دردشة صفحة الموارد
// البشرية) أو دهسه «قرأتُ» بنسخةٍ أقدم، بقيت المحادثة في مكانها القديم ووقتها القديم
// مع أن فيها رسالة أو مكالمة جديدة.
//
// الآن «آخر نشاط» = **الأحدث** بين إشاراتٍ محمَّلة أصلاً (بلا أي جلبٍ جديد):
//   • سطر الفهرس (رسالتي أو رسالة غيري أو سطر مكالمة أو وسائط — كلها رسائل)؛
//   • نبضة «وصلتك رسالة» (`chat_pings`) التي يكتبها المرسِل لي؛
//   • إشعارات الدردشة غير المقروءة المنسوبة للمحادثة — ومنها المكالمة الفائتة.
// والمقارنة **بالزمن** (`Date.parse`) لا بالنصّ: صيغٌ مختلفة للحظة نفسها
// (`Z` مقابل `+00:00`، بلا أجزاء ثانية) كانت تُرتَّب نصّياً خطأً.

import { chatNotifTarget, type ChatNotifLike } from '@planet/lib/chatUnread'

/** لحظةٌ بالملّي ثانية — وما لا يُفهم = ٠ (أقدم من كل شيء) */
export function tsOf(s?: string | null): number {
  if (!s) return 0
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : 0
}

/** الأحدث بين لحظات (بالزمن لا بالنصّ) — يعيد النصّ الأصلي، أو '' إن لم يصحّ شيء */
export function latestOf(...cands: (string | null | undefined)[]): string {
  let best = '', bestT = 0
  for (const c of cands) {
    const t = tsOf(c)
    if (t > bestT) { bestT = t; best = c as string }
  }
  return best
}

/**
 * آخر لحظة نشاطٍ لكل محادثة من الإشارات المحمَّلة: الإشعارات (رسائل ومكالمات
 * فائتة، منسوبةً بقاعدة `lib/chatUnread` نفسها) ونبضاتي (`{ [مفتاح]: { at } }`).
 */
export function activityByKey(
  notifs: ChatNotifLike[] | null | undefined,
  me: string,
  myPings?: Record<string, { at?: string } | undefined> | null,
): Record<string, string> {
  const out: Record<string, string> = {}
  const put = (k: string, at?: string) => {
    if (!k || !at || !tsOf(at)) return
    if (tsOf(at) > tsOf(out[k])) out[k] = at
  }
  for (const n of notifs || []) {
    if (!n?.link) continue
    const t = chatNotifTarget(n.link, me)
    if (t.kind === 'conv') put(t.key, n.created_at)
  }
  for (const [k, p] of Object.entries(myPings || {})) put(k, p?.at)
  return out
}

/**
 * «آخر نشاط» لسطرٍ واحد: الأحدث بين سطر الفهرس الظاهر (`indexAt` — '' إن مُسح)
 * وإشارة الوصول (`activityAt`) — وما قبل «مسح المحادثة» (`clearedAt`) لا يُحسب.
 */
export function rowLastAt(indexAt: string | undefined, activityAt: string | undefined, clearedAt?: string): string {
  const cut = tsOf(clearedAt)
  const ok = (s?: string) => (s && tsOf(s) && (!cut || tsOf(s) > cut) ? s : '')
  return latestOf(ok(indexAt), ok(activityAt))
}

/**
 * ترتيب القائمة — **القاعدة الواحدة** للصفحة والمرسى وكل التبويبات (الكل · غير
 * مقروءة · المفضّلة · المجموعات تُصفّي هذه القائمة المرتّبة ولا تعيد ترتيبها):
 *   1. المثبَّت فوق (كواتساب) — **ومرتّبٌ بآخر نشاطٍ داخله**؛
 *   2. ثم الأحدث نشاطاً أولاً؛ وما لا نشاط له في الآخر؛
 *   3. التعادل: الأحدث تثبيتاً، ثم الاسم أبجدياً، ثم المفتاح — ترتيبٌ حتميّ
 *      لا يقفز بين نبضتين.
 */
export function orderChats<T extends { key: string; title: string }>(
  list: T[], lastAt: (k: string) => string, pinnedAt: (k: string) => string,
): T[] {
  const meta = new Map(list.map(r => [r.key, { last: tsOf(lastAt(r.key)), pin: pinnedAt(r.key) || '' }]))
  return [...list].sort((a, b) => {
    const ma = meta.get(a.key)!, mb = meta.get(b.key)!
    const pa = !!ma.pin, pb = !!mb.pin
    if (pa !== pb) return pa ? -1 : 1
    if (ma.last !== mb.last) return mb.last - ma.last
    if (pa && pb && ma.pin !== mb.pin) return tsOf(mb.pin) - tsOf(ma.pin) || mb.pin.localeCompare(ma.pin)
    const byTitle = (a.title || '').localeCompare(b.title || '', 'ar')
    if (byTitle) return byTitle
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  })
}
