// Planet's nav-label translator → Westeros menu names (the shell publishes them in lib/hostNav).
import type { Locale } from './config'
import { hostNavLabel } from '@planet/lib/hostNav'
export function navLabel(_locale: Locale, href: string, ar: string): string {
  return ar || hostNavLabel(href) || ar
}
