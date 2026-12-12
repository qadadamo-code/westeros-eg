// Westeros: the team = the restaurant's active staff (bridge roster).
import { useSyncExternalStore } from 'react'
import type { Employee } from '@planet/types'
import { planetEnv, subscribePlanetEnv } from '@planet/lib/env'

let cached: { roster: unknown; list: Employee[] } = { roster: undefined, list: [] }
function snap(): Employee[] {
  const r = planetEnv()?.roster
  if (cached.roster === r) return cached.list
  cached = { roster: r, list: (r || []).map(p => ({ id: p.id, name: p.name, role: p.mgmt ? 'admin' : 'employee', department: p.dept || '', avatar_url: p.photo, status: 'active' })) }
  return cached.list
}
export function useAllEmployees(_opts?: { activeOnly?: boolean }): Employee[] {
  return useSyncExternalStore(subscribePlanetEnv, snap, snap)
}
export function useEmployeeAliases(): Map<string, string> { return new Map() }
