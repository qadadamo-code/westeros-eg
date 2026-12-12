// 🩹 تعديل عناصر بعينها في قائمة مشتركة — المنطق الخالص المشترك بين الخادم
// (`/api/store/patch`) والمتصفح (`patchSharedList`).
//
// 🔴 لماذا وُجد هذا الملف: «الموظفون يعملون تشيك على المهام والتشيك يروح».
// كل تشيك كان كتابة **القائمة كاملة** — وموظفان يكتبان في وقتٍ متقارب يدهس
// أحدهما تعديل الآخر: حارس الكتابة (`writeGuard`) يمنع فقدان *العناصر*
// بالمعرّفات، لكنه لا يرى فقدان *تعديلٍ* داخل عنصرٍ معرّفه موجود في النسختين.
// فتشيك زميلك يضيع بلا أي رفض ولا رسالة — «الكتابة سليمة» من منظور الحارس.
//
// القاعدة الجديدة: **من عدّل مهمةً يرسل المهمة وحدها** (`PatchOp`)، والخادم
// يقرأ القائمة ويطبّق التعديل ويكتب — فتعديلان متزامنان على مهمتين مختلفتين
// يعيشان معاً، ولا يُدهس إلا تعديلان على **نفس** المهمة في نفس اللحظة (وهذا
// نزاعٌ حقيقي لا خلل).

export interface PatchOp<T extends { id: string }> {
  id: string
  /** العنصر الجديد كاملاً — أو `null` لحذفه من القائمة */
  item: T | null
  /** عنصرٌ جديد يُدرَج **أوّل** القائمة لا آخرها (`[جديد, ...القائمة]`) */
  prepend?: boolean
  /**
   * 🧩 العنصر **كما رآه المستخدم قبل تعديله** (اختياري) — `patchSharedList` يضغطه إلى
   * الحقول المتغيّرة (`lib/patchMerge`) فيطبّق الخادم **الفرق** على نسخته بدل استبدال
   * العنصر كاملاً: تعديل زميلٍ على حقلٍ آخر في نفس العنصر لا يُدهس. لا يُكتب أبداً.
   */
  base?: T | null
}

/** يطبّق التعديلات بالترتيب: استبدالٌ بالمعرّف، إلحاقٌ إن لم يوجد، حذفٌ بـ`null` */
export function applyPatchOps<T extends { id: string }>(list: T[], ops: PatchOp<T>[]): T[] {
  let next = list
  for (const op of ops) {
    if (!op || typeof op.id !== 'string' || !op.id) continue
    if (op.item === null || op.item === undefined) {
      next = next.filter(x => (x as any)?.id !== op.id)
    } else {
      const item = op.item
      next = next.some(x => (x as any)?.id === op.id)
        ? next.map(x => ((x as any)?.id === op.id ? item : x))
        : op.prepend ? [item, ...next] : [...next, item]
    }
  }
  return next
}

/**
 * هل القائمة تحمل التعديلات فعلاً؟ — فحص ما بعد الكتابة على الخادم: كاتبٌ آخر
 * قد يدهس كتابتنا في اللحظة نفسها (نسخ خادمٍ متعددة)، فنقرأ بعد الكتابة
 * ونتحقق؛ إن ضاع تعديلنا نعيد تطبيقه على النسخة الأحدث — فلا يضيع تشيك أحد.
 */
export function opsApplied<T extends { id: string }>(list: T[], ops: PatchOp<T>[]): boolean {
  // آخر تعديل لكل معرّف هو الحكم — تعديلان على نفس المعرّف في نفس الدفعة
  // (حذف ثم إضافة مثلاً) يُحتكم لأحدثهما
  const finalOf = new Map<string, PatchOp<T>>()
  for (const op of ops) if (op && typeof op.id === 'string' && op.id) finalOf.set(op.id, op)
  for (const op of finalOf.values()) {
    const found = list.find(x => (x as any)?.id === op.id)
    if (op.item === null || op.item === undefined) {
      if (found !== undefined) return false
    } else if (!found || JSON.stringify(found) !== JSON.stringify(op.item)) {
      return false
    }
  }
  return true
}

/**
 * 📦 **الفرق بين نسختين كتعديلاتٍ بالمعرّف** — لقائمةٍ كبُرت حتى صار إرسالها
 * كاملةً يتجاوز سقف جسم الطلب على Vercel (~٤٫٥ ميجا ⇒ «فشلت الكتابة (413)»).
 * يُرسَل ما تغيّر وحده عبر `/api/store/patch` فيعمل الحفظ مهما كبر الملف.
 *
 * يعود `null` حين لا يمكن تمثيل التغيير بأمان: عنصرٌ بلا معرّف، معرّفٌ مكرّر،
 * أو **ترتيبٌ تغيّر** (الترقيع يستبدل في المكان ويُلحق الجديد آخراً فقط) —
 * فيبقى الطريق القديم (القائمة كاملة).
 */
export function diffAsPatchOps<T>(current: T[], next: T[]): PatchOp<T & { id: string }>[] | null {
  const idOf = (x: unknown) => (x && typeof (x as any).id === 'string' && (x as any).id) ? (x as any).id as string : ''
  const cur = new Map<string, T>()
  for (const x of current) { const id = idOf(x); if (!id || cur.has(id)) return null; cur.set(id, x) }
  const seen = new Set<string>()
  const ops: PatchOp<T & { id: string }>[] = []
  // ⬆️ الجديد **قبل أوّل عنصرٍ قديم** يُدرَج أوّلاً (نمط «الأحدث فوق» الشائع)،
  // والجديد بعد آخرها يُلحق؛ وجديدٌ بين قديمَين لا يُمثَّل ⇒ `null`
  const head: PatchOp<T & { id: string }>[] = []
  let lastKept = -1
  let keptAny = false
  let appended = false
  const curOrder = new Map([...cur.keys()].map((id, i) => [id, i]))
  for (const x of next) {
    const id = idOf(x); if (!id || seen.has(id)) return null
    seen.add(id)
    const at = curOrder.get(id)
    if (at === undefined) {
      if (!keptAny) head.push({ id, item: x as T & { id: string }, prepend: true })
      else { appended = true; ops.push({ id, item: x as T & { id: string } }) }
      continue
    }
    // عنصرٌ قديم بعد جديدٍ مُلحَق، أو قبل سابقه ⇒ الترتيب تغيّر
    if (appended || at < lastKept) return null
    lastKept = at
    keptAny = true
    if (JSON.stringify(cur.get(id)) !== JSON.stringify(x)) ops.push({ id, item: x as T & { id: string } })
  }
  // قائمةٌ كلّها جديدة (لا قديم فيها) ⇒ إلحاقٌ عاديّ بترتيبها
  if (!keptAny) return [...head.map(o => ({ id: o.id, item: o.item })), ...[...cur.keys()].map(id => ({ id, item: null }))]
  for (const id of cur.keys()) if (!seen.has(id)) ops.push({ id, item: null })
  // الإدراج أوّلاً بالعكس كي يبقى ترتيبها كما في `next`
  return [...head.reverse(), ...ops]
}
