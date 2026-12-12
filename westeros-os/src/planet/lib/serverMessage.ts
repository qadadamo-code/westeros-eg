// 🗣️ رفضٌ بقرار صلاحية يحمل `message` عربية من الخادم (مثل «تغيير الدور ونوع العضوية
// والبريد للإدارة والموارد البشرية فقط») — تُعرض كما هي بدل «فشلت الكتابة (403)».
// مستقلٌّ بلا استيرادات من النظام (يُستعمل من `hooks/useSharedList` و`lib/empData`).
export function surfaceServerMessage(body: any): string {
  const msg = body && typeof body.message === 'string' ? body.message.trim() : ''
  if (!msg || typeof window === 'undefined') return msg
  import('react-hot-toast')
    .then(m => m.default.error(msg, { duration: 8000, id: 'shared-write-blocked' }))
    .catch(() => { try { console.warn(msg) } catch { /* لا شيء */ } })
  return msg
}
