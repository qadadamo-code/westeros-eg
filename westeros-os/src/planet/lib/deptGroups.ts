// 🗂️ أقسام الفريق — التسمية والأيقونة واللون والترتيب في موضعٍ واحد
//
// 🔴 لماذا ملفٌّ مستقلّ؟ لأن `DayTaskRoster` كان يحمل نسخته المحلّية من هذه
// القوائم وفيها **١٢ قسماً** بينما نوع `Department` في `types/index.ts` يعرّف
// **١٤**. والترتيب كان يُستعمل قائمةَ سماحٍ (`order.filter(d => byDept.has(d))`)،
// فالقسم الذي لا يُذكر فيها **يختفي من لوحة المهام كلّها بلا كلمة** — لا صفّ
// ولا عنوان ولا عدّاد. وهذا سبب «قسم التطوير كله مش ظاهر في المهام»:
// `development` و`hr` قسمان شرعيّان في النوع، ويعرفهما الملفّ الوظيفي
// والطلبات الإدارية والمشكلات والإشعارات — ولا تعرفهما لوحة المهام وحدها.
//
// والدرس أعمّ من إضافة مفتاحين: **قائمة السماح تُسقط ما لا تعرفه صامتاً**، فأيّ
// قسمٍ يُضاف غداً كان سيختفي بنفس الطريقة. `orderDepts` تجعل الترتيب ترتيباً
// لا تصفية: المعروف بترتيب خط الإنتاج، ثمّ **كلّ ما بقي** مرتَّباً، ثمّ «أخرى».

import { DEPT_COLORS } from '@planet/lib/data'
import '@planet/i18n/parts/staff.ar.d/staffDept'
import { tNow } from '@planet/i18n/now'

/** موظفٌ باسمٍ حرّ لا يعرفه الروستر — لا قسمَ له أصلاً */
export const OTHER_DEPT = '__other__'

/** ترتيب خط الإنتاج: المحتوى ← التصميم ← الموشن ← المونتاج ← التصوير… */
export const DEPT_ORDER = [
  'management', 'account_management', 'content', 'graphic_design', 'motion',
  'video_editing', 'photography', 'ads', 'development', 'moderation',
  'finance', 'hr', 'admin', 'internship',
]

/**
 * 🏷️ أسماء الأقسام **كما سمّاها الكود** — لا تُعدَّل أبداً. الإدارة تعيد
 * تسميتها من «الأقسام والمناصب» (`lib/labelOverrides`)، فيُعاد بناء
 * `DEPT_LABELS_CORE`/`DEPT_LABELS` **في مكانهما** من هذه + التعديلات.
 */
export const DEFAULT_DEPT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  get management() { return tNow('staffDept.management') }, get account_management() { return tNow('staffDept.accountManagement') },
  get content() { return tNow('staffDept.content') }, get graphic_design() { return tNow('staffDept.design') },
  get motion() { return tNow('staffDept.motionGraphics') }, get video_editing() { return tNow('staffDept.videoEditing') },
  get photography() { return tNow('staffDept.photography') }, get ads() { return tNow('staffDept.ads') },
  get development() { return tNow('staffDept.planningStrategy') }, get moderation() { return tNow('staffDept.publishingScheduling') },
  get finance() { return tNow('staffDept.finance') }, get hr() { return tNow('staffDept.hr') },
  get admin() { return tNow('staffDept.administration') }, get internship() { return tNow('staffDept.internship') },
})

/**
 * الأقسام الحقيقية وحدها (بلا «أخرى») — لقوائم الاختيار. **نسخةٌ واحدة للنظام
 * كلّه**: كانت كل صفحة تحمل قاموسها (١٢ نسخة بأسماء مختلفة: «التصميم» هنا
 * و«التصميم الجرافيكي» هناك، و«المودريشن» مقابل «النشر والجدولة»)، فإعادة
 * التسمية من مكانٍ واحد لم تكن ممكنة أصلاً.
 */
export const DEPT_LABELS_CORE: Record<string, string> = { ...DEFAULT_DEPT_LABELS }

export const DEPT_LABELS: Record<string, string> = {
  ...DEFAULT_DEPT_LABELS,
  [OTHER_DEPT]: tNow('staffDept.other'),
}

export const DEPT_ICONS: Record<string, string> = {
  management: '🏛️', account_management: '🤝',
  content: '✍️', graphic_design: '🎨',
  motion: '🎞️', video_editing: '✂️',
  photography: '📸', ads: '📣',
  development: '🧭', moderation: '📅',
  finance: '💰', hr: '🧑‍💼',
  admin: '🗂️', internship: '🌱',
  [OTHER_DEPT]: '👥',
}

// `DEPT_COLORS` في `lib/data` تفتقد `development` و`hr` — تُكمَّل هنا ولا تُنسَخ
const EXTRA_COLORS: Record<string, string> = { development: '#4F46E5', hr: '#DB2777' }

export const deptColor = (dept: string): string =>
  DEPT_COLORS[dept] || EXTRA_COLORS[dept] || '#94A3B8'

/**
 * تسمية القسم — والمفتاح المجهول **يُعرض كما هو لا يُسمّى «أخرى»**: قسمٌ
 * أُضيف ولم يُسجَّل هنا يجب أن يُرى باسمه فيُصلَح، وتسميتُه «أخرى» تخلطه
 * بمن لا قسم له أصلاً فلا يلاحظه أحد.
 */
export const deptLabel = (dept: string): string => DEPT_LABELS[dept] || dept
export const deptIcon = (dept: string): string => DEPT_ICONS[dept] || '👥'

/**
 * ترتيبُ الأقسام الحاضرة فعلاً — **ولا يُسقط منها شيء أبداً**.
 * المعروف بترتيب خط الإنتاج، ثمّ ما لا نعرفه مرتَّباً (فالناتج ثابت لا يتبع
 * ترتيب ورود الموظفين وهو غير مستقرّ)، ثمّ «أخرى» في الآخر دائماً.
 */
export function orderDepts(present: Iterable<string>): string[] {
  const set = new Set(present)
  const out: string[] = []
  for (const d of DEPT_ORDER) if (set.delete(d)) out.push(d)
  const hasOther = set.delete(OTHER_DEPT)
  out.push(...[...set].sort())
  if (hasOther) out.push(OTHER_DEPT)
  return out
}
