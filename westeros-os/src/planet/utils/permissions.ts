// Westeros: management = owner/admin/manager (the bridge's `manage`), nobody is Planet's full admin.
export function isFullAdmin(_empId: string | undefined): boolean { return false }
export function isManagement(role: string): boolean { return role === 'admin' }
export const mgmtOwnsPerm = (_perm: string): boolean => true
export function permCanView(perms: string[] | null | undefined, section: string): boolean { return !!perms?.includes(section) }
export function permCanEdit(perms: string[] | null | undefined, section: string): boolean { return !!perms?.includes(`${section}:edit`) }
export function withNamedGrants(_empId: string | undefined, perms: string[] | null): string[] | null { return perms }
