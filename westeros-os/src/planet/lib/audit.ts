// 📜 سجل النشاط — من فعل ماذا ومتى، لكل حركة في النظام (موظفين وعملاء)
import { appendToSharedList } from '@planet/hooks/useSharedList'

export interface AuditEntry {
  id: string
  who: string          // اسم المستخدم أو العميل
  actorType?: 'staff' | 'client'
  action: string       // وصف مختصر بالعربية
  section: string       // القسم: مالية/عملاء/صلاحيات/رواتب...
  clientId?: string    // معرّف العميل المرتبط بالحركة (للفلترة) — الاسم يُحل عند العرض
  critical?: boolean   // حركة حرجة (مالية/حذف/صلاحيات) أم اعتيادية
  at: string
}

// 📏 سقف السجل. كان ينمو بلا حدّ، وكل حركة في النظام تقرأه وتكتبه **كاملاً**
// — فيثقل مع الوقت حتى يصير كل حفظ بطيئاً. آخر ٤٠٠٠ قيد تغطي أشهراً من
// المراجعة الفعلية، وما قبلها لا يُفتح عملياً.
export const AUDIT_MAX = 4000

export function logAudit(who: string, section: string, action: string, extra?: { actorType?: 'staff' | 'client'; clientId?: string; critical?: boolean }) {
  try {
    const entry: AuditEntry = {
      id: `au-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      who: who || 'غير معروف', section, action, at: new Date().toISOString(),
      ...extra,
    }
    // ⚡ الإضافة على الخادم مع السقف: كانت كل حركة في النظام تُنزّل السجل كاملاً
    // (٤٠٠٠ قيد) إلى المتصفح ثم ترفعه كاملاً — ثمنٌ يُدفع مع **كل** ضغطة زر.
    void appendToSharedList<AuditEntry>('audit_log', entry, AUDIT_MAX)
  } catch { /* السجل لا يعطل العملية الأصلية أبداً */ }
}
