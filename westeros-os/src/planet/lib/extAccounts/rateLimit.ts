// 🚦 محدِّد معدّل بنافذةٍ منزلقة — في الذاكرة، لكل نسخة خادم.
//
// ⚠️ على Vercel قد تعمل عدّة نسخ، فالحدّ هنا **لكل نسخة** — طبقةٌ أولى رخيصة
// تصدّ الإغراق من مصدرٍ واحد. الحدود الحرجة (محاولات الرمز · قفل الحساب بعد
// كلمات مرور خاطئة) **مخزّنةٌ في السجلّ نفسه** فلا تتجاوزها كثرةُ النسخ.
//
// مكتفٍ بذاته (بلا استيراد من النظام).

export interface RateLimiter {
  /** يسجّل محاولة ويعيد هل هي مسموحة، ومتى تُتاح التالية */
  hit(key: string, now?: number): { ok: boolean; retryAfterMs: number; remaining: number }
  /** يعيد ضبط مفتاح (مثلاً بعد دخولٍ ناجح) */
  reset(key: string): void
  size(): number
}

export function createRateLimiter(limit: number, windowMs: number, maxKeys = 20_000): RateLimiter {
  const hits = new Map<string, number[]>()
  const prune = (now: number) => {
    if (hits.size <= maxKeys) return
    for (const [k, arr] of hits) {
      if (!arr.length || now - arr[arr.length - 1] > windowMs) hits.delete(k)
      if (hits.size <= maxKeys * 0.8) break
    }
    // ما زال كبيراً؟ — الأقدم أولاً (Map يحفظ ترتيب الإدراج)
    while (hits.size > maxKeys) { const first = hits.keys().next().value; if (first === undefined) break; hits.delete(first) }
  }
  return {
    hit(key, now = Date.now()) {
      const arr = (hits.get(key) || []).filter(t => now - t < windowMs)
      if (arr.length >= limit) {
        hits.set(key, arr)
        return { ok: false, retryAfterMs: Math.max(0, windowMs - (now - arr[0])), remaining: 0 }
      }
      arr.push(now)
      hits.delete(key); hits.set(key, arr)
      prune(now)
      return { ok: true, retryAfterMs: 0, remaining: limit - arr.length }
    },
    reset(key) { hits.delete(key) },
    size() { return hits.size },
  }
}

/** عنوان العميل من ترويسات الوكيل (Vercel يضع `x-forwarded-for`) — للحدّ وحده لا للثقة */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for') || ''
  const first = xff.split(',')[0]?.trim()
  return (first || req.headers.get('x-real-ip') || 'unknown').slice(0, 64)
}
