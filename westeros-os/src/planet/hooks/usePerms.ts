// Westeros: management can do everything in the ported screens; others only what Planet allows every employee.
import { useStore } from '@planet/store/useStore'
export function usePerms() {
  const currentUser = useStore(s => s.currentUser)
  const mgmt = currentUser?.role === 'admin'
  return { perms: null as string[] | null, loaded: true, mgmt, fullAdmin: false, canView: (_s: string) => mgmt, canEdit: (_s: string) => mgmt }
}
