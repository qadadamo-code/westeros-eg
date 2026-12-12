// 🔤 **عرض أسماء الناس والعملاء بلغة المشاهد** — طبقة عرضٍ فقط، بلا React ولا 'use client'.
//
//  • العربية: الاسم **كما خُزِّن حرفياً** (نفس القيمة — لا تغيير بايتٍ واحد).
//  • الإنجليزية: الاسم الإنجليزي اليدوي (`nameEn` — يكتبه المدير أو صاحبه) ⇒ اسم البصمة
//    اللاتيني للموظف (`name_en`) ⇒ سجلّ الأسماء اليدوية المعروف (لمن لا نملك إلا اسمه) ⇒
//    `latinName` (نقل حروف آلي).
//
// 🛡️ **ناتج هذه الدوال للعرض وحده**: لا يُحفظ، ولا يُقارن، ولا يصير مفتاحاً أو معرّفاً، ولا
// يُرسل للخادم، ولا يدخل البحث (البحث يطابق العربي — ويجوز **إضافةً** اللاتيني)، ولا يُدرج في
// منشن، ولا في تصدير ولا موجّه ذكاء ولا رسالةٍ صادرة. `scratchpad/name-latin-test.ts` يحرس ذلك.
// ⚡ قاموس النقل (`nameLatin`, ~١١ ك.ب) لا يُحمَّل إلا للواجهة الإنجليزية — العربية لا تدفع شيئاً.
// حتى يصل يُعرض الاسم كما هو، ثم يُعاد الرسم (`version` + المستمعون).
const HAS_AR_RE = /[\u0600-\u06FF]/
const hasArabic = (s: string | null | undefined): boolean => !!s && HAS_AR_RE.test(s)
let LATIN: ((s: string) => string) | null = null
let latinLoading = false
/** للاختبارات (Node بلا نافذة) ولمن حمّل القاموس مسبقاً */
export function setLatinImpl(f: (s: string) => string): void { LATIN = f; version++; listeners.forEach(g => g()) }
function ensureLatin(): void {
  if (LATIN || latinLoading || typeof window === 'undefined') return
  latinLoading = true
  /* Westeros: no Latin-name dictionary (Arabic UI) */
}

export type NameLocale = 'ar' | 'en'

/** لغة الصفحة الآن — `<html lang>` في المتصفّح، والعربية على الخادم (نفس `i18n/now`) */
export const pageLocale = (): NameLocale =>
  typeof document !== 'undefined' && document.documentElement?.getAttribute('lang') === 'en' ? 'en' : 'ar'

const DIAC = /[ً-ٰٟـ]/g
/** مفتاح السجلّ — للمطابقة داخل هذا الملف وحده (لا يُعرض ولا يُحفظ) */
const regKey = (s: string) => s.replace(DIAC, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim() // i18n-keep

/** نصٌّ إنجليزيٌّ صالح للعرض: غير فارغ ولا عربيّ (حقلٌ كُتب فيه عربيٌّ خطأً يُتجاهل) */
const usableEn = (v: unknown): string => {
  if (typeof v !== 'string') return ''
  const t = v.trim()
  return t && !hasArabic(t) ? t : ''
}

// ── سجلّ الأسماء اليدوية (للمواضع التي لا تملك إلا الاسم المخزَّن) ─────────────
let REG = new Map<string, string>()
let regSig = ''
let version = 0
const listeners = new Set<() => void>()
// الواجهة إنجليزية من البداية ⇒ ابدأ التحميل فوراً بالتوازي مع بقية الصفحة
if (typeof document !== "undefined" && document.documentElement?.getAttribute("lang") === "en") ensureLatin()

/**
 * يستبدل السجلّ كاملاً: `[الاسم المخزَّن, الاسم الإنجليزي]`. يملؤه `NameDisplaySync` من
 * تعديلات الموظفين والعملاء حين تكون الواجهة إنجليزية. لا يُعيد الرسم إن لم يتغيّر شيء.
 */
export function setDisplayNameOverrides(pairs: Iterable<readonly [unknown, unknown]>): void {
  const next = new Map<string, string>()
  for (const [stored, en] of pairs) {
    if (typeof stored !== 'string' || !stored.trim()) continue
    const e = usableEn(en)
    if (!e) continue
    const k = regKey(stored)
    if (!next.has(k)) next.set(k, e)
  }
  const sig = [...next].map(([k, v]) => `${k}\u0001${v}`).sort().join('\u0002')
  if (sig === regSig) return
  REG = next; regSig = sig; version++
  listeners.forEach(f => f())
}

export const subscribeDisplayNames = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const displayNamesVersion = (): number => version

/**
 * 🔤 الاسم كما يُعرض بلغةٍ معيّنة. العربية ⇒ `name` نفسه بلا أي لمس.
 * `nameEn`: الاسم الإنجليزي اليدوي إن وُجد (يسبق كل شيء).
 */
export function displayName(name: unknown, nameEn: unknown, locale: NameLocale): string {
  if (locale !== 'en') return name as string
  const manual = usableEn(nameEn)
  if (manual) return manual
  if (typeof name !== 'string' || !name) return name as string
  if (!hasArabic(name)) return name
  const reg = REG.get(regKey(name))
  if (reg) return reg
  if (!LATIN) { ensureLatin(); return name }
  return LATIN(name)
}

/** سجلّ شخصٍ/عميل — أي نوعٍ للحقول مقبول (سجلّات النظام متنوّعة الأنواع)، وغير النصّ يعود كما هو */
export interface NamedRecord { name?: unknown; nameEn?: unknown; name_en?: unknown }
/** `nameEn` ⇒ `name_en` (اسم البصمة اللاتيني) ⇒ `name` */
export function displayPersonName(rec: NamedRecord | null | undefined, locale: NameLocale): string {
  if (!rec) return '' as string
  if (locale !== 'en') return rec.name as string
  return displayName(rec.name, usableEn(rec.nameEn) || usableEn(rec.name_en), locale)
}

/** بلا خطّاف — لكود المكتبات والمكوّنات الصغيرة (يقرأ `<html lang>`؛ العربية على الخادم) */
export const showNameNow = (name: unknown, nameEn?: unknown): string =>
  displayName(name, nameEn, pageLocale())
export const showPersonNow = (rec: NamedRecord | null | undefined): string => displayPersonName(rec, pageLocale())

/**
 * حرفا الأفاتار: العربية كما كانت (`slice(0, 2)`)، والإنجليزية الحرف الأول من أوّل كلمتين.
 */
export function displayInitials(name: unknown, locale: NameLocale, nameEn?: unknown, fallback = '؟' /* i18n-keep */): string {
  if (locale !== 'en') return ((name as string) || fallback).slice(0, 2)
  const shown = displayName(name, nameEn, locale) || ''
  const parts = shown.replace(/^(?:Dr|Eng|Mr)\.\s*/i, '').split(/[\s-]+/).filter(w => /[A-Za-z0-9]/.test(w) && !/^(?:Al|El)$/i.test(w))
  if (!parts.length) return (shown || '?').slice(0, 2)
  return parts.slice(0, 2).map(p => p.charAt(0).toUpperCase()).join('')
}
