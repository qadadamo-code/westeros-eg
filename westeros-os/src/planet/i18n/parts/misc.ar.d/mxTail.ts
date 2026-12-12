import { registerArPart } from '../../core'
// 🇸🇦 «mxTail» — قطعةٌ كسولة من جزء «متفرّقات» (`misc.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const mxTail = {
  agencyLoading: 'جاري تحميل أدوات الوكالة…',
  agencyOnly: 'هذه الصفحة للإدارة ومديري الحسابات والفريق الإبداعي',
  capLoading: 'جاري تحميل تخطيط الطاقة…',
  mgmtOnly: 'هذه الصفحة للإدارة فقط',
  profileOf: 'ملف {name}',
  openFile: 'فتح الملف',
  viewFile: 'عرض الملف',
  openUi: 'افتح الواجهة',
  openUiT: 'افتح الواجهة (Alt+Shift+L)',
  monthPath: 'مسار الشهر',
  noPhases: 'لا مراحل ضمن الفلاتر الحالية',
  yourNote: 'ملاحظتك',
  noteOf: 'ملاحظة {name}',
  resend: 'إعادة الإرسال',
  retry: 'أعد',
  cantCount: 'تعذّر عدّ {l} الآن — يبقى مفعّلاً ويُقرأ عند التوليد إن وُجد',
  onHint: ' — يُقرأ (اضغط للإطفاء)',
  offHint: ' — مطفأ (اضغط للتفعيل)',
  noneFor: 'لا {l} لهذا العميل بعد',
  remind2h: 'سنذكّرك بعد ساعتين — وتجدها متى شئت من «👥 بلا مهام» في المهام',
  notToday: 'لن تظهر تلقائياً اليوم',
  downloaded: 'نُزّل الملف',
  prepFailed: 'تعذّر تجهيز الملف',
  worksOn: 'يعمل عليه',
  noClients: 'لا عملاء مسجَّلون بعد',
  opsSub: 'فوترة شهرية تنتظر اعتمادك · ما ينتظر العميل · الشغل الزائد عن الباقة · كشوف الساعات · إنهاء التعامل · ماذا نعرض على كل عميل هذا الشهر',
}

registerArPart({ mxTail } as Record<string, unknown>)
