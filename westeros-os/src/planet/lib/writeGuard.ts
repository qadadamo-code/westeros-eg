// 🛡️ حارس الكتابة — **الكتابة المبنيّة على قاعدة قديمة تُرفَض، لا تُنفَّذ ثم تُنسَخ**.
//
// هذا هو سبب اختفاء الفواتير ورصيد الإعلانات المتكرّر:
//
// المتصفح يرسل القائمة **كاملة** مع كل حفظ، ومعها `prevLength` = الطول الذي
// بنى عليه. فإن كانت قائمته فارغة أو ناقصة — لأن أول قراءة فشلت، أو لأن
// المستخدم ضغط قبل أن تصل القراءة، أو لأن التطبيق فتح على كاش قديم — فهو
// يرسل قائمةً قصيرة تدهس ملفاً فيه آلاف القيود. وكان الخادم يقبلها ويكتفي
// بأخذ نسخة `bak-` جانبية، فتضيع البيانات من كل الأجهزة والاسترجاع يدوي.
//
// القاعدة الآن: **إن لم يكن ما بنى عليه المتصفح مطابقاً لما على الخادم، وكانت
// الكتابة تُنقِص شيئاً — تُرفَض.** المتصفح يعيد القراءة ويعيد المحاولة. رفضٌ
// يراه المستخدم أفضل ألف مرة من محوٍ صامت يكتشفه بعد أسبوع.
//
// ولماذا لا نكتفي بمقارنة الأطوال؟ لأن زميلاً أضاف عنصراً بينما كنتَ تعدّل
// يجعل الطولين متساويين بينما عنصره مفقود من نسختك. فنقارن **المعرّفات**:
// أي عنصر موجود على الخادم وغائب عمّا نكتبه = فقدان، ولا يُسمح به إلا إن
// أعلن المتصفح أنه بنى على النسخة نفسها.

export type GuardVerdict =
  | { allow: true; destructive: boolean }
  | { allow: false; reason: 'stale_base' | 'stale_base_unknown'; storedLength: number; lost: number }

const idOf = (x: any): string => {
  if (x && typeof x === 'object') {
    const id = (x as any).id ?? (x as any).key ?? (x as any).uid
    if (id !== undefined && id !== null && id !== '') return `#${String(id)}`
  }
  try { return JSON.stringify(x) } catch { return String(x) }
}

/**
 * @param stored القائمة كما هي على الخادم الآن
 * @param incoming القائمة التي يريد المتصفح كتابتها
 * @param prevLength الطول الذي أعلن المتصفح أنه بنى عليه (`undefined` = لم يُعلن)
 */
export function judgeWrite(stored: unknown[], incoming: unknown[], prevLength: unknown): GuardVerdict {
  const n = stored.length
  // المفتاح الجديد أو الفارغ: لا شيء يُفقد مهما كتبنا
  if (n === 0) return { allow: true, destructive: false }

  const declared = typeof prevLength === 'number' && Number.isFinite(prevLength) && prevLength >= 0
    ? prevLength : null

  const incomingIds = new Set(incoming.map(idOf))
  const lost = stored.reduce<number>((s, x) => s + (incomingIds.has(idOf(x)) ? 0 : 1), 0)

  // لا شيء يُفقد ⇒ نموّ أو تعديل في المكان — يمرّ دائماً
  if (lost === 0) return { allow: true, destructive: false }

  // فقدانٌ بلا إعلان قاعدة: لا يمكن التحقق أصلاً — نرفض
  if (declared === null) return { allow: false, reason: 'stale_base_unknown', storedLength: n, lost }

  // 🔑 الشرط الجوهري: القاعدة التي بنى عليها المتصفح هي نفسها التي على الخادم.
  // عندها الحذف **قرارٌ مقصود** يعرف صاحبه ما يحذفه. وإن اختلفت فهو يحذف
  // أشياء لم يرها قط — وهذا بالضبط ما كان يمحو الفواتير.
  if (declared !== n) return { allow: false, reason: 'stale_base', storedLength: n, lost }

  return { allow: true, destructive: true }
}

/** رسالة عربية تشرح الرفض للمستخدم بلا مصطلحات */
export function guardMessage(v: Extract<GuardVerdict, { allow: false }>): string {
  return v.reason === 'stale_base'
    ? `رُفض الحفظ حمايةً لبياناتك: نسختك أقدم من نسخة الخادم (${v.storedLength} عنصراً) `
      + `وكان سيختفي ${v.lost} منها. أُعيد تحميل النسخة الصحيحة — أعد التعديل عليها.`
    : `رُفض الحفظ حمايةً لبياناتك: كان سيختفي ${v.lost} عنصراً بلا تأكيد. `
      + 'أُعيد تحميل النسخة الصحيحة — أعد التعديل عليها.'
}
