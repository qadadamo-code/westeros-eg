// Westeros: «متصل الآن / آخر ظهور» for the chat — a heartbeat item per person in the shared list `presence_list`
// (read back as Planet's `presence` map by lib/storeApi). One small write a minute while the app is visible.
import { patchSharedList } from '@planet/hooks/useSharedList'
export interface PresenceEntry { empId: string; empName: string; lastSeen: string; page: string }
export const ONLINE_THRESHOLD_MS = 150_000
const HEARTBEAT_MS = 60_000
let timer: ReturnType<typeof setInterval> | null = null
export function startPresence(empId: string, empName: string, getPage: () => string) {
  if (timer) clearInterval(timer)
  const beat = () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    void patchSharedList<{ id: string; empId: string; empName: string; lastSeen: string; page: string }>('presence_list', [{ id: empId, item: { id: empId, empId, empName, lastSeen: new Date().toISOString(), page: getPage() } }])
  }
  beat()
  timer = setInterval(beat, HEARTBEAT_MS)
  const onVis = () => { if (document.visibilityState === 'visible') beat() }
  document.addEventListener('visibilitychange', onVis)
  return () => { if (timer) clearInterval(timer); timer = null; document.removeEventListener('visibilitychange', onVis) }
}
