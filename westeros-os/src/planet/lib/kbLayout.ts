// ⌨️🔄 **«حوّل اللغة»: نصٌّ كُتب واللوحة على اللغة الغلط** — منطقٌ خالص (`scratchpad/kb-layout-test.ts`).
//
// بطلب المالك ٧/١٢: «بكون بدي أكتب عربي بلاقي نفسي كاتب إنجليزي وبقعد أكتب كتير… بدي كليك يمين، ومن ضمن القائمة
// خيار تحويل اللغة، وتلقائي يعرف الأحرف مكانها فين بالكيبورد ويحوّلها». كل حرفٍ يُستبدل بالحرف الذي على **نفس المفتاح**
// في اللوحة الأخرى (العربية القياسية للحاسوب ↔ الإنجليزية QWERTY)، ويُكتشف الاتجاه من أغلب الحروف.

/** المفتاح الإنجليزي ⇒ الحرف العربي على نفس المفتاح (بلا Shift ثم مع Shift) */
const EN_TO_AR: Record<string, string> = {
  q: 'ض', w: 'ص', e: 'ث', r: 'ق', t: 'ف', y: 'غ', u: 'ع', i: 'ه', o: 'خ', p: 'ح', '[': 'ج', ']': 'د',
  a: 'ش', s: 'س', d: 'ي', f: 'ب', g: 'ل', h: 'ا', j: 'ت', k: 'ن', l: 'م', ';': 'ك', "'": 'ط',
  z: 'ئ', x: 'ء', c: 'ؤ', v: 'ر', b: 'لا', n: 'ى', m: 'ة', ',': 'و', '.': 'ز', '/': 'ظ', '`': 'ذ',
  Q: 'َ', W: 'ً', E: 'ُ', R: 'ٌ', T: 'لإ', Y: 'إ', U: '‘', I: '÷', O: '×', P: '؛', '{': '<', '}': '>',
  A: 'ِ', S: 'ٍ', D: ']', F: '[', G: 'لأ', H: 'أ', J: 'ـ', K: '،', L: '/', ':': ':', '"': '"',
  Z: '~', X: 'ْ', C: '}', V: '{', B: 'لآ', N: 'آ', M: '’', '<': ',', '>': '.', '?': '؟', '~': 'ّ',
}

/** العكس — الأطول أوّلاً («لا» قبل «ل») */
const AR_TO_EN: [string, string][] = Object.entries(EN_TO_AR)
  .map(([en, ar]) => [ar, en] as [string, string])
  // ما يتكرّر في الطرفين (`:` و`"`) لا يُعكس عبثاً، وأوّل مفتاحٍ يفوز
  .filter(([ar], i, all) => all.findIndex(x => x[0] === ar) === i)
  .sort((a, b) => b[0].length - a[0].length)
// حروفٌ تُكتب بأشكالٍ بديلة على لوحاتٍ أخرى ⇒ أقرب مفتاح
const AR_EXTRA: [string, string][] = [['ک', ';'], ['ی', 'n'], ['ي', 'd'], ['ى', 'n'], ['ه', 'i'], ['ة', 'm']]

const AR_LETTER = /[؀-ۿ]/
const LATIN_LETTER = /[A-Za-z]/

export type KbTarget = 'ar' | 'en'

/** لأيّ لغةٍ يُحوَّل النص؟ أغلب حروفه لاتينية ⇒ للعربي، وإلا للإنجليزي. بلا حروف ⇒ `null` */
export function detectKbTarget(text: string): KbTarget | null {
  let ar = 0, en = 0
  for (const ch of String(text || '')) {
    if (AR_LETTER.test(ch)) ar++
    else if (LATIN_LETTER.test(ch)) en++
  }
  if (!ar && !en) return null
  return en >= ar ? 'ar' : 'en'
}

/** يحوّل كل حرفٍ إلى ما على نفس المفتاح في لوحة `to` — المسافات والأرقام والرموز غير المعروفة كما هي */
export function convertKbLayout(text: string, to: KbTarget): string {
  const s = String(text || '')
  if (to === 'ar') {
    let out = ''
    for (const ch of s) {
      const lower = ch.length === 1 && /[A-Z]/.test(ch) && !(ch in EN_TO_AR) ? ch.toLowerCase() : ch
      out += EN_TO_AR[ch] ?? EN_TO_AR[lower] ?? ch
    }
    return out
  }
  let out = ''
  for (let i = 0; i < s.length;) {
    let hit = false
    for (const [ar, en] of AR_TO_EN) {
      if (s.startsWith(ar, i)) { out += en; i += ar.length; hit = true; break }
    }
    if (hit) continue
    const extra = AR_EXTRA.find(([ar]) => s.startsWith(ar, i))
    if (extra) { out += extra[1]; i += extra[0].length; continue }
    out += s[i]; i++
  }
  return out
}

/** تحويلٌ باتجاهٍ مكتشف — `null` إن لم يكن فيه ما يُحوَّل */
export function autoConvertKb(text: string): { to: KbTarget; text: string } | null {
  const to = detectKbTarget(text)
  if (!to) return null
  const converted = convertKbLayout(text, to)
  return converted === text ? null : { to, text: converted }
}

/** معاينةٌ قصيرة لعنوان البند في القائمة */
export const kbPreview = (s: string, max = 24): string => {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/** حقول كتابة نصّية يصلح فيها التحويل — لا كلمات مرور ولا أرقام ولا تواريخ */
const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel'])
export const isTextInputType = (type: string | null | undefined): boolean => TEXT_INPUT_TYPES.has(String(type || '').toLowerCase())
