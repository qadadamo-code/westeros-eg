import { registerArPart } from '../../core'
// 🇸🇦 «mxViewer» — قطعةٌ كسولة من جزء «متفرّقات» (`misc.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const mxViewer = {
  pdf: 'ملف PDF',
  html: 'صفحة HTML تفاعلية',
  image: 'صورة',
  other: 'ملف',
  openBrowser: 'فتح في المتصفح',
  shrink: 'تصغير',
  fs: 'ملء الشاشة',
  noPreview: 'هذا النوع لا يُعرض داخل النظام',
}

registerArPart({ mxViewer } as Record<string, unknown>)
