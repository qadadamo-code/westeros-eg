'use client'
import '@planet/i18n/parts/work.ar.wa'
// ↔️ **فاصلٌ قابلٌ للسحب بين قائمة المحادثات والمحادثة** — كواتساب سطح المكتب.
//
// • مؤشّر/لمس/قلم بأحداث Pointer واحدة (`setPointerCapture`) — السحب لا ينقطع
//   إن خرج الإصبع عن الشريط الرفيع.
// • لوحة مفاتيح: الفاصل قابلٌ للتركيز (`role="separator"` بقيمه aria) والأسهم
//   تحرّكه بصرياً، وHome/End للحدّين، وEnter/الضغط المزدوج يعيد الافتراضي.
// • العرض محفوظٌ لكل مستخدم في `localStorage` (تفضيلٌ للجهاز لا بياناتٌ مشتركة)
//   وكل وصولٍ له داخل try/catch — تخزينٌ محجوب يعني العرض الافتراضي لا عطلاً.
// • لا يُرسم على الجوال (شاشةٌ واحدة): الغلاف `hidden md:block`، والعرض المخصّص
//   يُطبَّق بصنف `md:` وحده فالقائمة على الجوال تبقى بعرض الشاشة.
// المنطق الحسابي (الحدود · RTL · الأسهم) في `lib/paneResize` مختبَرٌ وحده.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { cn } from '@planet/utils/cn'
import {
  paneBounds, clampPane, dragWidth, keyWidth, parseStoredWidth, paneStorageKey, type PaneBounds,
} from '@planet/lib/paneResize'
import { useT } from '@planet/i18n/client'

export interface ResizablePane {
  /** مرجعٌ استدعائي: الحاوية قد تُركَّب بعد الهوك (عودةٌ مبكرة قبل تحميل المستخدم) */
  containerRef: (el: HTMLDivElement | null) => void
  paneRef: RefObject<HTMLElement>
  /** العرض المخصّص بعد القصّ — `null` = العرض الافتراضي (أصناف الصفحة) */
  width: number | null
  bounds: PaneBounds
  /** يوضع على القائمة: متغيّر CSS يقرؤه صنف `md:w-[var(--pane-w)]` */
  style: CSSProperties | undefined
  setWidth: (w: number | null, persist?: boolean) => void
  storageKey: string
}

const read = (k: string): number | null => {
  try { return parseStoredWidth(localStorage.getItem(k)) } catch { return null }
}
const write = (k: string, w: number | null) => {
  try { if (w == null) localStorage.removeItem(k); else localStorage.setItem(k, String(w)) } catch { /* تخزين محجوب */ }
}

/** حدودٌ مخصّصة لغير قائمة المحادثات (الافتراضي ٢٨٠–٥٦٠ ونصف الحاوية) — مثل شريط البريد الجانبي */
export interface PaneLimits { min?: number; max?: number; ratio?: number }

export function useResizablePane(scope: string, userId: string, limits?: PaneLimits): ResizablePane {
  const [container, containerRef] = useState<HTMLDivElement | null>(null)
  const paneRef = useRef<HTMLElement>(null)
  const storageKey = paneStorageKey(scope, userId)
  const [stored, setStored] = useState<number | null>(null)
  const [containerW, setContainerW] = useState(0)
  useEffect(() => { setStored(read(storageKey)) }, [storageKey])
  useEffect(() => {
    const el = container
    if (!el) return
    const measure = () => setContainerW(el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [container])
  const bounds = paneBounds(containerW, limits?.min, limits?.max, limits?.ratio)
  const width = stored == null ? null : clampPane(stored, bounds)
  const setWidth = useCallback((w: number | null, persist = true) => {
    setStored(w)
    if (persist) write(storageKey, w)
  }, [storageKey])
  const style = width == null ? undefined : ({ '--pane-w': `${width}px` } as CSSProperties)
  return { containerRef, paneRef, width, bounds, style, setWidth, storageKey }
}

/** صنف العرض: المخصّص على md+ وحدها، وإلا الافتراضي الذي تمرّره الصفحة */
export const paneWidthClass = (pane: ResizablePane, fallback: string) =>
  pane.width == null ? fallback : 'md:w-[var(--pane-w)]'

export function PaneResizer({ pane, label: labelProp, controls, className, tone = 'wa' }: {
  pane: ResizablePane; label?: string; controls?: string; className?: string
  /** لون الخطّ عند المرور/السحب — أخضر واتساب افتراضياً، وأزرق البريد */
  tone?: 'wa' | 'blue'
}) {
  const { t: tr } = useT()
  const label = labelProp ?? tr('paneResizer.resizeChatList')
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ startX: number; startW: number; rtl: boolean; last: number } | null>(null)

  const isRtl = (el: Element | null) => {
    try { return getComputedStyle(el || document.documentElement).direction === 'rtl' } catch { return true }
  }
  /** العرض الفعلي الآن — المخصّص أو المرسوم (الافتراضي المتجاوب) */
  const currentWidth = () =>
    pane.width ?? Math.round(pane.paneRef.current?.getBoundingClientRect().width || pane.bounds.min)

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.preventDefault()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* */ }
    const w = currentWidth()
    drag.current = { startX: e.clientX, startW: w, rtl: isRtl(e.currentTarget), last: w }
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const w = dragWidth(d.startW, d.startX, e.clientX, d.rtl, pane.bounds)
    if (w !== d.last) { d.last = w; pane.setWidth(w, false) }
  }
  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(false)
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* */ }
    // نقرةٌ بلا حركة لا تُثبّت العرض الافتراضي كأنه اختيار
    if (d.last !== d.startW || pane.width != null) pane.setWidth(d.last, true)
  }
  const reset = () => pane.setWidth(null, true)

  // أثناء السحب: المؤشّر في كل الصفحة، ولا تحديدَ نصٍّ عَرَضي
  useEffect(() => {
    if (!dragging) return
    const b = document.body
    const prev = [b.style.cursor, b.style.userSelect]
    b.style.cursor = 'col-resize'
    b.style.userSelect = 'none'
    return () => { b.style.cursor = prev[0]; b.style.userSelect = prev[1] }
  }, [dragging])

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); reset(); return }
    const next = keyWidth(currentWidth(), e.key, isRtl(e.currentTarget), e.shiftKey, pane.bounds)
    if (next == null) return
    e.preventDefault()
    pane.setWidth(next, true)
  }

  const now = pane.width ?? undefined
  return (
    <div className={cn('relative z-20 hidden w-0 shrink-0 md:block', className)}>
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={label}
        aria-controls={controls}
        aria-valuemin={pane.bounds.min}
        aria-valuemax={pane.bounds.max}
        aria-valuenow={now ?? (typeof window === 'undefined' ? undefined : currentWidthSafe(pane))}
        title={tr('paneResizer.dragToResizeDouble')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={reset}
        onKeyDown={onKeyDown}
        style={{ touchAction: 'none' }}
        className="group absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2 cursor-col-resize outline-none"
      >
        <span className={cn('pointer-events-none absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 transition-colors',
          tone === 'blue'
            ? (dragging ? 'bg-blue-500' : 'bg-transparent group-hover:bg-blue-500/50 group-focus-visible:bg-blue-500')
            : (dragging ? 'bg-[#00a884]' : 'bg-transparent group-hover:bg-[#00a884]/50 group-focus-visible:bg-[#00a884]'))} />
      </div>
    </div>
  )
}

function currentWidthSafe(pane: ResizablePane): number | undefined {
  const w = pane.paneRef.current?.getBoundingClientRect().width
  return w ? Math.round(w) : undefined
}
