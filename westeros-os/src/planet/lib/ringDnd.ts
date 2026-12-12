'use client'
// 🔕 «لا تزعجني» — كتم الرنين والاهتزاز على **هذا الجهاز** لمدّةٍ محدّدة.
//
// لماذا على الجهاز لا على الحساب؟ لأن الكتم قرارُ لحظة («أنا في اجتماع مع
// عميل والهاتف على الطاولة») لا تفضيلٌ دائم، ولا يصحّ أن يُسكت حاسوب المكتب
// لأن الجوال في الجيب. والكتم **لا يُخفي شيئاً**: شاشة الرنين والإشعار يظهران
// كما هما — الذي يسكت هو الصوت والاهتزاز فقط، فلا تضيع مكالمة ولا نداء.
import { isDndActive, dndUntilFor } from './ringPatterns'

const KEY = 'planet-dnd-until'
const EVT = 'planet-dnd-change'

export function dndUntil(): number | null {
  try {
    const v = Number(localStorage.getItem(KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch { return null }
}

export const isDndOn = (now = Date.now()): boolean => isDndActive(dndUntil(), now)

/** `minutes = 0` يُلغي الكتم · `-1` حتى نهاية اليوم */
export function setDnd(minutes: number): void {
  try {
    if (!minutes) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, String(dndUntilFor(minutes)))
    window.dispatchEvent(new Event(EVT))
  } catch { /* تخزينٌ محجوب — الكتم تحسينٌ لا شرط */ }
}

/** يُبلَّغ بأي تغيّرٍ في الكتم — من هذا التبويب أو غيره (`storage`) */
export function onDndChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb() }
  window.addEventListener(EVT, cb)
  window.addEventListener('storage', onStorage)
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener('storage', onStorage) }
}
