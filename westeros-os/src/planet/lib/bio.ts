'use client'
// 🪪 جملة تعبّر عنك — سطر واحد يكتبه كل موظف عن نفسه.
//
// أين تظهر: تحت اسمه في رأس المحادثة، وتحت مسماه الوظيفي في ملفه الشخصي.
// لماذا سطر واحد بحدّ صارم: هذا الحقل يُعرض في **رأس المحادثة** حيث لا مساحة
// إلا لسطر — والنص الطويل هناك لا يُقصّ بأدب، بل يدفع الأزرار خارج الشاشة.
// فالحدّ يُطبَّق عند **الحفظ** لا عند العرض وحده، وإلا وصل النص الطويل إلى
// كل شاشة تقرأه بطريقتها.
//
// التخزين: حقل `bio` داخل خريطة `emp_overrides` نفسها — لا مفتاح جديد. كل
// قارئ للخريطة يحصل عليه مجاناً، ولا تتضاعف مصادر بيانات الموظف.
//
// 🔴 `bio` ≠ `about`. كان حقل `about` (النبذة الطويلة التي يكتبها الموظف عن
// نفسه أو الإدارة عن الموظف — تصل ٦٠٠ حرف، تُعرض كاملة في بروفايله وفي بوابة
// العميل) يُكتب على **هذا الحقل نفسه** من ثلاث شاشات مختلفة (تعديل البروفايل،
// نافذة HR، نموذج إضافة موظف) — فتعديل أيٍّ منها كان يدهس السطر القصير الذي
// يظهر تحت الاسم في رأس المحادثة بنصٍّ طويل غير مقصوص، والعكس. `about` حقلٌ
// منفصل تماماً الآن — لا سقف طول له هنا، ولا علاقة له بهذا الملف.
import { readCachedEmpOverrides, fetchAllEmpOverrides, saveEmpOverride } from './empData'

export const MAX_BIO = 90

/**
 * سطر واحد نظيف: بلا أسطر جديدة، بلا مسافات متكرّرة، وبالحدّ الأقصى.
 * الأسطر الجديدة تُبدَّل بمسافة لا تُحذف — «مصمم\nجرافيك» ليست «مصممجرافيك».
 */
export function sanitizeBio(raw: string): string {
  return (raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, MAX_BIO)
}

/** جملة الموظف من نسخة الأوفررايدز المقروءة — بلا نداء شبكي */
export function bioOf(id: string, overrides?: Record<string, any>): string {
  const all = overrides || readCachedEmpOverrides()
  return sanitizeBio(all?.[id]?.bio || '')
}

/**
 * السطر الذي يُعرض تحت الاسم.
 * الترتيب مقصود: جملته الشخصية أولاً لأنها **اختياره هو**، ثم المسمى الوظيفي
 * لأنه أفضل من فراغ، ثم لا شيء — ولا نخترع نصاً عاماً يقوله عن الجميع.
 */
export function subtitleFor(id: string, jobTitle?: string, overrides?: Record<string, any>): string {
  return bioOf(id, overrides) || (jobTitle || '').trim()
}

/**
 * حفظ الجملة — تُنظَّف قبل الكتابة فلا يصل السيرفر نصٌّ يكسر رأس المحادثة.
 *
 * ⚠️ يعيد `null` حين يرفض الخادم الكتابة أو تتعذّر قراءة نسخته أولاً — كان
 * يعيد النصّ دائماً فيقول المستخدمُ «حُفظت» ثم يجدها القديمة بعد التحديث.
 */
export async function saveBio(id: string, raw: string): Promise<string | null> {
  const bio = sanitizeBio(raw)
  const ok = await saveEmpOverride(id, { bio })
  return ok ? bio : null
}

/** تحميل الخريطة كاملة (لمن يحتاج جمل عدّة أشخاص دفعة واحدة) */
export async function loadBios(): Promise<Record<string, string>> {
  const all = await fetchAllEmpOverrides()
  const out: Record<string, string> = {}
  for (const id in all) {
    const b = sanitizeBio(all[id]?.bio || '')
    if (b) out[id] = b
  }
  return out
}
