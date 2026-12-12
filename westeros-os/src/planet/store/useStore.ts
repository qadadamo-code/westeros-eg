// Westeros: Planet's app store, reduced to who is signed in (from the bridge env set by PlanetHost).
import { useSyncExternalStore } from 'react'
import type { Employee } from '@planet/types'
import { planetEnv, subscribePlanetEnv } from '@planet/lib/env'

interface AppState { currentUser: Employee | null }
let cached: { env: unknown; state: AppState } = { env: undefined, state: { currentUser: null } }
function getState(): AppState {
  const e = planetEnv()
  if (cached.env === e) return cached.state
  const u: Employee | null = e ? { id: e.me.id, name: e.me.name, role: e.me.manage ? 'admin' : 'employee', department: e.me.dept || '', avatar_url: e.me.photo } : null
  cached = { env: e, state: { currentUser: u } }
  return cached.state
}
export function useStore<T>(sel: (s: AppState) => T): T {
  const s = useSyncExternalStore(subscribePlanetEnv, getState, getState)
  return sel(s)
}
useStore.getState = getState
