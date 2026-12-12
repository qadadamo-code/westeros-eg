// Westeros: Planet's people picker source, over the restaurant staff.
import { useMemo } from 'react'
import type { Employee } from '@planet/types'
import { useStore } from '@planet/store/useStore'
import { useAllEmployees } from '@planet/hooks/useAllEmployees'

import type { PickPerson } from '@planet/lib/peopleSelect'
export type { PickPerson }
export const ROLE_LABEL_AR: Record<string, string> = { admin: 'إدارة', employee: 'موظف' }
export function toPickPerson(e: Partial<Employee> & { id: string; name: string }, by: 'id' | 'name' = 'id'): PickPerson {
  const dept = String(e.department || '') || undefined
  const role = String(e.role || '') || undefined
  return { id: by === 'name' ? e.name : e.id, name: e.name, dept, deptLabel: dept, role, roleLabel: role ? ROLE_LABEL_AR[role] || role : undefined }
}
export function useOfficeNowIds(): Set<string> | null { return null }
export function usePickPeople(opts: { by?: 'id' | 'name'; source?: readonly (Partial<Employee> & { id: string; name: string })[] } = {}) {
  const currentUser = useStore(s => s.currentUser)
  const team = useAllEmployees()
  const by = opts.by || 'id'
  const src = opts.source || team
  const people = useMemo(() => src.map(e => toPickPerson(e, by)), [src, by])
  const selfId = by === 'name' ? currentUser?.name || '' : currentUser?.id || ''
  return { people, selfId, myDept: String(currentUser?.department || '') || undefined }
}
