// Westeros: restaurant staff chat has no agency clients — empty lists keep Planet's client channels hidden.
export function useAllClients() {
  return { clients: [] as { id?: string; name?: string; [k: string]: any }[], names: [] as string[], sources: { base: 0, added: 0, deleted: 0, sheet: 0, loaded: true, failed: false } }
}
