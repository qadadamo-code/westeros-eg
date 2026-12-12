export interface NamedRecord { name?: unknown; nameEn?: unknown; name_en?: unknown }
export const showNameNow = (name: unknown): string => String(name ?? '')
export const showPersonNow = (rec: NamedRecord | null | undefined): string => String(rec?.name ?? '')
export const subscribeDisplayNames = (_f: () => void) => () => {}
