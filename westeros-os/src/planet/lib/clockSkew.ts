// ⏰ ساعة الجهاز مقابل ساعة الخادم.
//
// كل بصمةٍ في النظام تُختَم بـ`new Date()` على **جهاز من بصم** — وهذا مقصود:
// «`startedAt` لحظة الضغط لا لحظة نجاح الشبكة» (قاعدةٌ قائمة في `punchQueue`)،
// فالبصمة تُسجَّل ولو انقطعت الشبكة. لكن ثمنه أن **ساعةً خاطئة على جهازٍ واحد
// تكتب وقتاً خاطئاً في سجلٍّ يقرؤه الجميع**: يبصم زميلٌ ساعته متقدّمة نصف
// ساعة، فيظهر لبقيّة الفريق أن الجلسة «بدأت في المستقبل» والعدّاد صفرٌ جامد،
// وتُحتسب له دقائق لم يعملها إن أقفلها جهازٌ آخر.
//
// والعلاج ليس إلغاء ختم الجهاز (يكسر العمل بلا شبكة) بل **تصحيحه**: نتعلّم
// فارق الساعتين من ترويسة `Date` في أي ردٍّ من خادمنا — ونبضة المزامنة تصل كل
// عشر ثوانٍ أصلاً فلا طلبَ إضافي — ثم نختم بالوقت المصحَّح.
//
// ⚠️ وما لم يُتعلَّم الفارق بعد **لا يُخترَع**: تُستعمل ساعة الجهاز كما كانت
// حرفياً (`known=false`)، فلا يتغيّر سلوك أي جهازٍ لم يصله ردٌّ من الخادم.

/** فوقه يُقال للمستخدم إن ساعته خاطئة — أقلّ منه ضجيجُ شبكةٍ لا خطأ ساعة */
export const SKEW_WARN_MS = 90 * 1000

/**
 * فارق الساعتين من ترويسة `Date`.
 *
 * الترويسة تصف لحظة **توليد الردّ** على الخادم، وقد وصلت بعد نصف رحلةٍ تقريباً
 * — فتُصحَّح بنصف زمن الذهاب والإياب. ودقّتها ثانيةٌ واحدة (`HTTP-date` بلا
 * كسور) وهذا يكفي لعتبةٍ بالدقائق.
 *
 * وترويسةٌ غائبة أو غير صالحة تُرجع `null` — **لا صفراً**: الصفر يعني «ساعتك
 * مضبوطة» وهو ادّعاءٌ لا دليل عليه.
 */
export function skewFrom(
  dateHeader: string | null | undefined,
  sentAtMs: number,
  receivedAtMs: number,
): number | null {
  if (!dateHeader) return null
  const server = Date.parse(dateHeader)
  if (!Number.isFinite(server)) return null
  if (!Number.isFinite(sentAtMs) || !Number.isFinite(receivedAtMs)) return null
  const rtt = Math.max(0, receivedAtMs - sentAtMs)
  // رحلةٌ طويلة جداً تجعل التقدير رديئاً — تُهمَل بدل أن تُفسد الفارق
  if (rtt > 10_000) return null
  return Math.round(server + rtt / 2 - receivedAtMs)
}

/** هل الفارق يستحقّ أن يُقال لصاحبه؟ */
export const isSkewed = (skew: number | null): boolean =>
  skew !== null && Math.abs(skew) >= SKEW_WARN_MS

/** «متقدّمة ٢٦ دقيقة» / «متأخرة ٣ دقائق» — بلا كسورٍ لا تعني القارئ */
export function skewLabel(skew: number | null): string {
  if (skew === null) return ''
  const abs = Math.abs(skew)
  const mins = Math.round(abs / 60000)
  const unit = mins >= 60
    ? `${Math.round(mins / 6) / 10} ساعة`
    : `${mins} دقيقة`
  // `skew` موجب ⇒ الخادم أحدث ⇒ ساعة الجهاز **متأخرة**
  return skew > 0 ? `ساعة جهازك متأخرة ${unit}` : `ساعة جهازك متقدّمة ${unit}`
}

// ── الحالة الحيّة (متصفّح) ──────────────────────────────────────────────────
let offsetMs = 0
let learned = false

/** يُستدعى بردّ أي نداءٍ لخادمنا — نبضة المزامنة تكفي وحدها */
export function learnServerClock(res: { headers: { get(name: string): string | null } } | null | undefined, sentAtMs: number): void {
  try {
    const s = skewFrom(res?.headers?.get('date'), sentAtMs, Date.now())
    if (s === null) return
    offsetMs = s
    learned = true
  } catch { /* ترويسة محجوبة أو ردٌّ غير قياسي — تبقى ساعة الجهاز */ }
}

/** الفارق المعروف، أو `null` إن لم يصل ردٌّ صالح بعد */
export const clockSkewMs = (): number | null => (learned ? offsetMs : null)

/** الآن **بساعة الخادم** — وساعة الجهاز إن لم يُعرف الفارق بعد */
export const serverNow = (): number => Date.now() + (learned ? offsetMs : 0)

/** ختمُ اللحظة لكل ما يُسجَّل ويقرؤه غيرُ صاحبه (البصمات أولاً) */
export const nowIso = (): string => new Date(serverNow()).toISOString()

/** للاختبار وحده — يُعيد الحالة كما كانت قبل أي تعلُّم */
export function __resetClockSkew(): void { offsetMs = 0; learned = false }
