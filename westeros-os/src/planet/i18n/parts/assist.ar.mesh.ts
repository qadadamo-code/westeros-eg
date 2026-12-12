import { registerArPart } from '../core'
// 🇸🇦 جزء «المساعد والتواصل» — مساحة `assistMesh` وحدها. كسولٌ يُحمَّل مع الملفات التي تستعمل مفاتيحه فقط
// (كي لا تجرّ مكتباتٌ يستوردها الهيكل نصوصَ الشاشات الأخرى)؛ يجمعها `assist.ar.ts` للنوع والاختبارات.
export const assistMeshAr = {
  assistMesh: {
    k0: 'تعذّر الوصول لغرفة الصوت',
    k1: 'المتصفح لم يسمح بالمايك',
    k2: 'تعذّر تبديل جهاز المايك',
    k3: 'مشارك',
  },
}

registerArPart(assistMeshAr as Record<string, unknown>)
