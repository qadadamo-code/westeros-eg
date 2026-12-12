// Westeros: Planet's in-app notifications (the chat's unread counts come from them), kept in the shared list
// «notifications» (newest 600). Each one also goes to the person's phone through Westeros staff push.
import { appendToSharedList } from '@planet/hooks/useSharedList'
import { planetEnv } from '@planet/lib/env'

export interface AppNotification {
  id: string; to: string; title: string; body: string; link: string
  fromName?: string; fromId?: string; created_at: string; [k: string]: any
}
export const NOTIFS_KEY = 'notifications'

export function pushNotification(opts: { id?: string; to: string; title: string; body: string; link: string; fromName?: string; [k: string]: any }): void {
  const e = planetEnv()
  if (!e || !opts.to) return
  const me = e.me
  if (opts.to === me.id) return
  const n: AppNotification = {
    id: opts.id || `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    to: opts.to, title: opts.title, body: opts.body, link: opts.link,
    ...(opts.fromName ? { fromName: opts.fromName } : {}), fromId: me.id, created_at: new Date().toISOString(),
  }
  void appendToSharedList<AppNotification>(NOTIFS_KEY, n, 600)
  // 📱 phone: one person, or everyone else for «all»
  const targets = opts.to === 'all' ? e.roster.map(p => p.id).filter(id => id !== me.id) : opts.to === 'admins' ? e.roster.filter(p => p.mgmt && p.id !== me.id).map(p => p.id) : [opts.to]
  if (e.notify && targets.length) void e.notify(targets.map(to => ({ id: n.id, to, title: n.title, body: n.body, link: n.link }))).catch(() => {})
}
