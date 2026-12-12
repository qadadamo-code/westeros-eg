'use client'
// 🔴 «باجتماع» في المتصفّح — مخزنٌ صغير على مستوى الوحدة يقرؤه كل أفاتار بلا اشتراكٍ خاصّ به.
//
// ⚡ الأداء أولاً: **مصدرٌ واحد** يغذّي المخزن — بند الهيدر (`MeetingModeItem`) يشترك في القائمة
// المشتركة `meeting_mode` عبر `useSharedList` (نبضة البصمات العالمية + البثّ، لا استطلاع جديد)،
// ويضعها هنا. كل `EmpAvatar` يقرأ بـ`useSyncExternalStore` — مستمعٌ في مجموعة، لا شبكة ولا مؤقّت.
// والانتهاء عند `until` بمؤقّتٍ **واحد** مضبوط على أقرب انتهاء (لا نبضة كل ثانية).
import { useSyncExternalStore } from 'react'
import { readSharedCache } from '@planet/hooks/useSharedList'
import { broadcastSync } from '@planet/lib/realtime'
import {
  MEETING_MODE_KEY, meetingOf, nextExpiryMs, upsertMeetingDoc,
  type MeetingAction, type MeetingDoc,
} from '@planet/lib/meetingMode'

/** بند الهيدر يعيد جلب القائمة المشتركة بعد كتابتي (البثّ لا يصل التبويب الكاتب) */
export const MEETING_REFRESH_EVENT = 'planet-meeting-refresh'

let list: MeetingDoc[] | null = null
let version = 0
const subs = new Set<() => void>()
let expiryTimer: ReturnType<typeof setTimeout> | null = null

const current = (): MeetingDoc[] => {
  if (list === null) list = typeof window === 'undefined' ? [] : readSharedCache<MeetingDoc>(MEETING_MODE_KEY)
  return list
}

function bump() {
  version++
  subs.forEach(fn => { try { fn() } catch { /* مستمعٌ معطوب لا يوقف الباقين */ } })
  scheduleExpiry()
}

function scheduleExpiry() {
  if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null }
  if (typeof window === 'undefined') return
  const next = nextExpiryMs(current())
  if (next === null) return
  // سقف ٢٤ يوماً لـ`setTimeout` — والانتهاء أقرب من ذلك دائماً (٨ ساعات)
  expiryTimer = setTimeout(bump, Math.min(Math.max(250, next - Date.now() + 50), 2 ** 31 - 1))
}

/** القائمة كما وصلت من المخزن المشترك — يستدعيه بند الهيدر وحده */
export function setMeetingList(next: readonly unknown[] | null | undefined): void {
  const arr = (Array.isArray(next) ? next : []) as MeetingDoc[]
  if (list !== null && JSON.stringify(list) === JSON.stringify(arr)) return
  list = arr
  bump()
}

const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } }
const snap = () => version
const snapServer = () => 0

/** الاجتماع النشط لموظف (أو `null`) — يعيد الرسم عند تغيّره وعند انتهائه */
export function useMeetingOf(empId: string | null | undefined): MeetingDoc | null {
  useSyncExternalStore(subscribe, snap, snapServer)
  return empId ? meetingOf(current(), empId) : null
}

/** كل الصفوف (شاشة الباب) */
export function useMeetingList(): MeetingDoc[] {
  useSyncExternalStore(subscribe, snap, snapServer)
  return current()
}

/** قراءةٌ فورية بلا React — `lib/summon` قبل الإرسال */
export const meetingNow = (empId: string | null | undefined): MeetingDoc | null => meetingOf(current(), empId)

export type MeetingActionResult = { ok: true; doc: MeetingDoc } | { ok: false; error: string; retryInMs?: number }

/** فعلٌ على صفّي عبر الباب الخادميّ — ثم تحديثٌ فوريّ محليّ وبثٌّ للزملاء */
export async function meetingAction(body: MeetingAction, me: { id: string; name?: string }): Promise<MeetingActionResult> {
  try {
    const r = await fetch('/api/meeting-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || !d?.ok || !d.doc) return { ok: false, error: String(d?.error || 'failed'), ...(d?.retryInMs ? { retryInMs: Number(d.retryInMs) } : {}) }
    list = upsertMeetingDoc(current(), d.doc as MeetingDoc)
    bump()
    broadcastSync({ type: 'store', key: MEETING_MODE_KEY })
    try { window.dispatchEvent(new Event(MEETING_REFRESH_EVENT)) } catch { /* لا نافذة */ }
    if (d.hush) broadcastSync({ type: 'meeting-hush', empId: me.id, name: me.name || '', at: (d.doc as MeetingDoc).hushAt })
    return { ok: true, doc: d.doc as MeetingDoc }
  } catch {
    return { ok: false, error: 'network' }
  }
}
