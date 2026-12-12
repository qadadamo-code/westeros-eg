// Westeros: no agency clients (see useAllClients).
type C = { id?: string; name?: string; [k: string]: any }
export function useShowAllClients(): [boolean, (v: boolean) => void] { return [false, () => {}] }
export function useVisibleClients(_keep?: (string | null | undefined)[] | string | null) {
  return {
    clients: [] as C[], names: [] as string[], allClients: [] as C[], allNames: [] as string[], showAll: false, setShowAll: (_v: boolean) => {},
    hiddenCount: 0, isStopped: (_c: unknown) => false,
    filterNames: (names: string[], _keep?: unknown) => names, filterClients: <T extends { id?: string; name?: string }>(list: T[], _keep?: unknown) => list,
  }
}
