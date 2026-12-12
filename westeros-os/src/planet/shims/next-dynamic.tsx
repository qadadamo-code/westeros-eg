// next/dynamic for Vite: React.lazy + Suspense with the same call shape.
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
type Loaded<P> = ComponentType<P> | { default: ComponentType<P> }
export default function dynamic<P extends object>(loader: () => Promise<Loaded<P>>, opts: { ssr?: boolean; loading?: () => ReactNode } = {}): ComponentType<P> {
  const L = lazy(async () => { const m = await loader(); return { default: (typeof m === 'function' ? m : (m as { default: ComponentType<P> }).default) as ComponentType<P> } })
  const Fallback = opts.loading
  return function Dynamic(props: P) {
    return <Suspense fallback={Fallback ? <Fallback /> : null}><L {...(props as any)} /></Suspense>
  }
}
