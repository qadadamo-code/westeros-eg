// 🧩 **دمجٌ ثلاثيّ للعنصر — «ما غيّرتُه أنا» فوق «ما على الخادم الآن»**.
//
// 🔴 الثغرة: `/api/store/patch` يستبدل العنصر **كاملاً** بما أرسله المتصفّح. والعنصر
// مبنيٌّ من حالة الشاشة — وقد تكون متأخّرةً ثوانيَ عن الخادم. موظفان في **نفس** المهمّة
// أو **نفس** صفّ الاستوديو (هذا يشيّك بنداً، وذاك يعدّل العنوان أو خليّةً أخرى) ⇒ الأخير
// يُعيد ما عدّله الأوّل كما كان، بلا رفضٍ ولا رسالة. وكذلك `patchFresh`: بين قراءته
// وكتابته نافذةٌ صغيرة يضيع فيها تعديل زميل.
//
// الحلّ إضافيّ واختياريّ: المتصفّح يرسل مع العنصر **ما رآه قبل التعديل** (`base`) —
// مضغوطاً إلى الحقول التي غيّرها وحدها (`baseOf`). والخادم يطبّق **فرق** المستخدم على
// نسخته هو: حقلٌ لم يلمسه المستخدم يبقى كما على الخادم، وحقلٌ لمسه يأخذ قيمة المستخدم،
// وحقلٌ لمسه الاثنان يُدمج داخلياً (كائن ⇒ مفتاحاً مفتاحاً · قائمةٌ بمعرّفات ⇒ عنصراً
// عنصراً) وإلا فقيمة المستخدم كما كان دائماً. ترقيعٌ بلا `baseOf` ⇒ استبدالٌ كما كان.
//
// 🛡️ والقيم في `base` **لا تُكتب أبداً** — تُستعمل للمقارنة وحدها؛ الناتج من «ما أرسلته»
// أو «ما على الخادم» فقط. فلا يستطيع متصفّحٌ أن يُدخل بها شيئاً لم يكن يستطيعه أصلاً.

/** مساواةٌ عميقة لا تتأثّر بترتيب المفاتيح (التطبيع على الشاشة قد يعيد ترتيبها) */
export function deepEq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    // `undefined` و«غائب» سواء — وما سواهما بالقيمة
    return a === b
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    if (a.length !== bb.length) return false
    for (let i = 0; i < a.length; i++) if (!deepEq(a[i], bb[i])) return false
    return true
  }
  const ao = a as Record<string, unknown>, bo = b as Record<string, unknown>
  const ka = Object.keys(ao).filter(k => ao[k] !== undefined)
  const kb = Object.keys(bo).filter(k => bo[k] !== undefined)
  if (ka.length !== kb.length) return false
  for (const k of ka) if (!deepEq(ao[k], bo[k])) return false
  return true
}

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

/** قائمةٌ كلّ عناصرها كائناتٌ بمعرّفٍ نصّيٍّ فريد — تُدمج عنصراً عنصراً */
function idList(v: unknown): Map<string, unknown> | null {
  if (!Array.isArray(v)) return null
  const m = new Map<string, unknown>()
  for (const x of v) {
    const id = isPlain(x) && typeof x.id === 'string' && x.id ? x.id : ''
    if (!id || m.has(id)) return null
    m.set(id, x)
  }
  return m
}

function mergeIdLists(base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] | null {
  const b = idList(base), m = idList(mine), t = idList(theirs)
  if (!b || !m || !t) return null
  const out: unknown[] = []
  for (const [id, mv] of m) {
    const bv = b.get(id), tv = t.get(id)
    if (tv !== undefined && bv !== undefined) out.push(merge3(bv, mv, tv))
    else if (tv !== undefined) out.push(deepEq(mv, tv) ? tv : mv)   // أضافه الاثنان بنفس المعرّف
    else if (bv !== undefined) {
      // حذفه الطرف الآخر: لم أغيّره ⇒ يبقى محذوفاً · عدّلته ⇒ يبقى (لا نُسقط تعديلاً)
      if (!deepEq(mv, bv)) out.push(mv)
    } else out.push(mv)                                               // أضفتُه أنا
  }
  for (const [id, tv] of t) {
    if (m.has(id)) continue
    const bv = b.get(id)
    if (bv === undefined) out.push(tv)                                // أضافه الطرف الآخر
    else if (!deepEq(tv, bv)) out.push(tv)                            // حذفتُه وعدّله غيري ⇒ يبقى
  }
  return out
}

/**
 * دمجٌ ثلاثيّ: `base` ما رآه المستخدم، `mine` ما أرسله، `theirs` ما على الخادم الآن.
 * التعارض الحقيقي (الاثنان غيّرا نفس القيمة البسيطة) ⇒ قيمة المستخدم — سلوك اليوم.
 */
export function merge3(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (deepEq(mine, base)) return theirs
  if (deepEq(theirs, base) || deepEq(theirs, mine)) return mine
  if (isPlain(base) && isPlain(mine) && isPlain(theirs)) {
    const out: Record<string, unknown> = {}
    const keys = new Set([...Object.keys(theirs), ...Object.keys(mine), ...Object.keys(base)])
    for (const k of keys) {
      const v = merge3(base[k], mine[k], theirs[k])
      if (v !== undefined) out[k] = v
    }
    return out
  }
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs)) {
    const v = mergeIdLists(base, mine, theirs)
    if (v) return v
  }
  return mine
}

// ── 📦 الصيغة على السلك ─────────────────────────────────────────────────────

/** ما يرافق الترقيع: الحقول العليا التي غيّرها المستخدم وقيمها **قبل** تعديله */
export interface BaseOf {
  changed: string[]
  /** قيمة كل حقلٍ متغيّر كما رآها المستخدم — الحقل الغائب قبلاً لا مفتاح له هنا */
  vals: Record<string, unknown>
}

const MAX_CHANGED = 400

/**
 * يضغط `base` إلى الحقول المتغيّرة وحدها. `null` ⇒ لا يُرفق شيء (استبدالٌ كما كان):
 * لا أساس · ليس كائناً · أو **لا فرق إطلاقاً** — مستدعٍ مرّر أساساً يحمل تعديله أصلاً،
 * فالفرق الفارغ كان سيُسقط التعديل؛ الاستبدال هو الآمن.
 */
export function compactBase(base: unknown, item: unknown): BaseOf | null {
  if (!isPlain(base) || !isPlain(item)) return null
  const changed: string[] = []
  const vals: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(base), ...Object.keys(item)])) {
    if (deepEq(base[k], item[k])) continue
    changed.push(k)
    if (base[k] !== undefined) vals[k] = base[k]
  }
  if (!changed.length || changed.length > MAX_CHANGED) return null
  return { changed, vals }
}

/** تحقّقٌ دفاعيّ لما يصل الخادم — شكلٌ غريب ⇒ يُتجاهل (استبدالٌ كما كان) */
export function parseBaseOf(v: unknown): BaseOf | null {
  if (!isPlain(v) || !Array.isArray(v.changed) || !isPlain(v.vals)) return null
  const changed = v.changed.filter((k): k is string => typeof k === 'string' && !!k).slice(0, MAX_CHANGED)
  if (!changed.length) return null
  return { changed, vals: v.vals }
}

/**
 * يطبّق فرق المستخدم على عنصر الخادم. الحقول التي لم يغيّرها تبقى من الخادم، وما
 * غيّره يُحسم بـ`merge3` على مستواه. عنصرٌ غير موجودٍ على الخادم ⇒ عنصر المستخدم كما هو.
 */
export function applyDelta<T>(theirs: T | undefined, mine: T, baseOf: BaseOf): T {
  if (!isPlain(theirs) || !isPlain(mine)) return mine
  const out: Record<string, unknown> = { ...theirs }
  for (const k of baseOf.changed) {
    const v = merge3(baseOf.vals[k], (mine as Record<string, unknown>)[k], theirs[k])
    if (v === undefined) delete out[k]
    else out[k] = v
  }
  // المعرّف من الترقيع دائماً — لا يُبدَّل عنصرٌ بآخر
  if (typeof (mine as any).id === 'string') out.id = (mine as any).id
  return out as T
}

export interface WireOp<T = unknown> {
  id: string
  item: T | null
  prepend?: boolean
  baseOf?: BaseOf
}

/**
 * على الخادم: يحوّل الترقيعات التي تحمل `baseOf` إلى استبدالٍ عاديّ **مدموج** على
 * `current`. ويعيد عدد ما دُمج فعلاً بقيمٍ من الخادم (ليُعلَم المتصفّح فيجلب الحقيقة).
 */
export function resolveBaseOps<T extends { id: string }>(
  current: T[], ops: WireOp<T>[],
): { ops: { id: string; item: T | null; prepend?: boolean }[]; merged: number } {
  let byId: Map<string, T> | null = null
  let merged = 0
  const out = ops.map(o => {
    const plain = { id: o.id, item: o.item, ...(o.prepend ? { prepend: true } : {}) }
    if (!o.baseOf || !o.item) return plain
    if (!byId) byId = new Map(current.map(x => [String((x as any)?.id ?? ''), x]))
    const theirs = byId.get(o.id)
    if (!theirs) return plain
    const item = applyDelta(theirs, o.item, o.baseOf)
    if (!deepEq(item, o.item)) merged++
    return { ...plain, item }
  })
  return { ops: out, merged }
}
