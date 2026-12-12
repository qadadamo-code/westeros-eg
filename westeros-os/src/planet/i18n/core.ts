// Planet CRM i18n engine, reduced for Westeros: Arabic only, dictionaries registered by the copied parts.
export type Locale = 'ar' | 'en'
export type TKey = string
export type PKey = string
export type Vars = Record<string, string | number | null | undefined>
const AR: Record<string, unknown> = {}
export function registerArPart(part: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(part)) {
    const cur = AR[k]
    AR[k] = cur && typeof cur === 'object' && v && typeof v === 'object' ? { ...(cur as object), ...(v as object) } : v
  }
}
function lookup(dict: unknown, key: string): unknown {
  let cur: unknown = dict
  for (const part of key.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}
export function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (m, k: string) => { const v = vars[k]; return v === undefined || v === null ? m : String(v) })
}
export function rawString(_l: Locale, key: string): string {
  const v = lookup(AR, key)
  if (typeof v === 'string') return v
  if (v && typeof v === 'object' && typeof (v as { other?: unknown }).other === 'string') return (v as { other: string }).other
  return key
}
export function translate(locale: Locale, key: TKey, vars?: Vars): string { return interpolate(rawString(locale, key), vars) }
const RULES = new Intl.PluralRules('ar')
export function plural(_l: Locale, key: PKey, n: number, vars?: Vars): string {
  const v = lookup(AR, key) as Record<string, string> | undefined
  const s = v && typeof v === 'object' ? (v[RULES.select(n)] ?? v.other ?? key) : key
  return interpolate(s, { n, ...(vars || {}) })
}
export const INTL_TAG = 'ar-EG'
export const formatNumber = (_l: Locale, n: number, opts?: Intl.NumberFormatOptions) => n.toLocaleString(INTL_TAG, opts)
export const formatDate = (_l: Locale, d: Date | string | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(d).toLocaleDateString(INTL_TAG, { timeZone: 'Africa/Cairo', ...opts })
export const formatTime = (_l: Locale, d: Date | string | number, opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }) => new Date(d).toLocaleTimeString(INTL_TAG, { timeZone: 'Africa/Cairo', ...opts })
export function timeAgo(_l: Locale, iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return ''
  const s = Math.max(0, (now.getTime() - Date.parse(iso)) / 1000)
  if (s < 60) return 'الآن'
  if (s < 3600) return `منذ ${Math.round(s / 60)} د`
  if (s < 86400) return `منذ ${Math.round(s / 3600)} س`
  return formatDate('ar', iso, { day: 'numeric', month: 'short' })
}
