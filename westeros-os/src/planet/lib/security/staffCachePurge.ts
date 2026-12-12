// 🧹 **مسح نسخ بيانات الشركة المحفوظة في المتصفّح** — حين يفقد صاحب الجهاز حقّ قراءتها.
//
// بلاغ المالك: «لما نحوّل موظف لحساب ضيف ليش لسة بيشوف البيانات؟». القراءات المشتركة
// (`hooks/useSharedList`) تُرسم **أوّلاً من كاش `localStorage`** ثم تُحدَّث من الخادم؛ والخادم
// حين يرفض مفتاحاً (عطل) يبقى الكاش كما هو — فكانت العملاء والمهام والفريق تُعرض لمن جُمِّد
// «مثل الضيف» (أو حُوِّل فريلانسر، أو أُوقف) من نسخته القديمة إلى الأبد.
//
// يُمسح هنا **ما هو نسخةٌ من الخادم وحده** (يُعاد جلبه لمن يحقّ له): `shared_*` (ونسخ النجاة
// `__rescue`) · روستر/عملاء/صلاحيات قديمة بأسمائها. **لا يُمسح** ما كتبه صاحب الجهاز ولم
// يُرسَل بعد (المسوّدات · طابور البصمة · التفضيلات) — لا فقدان بيانات.
// منطقٌ بلا استيراد: يعمل في المتصفّح ويُختبر في Node بتخزينٍ وهمي.

const PREFIXES = ['shared_', 'crm_client_', 'crm_emp_']
const EXACT = new Set(['crm_clients_added', 'crm_granular_perms', 'crm_slack_team', 'crm_leave_requests'])

/** هل هذا مفتاحٌ يحمل نسخةً من بيانات الشركة؟ */
export const isStaffDataCacheKey = (k: string): boolean =>
  !!k && (EXACT.has(k) || PREFIXES.some(p => k.startsWith(p)))

type KV = Pick<Storage, 'length' | 'key' | 'removeItem'>

/** يمسح كل نسخ بيانات الشركة — يعيد عدد ما مُسح */
export function purgeStaffDataCaches(store?: KV | null): number {
  const s = store ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (!s) return 0
  const keys: string[] = []
  try {
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && isStaffDataCacheKey(k)) keys.push(k) }
    for (const k of keys) s.removeItem(k)
  } catch { /* تخزينٌ محجوب — لا شيء محفوظ أصلاً */ }
  return keys.length
}

/** يمسح نسخة مفتاحٍ مشتركٍ واحد (ونسخة نجاته) — محجوبٌ عن صاحب الجلسة الآن */
export function purgeSharedKeyCache(key: string, store?: Pick<Storage, 'removeItem'> | null): void {
  const s = store ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (!s || !key) return
  try { s.removeItem(`shared_${key}`); s.removeItem(`shared_${key}__rescue`) } catch { /* محجوب */ }
}

/** علامة الردّ التي تعني «حسابك الآن مثل الضيف» (`lib/empFreeze.FROZEN_GUEST_ERROR`) */
export const GUEST_FROZEN_DENIAL = 'account_frozen_guest'
const RELOAD_FLAG = 'pc_guest_frozen_purged'

/**
 * «مثل الضيف»: يمسح كل النسخ، ثم يعيد تحميل التبويب **مرّةً واحدة** كي لا يبقى في الذاكرة
 * ما رُسم من الكاش قبل الردّ. العلامة في `sessionStorage` تمنع حلقة إعادة التحميل.
 */
export function onGuestFrozenDenial(): void {
  purgeStaffDataCaches()
  try {
    if (typeof sessionStorage === 'undefined' || typeof location === 'undefined') return
    if (sessionStorage.getItem(RELOAD_FLAG)) return
    sessionStorage.setItem(RELOAD_FLAG, '1')
    location.reload()
  } catch { /* بلا تخزين جلسة — لا إعادة (لا حلقة) */ }
}
