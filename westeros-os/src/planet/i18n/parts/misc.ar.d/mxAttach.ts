import { registerArPart } from '../../core'
// 🇸🇦 «mxAttach» — قطعةٌ كسولة من جزء «متفرّقات» (`misc.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const mxAttach = {
  list: 'المرفقات ({n})',
  retryT: 'تعذّر الرفع{e} — اضغط لإعادة المحاولة',
  retry: 'إعادة',
  remove: 'إزالة {n}',
  one: '{n} مرفق',
  many: '{n} مرفقات',
  up: 'يُرفع {n}',
  bad: 'فشل {n}',
}

registerArPart({ mxAttach } as Record<string, unknown>)
