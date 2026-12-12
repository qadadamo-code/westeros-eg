// 🪟 **الشاشة المقسومة العامّة** — «بدي أفتح شاشتين جنب بعض… أختار أي صفحة
import '@planet/i18n/parts/layout.ar'
// تنفتح جنب الصفحة اللي فاتحها… لكل الصفحات… بالسحب يمين أو يسار، أو أفقي».
//
// الصفحة الثانية **إطارٌ (`iframe`) لنفس الموقع** بعلامة `?embed=1`: الطريقة
// الوحيدة التي تغطّي كل الصفحات بلا لمس أيٍّ منها. والجلسة نفسها (نفس الأصل:
// نفس الكوكيز ونفس `localStorage`)، وفحص المسار في `layout` يعمل داخله أيضاً.
//
// هذا الملف حالةٌ صغيرة مشتركة بين زرّ الهيدر وإطار التقسيم (بلا Zustand كي لا
// تُكتب في مخزن الجلسة المشترك مع الإطار نفسه)، وتُحفظ **لكل مستخدم** محلياً.

import { planetHref } from '@planet/lib/env'

/** Westeros runs under a base path (/app): strip it from browser paths so the router sees its own paths */
export const APP_BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
export function stripBase(p: string): string {
  if (APP_BASE && (p === APP_BASE || p.startsWith(APP_BASE + '/') || p.startsWith(APP_BASE + '?'))) return p.slice(APP_BASE.length) || '/'
  return p
}
/** this page's router path (no base) */
export const herePath = (): string => typeof window === 'undefined' ? '/' : stripBase(window.location.pathname) + window.location.search + window.location.hash

export type SplitSide = 'right' | 'left' | 'top' | 'bottom'

export interface SplitState {
  open: boolean
  /** رابط الصفحة الثانية الحالي (بلا `embed`) — يتبع تنقّلها داخل الإطار */
  url: string
  /** موضع الصفحة الثانية **بصرياً** */
  side: SplitSide
  /** حصّة الصفحة الثانية من المساحة 0.2–0.8 */
  ratio: number
}

export const MIN_RATIO = 0.2
export const MAX_RATIO = 0.8
export const SPLIT_MSG = 'planet:split-nav'

const DEFAULT: SplitState = { open: false, url: '/orders', side: 'left', ratio: 0.5 }

let state: SplitState = DEFAULT
let userKey = ''
let pickerOpen = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

const lsKey = (uid: string) => `planet.splitScreen.${uid}`

export function subscribeSplit(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
export const getSplit = () => state
export const getSplitPicker = () => pickerOpen

/** يُحمَّل مرّةً لكل مستخدم — الجهاز الواحد قد يدخله أكثر من موظف */
export function loadSplitFor(uid: string) {
  if (!uid || uid === userKey) return
  userKey = uid
  let next = DEFAULT
  try {
    const raw = JSON.parse(localStorage.getItem(lsKey(uid)) || 'null')
    if (raw && typeof raw === 'object') {
      next = {
        open: !!raw.open,
        url: safeSplitPath(raw.url) || DEFAULT.url,
        side: (['right', 'left', 'top', 'bottom'] as const).includes(raw.side) ? raw.side : DEFAULT.side,
        ratio: clampRatio(Number(raw.ratio)),
      }
    }
  } catch { /* تخزينٌ تالف أو محجوب — الافتراضي */ }
  state = next
  emit()
}

export function setSplit(patch: Partial<SplitState>) {
  state = { ...state, ...patch }
  if (userKey) {
    try { localStorage.setItem(lsKey(userKey), JSON.stringify(state)) } catch { /* بلا تخزين: يعمل ولا يُتذكَّر */ }
  }
  emit()
}

export function setSplitPicker(v: boolean) { pickerOpen = v; emit() }

// 🔁 رقم «تحميلٍ صريح» للإطار: يزيد حين **يختار** المستخدم صفحةً فقط. تتبّعُ
// تنقّله الداخلي يحدّث `url` بلا زيادة — وإلا أُعيد تحميل الإطار مع كل نقرة فيه
let frameRev = 0
export const getSplitRev = () => frameRev

/** يفتح الشاشة المقسومة على مسارٍ (بعد فحصه) — `false` إن رُفض المسار */
export function openSplitAt(path: string): boolean {
  const safe = safeSplitPath(path)
  if (!safe) return false
  frameRev++
  pickerOpen = false
  setSplit({ open: true, url: safe })
  return true
}

export const clampRatio = (r: number) =>
  Number.isFinite(r) ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, r)) : 0.5

export const isRow = (s: SplitSide) => s === 'right' || s === 'left'
export const oppositeSide = (s: SplitSide): SplitSide =>
  ({ right: 'left', left: 'right', top: 'bottom', bottom: 'top' } as const)[s]
/** تبديل الاتجاه يحفظ «الأوّل/الأخير»: يمين↔فوق · يسار↔تحت */
export const rotateSide = (s: SplitSide): SplitSide =>
  ({ right: 'top', top: 'right', left: 'bottom', bottom: 'left' } as const)[s]

/** مساراتٌ لا تُفتح في الإطار: الدخول وبوابة العميل ومسارات الخادم */
const BLOCKED = ['/login', '/forgot-password', '/portal', '/api', '/privacy', '/terms', '/lock', '/welcome', '/setup']

/**
 * 🔐 يقبل مساراً داخلياً وحده — يرفض الروابط الخارجية (`//` و`http:` لأصلٍ آخر)
 * ومسارات الدخول/البوابة، ويُسقط علامة `embed` (تُضاف عند العرض فقط).
 */
export function safeSplitPath(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let s = input.trim()
  if (!s) return null
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s)
      if (typeof window === 'undefined' || u.origin !== window.location.origin) return null
      s = u.pathname + u.search + u.hash
    }
  } catch { return null }
  if (!s.startsWith('/')) s = '/' + s
  s = stripBase(s)
  if (s.startsWith('//') || s.includes('\\')) return null
  let u: URL
  try { u = new URL(s, 'http://x') } catch { return null }
  const path = u.pathname.replace(/\/+$/, '') || '/'
  if (path === '/' || BLOCKED.some(b => path === b || path.startsWith(b + '/'))) return null
  u.searchParams.delete('embed')
  const q = u.searchParams.toString()
  return path + (q ? `?${q}` : '') + u.hash
}

/** رابط الإطار الفعلي — نفس المسار مع `embed=1` */
export function embedSrc(path: string): string {
  const u = new URL(path, 'http://x')
  u.searchParams.set('embed', '1')
  return planetHref(u.pathname + u.search + u.hash)
}

/**
 * 🪆 هل هذه الصفحة **داخل** شاشةٍ مقسومة؟ — إطارٌ من نفس الأصل، أو علامة
 * `embed=1`. والإطار وحده يكفي: التنقّل داخله يُسقط العلامة من الرابط، فلا
 * يُعتمد عليها وحدها.
 */
export function detectEmbedded(): boolean {
  if (typeof window === 'undefined') return false
  try { if (new URLSearchParams(window.location.search).get('embed') === '1') return true } catch { /* لا شيء */ }
  try {
    if (window.self === window.top) return false
    return window.parent.location.origin === window.location.origin
  } catch { return false }   // أصلٌ آخر يؤطّرنا — لسنا شاشةً مقسومة
}
