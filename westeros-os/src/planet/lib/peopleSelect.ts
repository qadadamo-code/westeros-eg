// 👥✅ «دعوة الكل / اختيار الكل» — المنطق الخالص لكل منتقي أشخاصٍ في النظام.
//
// بطلب المالك: «في كل مكان في السيستم فيه دعوة أو اختيار أشخاص لازم يكون في
// خيار دعوة الكل». والمكوّن المرئي (`components/ui/select-all-people`) لا يحمل
// قراراً واحداً — كلّها هنا فتُختبر (`scratchpad/select-all-people-test.ts`):
//
//  • **من يدخل «الكل»**: القائمة التي سلّمها المنتقي نفسه (أي «من يحقّ لك دعوته
//    هنا» كما يقرّره كلّ مكانٍ بقواعده) **ناقص** نفسك والمستبعَدين (من في الغرفة
//    أصلاً · من دُعي قبل قليل · المحظور) ومكرَّرٍ أو بلا معرّف.
//  • **مجموعات سريعة**: الكل · قسمي · في المكتب الآن · كل قسم · كل دور — وكلّ
//    مجموعةٍ تُعرض بعددها قبل الضغط، والمجموعة الفارغة لا تُعرض.
//  • **الضغط على مجموعة**: إن كانت كلّها مختارةً تُلغى، وإلا تُضاف (اتحاد) — فلا
//    يمسح اختيار «قسمي» ما اخترته يدوياً من قسمٍ آخر.
//  • **التأكيد**: دعوةٌ كبيرة (٢٠ فأكثر افتراضياً) تسأل «سيتم دعوة N شخصاً».
//  • **الدفعات**: خادمٌ بسقفٍ لكل طلب (٤٠ في «كمّلها» ودعوة الضيوف) يُرسَل إليه
//    على دفعات — والخادم يبقى يفحص كلّ مدعوٍّ بنفسه؛ هذا تقسيمٌ لا تجاوز.
//
// 🔒 لا شيء هنا يمنح صلاحية: القائمة المُدخلة هي ما يعرضه المنتقي أصلاً، والخادم
// في كل مسارٍ يعيد فحص كل معرّف كما كان.

import '@planet/i18n/parts/staff.ar.d/staffPs'
import { tNow } from '@planet/i18n/now'

export interface PickPerson {
  id: string
  name: string
  /** مفتاح القسم (`content` …) — يبني «قسمي» و«حسب القسم» */
  dept?: string
  deptLabel?: string
  /** مفتاح الدور (`designer` …) — يبني «حسب الدور» */
  role?: string
  roleLabel?: string
  /** في المكتب الآن — `undefined` = لا نعرف (فلا تُبنى المجموعة أصلاً) */
  inOffice?: boolean
}

export interface PickGroup {
  key: string
  label: string
  ids: string[]
  kind: 'all' | 'mine' | 'office' | 'dept' | 'role'
}

export interface EligibleOpts {
  selfId?: string
  /** من لا يُعرض للاختيار هنا (في الغرفة أصلاً · مدعوٌّ سابقاً · محظور) */
  exclude?: Iterable<string>
}

/** القائمة القابلة للاختيار — بلا نفسك ولا المستبعَدين ولا المكرَّر */
export function eligiblePeople<T extends PickPerson>(people: readonly T[], opts: EligibleOpts = {}): T[] {
  const ex = new Set(opts.exclude || [])
  const seen = new Set<string>()
  const out: T[] = []
  for (const p of people || []) {
    const id = String(p?.id || '').trim()
    if (!id || seen.has(id) || ex.has(id) || (opts.selfId && id === opts.selfId)) continue
    seen.add(id)
    out.push(p)
  }
  return out
}

const byLabel = (a: PickGroup, b: PickGroup) => a.label.localeCompare(b.label, 'ar')

/**
 * المجموعات السريعة بترتيبها: الكل · قسمي · في المكتب الآن · ثم الأقسام ثم
 * الأدوار (أبجدياً). مجموعةٌ فارغة لا تُعرض، ومجموعة قسمٍ/دورٍ تساوي «الكل»
 * (قسمٌ واحد فقط في القائمة) لا تُكرَّر.
 */
export function quickGroups(pool: readonly PickPerson[], opts: { myDept?: string } = {}): PickGroup[] {
  const all = pool.map(p => p.id)
  const out: PickGroup[] = []
  if (!all.length) return out
  out.push({ key: 'all', label: tNow('staffPs.all'), ids: all, kind: 'all' })

  if (opts.myDept) {
    const mine = pool.filter(p => p.dept === opts.myDept).map(p => p.id)
    if (mine.length && mine.length < all.length) out.push({ key: 'mine', label: tNow('staffPs.myDepartment'), ids: mine, kind: 'mine' })
  }
  if (pool.some(p => p.inOffice !== undefined)) {
    const office = pool.filter(p => p.inOffice).map(p => p.id)
    if (office.length) out.push({ key: 'office', label: tNow('staffPs.inTheOfficeNow'), ids: office, kind: 'office' })
  }

  const bucket = (field: 'dept' | 'role', labelField: 'deptLabel' | 'roleLabel', kind: 'dept' | 'role') => {
    const m = new Map<string, { label: string; ids: string[] }>()
    for (const p of pool) {
      const k = p[field]
      if (!k) continue
      const cur = m.get(k) || { label: p[labelField] || k, ids: [] }
      cur.ids.push(p.id)
      m.set(k, cur)
    }
    const groups = [...m.entries()].map(([k, v]) => ({ key: `${kind}:${k}`, label: v.label, ids: v.ids, kind }))
    // قسمٌ واحد يضمّ الجميع = «الكل» بعينه — لا معنى لتكراره
    return groups.length > 1 ? groups.sort(byLabel) : []
  }
  out.push(...bucket('dept', 'deptLabel', 'dept'), ...bucket('role', 'roleLabel', 'role'))
  return out
}

export type GroupState = 'none' | 'some' | 'all'

export function groupState(selected: readonly string[], ids: readonly string[]): GroupState {
  if (!ids.length) return 'none'
  const s = new Set(selected)
  let n = 0
  for (const id of ids) if (s.has(id)) n++
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some'
}

/** ضغطة مجموعة: كلّها مختارة ⇒ تُلغى وحدها · وإلا تُضاف إلى الاختيار القائم */
export function toggleGroup(selected: readonly string[], ids: readonly string[]): string[] {
  if (groupState(selected, ids) === 'all') {
    const drop = new Set(ids)
    return selected.filter(id => !drop.has(id))
  }
  return [...new Set([...selected, ...ids])]
}

/** «الكل»: يضيف كل القائمة ويُبقي ما اختير من خارجها (مختارٌ مسبقاً لا يسقط صامتاً) */
export const selectAll = (selected: readonly string[], pool: readonly PickPerson[]): string[] =>
  [...new Set([...selected, ...pool.map(p => p.id)])]

/** «إلغاء الكل» */
export const clearAll = (): string[] => []

/** عدد المختارين من هذه القائمة وحدها — العدّاد «محدّد N من M» */
export function selectedIn(selected: readonly string[], pool: readonly PickPerson[]): number {
  const s = new Set(selected)
  return pool.reduce((n, p) => n + (s.has(p.id) ? 1 : 0), 0)
}

/** فوقه يُسأل المستخدم قبل الإرسال */
export const BIG_INVITE = 20

export const needsBigConfirm = (n: number, threshold = BIG_INVITE): boolean => n >= threshold

/** «شخص» بعدده العربي الصحيح — ١ شخص · ٢ شخصين · ٣–١٠ أشخاص · ١١+ شخصاً */
export function peopleCountAr(n: number): string {
  const num = n.toLocaleString('ar-EG' /* i18n-keep */)
  if (n === 1) return 'شخصاً واحداً' // i18n-keep
  if (n === 2) return 'شخصين' // i18n-keep
  if (n >= 3 && n <= 10) return `${num} أشخاص` // i18n-keep
  return `${num} شخصاً` // i18n-keep
}

/** نصّ التأكيد — «سيتم دعوة N شخصاً» (والفعل يتبدّل: نداء · إضافة · إسناد) */
export const bigConfirmText = (n: number, verb = 'دعوة'): string => // i18n-keep
  `سيتم ${verb} ${peopleCountAr(n)}. متأكد؟` // i18n-keep

/** تقسيمٌ لدفعاتٍ بسقف الخادم — والترتيب محفوظ */
export function chunkIds<T>(ids: readonly T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size) || 1)
  const out: T[][] = []
  for (let i = 0; i < ids.length; i += n) out.push(ids.slice(i, i + n))
  return out
}

/**
 * يرسل دفعةً دفعة بالترتيب ويجمع النتيجة — دفعةٌ فاشلة لا توقف التالية،
 * والفاشل يُعاد بمعرّفاته ليبقى مختاراً فيُعاد إرساله.
 */
export async function sendInBatches<T>(
  ids: readonly T[], size: number, send: (batch: T[]) => Promise<boolean>,
): Promise<{ ok: T[]; failed: T[] }> {
  const ok: T[] = [], failed: T[] = []
  for (const batch of chunkIds(ids, size)) {
    let good = false
    try { good = await send(batch) } catch { good = false }
    ;(good ? ok : failed).push(...batch)
  }
  return { ok, failed }
}
