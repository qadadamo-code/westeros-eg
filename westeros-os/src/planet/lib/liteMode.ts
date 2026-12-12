// ⚡ **«الوضع الخفيف»** — للأجهزة المتواضعة (لابتوب ٤GB، جوال أندرويد متوسّط) التي
// يبقى النظام مفتوحاً عليها طول اليوم في تبويبٍ أو أكثر.
//
// بلاغ المالك: «الموظفين بيشتكوا إنو السستم تقيل على الجهاز وبيعلّق الجهاز».
// القياس (`scratchpad/device-perf-probe.mjs`) أظهر أن الكلفة الدائمة **بصرية** لا بيانات:
// حركاتٌ لا نهائية (هالات الرئيسية · شاشة الترحيب · نقاط النبض) · طبقات
// `backdrop-filter` فوق محتوى يتمرّر (الشريط السفلي · النوافذ) · خلفية WebGL في
// الرئيسية · حركات framer-motion. الوضع الخفيف يطفئها كلها **بلا أي تغييرٍ في
// السلوك أو البيانات**: `data-lite` على `<html>` + قواعد CSS في `globals.css` +
// `MotionConfig reducedMotion="always"` في التخطيط + `useLite()` لما يرسم بـJS.
//
// التفضيل **لهذا الجهاز** (`localStorage` — مثل حجم الخطّ وتقليل الحركة):
//   'auto' (الافتراضي) ⇒ يُفعَّل تلقائياً على جهازٍ ضعيف أو مع «تقليل الحركة» في النظام
//                        أو إن قيس بطء الإطارات عند الفتح · 'on' دائماً · 'off' أبداً.

export type LitePref = 'auto' | 'on' | 'off'
export const LITE_KEY = 'crm_lite_mode'
/** قياس «إطارات بطيئة» عند الفتح علّم هذا الجهاز ضعيفاً — يُطبَّق من أول رسمٍ في المرّة التالية */
export const LITE_SLOW_KEY = 'crm_lite_slow'
export const LITE_EVENT = 'crm-lite-change'

export interface DeviceHints {
  deviceMemory?: number
  hardwareConcurrency?: number
  reducedMotion?: boolean
  saveData?: boolean
  /** قياسٌ سابق على هذا الجهاز وجد الإطارات بطيئة */
  measuredSlow?: boolean
  /** User-Agent — لأجهزة هواوي/HarmonyOS وWebView أندرويد القديم (انظر `uaLooksWeak`) */
  userAgent?: string
  /** `navigator.platform` و`maxTouchPoints` — آيباد يتنكّر بـ«Macintosh» (انظر `isIPadOS`) */
  platform?: string
  maxTouchPoints?: number
}

/**
 * 📱 **آيباد** — بلاغ المالك: «في الايباد السستم بيعلق كتير، بيكون بطيء جدا جدا» (والآيباد نفسه يُستعمل
 * للاجتماعات المرئية). سفاري iPadOS 13+ يُبلغ User-Agent ماك مكتبي («Macintosh») ولا يكشف
 * `deviceMemory`، فلم يلتقطه أيّ حدٍّ هنا: كان يُعامَل «ماك قوياً» ويأخذ كل طبقات `backdrop-filter`
 * والحركات اللانهائية وframer-motion وWebGL — وهي بالضبط أغلى ما في WebKit على الآيباد (كل طبقةٍ مموّهة
 * فوق محتوى يتمرّر تُعاد كل إطار، وكل طبقة تركيبٍ ذاكرةٌ على GPU يتقاسمه مع مرمّز الفيديو في الاجتماع).
 * الكشف الصادق: «iPad» في الـUA (وضع «الموقع للجوال») أو ماك **يلمس** (`maxTouchPoints > 1`) — لا ماك
 * حقيقيّ يُبلغ لمساً. الآيفون خارجها عمداً (تخطيط الجوال أخفّ أصلاً ولا بلاغ عنه).
 * ونفس المنطق حرفياً في `LITE_BOOT_SCRIPT`.
 */
export function isIPadOS(ua: string | undefined | null, platform?: string | null, maxTouchPoints?: number | null): boolean {
  const s = `${ua || ''} ${platform || ''}`
  if (/\biPad\b/.test(s)) return true
  return /Macintosh|MacIntel/.test(s) && Number(maxTouchPoints) > 1
}

/**
 * 📱 **هواوي (MatePad) وWebView أندرويد القديم** — بلاغ المالك: «على التابلت الهواوي في تعليق
 * كتير ولاج». هذه الأجهزة كثيراً ما تُبلغ ٨ أنوية و٨GB فلا يلتقطها حدّ الذاكرة/الأنوية، لكن
 * محرّك الويب فيها (WebView هواوي/ArkWeb بلا خدمات جوجل، وكروميوم أقدم بنسخٍ كثيرة) أبطأ
 * بكثير في التمويه (`backdrop-filter`) والحركات وWebGL — بالضبط ما يطفئه الوضع الخفيف.
 * ونفس المنطق حرفياً في `LITE_BOOT_SCRIPT` (`LITE_UA_RE`).
 */
export const LITE_UA_RE = /HUAWEI|HarmonyOS|OpenHarmony|HMSCore|HuaweiBrowser|ArkWeb/i
/** كروميوم أندرويد أقدم من هذا ⇒ WebView قديم (لا تحديثات من المتجر على أجهزة بلا جوجل) */
export const LITE_OLD_CHROME = 100

export function uaLooksWeak(ua: string | undefined | null): boolean {
  if (!ua) return false
  if (LITE_UA_RE.test(ua)) return true
  if (!/Android/i.test(ua)) return false
  const m = /Chrome\/(\d+)/.exec(ua)
  return !!m && Number(m[1]) > 0 && Number(m[1]) < LITE_OLD_CHROME
}

/** جهازٌ ضعيف؟ — ذاكرة ≤ ٤GB أو أنوية ≤ ٤ أو «تقليل الحركة» أو «توفير البيانات» أو قياسٌ بطيء */
export function detectLowEnd(h: DeviceHints): boolean {
  if (h.reducedMotion || h.saveData || h.measuredSlow) return true
  if (uaLooksWeak(h.userAgent)) return true
  if (isIPadOS(h.userAgent, h.platform, h.maxTouchPoints)) return true
  if (typeof h.deviceMemory === 'number' && h.deviceMemory > 0 && h.deviceMemory <= 4) return true
  if (typeof h.hardwareConcurrency === 'number' && h.hardwareConcurrency > 0 && h.hardwareConcurrency <= 4) return true
  return false
}

export function normalizeLitePref(raw: unknown): LitePref {
  return raw === 'on' || raw === 'off' ? raw : 'auto'
}

export function resolveLite(pref: LitePref, lowEnd: boolean): boolean {
  return pref === 'on' ? true : pref === 'off' ? false : lowEnd
}

/**
 * نافذةٌ واحدة من الإطارات عند الفتح: بطيئة إن تجاوز الوسيط ٣٤ms (أقلّ من ~٣٠ إطاراً/ث)،
 * **أو** إن كان ربعها على الأقل متقطّعاً (> ٥٠ms) — «تعليق» متكرّر بوسيطٍ يبدو سليماً، وهو
 * ما يحسّه الموظف لاجاً على تابلت هواوي. جهازٌ قادرٌ ساكن لا يقترب من أيٍّ منهما.
 */
export function framesLookSlow(deltas: number[]): boolean {
  if (deltas.length < 20) return false
  const s = [...deltas].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] > 34 || s[Math.floor(s.length * 0.75)] > 50
}

/** لماذا يرى «تلقائي» هذا الجهاز ضعيفاً؟ — نصٌّ قصير لبطاقة الإعدادات (أو `null`) */
export function lowEndReason(h: DeviceHints): string | null {
  if (h.reducedMotion) return 'تقليل الحركة مفعّل في الجهاز'
  if (h.saveData) return 'توفير البيانات مفعّل'
  if (uaLooksWeak(h.userAgent)) return LITE_UA_RE.test(h.userAgent || '') ? 'جهاز هواوي / HarmonyOS' : 'متصفّح الجهاز قديم'
  if (isIPadOS(h.userAgent, h.platform, h.maxTouchPoints)) return 'آيباد — التمويه والحركات ثقيلة على سفاري'
  if (h.measuredSlow) return 'قسنا الإطارات بطيئة على هذا الجهاز'
  if (typeof h.deviceMemory === 'number' && h.deviceMemory > 0 && h.deviceMemory <= 4) return 'ذاكرة الجهاز محدودة'
  if (typeof h.hardwareConcurrency === 'number' && h.hardwareConcurrency > 0 && h.hardwareConcurrency <= 4) return 'معالج الجهاز محدود'
  return null
}

// ── المتصفّح ──────────────────────────────────────────────────────────────

export function readDeviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {}
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  let reducedMotion = false, measuredSlow = false
  try { reducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* */ }
  try { measuredSlow = localStorage.getItem(LITE_SLOW_KEY) === '1' } catch { /* */ }
  return { deviceMemory: n.deviceMemory, hardwareConcurrency: n.hardwareConcurrency, reducedMotion, saveData: !!n.connection?.saveData, measuredSlow, userAgent: n.userAgent, platform: n.platform, maxTouchPoints: n.maxTouchPoints }
}

export function loadLitePref(): LitePref {
  try { return normalizeLitePref(localStorage.getItem(LITE_KEY)) } catch { return 'auto' }
}

/** الحالة الفعلية الآن — من `<html data-lite>` (السكربت المبكّر يضعها قبل أول رسم) */
export function isLiteActive(): boolean {
  try { return typeof document !== 'undefined' && document.documentElement.dataset.lite === '1' } catch { return false }
}

export function applyLite(on: boolean): void {
  if (typeof document === 'undefined') return
  const r = document.documentElement
  if (on === (r.dataset.lite === '1')) return
  if (on) r.dataset.lite = '1'; else delete r.dataset.lite
  try { window.dispatchEvent(new Event(LITE_EVENT)) } catch { /* */ }
}

export function saveLitePref(p: LitePref): void {
  const v = normalizeLitePref(p)
  try { if (v === 'auto') localStorage.removeItem(LITE_KEY); else localStorage.setItem(LITE_KEY, v) } catch { /* وضعٌ خاص */ }
  applyLite(resolveLite(v, detectLowEnd(readDeviceHints())))
}

export function subscribeLite(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(LITE_EVENT, cb)
  return () => window.removeEventListener(LITE_EVENT, cb)
}

/**
 * 🩺 قياسٌ واحد بعد الفتح (التفضيل «تلقائي» والوضع غير مفعّل): ثانيتان من الإطارات.
 * بطيئة ⇒ يُفعَّل الوضع الخفيف الآن ويُحفظ للمرّة التالية. لا يعمل والتبويب مخفي،
 * ولا يتكرّر في الجلسة نفسها.
 */
export function probeSlowFrames(): () => void {
  if (typeof window === 'undefined' || isLiteActive() || loadLitePref() !== 'auto') return () => {}
  try { if (sessionStorage.getItem('crm_lite_probed')) return () => {}; sessionStorage.setItem('crm_lite_probed', '1') } catch { /* */ }
  if (document.visibilityState !== 'visible') return () => {}
  const deltas: number[] = []
  let last = 0, raf = 0, stopped = false
  const t0 = performance.now()
  const step = (t: number) => {
    if (stopped) return
    if (last) deltas.push(t - last)
    last = t
    if (document.visibilityState !== 'visible') return   // لا حكم على تبويبٍ أُخفي
    if (t - t0 < 2000) { raf = requestAnimationFrame(step); return }
    if (framesLookSlow(deltas)) {
      try { localStorage.setItem(LITE_SLOW_KEY, '1') } catch { /* */ }
      applyLite(true)
    }
  }
  raf = requestAnimationFrame(step)
  return () => { stopped = true; cancelAnimationFrame(raf) }
}

/** قبل أول رسم — نفس منطق `detectLowEnd`/`resolveLite` بلا استيراد (سكربتٌ مضمَّن في `<head>`) */
export const LITE_BOOT_SCRIPT = `try{var p=localStorage.getItem('${LITE_KEY}'),n=navigator,m=n.deviceMemory,c=n.hardwareConcurrency,u=n.userAgent||'',v,on=p==='on'||(p!=='off'&&((window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)||(n.connection&&n.connection.saveData)||localStorage.getItem('${LITE_SLOW_KEY}')==='1'||(m>0&&m<=4)||(c>0&&c<=4)||${LITE_UA_RE}.test(u)||/\\biPad\\b/.test(u+' '+n.platform)||(/Macintosh|MacIntel/.test(u+' '+n.platform)&&n.maxTouchPoints>1)||(/Android/i.test(u)&&(v=/Chrome\\/(\\d+)/.exec(u))&&+v[1]>0&&+v[1]<${LITE_OLD_CHROME})));if(on)document.documentElement.setAttribute('data-lite','1')}catch(e){}`
