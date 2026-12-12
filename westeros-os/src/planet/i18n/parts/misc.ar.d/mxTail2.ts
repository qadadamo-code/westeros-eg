import { registerArPart } from '../../core'
// 🇸🇦 «mxTail2» — قطعةٌ كسولة من جزء «متفرّقات» (`misc.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const mxTail2 = {
  update: 'نسخة أحدث من النظام جاهزة — اضغط للتحديث بعد حفظ ما تعمل عليه',
  skip: 'اضغط للتخطّي',
  vote: 'صوّت',
  more: 'مشاهدة المزيد',
  dept: 'قسم {l}',
  wholeDept: 'قسم كامل',
  noMatchFree: 'لا نتائج مطابقة — سيُستخدم النص كما كتبته',
  noMatch: 'لا نتائج مطابقة',
  noOptions: 'لا خيارات بعد',
  guest: ' (ضيف)',
  demo: '🧪 حساب تجريبي',
  export: 'حفظ PDF · مشاركة / إرسال · طباعة',
  fun: '٥ فرفشة',
  sceneAlt: 'صورة المشهد',
  najmResults: 'لما نجم يخلّص مكالمة أو مهمّة طلبتها، نتيجتها الكاملة بتطلع هنا',
  sources: 'المصادر:',
  noDoc: 'المستند غير موجود',
  editCell: 'اكتب لتعديل الخليّة المحدَّدة',
  scene: 'مشهد كون بلانيت ثلاثي الأبعاد — اسحب للتدوير، العجلة للتقريب',
}

registerArPart({ mxTail2 } as Record<string, unknown>)
