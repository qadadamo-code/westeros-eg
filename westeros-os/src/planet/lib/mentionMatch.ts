// 🔤 مطابقة @منشن **بالعربي أو بالإنجليزي** — خالصةٌ بلا React (مختبَرة: `scratchpad/sn-mention-bilingual-test.ts`).
//
//  • كل مرشّحٍ له عدّة أسماء: المخزَّن (عربيّ غالباً) + اللاتيني (الاسم الإنجليزي اليدوي/اسم البصمة/نقل الحروف)
//    + أسماؤه على Slack — ويطابق ما يكتبه المستخدم أيّاً منها.
//  • العربية تُطبَّع: التشكيل والتطويل يُحذفان · أ/إ/آ/ٱ ⇒ ا · ة ⇒ ه · ى/ئ ⇒ ي · ؤ ⇒ و. اللاتيني بلا حالة أحرف
//    وبلا علامات (é ⇒ e).
//  • الترتيب: تطابقٌ تامّ ⇒ بداية الاسم ⇒ بداية أي كلمة ⇒ جزءٌ من الاسم (كالسابق) — وعند التساوي يبقى ترتيب القائمة.
// 🛡️ للمطابقة وحدها: الإدراج يبقى بالاسم المخزَّن كما هو (`@${label} `) فالإشعارات والتحليل لا تتغيّر.

const DIAC = /[ً-ٰٟۖ-ۭـ]/g

/** تطبيع كلمةٍ أو اسم للمطابقة (لا يُعرض ولا يُحفظ) */
export function normMention(s: string): string {
  return String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(DIAC, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و') // i18n-keep
    .toLowerCase()
    .replace(/[^a-z0-9ء-ي\s]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

/** درجة تطابق `q` (مطبَّعاً) مع اسمٍ واحد — الأصغر أفضل، و`null` لا تطابق */
export function nameScore(q: string, name: string): number | null {
  const n = normMention(name)
  if (!q) return 3
  if (!n) return null
  const flat = n.replace(/ /g, '')
  const qf = q.replace(/ /g, '')
  if (flat === qf) return 0
  if (flat.startsWith(qf)) return 1
  if (n.split(' ').some(w => w.startsWith(qf))) return 2
  if (flat.includes(qf)) return 3
  return null
}

/** أفضل درجةٍ بين أسماء المرشّح */
export function mentionScore(query: string, names: (string | null | undefined)[]): number | null {
  const q = normMention(query)
  let best: number | null = null
  for (const nm of names) {
    if (!nm) continue
    const s = nameScore(q, nm)
    if (s !== null && (best === null || s < best)) best = s
    if (best === 0) break
  }
  return best
}

/** يرتّب المرشّحين حسب التطابق (ثابتٌ عند التساوي) ويقصّ إلى `limit` */
export function rankMentions<T>(query: string, items: T[], namesOf: (t: T) => (string | null | undefined)[], limit = 8): T[] {
  const scored: { t: T; s: number; i: number }[] = []
  items.forEach((t, i) => { const s = mentionScore(query, namesOf(t)); if (s !== null) scored.push({ t, s, i }) })
  scored.sort((a, b) => a.s - b.s || a.i - b.i)
  return scored.slice(0, limit).map(x => x.t)
}

/** هل يكتب المستخدم بحروفٍ لاتينية (فنحتاج الأسماء اللاتينية للمطابقة) */
export const hasLatin = (s: string): boolean => /[a-z]/i.test(s || '')
