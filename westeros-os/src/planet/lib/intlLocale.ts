// 🔢 **تنسيق الأرقام والتواريخ بلغة المشاهد** — بديل `'ar-EG'` المكتوب يدوياً في ~٧٠٠ موضع.
//
// • العربية: `intlTag()` = `'ar-EG'` حرفياً ⇒ المخرَج **مطابقٌ بايتاً ببايت** لما قبل.
// • الإنجليزية: `INTL_TAG.en` (`en-GB`) ⇒ أرقامٌ لاتينية وأسماء أشهرٍ إنجليزية.
// • الخادم (لا `document`): العربية دائماً — لا لغة طلبٍ هنا، ولقطة الترطيب عربية.
// • المتصفّح: يقرأ `<html lang>` (يضبطه سكربت الإقلاع و`setLocale` فوراً) — **بعد الترطيب
//   فقط**: أثناء رسم الترطيب يعيد العربية كلقطة خادم `useLocale()`، فلا عدم تطابق نصّ؛ ثم
//   يعيد `useT()`/`useLocale()` رسم المشتركين (ومن تحتهم) بالإنجليزية فوراً.
//   مكوّنٌ مستقلّ لا أب له يشترك يستعمل `useIntlTag()` من `@/i18n/client`.
// • بلا React ولا قاموس ⇒ آمنٌ للاستيراد من أي ملف (خادم/عميل/اختبار) ولا يثقل الحزمة.
//
// ما يبقى `'ar-EG'` عمداً يُعلَّم `// i18n-keep`: نصٌّ يُحفظ في المخزن/القاعدة، رسائل صادرة
// (واتساب/بريد/Slack/إشعارات خادم)، موجّهات الذكاء، مستندات العملاء بلا نسخة إنجليزية،
// مفاتيح الفرز والمقارنة، وكل كودٍ على الخادم بلا لغة طلب.
import { INTL_TAG, type Locale } from '@planet/i18n/config'

/** وسم العربية بأرقامٍ لاتينية (أشهرٌ عربية) — بعض الشاشات تختاره عمداً */
export const AR_LATN_TAG = 'ar-EG-u-nu-latn' // i18n-keep: المصدر

let hydrated = false
/** يُستدعى من اشتراك `useLocale()` الأوّل (بعد رسم الترطيب) — راجع `src/i18n/client.ts` */
export const markLocaleHydrated = (): void => { hydrated = true }
/** للاختبار وحده */
export const __setLocaleHydratedForTest = (v: boolean): void => { hydrated = v }

/** لغة المشاهد الآن: الخادم/الترطيب ⇒ `ar`، وإلا `<html lang>` */
export function viewerLocale(): Locale {
  if (!hydrated || typeof document === 'undefined') return 'ar'
  return document.documentElement?.getAttribute('lang') === 'en' ? 'en' : 'ar'
}

/** وسم `Intl` للمشاهد: `'ar-EG'` بالعربية، `'en-GB'` بالإنجليزية */
export const intlTag = (locale?: Locale): string => INTL_TAG[locale ?? viewerLocale()]

/** مثل `intlTag()` لكن العربية بأرقامٍ لاتينية (`ar-EG-u-nu-latn`) — بديل ذلك الوسم المكتوب يدوياً */
export const intlTagLatn = (locale?: Locale): string => ((locale ?? viewerLocale()) === 'en' ? INTL_TAG.en : AR_LATN_TAG)

// ⚡ منسّقاتٌ مخبّأة: إنشاء `Intl.NumberFormat`/`DateTimeFormat` مكلفٌ، و`toLocaleString(tag, opts)`
// ينشئ واحداً في كل نداء. المفتاح = الوسم + الخيارات.
const MAX_CACHE = 300
const numCache = new Map<string, Intl.NumberFormat>()
const dtCache = new Map<string, Intl.DateTimeFormat>()
const keyOf = (tag: string, opts?: object) => (opts ? tag + '|' + JSON.stringify(opts) : tag)

export function numberFormat(tag: string, opts?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = keyOf(tag, opts)
  let f = numCache.get(k)
  if (!f) {
    if (numCache.size >= MAX_CACHE) numCache.clear()
    f = new Intl.NumberFormat(tag, opts)
    numCache.set(k, f)
  }
  return f
}

export function dateTimeFormat(tag: string, opts?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = keyOf(tag, opts)
  let f = dtCache.get(k)
  if (!f) {
    if (dtCache.size >= MAX_CACHE) dtCache.clear()
    f = new Intl.DateTimeFormat(tag, opts)
    dtCache.set(k, f)
  }
  return f
}

/** للاختبار: حجم المخبأ */
export const __intlCacheSize = (): number => numCache.size + dtCache.size

/** `n.toLocaleString('ar-EG', opts)` بلغة المشاهد — `null`/`NaN` ⇒ `String(n)` كما يفعل الأصل */
export function fmtNum(n: number | null | undefined, opts?: Intl.NumberFormatOptions, locale?: Locale): string {
  if (typeof n !== 'number') return String(n)
  try { return numberFormat(intlTag(locale), opts).format(n) } catch { return String(n) }
}

/**
 * مبلغٌ بالجنيه: العربية `«١٬٢٠٠ ج.م»`، الإنجليزية `«EGP 1,200»`. للشاشات فقط — الرسائل الصادرة
 * والمستندات تبقى بنصّها العربي.
 */
export function fmtMoney(n: number | null | undefined, opts?: Intl.NumberFormatOptions & { currency?: 'EGP' | 'USD' }, locale?: Locale): string {
  const l = locale ?? viewerLocale()
  const { currency = 'EGP', ...rest } = opts || {}
  const v = fmtNum(Number(n) || 0, Object.keys(rest).length ? rest : undefined, l)
  if (l === 'en') return `${currency} ${v}`
  return currency === 'USD' ? `${v} $` : `${v} ج.م`
}

const asDate = (d: Date | string | number): Date => (d instanceof Date ? d : new Date(d))

// خيارات `toLocaleDateString`/`toLocaleTimeString` الافتراضية (ECMA-402 ToDateTimeOptions) —
// فيُعطي المنسّق المخبّأ نفس نصّ النداء الأصلي حرفاً بحرف (يفرضه scratchpad/intl-locale-test.ts).
type DTO = Intl.DateTimeFormatOptions & { dayPeriod?: unknown; fractionalSecondDigits?: unknown }
const hasAny = (o: DTO, ks: (keyof DTO)[]) => ks.some(k => o[k] !== undefined)
const DATE_KEYS: (keyof DTO)[] = ['weekday', 'year', 'month', 'day']
const TIME_KEYS: (keyof DTO)[] = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits']
function withDefaults(o: DTO | undefined, required: 'date' | 'time'): Intl.DateTimeFormatOptions {
  const opts: DTO = o || {}
  if (opts.dateStyle !== undefined || opts.timeStyle !== undefined) return opts
  if (hasAny(opts, required === 'date' ? DATE_KEYS : TIME_KEYS)) return opts
  return required === 'date'
    ? { ...opts, year: 'numeric', month: 'numeric', day: 'numeric' }
    : { ...opts, hour: 'numeric', minute: 'numeric', second: 'numeric' }
}

/**
 * `date.toLocaleDateString('ar-EG', opts)` بلغة المشاهد — بمنسّقٍ مخبّأ. ⚠️ نفس دلالة
 * `toLocaleDateString` (لا تضيف منطقةً زمنية — `timeZone: 'Africa/Cairo'` يُمرَّر كما كان).
 */
export function fmtDate(d: Date | string | number, opts?: Intl.DateTimeFormatOptions, locale?: Locale): string {
  const date = asDate(d)
  if (!Number.isFinite(date.getTime())) return 'Invalid Date'
  return dateTimeFormat(intlTag(locale), withDefaults(opts, 'date')).format(date)
}

/** `date.toLocaleTimeString('ar-EG', opts)` بلغة المشاهد — بمنسّقٍ مخبّأ */
export function fmtTime(d: Date | string | number, opts?: Intl.DateTimeFormatOptions, locale?: Locale): string {
  const date = asDate(d)
  if (!Number.isFinite(date.getTime())) return 'Invalid Date'
  return dateTimeFormat(intlTag(locale), withDefaults(opts, 'time')).format(date)
}

/** `new Intl.DateTimeFormat('ar-EG', opts).format(d)` بلغة المشاهد — بمنسّقٍ مخبّأ */
export function fmtDateTime(d: Date | string | number, opts?: Intl.DateTimeFormatOptions, locale?: Locale): string {
  return dateTimeFormat(intlTag(locale), opts).format(asDate(d))
}

/**
 * بديل `const nf = new Intl.NumberFormat('ar-EG', opts)` على مستوى الوحدة: الثابت كان يُجمِّد
 * اللغة لحظة الاستيراد؛ هذا يقرأ لغة المشاهد عند كل `format` (والمنسّق نفسه مخبّأ).
 */
export const liveNumberFormat = (opts?: Intl.NumberFormatOptions) => ({
  format: (n: number | bigint): string => numberFormat(intlTag(), opts).format(n),
})

/** بديل `const df = new Intl.DateTimeFormat('ar-EG', opts)` على مستوى الوحدة */
export const liveDateTimeFormat = (opts?: Intl.DateTimeFormatOptions) => ({
  format: (d?: Date | number): string => dateTimeFormat(intlTag(), opts).format(d),
})
