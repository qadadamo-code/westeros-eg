// 📅 منطق التقويم الخالص لمنتقي التاريخ/الوقت (`components/ui/date-time-picker`).
//
// كل الحساب هنا على **سلاسل نصية** بصيغ حقول المتصفح نفسها
// (`YYYY-MM-DD` · `HH:mm[:ss]` · `YYYY-MM-DDTHH:mm`) وبحساب UTC البحت، فلا تنزلق
// المنطقة الزمنية للجهاز في شبكة الشهر. و«اليوم/الآن» وحدهما يُحسبان بتوقيت
// القاهرة (`Africa/Cairo`) عبر `Intl` — للعرض والتمييز في المنتقي فقط، ولا يغيّر
// هذا أي افتراضٍ «اليوم» تبنيه الصفحات نفسها.

export const CAIRO_TZ = 'Africa/Cairo'

export const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] as const // i18n-keep
/** بترتيب `getUTCDay()` (٠ = الأحد) */
export const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const // i18n-keep
export const AR_WEEKDAYS_SHORT = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'] as const // i18n-keep
/** الأسبوع في مصر يبدأ السبت */
export const WEEK_START = 6

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩' // i18n-keep
export const arDigits = (s: string | number) => String(s).replace(/[0-9]/g, d => AR_DIGITS[+d])

const pad = (n: number) => String(n).padStart(2, '0')
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export interface YMD { y: number; m: number /* 0-11 */; d: number }

export function parseISODate(s: string | undefined | null): YMD | null {
  const m = DATE_RE.exec((s || '').slice(0, 10))
  if (!m) return null
  const y = +m[1], mo = +m[2] - 1, d = +m[3]
  const dt = new Date(Date.UTC(y, mo, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo || dt.getUTCDate() !== d) return null
  return { y, m: mo, d }
}

export const toISODate = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m, d))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function addDays(iso: string, n: number): string {
  const p = parseISODate(iso)
  if (!p) return iso
  return toISODate(p.y, p.m, p.d + n)
}

/** يزيح شهراً مع قصّ اليوم لآخر الشهر الهدف (٣١ يناير + ١ → ٢٨/٢٩ فبراير) */
export function addMonths(iso: string, n: number): string {
  const p = parseISODate(iso)
  if (!p) return iso
  const last = new Date(Date.UTC(p.y, p.m + n + 1, 0)).getUTCDate()
  return toISODate(p.y, p.m + n, Math.min(p.d, last))
}

export const weekdayOf = (iso: string) => {
  const p = parseISODate(iso)
  return p ? new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay() : -1
}

export interface GridCell { iso: string; day: number; inMonth: boolean }

/** شبكة شهرٍ ثابتة ٦×٧ تبدأ بـ`weekStart` (السبت افتراضياً) */
export function monthGrid(year: number, month: number, weekStart = WEEK_START): GridCell[] {
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const lead = (firstDow - weekStart + 7) % 7
  const cells: GridCell[] = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(Date.UTC(year, month, 1 - lead + i))
    cells.push({
      iso: `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`,
      day: dt.getUTCDate(),
      inMonth: dt.getUTCMonth() === month,
    })
  }
  return cells
}

/** رؤوس الأعمدة بالترتيب الذي تبدأ به الشبكة */
export const weekdayHeaders = (weekStart = WEEK_START) =>
  Array.from({ length: 7 }, (_, i) => AR_WEEKDAYS_SHORT[(weekStart + i) % 7])

function cairoParts(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CAIRO_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (t: string) => parts.find(p => p.type === t)?.value || '00'
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') === '24' ? '00' : get('hour'), mi: get('minute') }
}

/** تاريخ اليوم في القاهرة `YYYY-MM-DD` */
export function cairoToday(now: Date = new Date()): string {
  const p = cairoParts(now)
  return `${p.y}-${p.mo}-${p.d}`
}

/** الساعة الآن في القاهرة `HH:mm` */
export function cairoNowTime(now: Date = new Date()): string {
  const p = cairoParts(now)
  return `${p.h}:${p.mi}`
}

/** «الأربعاء ١ أكتوبر» — والسنة تُلحق فقط إن خالفت `currentYear` */
export function formatArabicDate(iso: string, currentYear?: number): string {
  const p = parseISODate(iso)
  if (!p) return ''
  const wd = AR_WEEKDAYS[new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay()]
  const base = `${wd} ${arDigits(p.d)} ${AR_MONTHS[p.m]}`
  return currentYear === p.y ? base : `${base} ${arDigits(p.y)}`
}

/** هل التاريخ خارج [min, max] — المقارنة نصّية آمنة لصيغة ISO */
export function outOfRange(iso: string, min?: string, max?: string): boolean {
  if (min && parseISODate(min) && iso < min.slice(0, 10)) return true
  if (max && parseISODate(max) && iso > max.slice(0, 10)) return true
  return false
}

/** يقصّ التاريخ ليقع داخل [min, max] */
export function clampDate(iso: string, min?: string, max?: string): string {
  if (min && parseISODate(min) && iso < min.slice(0, 10)) return min.slice(0, 10)
  if (max && parseISODate(max) && iso > max.slice(0, 10)) return max.slice(0, 10)
  return iso
}

/** يفصل قيمة `datetime-local` إلى تاريخ ووقت (يحفظ الثواني إن وُجدت) */
export function splitDateTime(v: string | undefined | null): { date: string; time: string } {
  const s = v || ''
  const i = s.indexOf('T')
  if (i < 0) return { date: parseISODate(s) ? s.slice(0, 10) : '', time: '' }
  return { date: s.slice(0, i), time: s.slice(i + 1) }
}

export const joinDateTime = (date: string, time: string) => (date && time ? `${date}T${time}` : '')
