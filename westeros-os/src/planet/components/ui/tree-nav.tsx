'use client'
/**
 * 🌳 **TreeNav** — قائمة روابط بخيطٍ عموديّ وحبّةِ خلفيةٍ واحدةٍ تنزلق.
 *
 * - خيطٌ رفيع (1px) على الحافّة **البادئة** (`start` — يمين في RTL) ينتهي بنقطة
 *   عند منتصف آخر صفّ.
 * - جريانُ لونٍ على الخيط ينمو (`scaleY` من الأعلى) حتى الصفّ المعلَّم (النشط)،
 *   ومعيّنٌ صغير (٧px مدوَّر ٤٥°) عند ذلك الصفّ.
 * - **حبّةُ خلفيةٍ واحدة مشتركة** تستقرّ على الصفّ النشط، وتتبع الصفّ الذي تحت
 *   المؤشّر بنابضٍ مُخمَّدٍ حرجاً (بلا ارتداد)، وتعود للنشط عند المغادرة، وتختفي
 *   إن لم يكن في المجموعة صفٌّ نشط.
 *
 * ⚡ **كل الحركة بقيمٍ حركيّة** (`useMotionValue`/`animate`) — المرور لا يُعيد
 * رسم React إطلاقاً. ومواضع الصفوف تُقاس بـ`ResizeObserver`، وإعادة القياس
 * **تقفز** بلا حركة (لا تنزلق الحبّة لأن الشريط اتّسع). و`prefers-reduced-motion`
 * ⇒ قفزٌ دائماً.
 *
 * والمكوّن **مرئيٌّ بحت**: الرابط رابطٌ عاديّ (`next/link` افتراضياً)، و`onSelect`
 * يُنادى من `onClick` **بلا `preventDefault`** — فالتنقّل وما يعلّقه الأب عليه
 * (إغلاق درج الجوال…) يبقى كما هو.
 */
import Link from 'next/link'
import {
  animate, motion, useMotionValue, useReducedMotion, useTransform,
  type MotionValue,
} from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { cn } from '@planet/utils/cn'

export interface TreeNavItem {
  label: React.ReactNode
  href: string
  icon?: React.ReactNode
  badge?: React.ReactNode
  external?: boolean
  /** تلميح الصفّ (`title`) */
  title?: string
  /** سماتُ `data-*` تُمرَّر للرابط كما هي (مثل `data-tour-nav` للجولة) */
  dataAttributes?: Record<`data-${string}`, string>
}

export interface TreeNavProps {
  items: TreeNavItem[]
  /** الصفّ المعلَّم — يستقرّ عليه المعيّن والحبّة */
  activeHref?: string | null
  /** تتبع الحبّة المؤشّر (افتراضاً نعم) — بدونها تبقى على النشط */
  followHover?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  linkComponent?: React.ElementType<any>
  onSelect?: (item: TreeNavItem, e: React.MouseEvent<HTMLElement>) => void
  className?: string
  /** لون الحبّة — افتراضاً رماديّ شفيف؛ يمرّر الأب لون علامته */
  pillClassName?: string
  /** لون جريان الخيط والمعيّن */
  accentClassName?: string
  /** لون أيقونة الصفّ النشط (يُضاف لغلاف الأيقونة) */
  activeIconClassName?: string
  /** يرسم أيقونة الصفّ بنفسه (مثلاً مربّعٌ ملوّن يتلوّن للصفّ النشط) بدل الأيقونة المجرّدة */
  renderIcon?: (item: TreeNavItem, active: boolean) => React.ReactNode
  /** صنف ارتفاع الصفّ — `h-8` افتراضاً */
  rowClassName?: string
}

/** نابضٌ مُخمَّد حرجاً: ζ = 45 / (2·√500) ≈ 1.0 — بلا ارتداد، ~0.22s */
const SPRING = { type: 'spring' as const, stiffness: 500, damping: 45, mass: 1 }
const FADE = { duration: 0.16, ease: 'easeOut' as const }

/** الرسم على الخادم لا يملك `useLayoutEffect` — فيُستبدَل هناك بـ`useEffect` */
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** موضع الخيط على الحافّة البادئة — ومنه تُحسب بقية الأشكال */
const RAIL = 'start-[9px]'

export function TreeNav({
  items, activeHref, followHover = true, linkComponent = Link, onSelect,
  className, pillClassName, accentClassName, activeIconClassName, renderIcon, rowClassName = 'h-8',
}: TreeNavProps) {
  const reduce = useReducedMotion()
  const listRef = useRef<HTMLUListElement>(null)
  const rowRefs = useRef<(HTMLLIElement | null)[]>([])
  const rects = useRef<{ top: number; height: number }[]>([])
  const hoverIdx = useRef<number | null>(null)
  const activeIdx = items.findIndex(i => i.href === activeHref)
  const activeRef = useRef(activeIdx)
  const measured = useRef(false)
  const reduceRef = useRef(reduce)
  reduceRef.current = reduce

  // ── القيم الحركيّة — لا state واحد هنا: المرور لا يرسم ──────────────────
  const pillY = useMotionValue(0)
  const pillH = useMotionValue(32)
  const pillO = useMotionValue(0)
  const markY = useMotionValue(0)
  const markO = useMotionValue(0)
  const railEnd = useMotionValue(0)
  const accentScale = useTransform<number, number>([markY, railEnd], ([m, e]) => (e > 0 ? Math.min(1, m / e) : 0))
  const diamondY = useTransform(markY, v => v - 3.5)
  const dotY = useTransform(railEnd, v => v - 2.5)

  const moveTo = useCallback((mv: MotionValue<number>, to: number, instant: boolean) => {
    if (instant || reduceRef.current) mv.jump(to)
    else animate(mv, to, SPRING)
  }, [])
  const fadeTo = useCallback((mv: MotionValue<number>, to: number, instant: boolean) => {
    if (instant || reduceRef.current) mv.jump(to)
    else animate(mv, to, FADE)
  }, [])

  const placePill = useCallback((idx: number, instant: boolean) => {
    const r = idx >= 0 ? rects.current[idx] : undefined
    if (!r) { fadeTo(pillO, 0, instant); return }
    // حبّةٌ مخفيّة تظهر **في مكانها** — لا تنزلق من موضعٍ قديمٍ لا يُرى
    const hidden = pillO.get() < 0.01
    moveTo(pillY, r.top, instant || hidden)
    moveTo(pillH, r.height, instant || hidden)
    fadeTo(pillO, 1, instant)
  }, [fadeTo, moveTo, pillH, pillO, pillY])

  const placeMark = useCallback((idx: number, instant: boolean) => {
    const r = idx >= 0 ? rects.current[idx] : undefined
    if (!r) { fadeTo(markO, 0, instant); return }
    const hidden = markO.get() < 0.01
    moveTo(markY, r.top + r.height / 2, instant || hidden)
    fadeTo(markO, 1, instant)
  }, [fadeTo, markO, markY, moveTo])

  const target = () => (followHover && hoverIdx.current !== null ? hoverIdx.current : activeRef.current)

  // ── القياس: مراكز الصفوف نسبةً للقائمة، وكل إعادة قياسٍ قفزة ─────────────
  const hrefKey = items.map(i => i.href).join('|')
  useIsoLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      rects.current = items.map((_, i) => {
        const el = rowRefs.current[i]
        return el ? { top: el.offsetTop, height: el.offsetHeight } : { top: 0, height: 0 }
      })
      const last = rects.current[rects.current.length - 1]
      railEnd.jump(last ? last.top + last.height / 2 : 0)
      placeMark(activeRef.current, true)
      placePill(target(), true)
      measured.current = true
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    rowRefs.current.forEach(el => el && ro.observe(el))
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hrefKey])

  // ── تغيّر الصفّ النشط (تنقّل) — ينزلق المعيّن والحبّة إليه ────────────────
  useEffect(() => {
    activeRef.current = activeIdx
    if (!measured.current) return
    placeMark(activeIdx, false)
    if (!followHover || hoverIdx.current === null) placePill(activeIdx, false)
  }, [activeIdx, followHover, placeMark, placePill])

  const enter = (i: number) => {
    if (!followHover) return
    hoverIdx.current = i
    placePill(i, false)
  }
  const leave = () => {
    hoverIdx.current = null
    placePill(activeRef.current, false)
  }

  const LinkC = linkComponent

  return (
    <div className={cn('relative', className)}>
      {/* الخيط ونقطته وجريانه ومعيّنه — زخرفةٌ لا تلتقط ضغطة */}
      <motion.span aria-hidden style={{ height: railEnd }}
        className={cn('pointer-events-none absolute top-0 w-px bg-neutral-200 dark:bg-neutral-800', RAIL)} />
      <motion.span aria-hidden style={{ y: dotY }}
        className="pointer-events-none absolute top-0 start-[7px] w-[5px] h-[5px] rounded-full bg-neutral-300 dark:bg-neutral-700" />
      <motion.span aria-hidden style={{ height: railEnd, scaleY: accentScale, opacity: markO, originY: 0 }}
        className={cn('pointer-events-none absolute top-0 w-px', RAIL, accentClassName || 'bg-neutral-900 dark:bg-neutral-100')} />
      <motion.span aria-hidden style={{ y: diamondY, opacity: markO, rotate: 45 }}
        className={cn('pointer-events-none absolute top-0 start-[6px] w-[7px] h-[7px] rounded-[1.5px]', accentClassName || 'bg-neutral-900 dark:bg-neutral-100')} />

      <ul ref={listRef} onPointerLeave={leave} className="relative ps-5 space-y-0.5">
        {/* الحبّة المشتركة — تحت النصوص، فوق السطح */}
        <motion.span aria-hidden style={{ y: pillY, height: pillH, opacity: pillO }}
          className={cn('pointer-events-none absolute top-0 start-5 end-0 rounded-lg', pillClassName || 'bg-black/[0.04] dark:bg-white/[0.06]')} />
        {items.map((item, i) => {
          const active = i === activeIdx
          const extra = item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}
          const Comp: React.ElementType = item.external ? 'a' : LinkC
          return (
            <li key={item.href} ref={el => { rowRefs.current[i] = el }} onPointerEnter={() => enter(i)} className="relative">
              <Comp
                href={item.href}
                title={item.title}
                aria-current={active ? 'page' : undefined}
                onClick={onSelect ? (e: React.MouseEvent<HTMLElement>) => onSelect(item, e) : undefined}
                onFocus={() => enter(i)}
                onBlur={leave}
                {...extra}
                {...item.dataAttributes}
                className={cn(
                  'group relative flex items-center gap-2 rounded-lg px-2 text-[0.8125rem] outline-none transition-colors duration-150', rowClassName,
                  'focus-visible:ring-2 focus-visible:ring-slate-300 dark:focus-visible:ring-slate-600',
                  active
                    ? 'font-medium text-slate-900 dark:text-slate-100'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100',
                )}
              >
                {renderIcon ? renderIcon(item, active) : item.icon && (
                  <span className={cn('grid place-items-center w-4 h-4 flex-shrink-0 [&>svg]:w-4 [&>svg]:h-4', active && activeIconClassName)}>
                    {item.icon}
                  </span>
                )}
                <span className="flex-1 min-w-0 break-words py-0.5 text-start leading-snug">{item.label}</span>
                {item.badge}
              </Comp>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default TreeNav
