// 🔐 مساحةٌ خاصّة لكل موظف — **يحرسها الخادم لا الواجهة**.
//
// ما حدث ولا يجوز أن يتكرّر: محفظة الموظف كانت في مفتاح باسمه
// (`wallet_محمد_قدادة`)، وظُنّ أن ذلك يكفي. وهو لا يكفي إطلاقاً: `/api/store`
// كان يسلّم **أي مفتاح لأي جلسة صالحة**. فمن يفتح أدوات المطوّر ويكتب اسم
// زميله يقرأ محفظته كاملة — أرصدته وديونه ومصروفاته.
//
// الدرس: «مفتاح لكل شخص» تقسيمٌ للبيانات، وليس تحكّماً في الوصول. التحكّم
// يكون على الخادم وبقاعدة لا تحتمل التأويل:
//
//   **كل مفتاح يبدأ بـ`priv_` ملكٌ لصاحب المعرّف المكتوب فيه، ولا يقرؤه ولا
//   يكتبه أحدٌ سواه — ولا الإدارة.**
//
// المعرّف يُقرأ من **الجلسة الموقّعة** لا من جسم الطلب، فلا يمكن انتحاله.

/** بادئة المساحة الخاصّة — أي مفتاح تحتها محروس بالملكية */
export const PRIV_PREFIX = 'priv_'

/** مفتاح خاصّ لهذا الموظف: `priv_<id>_<اسم القسم>` */
export const privKey = (empId: string, suffix: string): string =>
  `${PRIV_PREFIX}${empId}_${suffix}`

/** مفاتيح المحفظة الشخصية */
export const walletKeys = (empId: string) => ({
  wallets: privKey(empId, 'wallet'),
  txs: privKey(empId, 'wallet_tx'),
  pin: privKey(empId, 'wallet_pin'),
})

/**
 * هل يملك صاحبُ هذه الجلسة هذا المفتاح؟
 *
 * ⚠️ المقارنة على **البادئة الكاملة مع الفاصل** (`priv_<id>_`) لا على
 * `startsWith(id)` وحده: معرّفٌ اسمه `e1` كان سيملك مفاتيح `e10` و`e11`.
 */
export function ownsPrivateKey(key: string, empId: string | null | undefined): boolean {
  if (!key.startsWith(PRIV_PREFIX)) return true      // ليس مفتاحاً خاصّاً أصلاً
  if (!empId) return false
  return key.startsWith(`${PRIV_PREFIX}${empId}_`)
}

/**
 * 🤖 أرشيف محادثات المساعد «نجم» — في المساحة الخاصّة: `priv_<id>_najm_archives`.
 * كان في `ashraf_archives_<id>` (مفتاحٌ عام يقرؤه أي زميل يعرف المعرّف).
 */
export const assistantArchiveKey = (empId: string): string => privKey(empId, 'najm_archives')

/** المفتاح القديم المكشوف — يُقرأ مرّةً للترحيل، **لصاحبه وحده** (`lib/storeAccess`) */
export const LEGACY_ASSISTANT_ARCHIVE_PREFIX = 'ashraf_archives_'
export const legacyAssistantArchiveKey = (empId: string): string => `${LEGACY_ASSISTANT_ARCHIVE_PREFIX}${empId}`
export const isLegacyAssistantArchiveKey = (key: string): boolean =>
  String(key || '').startsWith(LEGACY_ASSISTANT_ARCHIVE_PREFIX)
/** يملك صاحبُ الجلسة هذا المفتاح القديم؟ (مطابقةٌ تامّة للمعرّف — لا بادئة) */
export function ownsLegacyAssistantArchive(key: string, empId: string | null | undefined): boolean {
  if (!isLegacyAssistantArchiveKey(key)) return true
  return !!empId && key === legacyAssistantArchiveKey(empId)
}

type ArchiveLike = { id?: unknown; endedAt?: unknown }
/**
 * دمج الأرشيف القديم في الجديد — **لا يضيع شيء**: الجديد أوّلاً، ثم ما في القديم
 * بمعرّفٍ لم يُرَ، مرتّبةً بالأحدث، بسقف `max` (نفس سقف الأرشيف ٥٠).
 */
export function mergeAssistantArchives<T extends ArchiveLike>(fresh: readonly T[] | null | undefined, legacy: readonly T[] | null | undefined, max = 50): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const a of [...(fresh || []), ...(legacy || [])]) {
    if (!a || typeof a !== 'object') continue
    const id = String(a.id ?? '')
    if (id && seen.has(id)) continue
    if (id) seen.add(id)
    out.push(a)
  }
  out.sort((x, y) => String(y.endedAt || '').localeCompare(String(x.endedAt || '')))
  return out.slice(0, Math.max(max, (fresh || []).length))
}

/** هل هذا المفتاح خاصّ (يستحق الحراسة)؟ */
export const isPrivateKey = (key: string): boolean => String(key || '').startsWith(PRIV_PREFIX)

/**
 * 🗝️ المفاتيح القديمة المكشوفة — `wallet_<اسم>`.
 *
 * تُمنع قراءتها وكتابتها نهائياً بعد الترحيل: تركُها مقروءة يعني أن التسريب
 * القديم يبقى قائماً لمن يعرف المفتاح، مهما أمّنّا الجديد.
 */
export const isLegacyWalletKey = (key: string): boolean =>
  /^wallet_/.test(String(key || ''))

// ── 🔢 رمز الدخول ──────────────────────────────────────────────────────────
//
// ⚠️ حدود ما يحميه بصراحة: أربعة أرقام تُجرَّب كلها في ثوانٍ لو وصل أحدٌ إلى
// المخزَّن. لذلك **الحارس الحقيقي هو ملكية المفتاح على الخادم** — ولا أحد
// يصل إلى ملف محفظتك أصلاً. الرمز يحمي من نظرةٍ عابرة على شاشة مفتوحة:
// زميلٌ يمرّ، أو جهازٌ تُرك بلا قفل. ولذلك لا نخزّنه نصّاً أبداً — نخزّن
// بصمته مع مِلح، فلا يُقرأ ولو انكشف الملف.

export const PIN_LENGTH = 4

export const isValidPin = (pin: string): boolean =>
  new RegExp(`^\\d{${PIN_LENGTH}}$`).test(String(pin || ''))

/** بصمة الرمز — SHA-256 على `<ملح>:<رمز>` */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

export interface PinRecord {
  /** بصمة الرمز — لا الرمز */
  hash: string
  salt: string
  setAt: string
  /** اختار صاحبها ألّا يضع رمزاً — قرارٌ صريح لا غياب إعداد */
  disabled?: boolean
}

export const newSalt = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('')

/** هل يُطلب الرمز عند الفتح؟ */
export const pinRequired = (rec?: PinRecord | null): boolean =>
  !!rec && !rec.disabled && !!rec.hash

/** هل لم يُضبَط بعد؟ (أول دخول ⇒ يُطلب إنشاؤه) */
export const pinUnset = (rec?: PinRecord | null): boolean => !rec

export async function verifyPin(pin: string, rec?: PinRecord | null): Promise<boolean> {
  if (!rec?.hash || !rec.salt) return false
  return (await hashPin(pin, rec.salt)) === rec.hash
}

export async function makePinRecord(pin: string): Promise<PinRecord> {
  const salt = newSalt()
  return { hash: await hashPin(pin, salt), salt, setAt: new Date().toISOString() }
}
