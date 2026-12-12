// Employee photos for avatars: the Westeros team list (set by PlanetHost).
import { planetEnv } from './env'
export const getEmpFileCached = (id: string, _kind: 'photo'): string | null => planetEnv()?.roster.find(r => r.id === id)?.photo || null
export const fetchEmpFile = async (id: string, kind: 'photo'): Promise<string | null> => getEmpFileCached(id, kind)
