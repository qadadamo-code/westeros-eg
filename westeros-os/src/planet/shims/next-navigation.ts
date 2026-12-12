// next/navigation for the Westeros router.
import { useMemo } from 'react'
import { useLocation, useNavigate, useSearchParams as useRRSearch } from 'react-router-dom'
export const usePathname = (): string => useLocation().pathname
export function useRouter() {
  const nav = useNavigate()
  return useMemo(() => ({ push: (to: string) => nav(to), replace: (to: string) => nav(to, { replace: true }), back: () => nav(-1), refresh: () => {}, prefetch: () => {} }), [nav])
}
export function useSearchParams(): URLSearchParams { return useRRSearch()[0] }
