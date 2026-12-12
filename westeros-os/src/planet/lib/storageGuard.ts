'use client'
// 🧹 حارس التخزين المحلي — الكاش ضيفٌ لا ساكن.
//
// المشكلة التي كشفها المستخدم: `localStorage` امتلأ على اللابتوب، فصارت كل
// كتابة تفشل **بصمت** داخل `try/catch`. النتيجة لم تكن رسالة خطأ بل سلوكاً
// غامضاً: أغنية تعمل بلا أن يعرف النظام أنها تعمل، وحالات لا تُحفظ، وإعدادات
// تعود لسابقها بعد إعادة التحميل — كلّها أعراض لسبب واحد لا يظهر في أي سجلّ.
//
// القاعدة: **ما يمكن إعادة جلبه من الخادم لا يستحق مكاناً دائماً.** كاشات
// `shared_*` نسخٌ من قوائم الخادم — نُخلي أكبرها عند الضيق، ويُعاد جلبها عند
// الحاجة. أما ما لا يُستعاد (نسخ النجاة، تفضيلات المستخدم) فلا يُمسّ.

/** بادئات آمنة للإخلاء — كلّها كاش يُعاد بناؤه من الخادم */
const EVICTABLE = ['shared_']
/** لا تُمسّ أبداً: نسخة نجاة قد تكون آخر أثر لبيانات ضاعت من الخادم */
const PROTECTED = ['rescue_', 'crm_music_', 'crm_remember_session', 'crm_granular_perms']

const isEvictable = (key: string) =>
  EVICTABLE.some(p => key.startsWith(p)) && !PROTECTED.some(p => key.startsWith(p))

/** تقدير الحجم بالبايت (UTF-16 ⇒ حرفان لكل رمز تقريباً) */
export const entryBytes = (key: string, value: string) => (key.length + value.length) * 2

export interface StorageEntry { key: string; bytes: number }

/** مسح المخزن مرة واحدة — مرتّباً تنازلياً بالحجم */
export function listEntries(store: Storage): StorageEntry[] {
  const out: StorageEntry[] = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (!key) continue
    out.push({ key, bytes: entryBytes(key, store.getItem(key) || '') })
  }
  return out.sort((a, b) => b.bytes - a.bytes)
}

export const usedBytes = (store: Storage): number =>
  listEntries(store).reduce((s, e) => s + e.bytes, 0)

/**
 * 🛡️ كاشاتٌ معروضة على الشاشة الآن — تُخلى **أخيراً**.
 *
 * إخلاء كاش قائمةٍ مفتوحة كان يفرّغ صفحةً أمام عين صاحبها (جلسات التصوير
 * مثلاً)، وإعادة ملئها تتوقّف على جلبٍ قد يرى البصمة نفسها فلا يوزّع شيئاً.
 * القائمة الخاملة أرخص إخلاءً بكثير: لا أحد ينظر إليها الآن.
 */
let shieldFn: () => Set<string> = () => new Set()
export const setEvictionShield = (fn: () => Set<string>) => { shieldFn = fn }

/**
 * يختار ما يُخلى لتحرير `needed` بايت — الأكبر أولاً، ومن القابل للإخلاء وحده.
 * الخاملُ أولاً ثم المعروض عند الضرورة. دالّة صافية: تُقرّر ولا تحذف.
 */
export function pickEvictions(entries: StorageEntry[], needed: number, shielded?: Set<string>): string[] {
  const guard = shielded ?? new Set<string>()
  const picked: string[] = []
  let freed = 0
  const sweep = (allowShielded: boolean) => {
    for (const e of entries) {
      if (freed >= needed) return
      if (!isEvictable(e.key)) continue
      if (guard.has(e.key) !== allowShielded) continue
      if (picked.includes(e.key)) continue
      picked.push(e.key)
      freed += e.bytes
    }
  }
  sweep(false)              // الخامل أولاً
  if (freed < needed) sweep(true)   // ثم المعروض — الامتلاء أسوأ من إخلائه
  return picked
}

/** يُخلي فعلياً — يعيد عدد البايتات المحرَّرة */
export function evictCaches(needed: number): number {
  if (typeof window === 'undefined') return 0
  try {
    const entries = listEntries(window.localStorage)
    let guard = new Set<string>()
    try { guard = shieldFn() } catch { /* الدرع تحسين لا شرط */ }
    const keys = pickEvictions(entries, needed, guard)
    let freed = 0
    for (const k of keys) {
      const e = entries.find(x => x.key === k)
      window.localStorage.removeItem(k)
      freed += e?.bytes || 0
    }
    return freed
  } catch { return 0 }
}

/**
 * كتابة آمنة: تحاول، وعند الامتلاء تُخلي كاشاً بقدر الحاجة ثم تعيد المحاولة.
 * تعيد نجاحها صراحةً — الصمت هو ما جعل العطل غامضاً في المرة الأولى.
 */
export function safeSetItem(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    // نطلب ضعف المطلوب: الإخلاء بالقدر بالضبط يعيدنا للامتلاء بعد كتابتين
    const freed = evictCaches(entryBytes(key, value) * 2)
    if (!freed) return false
    try {
      window.localStorage.setItem(key, value)
      return true
    } catch { return false }
  }
}
