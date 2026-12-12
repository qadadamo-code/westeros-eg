// 👤 المرور على صورة موظف أو اسمه ⇒ بطاقة صغيرة: 💬 راسله · 📣 نادِه · 👤 ملفه.
//
// هذا الملف **شبه فارغ عمداً** — يُستورد مع `EmpAvatar` في كل صفحة، فلا هوكس
// ولا مؤقّتات ولا أيقونات هنا: فقط وسمُ العنصر بـ`data-emp-hover`/`data-emp-name`.
// مستمعٌ واحد للنظام كلّه (`EmpHoverHost`) يُحمَّل مع محرّكات الخلفية بعد أوّل
// رسم (`layout/ShellEngines`) ويقرأ الوسم بتفويض الأحداث — فلا تكبر حزمة أي صفحة،
// ولا يوجد المستمع أصلاً خارج لوحة الموظفين (البوابة والضيوف لهم تخطيطٌ آخر).
// القرار «ماذا يظهر» في `lib/empHover` (منطقٌ خالص مختبَر).
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { showNameNow } from '@planet/lib/nameDisplay'

export const EMP_HOVER_ATTR = 'data-emp-hover'
export const EMP_HOVER_NAME_ATTR = 'data-emp-name'

/** خصائص الوسم — فارغة إن عُطّلت البطاقة أو لا معرّف */
export function empHoverAttrs(id: string | undefined | null, name: string | undefined | null, enabled = true): Record<string, string> {
  if (!enabled || !id) return {}
  return { [EMP_HOVER_ATTR]: id, [EMP_HOVER_NAME_ATTR]: name || '' }
}

/**
 * 🏷️ اسم موظف بنفس بطاقة المرور — للأماكن التي يظهر فيها الاسم بجوار الصورة
 * (الدردشة، الحائط، التعليقات…). نصٌّ عادي كما كان؛ فقط يستجيب للمرور.
 */
export function EmpName({ id, name, className, children, hoverActions = true }: {
  id?: string; name?: string; className?: string; children?: ReactNode; hoverActions?: boolean
}) {
  return <span {...empHoverAttrs(id, name, hoverActions)} className={className}>{children ?? showNameNow(name)}</span>
}

/**
 * 🧩 يلصق البطاقة على عنصرٍ موجود (صورة مرسومة بدالّة، رابط اسم…) بلا غلافٍ
 * إضافي في الـDOM — فلا يتغيّر التخطيط (`-space-x-*`، `flex` …).
 */
export function EmpHoverWrap({ id, name, children, hoverActions = true }: {
  id?: string; name?: string; children: ReactElement; hoverActions?: boolean
}) {
  const attrs = empHoverAttrs(id, name, hoverActions)
  return isValidElement(children) && attrs[EMP_HOVER_ATTR] ? cloneElement(children, attrs) : children
}
