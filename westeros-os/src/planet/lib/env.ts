// 🔌 The bridge between the Planet CRM features (ported as they are) and Westeros: who is acting, the restaurant,
// the Supabase client (Storage + Realtime), the team list, and how to notify people. Set once by <PlanetHost/>.
import type { SupabaseClient } from '@supabase/supabase-js'

export interface PlanetPerson { id: string; name: string; dept?: string; mgmt?: boolean; restricted?: boolean; photo?: string }
export interface PlanetNotice { id: string; to: string; title: string; body: string; link: string }
export interface PlanetEnv {
  /** Supabase client of the signed-in device, or a local stand-in in the demo */
  client: SupabaseClient
  demo: boolean
  restaurantId: string
  me: PlanetPerson & { manage: boolean }
  roster: PlanetPerson[]
  notify?: (items: PlanetNotice[]) => Promise<void>
  /** app base path for links (e.g. /app) */
  base: string
}

let env: PlanetEnv | null = null
const waiters: ((e: PlanetEnv) => void)[] = []
const subs = new Set<() => void>()
export function setPlanetEnv(e: PlanetEnv | null): void {
  env = e
  if (e) waiters.splice(0).forEach(f => f(e))
  subs.forEach(f => f())
}
export const planetEnv = (): PlanetEnv | null => env
export const whenPlanetEnv = (): Promise<PlanetEnv> => (env ? Promise.resolve(env) : new Promise(r => waiters.push(r)))
export const subscribePlanetEnv = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

/** a Planet path (/walkie?ch=…) as a link inside the Westeros app (/app/walkie?ch=…) */
export const planetHref = (p: string): string => `${(import.meta.env.BASE_URL || '/').replace(/\/$/, '')}${p}`
