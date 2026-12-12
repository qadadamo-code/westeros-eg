// next/link for the Westeros router: Planet paths (/walkie, /chats …) are app routes here.
import { forwardRef, type AnchorHTMLAttributes, type ReactNode } from 'react'
import { Link as RLink } from 'react-router-dom'
type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string | { pathname?: string; query?: Record<string, string> }; children?: ReactNode; prefetch?: boolean; scroll?: boolean; replace?: boolean }
const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch: _p, scroll: _s, replace, ...rest }, ref) {
  const to = typeof href === 'string' ? href : `${href.pathname || ''}${href.query ? `?${new URLSearchParams(href.query)}` : ''}`
  if (/^(https?:|mailto:|tel:)/.test(to)) return <a ref={ref} href={to} {...rest} />
  return <RLink ref={ref} to={to} replace={replace} {...rest} />
})
export default Link
