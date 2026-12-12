import { registerArPart } from '../../core'
// 🇸🇦 «staffDept» — قطعةٌ كسولة من جزء «staff» (`staff.ar.ts` يجمعها للأنواع والاختبارات وحدها).
export const staffDept = {
  management: 'الإدارة',
  accountManagement: 'إدارة الحسابات',
  content: 'المحتوى',
  design: 'التصميم',
  motionGraphics: 'الموشن جرافيك',
  videoEditing: 'المونتاج',
  photography: 'التصوير',
  ads: 'الإعلانات',
  planningStrategy: 'التخطيط والاستراتيجيات',
  publishingScheduling: 'النشر والجدولة',
  finance: 'المالية',
  hr: 'الموارد البشرية',
  administration: 'الإدارية',
  internship: 'التدريب',
  other: 'أخرى',
}

registerArPart({ staffDept } as Record<string, unknown>)
