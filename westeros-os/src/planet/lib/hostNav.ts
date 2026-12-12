// Westeros side menu items for the ported Planet screens (split-screen page picker, bubble titles).
// The Westeros shell publishes its own nav (already filtered by role and screen permissions) here.
import { useSyncExternalStore, type ComponentType } from 'react'

export interface HostNavItem { href: string; label: string; Icon: ComponentType<{ className?: string }> }

let items: HostNavItem[] = []
const subs = new Set<() => void>()
export function setHostNav(next: HostNavItem[]) {
  if (next.length === items.length && next.every((x, i) => x.href === items[i].href && x.label === items[i].label)) return
  items = next; subs.forEach(f => f())
}
export const getHostNav = () => items
export function useHostNav(): HostNavItem[] {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, getHostNav, getHostNav)
}
/** the Arabic menu name of a path (longest matching prefix) */
export function hostNavLabel(path: string): string {
  const p = path.split(/[?#]/)[0]
  let best: HostNavItem | null = null
  for (const it of items) if (p === it.href || p.startsWith(it.href + '/')) { if (!best || it.href.length > best.href.length) best = it }
  return best?.label || ''
}
