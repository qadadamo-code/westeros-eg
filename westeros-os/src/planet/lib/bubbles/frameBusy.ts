// 🫧⬆️ **«الرفع لا ينقطع داخل البابل»** — طلب المالك (٢ ديسمبر): «لما يكون مثلاً زُحل أو أي مكان موجود بابل، يكون
// اقدر ارفع جواه، يعني شاشة الرفع تكون شغالة».
//
// السبب الجذري: بطاقة الإطار (`?embed=1`) تُفكّ فور تصغيرها (`pruneMounted` يطرد الإطارات المصغّرة كي لا يبقى إطارٌ مخفيّ
// يستطلع) — فتصغير البابل (زرّ «تصغير» · Esc · لمسةٌ خارجها على الجوال · فتح بابلٍ فوق الحدّ) أثناء الرفع يقتل الصفحة،
// فيتوقّف الرفع ولا تُرسل رسالته. الآن:
//   • **داخل الصفحة**: رموز «إجراء جارٍ» القائمة (`lib/busyTokens`: الرفع في `lib/upload` · رفع TUS الكبير · المكالمات) +
//     مفتاح صندوق صادر زُحل، وتخطيط الإطار يُبلغ الصفحة الأصل بكل تغيّر (`FRAME_BUSY_MSG`).
//   • **في الصفحة الأصل**: الإطار المشغول يبقى مركّباً **مخفيّاً** حين يُصغَّر حتى ينتهي عمله، ثم يُفكّ كالمعتاد. والإغلاق (✕)
//     أثناء الرفع يسأل أولاً، والفقاعة المصغّرة تحمل شارة ⬆ ما دام الرفع جارياً.
// منطقٌ خالص بلا React (يُختبر في `scratchpad/bubble-upload-keepalive-test.ts`).

import { busyTokens, onBusyChange, markBusy, clearBusy } from '@planet/lib/busyTokens'

export const FRAME_BUSY_MSG = 'planet:frame-busy'

// ── داخل الصفحة (الإطار أو أي تبويب) ─────────────────────────────────────────
// المصدر: رموز «إجراء جارٍ» القائمة (`lib/busyTokens` — الرفع في `lib/upload` يضعها أصلاً، والمكالمات وغيرها)

export const pageBusy = (): boolean => busyTokens.size > 0

/** يُستدعى عند تغيّر «مشغول/غير مشغول» فقط (لا عند كل رمز) */
export function onPageBusy(cb: (busy: boolean) => void): () => void {
  let last = pageBusy()
  return onBusyChange(() => {
    const b = pageBusy()
    if (b === last) return
    last = b
    cb(b)
  })
}

/** حالةٌ مشغولة بمفتاح (مثلاً صندوق صادر زُحل ما دامت فيه رسالة) — رمزٌ واحد لكل مفتاح مهما تكرّر */
const keyed = new Set<string>()
export function setBusyKey(key: string, on: boolean): void {
  if (on === keyed.has(key)) return
  if (on) { keyed.add(key); markBusy(`key:${key}`) }
  else { keyed.delete(key); clearBusy(`key:${key}`) }
}

// ── في الصفحة الأصل: أيّ بطاقات الإطار مشغولة ──────────────────────────────
let frames: ReadonlySet<string> = new Set()
const frameSubs = new Set<() => void>()

export const frameIsBusy = (id: string): boolean => frames.has(id)
/** لقطةٌ ثابتة المرجع ما لم تتغيّر (لـ`useSyncExternalStore`) */
export const busyFramesSnapshot = (): ReadonlySet<string> => frames

export function setFrameBusy(id: string, on: boolean): void {
  if (on === frames.has(id)) return
  const next = new Set(frames)
  if (on) next.add(id)
  else next.delete(id)
  frames = next
  frameSubs.forEach(f => { try { f() } catch { /* */ } })
}

export function onFrameBusyChange(cb: () => void): () => void {
  frameSubs.add(cb)
  return () => { frameSubs.delete(cb) }
}

/** للاختبار */
export function __resetFrameBusy() { for (const k of keyed) clearBusy(`key:${k}`); keyed.clear(); frames = new Set() }
