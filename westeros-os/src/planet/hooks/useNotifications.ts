// Westeros: Planet's notifications hook, reduced to what the chat reads: my unread items, how many sit under a
// page, and marking them read (the read marks live in my own shared list, so every device of mine agrees).
import { useCallback, useMemo } from 'react'
import { useSharedList, appendManyToSharedList } from '@planet/hooks/useSharedList'
import { useStore } from '@planet/store/useStore'
import { NOTIFS_KEY, type AppNotification } from '@planet/lib/notifications'

const pathOf = (link?: string | null) => String(link || '').split('?')[0].split('#')[0]
const isUnder = (p: string, href: string) => p === href || p.startsWith(href.endsWith('/') ? href : `${href}/`)

export function useNotifications() {
  const currentUser = useStore(s => s.currentUser)
  const me = currentUser?.id || ''
  const mgmt = currentUser?.role === 'admin'
  const { list } = useSharedList<AppNotification>(me ? NOTIFS_KEY : '')
  const readKey = me ? `notif_read_${me}` : ''
  const { list: reads } = useSharedList<{ id: string }>(readKey)
  const readIds = useMemo(() => new Set(reads.map(r => r?.id)), [reads])
  const mine = useMemo(() => list.filter(n => n && n.fromId !== me && (n.to === me || n.to === 'all' || (n.to === 'admins' && mgmt))), [list, me, mgmt])
  const unread = useMemo(() => mine.filter(n => !readIds.has(n.id)), [mine, readIds])
  const unreadUnder = useCallback((href: string) => unread.filter(n => isUnder(pathOf(n.link), href)).length, [unread])
  const markManyRead = useCallback((ids: string[]) => {
    const fresh = [...new Set(ids)].filter(id => id && !readIds.has(id))
    if (readKey && fresh.length) void appendManyToSharedList(readKey, fresh.map(id => ({ id })), 800)
  }, [readIds, readKey])
  const markRead = useCallback((id: string) => markManyRead([id]), [markManyRead])
  return { notifications: mine, unread, unreadCount: unread.length, unreadUnder, markManyRead, markRead, isRead: (id: string) => readIds.has(id) }
}
