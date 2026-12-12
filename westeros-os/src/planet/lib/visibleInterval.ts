import { isLiteActive } from '@planet/lib/liteMode'

/**
 * ⏸️ **نبضةٌ دوريّة لا تعمل والتبويب مخفي** — لاستطلاعات القراءة/العرض وحدها.
 *
 * تبويبٌ في الخلفية يظلّ يجلب ويحلّل ويعيد الرسم كل ١٥–٣٠ ثانية بلا أحدٍ يرى
 * النتيجة — فيدفع الجهاز (والبطارية) ثمنها، وعند العودة للتبويب تتراكم المهام
 * فيبدو «لاج» أوّل نقرة. هنا: النبضة تُتخطّى والتبويب مخفي، وعند عودته تُنفَّذ
 * مرّةً فوراً إن فاتها موعدٌ — فما يراه الموظف حديثٌ كما كان تماماً.
 *
 * ⚠️ لا تُستعمل للمحرّكات التي **تكتب** أو **تنبّه** في الخلفية (تذكيرات،
 * إشعارات سطح المكتب، الحضور) — تلك تعمل والتبويب مخفي عمداً.
 */
export function visibleInterval(fn: () => void, ms: number, opts?: { liteMs?: number }): () => void {
  // ⚡ «الوضع الخفيف» (`lib/liteMode`): تحديثٌ غير حرج أبطأ (يختاره المستدعي صراحةً)
  if (opts?.liteMs && isLiteActive()) ms = Math.max(ms, opts.liteMs)
  if (typeof document === 'undefined') {
    const t = setInterval(fn, ms)
    return () => clearInterval(t)
  }
  let missed = false
  const tick = () => {
    if (document.visibilityState !== 'visible') { missed = true; return }
    fn()
  }
  const onVis = () => {
    if (document.visibilityState === 'visible' && missed) { missed = false; fn() }
  }
  const t = setInterval(tick, ms)
  document.addEventListener('visibilitychange', onVis)
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
}
