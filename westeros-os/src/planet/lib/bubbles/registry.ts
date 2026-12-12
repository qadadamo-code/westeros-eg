// 🫧 **سجلّ الصفحات القابلة للتحويل إلى فقاعة** — بطلب المالك: «كل الصفحات بابل، مش صفحات معيّنة:
// كل صفحة بدون استثناء».
//
// ملفٌّ ساكن بلا استيراد: يقرؤه زرّ الهيدر وطبقة الفقاعات في التخطيط، فلا يضيف لحزمتهما شيئاً.
// المكوّن الحقيقي لكل صفحة `inline` يُحمَّل في `components/bubbles/inlinePages.tsx` عند أوّل فتحٍ للبطاقة فقط.
//
// طريقتان لعرض **نفس الصفحة الحيّة** (لا نسخةٍ مصغّرة):
//  • `inline` — مكوّن الصفحة نفسه (`page.tsx`) يُرسم داخل البطاقة في نفس النافذة (`next/dynamic`):
//    يتشارك المخزن والبثّ مع الصفحة الأصل فلا يكلّف شيئاً تقريباً. **مسموحٌ فقط لصفحةٍ لا تكتب
//    الرابط ولا تقيس نفسها على `<main>`** — وإلا غيّرت شريط العنوان والصفحة الأصل تحتها.
//    `scratchpad/page-bubbles-test.ts` يمشي شجرة استيراد كل صفحة `inline` ويُسقط أي
//    `history.replaceState` · `setUrlParams` · `useSearchParams` · `useShellHeight`… فيها.
//  • `frame` — الصفحة كاملةً في إطار `?embed=1` (نفس آلية الشاشة المقسومة `lib/splitScreen`): لها
//    رابطها وموجّهها و`useSearchParams` الخاصّة بها، فتعمل كل ميزاتها كما هي. لصفحاتٍ تكتب الرابط
//    (زُحل يكتب `?c=` مع كل قناة · الاستوديو يكتب الخليّة والشيت · المهام · الدردشات…)
//    أو تملأ ارتفاع `<main>`. تخطيط الإطار يُسقط القائمة والهيدر والمحرّكات كلها.
//
// **القاعدة: كل صفحةٍ في اللوحة فقاعة.** طبقتان:
//  ١) `BUBBLE_PAGES` — تعريفاتٌ صريحة (معرّفٌ ثابت محفوظ · عنوانٌ في القاموسين · أيقونة · لون · وربما
//     `inline`). لا تُحذف ولا تُعاد تسميتها: معرّفاتها محفوظة على أجهزة المستخدمين.
//  ٢) **البديل العامّ** — أي مسارٍ آخر تحت اللوحة (المالية · الموارد البشرية · الإعدادات · الكافتيريا ·
//     الإنتاج · فرفشة · صفحات فرعية و`[id]` مثل `/clients/123`) يأخذ تعريفاً `frame` بمعرّف
//     `p:` + المسار المُطبَّع (بلا معاملات ولا `#` ولا شرطةٍ أخيرة) ولونٍ محايد. الإطار هو الخيار الآمن
//     لكل صفحةٍ مجهولة: لها رابطها وموجّهها الخاصّان داخل الإطار، والصفحة نفسها تطبّق صلاحيتها.
//     العنوان والأيقونة يُلتقطان من القائمة الجانبية لحظة الإنشاء (`BubbleItem.label`/`icon`).
//  لا فقاعة أبداً لـ`/` ولا للمسارات المخفيّة (`bubblesHiddenOn`) ولا `/api`.

export type BubbleMode = 'inline' | 'frame'

export interface BubbleDef {
  /** معرّفٌ ثابت يُحفظ في التخزين — لا يتغيّر بعد النشر */
  id: string
  /** مسار الصفحة في القائمة الجانبية */
  route: string
  /** مفتاح العنوان (`bubbles.page.<id>`) في القاموسين */
  titleKey: string
  /** اسم أيقونة lucide (يُحلّ إلى المكوّن داخل الطبقة الكسولة وحدها) */
  icon: string
  /** لون الفقاعة — صنفا Tailwind ثابتان (فاتح/داكن) */
  tone: string
  mode: BubbleMode
}

const def = (id: string, route: string, icon: string, tone: string, mode: BubbleMode): BubbleDef =>
  ({ id, route, titleKey: `bubbles.page.${id}`, icon, tone, mode })

export const BUBBLE_PAGES: readonly BubbleDef[] = [
  // Westeros: the chat and the walkie keep Planet's ids and colours; every other page is a generic frame bubble
  def('chats', '/chats', 'MessageSquare', 'bg-emerald-600 dark:bg-emerald-500', 'frame'),
  def('walkie', '/walkie', 'Radio', 'bg-orange-600 dark:bg-orange-500', 'frame'),
]

const BY_ID = new Map(BUBBLE_PAGES.map(d => [d.id, d]))
const BY_ROUTE = new Map(BUBBLE_PAGES.map(d => [d.route, d]))

/** بادئة معرّفات الفقاعات العامّة */
export const GENERIC_PREFIX = 'p:'
/** لون الفقاعة العامّة — محايد */
export const GENERIC_TONE = 'bg-slate-700 dark:bg-slate-600'
/** أيقونة احتياطية لصفحةٍ بلا أيقونةٍ معروفة */
export const GENERIC_ICON = 'AppWindow'
const MAX_ROUTE = 200

/** مسارات لا تظهر عليها الفقاعات أبداً (البوابة · الدخول · الواجهة المبسّطة · العامّة) */
const HIDDEN_PREFIXES = ['/lock', '/welcome', '/setup', '/portal', '/login', '/forgot-password', '/reset-password', '/easy', '/careers', '/p/', '/share', '/public']

export function bubblesHiddenOn(pathname: string | null | undefined): boolean {
  const p = pathname || ''
  return HIDDEN_PREFIXES.some(h => (h.endsWith('/') ? p.startsWith(h) : p === h || p.startsWith(h + '/')))
}

/** المسار بلا معاملات ولا `#` ولا شرطةٍ أخيرة (`/` يبقى `/`) */
export const normalizeRoute = (pathname: string | null | undefined): string =>
  (pathname || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/'

/**
 * مسارٌ صالحٌ لفقاعةٍ عامّة؟ يبدأ بـ`/` · بلا `//` ولا `..` ولا `\` ولا مخطّط (`http:`…) ولا مسافات ·
 * ≤٢٠٠ حرف · ليس `/` ولا مخفيّاً ولا `/api`.
 */
export function isBubbleRoute(route: string): boolean {
  if (typeof route !== 'string' || !route.startsWith('/') || route === '/' || route.length > MAX_ROUTE) return false
  if (route.includes('//') || route.includes('..') || route.includes('\\') || /[\s?#]/.test(route) || /^[a-z][a-z0-9+.-]*:/i.test(route) || route.includes(':')) return false
  if (route !== normalizeRoute(route)) return false
  if (route === '/api' || route.startsWith('/api/')) return false
  return !bubblesHiddenOn(route)
}

const genericDef = (route: string): BubbleDef =>
  ({ id: GENERIC_PREFIX + route, route, titleKey: '', icon: GENERIC_ICON, tone: GENERIC_TONE, mode: 'frame' })

/** تعريف الفقاعة بمعرّفها — الصريح أو العامّ (`p:/…`) بعد التحقّق */
export function bubbleDef(id: string): BubbleDef | undefined {
  if (typeof id !== 'string') return undefined
  const d = BY_ID.get(id)
  if (d) return d
  if (!id.startsWith(GENERIC_PREFIX)) return undefined
  const route = id.slice(GENERIC_PREFIX.length)
  // مسارٌ له تعريفٌ صريح لا يأخذ نسخةً عامّة ثانية (صفحةٌ واحدة = فقاعةٌ واحدة)
  if (BY_ROUTE.has(route) || !isBubbleRoute(route)) return undefined
  return genericDef(route)
}
export const isKnownBubble = (id: string) => !!bubbleDef(id)

/** الصفحة الحالية فقاعةُ أيّ تعريف؟ — الصريح إن وُجد، وإلا العامّ؛ لا شيء لـ`/` أو المخفيّ */
export function bubbleForPath(pathname: string | null | undefined): BubbleDef | undefined {
  const p = normalizeRoute(pathname)
  return BY_ROUTE.get(p) || (isBubbleRoute(p) ? genericDef(p) : undefined)
}

/**
 * 🔐 **الصلاحية** — نفس فحص المسار الذي يطبّقه التخطيط على الرابط المباشر (`canAccessPath`،
 * وهو ما يُخفي بند القائمة ويعيد من يكتب الرابط إلى الرئيسية). يُمرَّر من الخارج فيبقى هذا
 * الملف بلا استيراد. فقاعةٌ لصفحةٍ ممنوعة — صريحةً أو عامّة — لا تُنشأ ولا تُستعاد.
 */
export function bubbleAllowed(id: string, canAccess: (route: string) => boolean): boolean {
  const d = bubbleDef(id)
  return !!d && canAccess(d.route)
}

export const allowedBubblePages = (canAccess: (route: string) => boolean): BubbleDef[] =>
  BUBBLE_PAGES.filter(d => canAccess(d.route))
