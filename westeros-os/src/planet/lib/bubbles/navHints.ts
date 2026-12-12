// 🫧 **اسم وأيقونة الفقاعة العامّة** — من القائمة الجانبية نفسها.
//
// فقاعةٌ لصفحةٍ خارج `BUBBLE_PAGES` (`p:/…`) لا مفتاح قاموسٍ لها ولا أيقونة: تأخذهما من بند القائمة
// الذي يقود إلى مسارها، لحظة الإنشاء، فيُحفظان في `BubbleItem.label`/`icon`. القائمة الجانبية تنشر هنا
// بنودها الظاهرة (`publishNavHints`)، وزرّ الهيدر وأيقونة الصفّ يقرآن منها. ملفٌّ ساكن بلا استيراد.
//
// ترتيب الحلّ: بند القائمة المطابق للمسار تماماً (الاسم العربي الخام — يُترجم عند الرسم بـ`navLabel`) ·
// ما مُرِّر صراحةً (عنوان الهيدر) · بندٌ أب (`/clients` لـ`/clients/123`: أيقونته واسمه · الباقي) ·
// عنوان المستند بلا « — Planet CRM» · وإلا لا شيء (الطبقة تعرض المسار).
import { normalizeRoute } from './registry'
import { safeIcon, safeLabel, titleFromDocument } from './model'

export interface NavHint { href: string; label: string; icon?: string }

let hints = new Map<string, NavHint>()

/** القائمة الجانبية تنشر بنودها الظاهرة (بعد الصلاحية) — تُستبدل كاملةً مع كل تغيّر */
export function publishNavHints(list: readonly NavHint[]) {
  const next = new Map<string, NavHint>()
  for (const h of list) if (h && typeof h.href === 'string' && h.href.startsWith('/') && h.label) next.set(normalizeRoute(h.href), h)
  hints = next
}

/** بند القائمة المطابق تماماً، وإلا أطول بندٍ أبٍ للمسار */
export function navHintFor(route: string, from: ReadonlyMap<string, NavHint> = hints): { exact?: NavHint; parent?: NavHint } {
  const r = normalizeRoute(route)
  const exact = from.get(r)
  if (exact) return { exact }
  let parent: NavHint | undefined
  for (const [href, h] of from) {
    if (href !== '/' && r.startsWith(href + '/') && (!parent || href.length > normalizeRoute(parent.href).length)) parent = h
  }
  return parent ? { parent } : {}
}

export interface BubbleMeta { label?: string; icon?: string }

/**
 * عنوان وأيقونة فقاعةٍ عامّة لحظة إنشائها. `label`/`icon` الممرَّران (من صفّ القائمة نفسه أو عنوان
 * الهيدر) · `docTitle` = `document.title` · `localize(href, ar)` = `navLabel(locale, …)` لاسم البند الأب.
 */
export function resolveBubbleMeta(route: string, opts: {
  label?: string; icon?: string; docTitle?: string | null; localize?: (href: string, ar: string) => string
  hints?: ReadonlyMap<string, NavHint>
} = {}): BubbleMeta {
  const { exact, parent } = navHintFor(route, opts.hints)
  const icon = safeIcon(opts.icon) || safeIcon(exact?.icon) || safeIcon(parent?.icon)
  let label = safeLabel(exact?.label) || safeLabel(opts.label)
  if (!label && parent) {
    const rest = normalizeRoute(route).slice(normalizeRoute(parent.href).length + 1)
    label = titleFromDocument(opts.docTitle) || safeLabel(`${opts.localize ? opts.localize(parent.href, parent.label) : parent.label} · ${rest}`)
  }
  if (!label) label = titleFromDocument(opts.docTitle)
  return { ...(label ? { label } : {}), ...(icon ? { icon } : {}) }
}

/** للاختبار */
export const __navHints = () => hints
