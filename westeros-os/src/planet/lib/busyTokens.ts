// ✋ رموز «إجراء جارٍ» الصريحة — وحدةٌ صغيرة جداً منفصلة عن كاشف الصفحة
// (`lib/userBusy`) كي يستوردها الرفع والمكالمات بلا كلفة على حزمهم.
export const busyTokens = new Map<string, number>()
const subs = new Set<() => void>()
const emit = () => subs.forEach(fn => { try { fn() } catch { /* مشترك معطوب */ } })

export function markBusy(id: string): void {
  busyTokens.set(id, (busyTokens.get(id) || 0) + 1)
  emit()
}
export function clearBusy(id: string): void {
  const n = (busyTokens.get(id) || 0) - 1
  if (n > 0) busyTokens.set(id, n); else busyTokens.delete(id)
  emit()
}
let anon = 0
/** المستخدم «مشغول» ما دام الوعد قائماً (رفع ملف مثلاً) */
export function busyWhile<T>(p: Promise<T>, id = `job${++anon}`): Promise<T> {
  markBusy(id)
  return p.finally(() => clearBusy(id))
}
/** يُستدعى عند تغيّر الرموز (للانتظار حتى يفرغ المستخدم) */
export function onBusyChange(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}
