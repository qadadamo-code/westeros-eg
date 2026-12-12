'use client'
// 🗑️ زرّ «اضغط مطوّلاً للحذف» — Spectrum UI HoldToConfirmButton (حلقة تقدّم).
//
// الضغط المستمرّ (إصبع · فأرة · مسافة/Enter) يملأ حلقةً حول الأيقونة؛ الإفلات
// المبكر يُرجعها بنابضٍ ولا يحدث شيء. اكتمالها يُطلق `onConfirm` **مرّةً واحدة**،
// فترسم علامة ✓ وتتبدّل التسمية إلى «تم الحذف» ثم يعود الزرّ.
//
// مُكيَّف لنظامنا: `cn` من `@/utils/cn` · نصوص عربية (ومنها نصّ القارئ الصوتي)
// · خطوط rem · حشوٌ منطقيّ (ps/pe) فالأيقونة في **بداية** السطر يميناً في RTL ·
// ألوان الخطر بالوضعين. والتوقيت النقيّ في `lib/confirmDelete` (مختبَر).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion'
import { Trash2 } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { tNow } from '@planet/i18n/client'
import {
  HOLD_DURATION_MS,
  HOLD_RESET_DELAY_MS,
  holdSecondsLabel,
  remainingHoldMs,
  resetAfterConfirm,
} from '@planet/lib/confirmDelete'

export interface HoldToConfirmButtonProps {
  /** يُطلَق مرّةً واحدة عند اكتمال الضغط */
  onConfirm: () => void
  /** مدّة الضغط (ms). الافتراضي 1200 */
  duration?: number
  /** التسمية قبل الضغط. الافتراضي «اضغط مطوّلاً للحذف» */
  label?: string
  /** التسمية بعد التأكيد. الافتراضي «تم الحذف» */
  confirmedLabel?: string
  /** بدل أيقونة السلّة */
  icon?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** بعد كم (ms) يعود الزرّ للخمول؛ ٠ يبقى مؤكَّداً. الافتراضي 1500 */
  resetDelay?: number
  disabled?: boolean
  className?: string
  autoFocus?: boolean
}

type HoldSource = 'pointer' | 'keyboard'

// الأبعاد بالـrem (الحلقة تُرسَم بوحدات SVG داخلية ثابتة وتتمدّد مع الخط)
const SIZES = {
  sm: { button: 'h-8 gap-1.5 ps-2 pe-3 text-xs', icon: 12, ring: 20, stroke: 2 },
  md: { button: 'h-10 gap-2 ps-2.5 pe-4 text-sm', icon: 14, ring: 24, stroke: 2 },
  lg: { button: 'h-12 gap-2.5 ps-3 pe-5 text-base', icon: 17, ring: 30, stroke: 2.5 },
} as const

const SNAPPY_SPRING = { type: 'spring', stiffness: 500, damping: 30 } as const
const SWAP_SPRING = { type: 'spring', stiffness: 400, damping: 30 } as const
const CHECK_POP_SPRING = { type: 'spring', stiffness: 500, damping: 22 } as const
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]
const HOLD_SCALE = 0.97
const HOLD_SCALE_DURATION = 0.2
const CHECK_DRAW_DELAY = 0.05
const CHECK_DRAW_DURATION = 0.25
const LABEL_STAGGER = 0.12
const RING_RESET_DURATION = 0.3
const CHECK_PATH = 'M20 6 9 17l-5-5'
const rem = (px: number) => `${px / 16}rem`

const labelVariants = {
  enter: (reduce: boolean) => (reduce ? { opacity: 0 } : { y: 6, opacity: 0 }),
  center: { y: 0, opacity: 1 },
  exit: (reduce: boolean) =>
    reduce ? { opacity: 0, transition: { duration: 0 } } : { y: -6, opacity: 0, transition: SWAP_SPRING },
}

export function HoldToConfirmButton({
  onConfirm,
  duration = HOLD_DURATION_MS,
  label = tNow('uiX.holdToDelete'),
  confirmedLabel = tNow('uiX.deleted'),
  icon,
  size = 'md',
  resetDelay = HOLD_RESET_DELAY_MS,
  disabled = false,
  className,
  autoFocus,
}: HoldToConfirmButtonProps) {
  const reduce = useReducedMotion() ?? false
  const [holding, setHolding] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  const progress = useMotionValue(0)
  const animationRef = useRef<ReturnType<typeof animate> | null>(null)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const confirmedRef = useRef(false)
  const holdSourcesRef = useRef<Set<HoldSource>>(new Set())
  const onConfirmRef = useRef(onConfirm)
  useEffect(() => { onConfirmRef.current = onConfirm })

  const { button: sizeClasses, icon: iconSize, ring, stroke } = SIZES[size]
  const radius = (ring - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = useTransform(progress, p => circumference * (1 - p))
  const ringOpacity = useTransform(progress, [0, 0.04], [0, 1])

  const handleComplete = useCallback(() => {
    if (confirmedRef.current) return
    confirmedRef.current = true
    holdSourcesRef.current.clear()
    setHolding(false)
    setConfirmed(true)
    onConfirmRef.current()
    const after = resetAfterConfirm(resetDelay)
    if (after !== null) {
      resetTimerRef.current = setTimeout(() => {
        setConfirmed(false)
        confirmedRef.current = false
        animationRef.current?.stop()
        animationRef.current = animate(progress, 0, {
          duration: reduce ? 0.1 : RING_RESET_DURATION,
          ease: 'easeOut',
        })
      }, after)
    }
  }, [progress, resetDelay, reduce])

  const startHold = useCallback((source: HoldSource) => {
    if (disabled || confirmedRef.current) return
    const sources = holdSourcesRef.current
    const already = sources.size > 0
    sources.add(source)
    if (already) return
    setHolding(true)
    animationRef.current?.stop()
    animationRef.current = animate(progress, 1, {
      duration: remainingHoldMs(duration, progress.get()) / 1000,
      ease: 'linear',
      onComplete: handleComplete,
    })
  }, [disabled, duration, handleComplete, progress])

  const cancelHold = useCallback((source?: HoldSource) => {
    const sources = holdSourcesRef.current
    if (source) sources.delete(source)
    else sources.clear()
    if (sources.size > 0) return
    setHolding(false)
    if (confirmedRef.current) return
    animationRef.current?.stop()
    animationRef.current = animate(progress, 0, reduce ? { duration: 0.15, ease: 'linear' } : SNAPPY_SPRING)
  }, [progress, reduce])

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    // الزرّ الأيمن/الأوسط لا يبدأ ضغطاً
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* مؤشّرٌ غير نشط */ }
    startHold('pointer')
  }, [startHold])
  const cancelPointer = useCallback(() => cancelHold('pointer'), [cancelHold])
  const cancelAll = useCallback(() => cancelHold(), [cancelHold])

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (e.repeat) return
    startHold('keyboard')
  }, [startHold])
  const onKeyUp = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    cancelHold('keyboard')
  }, [cancelHold])

  useEffect(() => () => {
    animationRef.current?.stop()
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current)
  }, [])

  return (
    <motion.button
      type="button"
      disabled={disabled}
      autoFocus={autoFocus}
      aria-label={tNow('uiX.holdAria', { label, s: holdSecondsLabel(duration) })}
      onPointerDown={onPointerDown}
      onPointerUp={cancelPointer}
      onPointerLeave={cancelPointer}
      onPointerCancel={cancelPointer}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={cancelAll}
      onContextMenu={e => e.preventDefault()}
      animate={{ scale: holding && !reduce ? HOLD_SCALE : 1 }}
      transition={reduce ? { duration: 0 } : holding ? { duration: HOLD_SCALE_DURATION, ease: EASE_OUT } : SNAPPY_SPRING}
      className={cn(
        'relative inline-flex touch-none select-none items-center justify-center rounded-full border font-bold transition-colors [-webkit-touch-callout:none]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:focus-visible:ring-rose-400 dark:focus-visible:ring-offset-slate-900',
        'disabled:pointer-events-none disabled:opacity-50',
        confirmed
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-500/10',
        sizeClasses,
        className,
      )}
    >
      {/* الأيقونة + الحلقة — أوّل عنصر ⇒ في بداية السطر (يميناً في RTL) */}
      <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: rem(ring), height: rem(ring) }} aria-hidden="true">
        <motion.span
          className="inline-flex items-center justify-center"
          initial={false}
          animate={{ scale: confirmed ? 0 : 1, opacity: confirmed ? 0 : 1 }}
          transition={reduce ? { duration: 0 } : SNAPPY_SPRING}
        >
          {icon ?? <Trash2 size={iconSize} strokeWidth={2} />}
        </motion.span>
        <motion.span
          className="absolute inset-0 flex items-center justify-center"
          initial={false}
          animate={{ scale: confirmed ? 1 : 0, opacity: confirmed ? 1 : 0 }}
          transition={reduce ? { duration: 0 } : { ...CHECK_POP_SPRING, delay: confirmed ? CHECK_DRAW_DELAY : 0 }}
        >
          <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <motion.path
              d={CHECK_PATH}
              initial={false}
              animate={{ pathLength: confirmed ? 1 : 0 }}
              transition={reduce ? { duration: 0 } : confirmed
                ? { duration: CHECK_DRAW_DURATION, ease: EASE_OUT, delay: CHECK_DRAW_DELAY }
                : { duration: 0.1 }}
            />
          </svg>
        </motion.span>
        {/* الحلقة تبدأ من الأعلى (-90°) وتمتلئ مع اتجاه القراءة: عكس عقارب الساعة في RTL */}
        <motion.svg
          viewBox={`0 0 ${ring} ${ring}`}
          className="absolute inset-0 h-full w-full -rotate-90 rtl:-scale-y-100"
          style={{ opacity: ringOpacity }}
        >
          <circle cx={ring / 2} cy={ring / 2} r={radius} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={stroke} />
          <motion.circle
            cx={ring / 2} cy={ring / 2} r={radius} fill="none" stroke="currentColor"
            strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference}
            style={{ strokeDashoffset: dashOffset }}
          />
        </motion.svg>
      </span>

      <span className={cn('relative inline-flex overflow-hidden transition-opacity duration-200', holding && 'opacity-60')}>
        <AnimatePresence mode="popLayout" initial={false} custom={reduce}>
          <motion.span
            key={confirmed ? 'confirmed' : 'idle'}
            className="inline-block whitespace-nowrap"
            custom={reduce}
            variants={labelVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={reduce ? { duration: 0 } : { ...SWAP_SPRING, delay: confirmed ? CHECK_DRAW_DELAY + LABEL_STAGGER : 0 }}
          >
            {confirmed ? confirmedLabel : label}
          </motion.span>
        </AnimatePresence>
      </span>

      <span className="sr-only" role="status" aria-live="polite">
        {confirmed ? confirmedLabel : holding ? tNow('uiX.confirmingHold') : ''}
      </span>
    </motion.button>
  )
}

export default HoldToConfirmButton
