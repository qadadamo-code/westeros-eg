// Planet's device notification preferences, reduced to what the ringtone asks.
export interface NotifPrefs { sound?: boolean; broadcastChime?: boolean }
export const loadNotifPrefs = (): NotifPrefs => { try { return JSON.parse(localStorage.getItem('planet.notifPrefs') || '{}') } catch { return {} } }
export const broadcastChimeAllowed = (p: NotifPrefs, dnd: boolean): boolean => !dnd && p.sound !== false && p.broadcastChime !== false
