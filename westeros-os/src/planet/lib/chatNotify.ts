// 💬 **إشعارُ رسالة الدردشة** — منطقٌ خالص (بلا `'use client'`) فيُختبَر مباشرة.
//
// ⚖️ **نقضٌ مقصود لقرارٍ سابق**، بطلب المستخدم صراحةً: «خلي لما حد يبعت اي
// حاجة لأي حد او على جروب في الدردشات ييجي اشعار، ولما يضغط على الاشعار يوديه
// على المحادثة نفسها». وكان القرار القائم أن **الرسالة لا تُشعِر** لأن إشعاراً
// لكل رسالة يحوّل الجرس سجلَّ محادثة فيُتدرَّب على تجاهله — وحجّتُه صحيحة،
// فيُحفَظ معناها بلا نقض الطلب:
//
// 🪟 **نافذةٌ زمنية بدل إشعارٍ لكل رسالة.** المعرّف يحمل **رقم نافذةٍ من ثلاث
// دقائق**، فعشرُ رسائل في دقيقتين إشعارٌ واحد (الخادم يطوي المكرَّر بالمعرّف)،
// ورسالةٌ بعد ربع ساعة إشعارٌ جديد يصل فعلاً. فيتحقّق «ييجي اشعار» ولا يصير
// الجرسُ سجلّاً: سقفُ ما تُنتجه محادثةٌ واحدة عشرون صفّاً في الساعة نظرياً،
// وهو في الواقع أقلّ بكثير لأن الكلام يأتي دفعات.
//
// وثلاث دقائق **هي نافذة `autoNotifId` نفسها** في `lib/notifDedupe` — رقمان
// مختلفان لنفس الغرض يفترقان مع أول تعديل.

/** طول النافذة التي تُطوى فيها رسائلُ المحادثة الواحدة في إشعارٍ واحد */
export const CHAT_NOTIF_WINDOW_MS = 3 * 60_000

/**
 * معرّف إشعار رسالة — `(المحادثة × المستقبِل × نافذة الوقت)`.
 *
 * والمستقبِل جزءٌ منه لأن `pushNotification` تُنشئ سجلّاً لكل وجهة: معرّفٌ
 * مشترك بين اثنين يجعل الخادم يطوي الثاني فيصل الأوّلَ وحده.
 */
export function chatNotifId(convKey: string, to: string, at: number = Date.now()): string {
  const k = String(convKey || '').trim()
  const who = String(to || '').trim()
  // 🛡️ معرّفٌ مشتقٌّ من لا شيء ليس معرّفاً: بلا محادثةٍ أو مستقبِل يُترَك فارغاً
  // ويُوقف الإرسال من أصله — والقاعدة عامّة في كل معرّفٍ مشتقّ بالنظام
  if (!k || !who) return ''
  return `chat-msg-${k}-${who}-${Math.floor(at / CHAT_NOTIF_WINDOW_MS)}`
}

/** رابطٌ يفتح **المحادثة نفسها** لا صفحة الدردشات من أوّلها */
export function chatNotifLink(convKey: string): string {
  const k = String(convKey || '').trim()
  return k ? `/chats?chat=${encodeURIComponent(k)}` : '/chats'
}

export type ChatFileKind = 'image' | 'video' | 'audio' | 'file' | undefined

/**
 * معاينةُ الرسالة في متن الإشعار.
 *
 * ونصُّ الرسالة يُقصّ عند ١٢٠ حرفاً: الإشعار يقول «وصلك كلام» لا يحلّ محلّ
 * قراءته. والمرفقُ بلا نصّ يُوصَف بنوعه — «أرسل لك شيئاً» لا تقول شيئاً.
 */
export function chatNotifBody(content: string, fileKind?: ChatFileKind): string {
  const t = String(content || '').replace(/\s+/g, ' ').trim()
  if (t) return t.length > 120 ? `${t.slice(0, 119)}…` : t
  if (fileKind === 'image') return '📷 صورة'
  if (fileKind === 'video') return '🎬 فيديو'
  if (fileKind === 'audio') return '🎤 رسالة صوتية'
  if (fileKind === 'file') return '📎 ملف'
  return ''
}

/** عنوان الإشعار — الفردية تقول الاسم، والجروب يقول الاسم ومكانه */
export function chatNotifTitle(fromName: string, convName: string, isDm: boolean): string {
  const who = String(fromName || '').trim() || 'زميل'
  const where = String(convName || '').trim()
  if (isDm || !where) return `💬 رسالة من ${who}`
  return `💬 ${who} في ${where}`
}

/**
 * من يصله الإشعار — بلا المُرسِل نفسه وبلا تكرار وبلا معرّفٍ فارغ.
 * لا أحد يُشعَر برسالةٍ كتبها بنفسه، وجروبٌ فيه اسمٌ مكرَّر لا يُرسل مرّتين.
 */
export function chatRecipients(ids: (string | undefined | null)[], meId: string): string[] {
  const me = String(meId || '').trim()
  return [...new Set(ids.map(x => String(x || '').trim()).filter(x => !!x && x !== me))]
}
