// Employee photos for avatars: the Westeros team list (set by PlanetHost).
import { planetEnv } from './env'
export const getEmpFileCached = (id: string, _kind: 'photo'): string | null => planetEnv()?.roster.find(r => r.id === id)?.photo || null
export const fetchEmpFile = async (id: string, kind: 'photo'): Promise<string | null> => getEmpFileCached(id, kind)
// Planet's per-employee edits (bio, display names) are not part of Westeros: nothing stored, nothing changed.
export const readCachedEmpOverrides = (): Record<string, any> => ({})
export const fetchAllEmpOverrides = async (): Promise<Record<string, any>> => ({})
export const saveEmpOverride = async (_id: string, _data: Record<string, any>): Promise<boolean> => false
