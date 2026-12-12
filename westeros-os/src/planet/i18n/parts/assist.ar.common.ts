import { registerArPart } from '../core'
// 🇸🇦 جزء «المساعد والتواصل» — مساحة `assistCommon` وحدها. كسولٌ يُحمَّل مع الملفات التي تستعمل مفاتيحه فقط
// (كي لا تجرّ مكتباتٌ يستوردها الهيكل نصوصَ الشاشات الأخرى)؛ يجمعها `assist.ar.ts` للنوع والاختبارات.
export const assistCommonAr = {
  assistCommon: {
    minN: '{v1}د',
    sep: '، ',
    today: 'اليوم',
    yesterday: 'أمس',
  },
}

registerArPart(assistCommonAr as Record<string, unknown>)
