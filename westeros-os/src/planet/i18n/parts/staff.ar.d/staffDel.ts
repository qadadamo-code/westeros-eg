import { registerArPart } from '../../core'
// 🇸🇦 «staffDel» — قطعةٌ كسولة من جزء «staff» (`staff.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const staffDel = {
  itCanBeRestored: 'يمكن استعادته لاحقاً.',
  permanentDeletionItCan: 'حذفٌ نهائي — لا يمكن التراجع عنه.',
  makeSureBeforeContinuing: 'تأكّد قبل المتابعة.',
  confirmDeletion: 'تأكيد الحذف',
  pressAndHoldTo: 'اضغط مطوّلاً للحذف',
  deleted: 'تم الحذف',
}

registerArPart({ staffDel } as Record<string, unknown>)
