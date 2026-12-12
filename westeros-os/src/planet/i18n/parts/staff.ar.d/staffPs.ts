import { registerArPart } from '../../core'
// 🇸🇦 «staffPs» — قطعةٌ كسولة من جزء «staff» (`staff.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const staffPs = {
  all: 'الكل',
  myDepartment: 'قسمي',
  inTheOfficeNow: 'في المكتب الآن',
}

registerArPart({ staffPs } as Record<string, unknown>)
