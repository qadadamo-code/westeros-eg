// 🔤 اتجاه النص يتبع لغته لا لغة الواجهة.
//
// الواجهة عربية (`dir="rtl"`)، فكل نصّ يُعرض بمحاذاة اليمين. وهذا صحيح للعربي
// وخاطئ تماماً للإنجليزي: جملة إنجليزية بمحاذاة اليمين تُقرأ متعثّرة، وعلامةُ
// نهايتها تقفز إلى بدايتها (`Hello world.` تصير `.Hello world`)، والقوائم
// والروابط تنقلب. القاعدة العالمية: **الاتجاه من المحتوى**.
//
// الطريقة: أول **حرف قويّ** في النص يحسم الاتجاه — وهو ما يفعله معيار يونيكود
// للاتجاه الثنائي. الأرقام والرموز والمسافات والإيموجي محايدة لا رأي لها، فلا
// تجعل «١٢٣ Hello» عربية ولا «123 مرحبا» إنجليزية.

export type TextDir = 'rtl' | 'ltr'

/**
 * 🌐 اتجاه **الواجهة** الآن (`<html dir>`) — للكود الذي يحسب مواضع/اتجاهات بالـJS خارج React
 * (قوائم منبثقة بإحداثيات، سحب، تمرير أفقي). على الخادم ⇒ `rtl` (العربية افتراضية).
 */
export function uiDir(): TextDir {
  return typeof document !== 'undefined' && document.documentElement.dir === 'ltr' ? 'ltr' : 'rtl'
}

/** سهم «إلى / ثم» للنصوص الخام (توست · `title` · `join`): ← بالعربية، → بالإنجليزية. داخل JSX استعمل `<FwdArrow />`. */
export const fwdArrow = (): string => (uiDir() === 'ltr' ? '→' : '←')

/**
 * يسارُ لوحةٍ منبثقة (`position: fixed`) عرضها `w` تُحاذي **بداية** الزرّ:
 * حافّته اليمنى في العربية، واليسرى في الإنجليزية — محصورةً داخل الشاشة بهامش `pad`.
 */
export function startAlignedLeft(r: { left: number; right: number }, w: number, vw = typeof window !== 'undefined' ? window.innerWidth : 1024, pad = 8): number {
  const raw = uiDir() === 'rtl' ? r.right - w : r.left
  return Math.max(pad, Math.min(raw, vw - w - pad))
}

// نطاقات الحروف القويّة: العربية والعبرية والفارسية والأردية… مقابل اللاتينية
const RTL_STRONG = /[֐-׿؀-ۿ܀-ݏݐ-ݿࢠ-ࣿיִ-﷿ﹰ-﻿]/
const LTR_STRONG = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/

/**
 * اتجاه النص من أول حرف قويّ فيه.
 * النص الفارغ أو المكوّن من أرقام ورموز فقط ⇒ `rtl` (لغة الواجهة) — لا معنى
 * لقلب «١٢٣» أو «👍» إلى اليسار.
 */
export function detectDir(text: string, fallback: TextDir = uiDir()): TextDir {
  const t = text || ''
  for (const ch of t) {
    if (RTL_STRONG.test(ch)) return 'rtl'
    if (LTR_STRONG.test(ch)) return 'ltr'
  }
  return fallback
}

/** صنف المحاذاة الموافق للاتجاه — المحاذاة تتبع الاتجاه دائماً */
export const alignClass = (dir: TextDir) => (dir === 'rtl' ? 'text-right' : 'text-left')

/** خصائص جاهزة لأي عنصر نصّي: الاتجاه والمحاذاة معاً */
export function dirProps(text: string, fallback: TextDir = uiDir()) {
  const dir = detectDir(text, fallback)
  return { dir, className: alignClass(dir) }
}

/**
 * هل النص مختلط (عربي وإنجليزي معاً)؟
 * يفيد في القرار البصري: المختلط يبقى على اتجاه أوّله، لكن قد نتركه بلا
 * `text-align` قسريّ كي لا تنكسر الأسطر الإنجليزية داخله.
 */
export function isMixed(text: string): boolean {
  const t = text || ''
  return RTL_STRONG.test(t) && LTR_STRONG.test(t)
}
