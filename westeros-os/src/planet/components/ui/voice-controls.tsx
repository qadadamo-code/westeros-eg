'use client'
// 🎙️ **شريط التسجيل الموحّد** — بطلب المالك: «في أي مكان فيه تسجيل صوتي، أو تفريغ!».
//
// مأخوذٌ من `VoiceControls` في chatcn (https://chatcn.dev) ومكيَّفٌ للنظام:
//   • زرّ المايك المنقسم: المايك (يبدأ/يوقف) + أعمدة المستوى الحيّة داخله + سهم «اختر المايك» (`enumerateDevices`
//     عند فتح القائمة فقط — لا تعداد عند التحميل ولا استطلاع). الاختيار يُحفظ على هذا الجهاز (`lib/micDevice`)
//     ويطبّقه المسجِّل في `getUserMedia({ audio: micAudio() })` — `ideal` لا `exact`، فلا يفشل تسجيلٌ أبداً بسببه.
//   • المؤقّت · إيقاف مؤقّت (حين يدعمه المسجِّل) · إلغاء · زرّ إنهاء/إرسال · حالة «جارٍ التفريغ…» · تلميح خطأ المايك.
//   • **واجهةٌ فقط**: لا يفتح مايكاً ولا يسجّل ولا يرفع. المسجِّل يبقى صاحب المنطق كلّه (والحفظ الآمن `recorderSafe`)،
//     والشريط يقرأ مستواه من `stream` (`MediaRecorder.stream`) بمحلّلٍ لا يغيّر الصوت المسجَّل، أو من `inputLevel`.
//   • بلا `@base-ui/react` (غير مثبّت): القائمة والتلميح نوافذ محلّية صغيرة تُرسَم في `<body>` (لا يقصّها
//     `overflow-hidden`)، والتلميحات `title` أصلية.
//   • الأعمدة تُكتب في DOM داخل `requestAnimationFrame` (لا إعادة رسم React كل إطار)، وتتوقّف وحدها حين يُخفى
//     التبويب، وتثبت عند «تقليل الحركة». RTL أولاً · ليلي · زجاجي (`voice-controls.css`).
import * as React from 'react'
import { createPortal } from 'react-dom'
import { Mic, MicOff, ChevronDown, Check, Pause, Play, Square, Send, Trash2, Loader2 } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { useT } from '@planet/i18n/client'
import { fmtRecClock, listMics, readMicId, saveMicId, type MicDevice } from '@planet/lib/micDevice'
import './voice-controls.css'

export type VoiceMicError = 'not-allowed' | 'not-found' | 'unsupported' | 'unknown'
export type VoiceLevel = number | (() => number)
export type VoiceControlsSize = 'sm' | 'md' | 'lg'

export interface VoiceControlsProps extends Omit<React.ComponentProps<'div'>, 'children'> {
  /** يسجّل الآن (أو متوقّفٌ مؤقّتاً) */
  recording: boolean
  /** زرّ المايك وهو خامل */
  onStart?: () => void
  /** زرّ المايك أثناء التسجيل — إنهاء (وحفظ/إرسال كما يفعل المسجِّل) */
  onStop?: () => void
  /** سلّة «إلغاء التسجيل» — تظهر أثناء التسجيل حين تُمرَّر */
  onCancel?: () => void
  paused?: boolean
  /** زرّ إيقاف مؤقّت/متابعة — يظهر فقط حين يدعمه المسجِّل */
  onPausedChange?: (paused: boolean) => void
  /** دفق المايك الجاري (`recorder.stream`) — للأعمدة الحيّة. لا يُفتح مايكٌ جديد ولا يُنسخ الدفق */
  stream?: MediaStream | null
  /** أو مستوى جاهز ٠..١ (دالّة تُقرأ كل إطار بلا إعادة رسم) */
  inputLevel?: VoiceLevel
  /** ثوانٍ من المسجِّل نفسه — وإلا يعدّ الشريط من بدء `recording` (أو من `startedAt`) */
  seconds?: number
  startedAt?: number
  /** «جارٍ التفريغ…» — نصٌّ مخصّص أو `true` */
  transcribing?: boolean | string
  /** يرفع/ينهي — يعطّل الأزرار ويُظهر دوّارة على زرّ الإنهاء */
  busy?: boolean
  micError?: VoiceMicError
  onRetryMicrophone?: () => void
  /** سهم اختيار المايك (افتراضاً نعم) */
  devicePicker?: boolean
  onMicrophoneChange?: (id: string) => void
  /** نصٌّ ظاهر بجانب المايك وهو خامل («فويس») */
  startLabel?: string
  /** زرّ إنهاءٍ صريح بنصّ («إنهاء التسجيل») — بلا نصّ ولا `stopIcon` لا يظهر (المايك نفسه يُنهي) */
  stopLabel?: string
  stopIcon?: 'stop' | 'send' | 'check'
  /** نصٌّ صغير بجانب المؤقّت («يسجّل» · النصّ المؤقّت للإملاء) */
  statusText?: string
  /** يظهر المؤقّت أثناء التسجيل (افتراضاً نعم) */
  showTimer?: boolean
  size?: VoiceControlsSize
  /** بلا خلفية ولا ظلّ — للشرائط التي لها كبسولتها */
  bare?: boolean
  disabled?: boolean
  /** أزرارٌ إضافية قبل زرّ الإنهاء — `VoiceControlButton` يطابق الشكل */
  children?: React.ReactNode
}

const SizeContext = React.createContext<VoiceControlsSize>('md')

const control = cn(
  'vc-focus relative inline-flex shrink-0 select-none items-center justify-center gap-1.5 rounded-full',
  'text-[color:var(--vc-muted)] hover:bg-[color:var(--vc-fill-hover)] hover:text-[color:var(--vc-fg)]',
  'transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[.94] active:duration-100',
  'disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
)
const box: Record<VoiceControlsSize, string> = {
  sm: 'h-7 min-w-7 text-[0.75rem] [&_svg]:h-3.5 [&_svg]:w-3.5',
  md: 'h-9 min-w-9 text-[0.8125rem] [&_svg]:h-4 [&_svg]:w-4 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11',
  lg: 'h-11 min-w-11 text-[0.9375rem] [&_svg]:h-5 [&_svg]:w-5',
}
const inverted = 'bg-[color:var(--vc-fg)] text-[color:var(--vc-card)] hover:bg-[color:var(--vc-inv-hover)] hover:text-[color:var(--vc-card)]'
const live = 'bg-[color:var(--vc-red)] text-white hover:bg-[color:var(--vc-red)] hover:text-white hover:brightness-110'
const pressedStyle = 'bg-[color:var(--vc-fill)] text-[color:var(--vc-fg)] shadow-[inset_0_0_0_1px_var(--vc-border)] hover:bg-[color:var(--vc-fill-hover)]'

// ── تقليل الحركة ──────────────────────────────────────────────────────────────
function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    const q = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!q) return
    const up = () => setReduced(q.matches)
    up()
    q.addEventListener?.('change', up)
    return () => q.removeEventListener?.('change', up)
  }, [])
  return reduced
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** 🎚️ مستوى دفقٍ قائم — محلّلٌ جانبيّ (لا يمرّ الصوت المسجَّل عبره، ولا يُنسخ المسار فلا يبقى المايك مفتوحاً) */
function useStreamLevel(stream: MediaStream | null | undefined): (() => number) | undefined {
  const get = React.useRef<() => number>(() => 0)
  const [on, setOn] = React.useState(false)
  React.useEffect(() => {
    if (!stream || typeof window === 'undefined' || !stream.getAudioTracks?.().length) { setOn(false); return }
    const AC: typeof AudioContext | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    let ctx: AudioContext | null = null
    let src: MediaStreamAudioSourceNode | null = null
    try {
      ctx = new AC()
      src = ctx.createMediaStreamSource(stream)
      const an = ctx.createAnalyser()
      an.fftSize = 512
      src.connect(an)
      void ctx.resume().catch(() => {})
      const buf = new Float32Array(an.fftSize)
      get.current = () => {
        an.getFloatTimeDomainData(buf)
        let s = 0
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]
        return clamp01(Math.sqrt(s / buf.length) * 5)
      }
      setOn(true)
    } catch { try { void ctx?.close() } catch { /* */ } return }
    return () => {
      get.current = () => 0
      try { src?.disconnect() } catch { /* */ }
      void ctx?.close().catch(() => {})
    }
  }, [stream])
  const read = React.useCallback(() => get.current(), [])
  return on ? read : undefined
}

/** مستوى من متغيّر CSS `--lvl` يكتبه مسجِّلٌ قائم (`useSpeech`) على عنصر */
export const cssLevel = (ref: React.RefObject<HTMLElement | null>) => () => clamp01(parseFloat(ref.current?.style.getPropertyValue('--lvl') || '0'))

const REST = [0.4, 0.62, 0.46]
const WEIGHTS = [0.6, 1, 0.72]
const readLevel = (l: VoiceLevel | undefined) => (l === undefined ? 0 : clamp01(typeof l === 'function' ? l() : l))
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt))

/** ثلاثة أعمدة تتبع المستوى — تُكتب في DOM كل إطار، فلا تُعيد رسم شيء */
function MicLevel({ level, silent }: { level: VoiceLevel | undefined; silent?: boolean }) {
  const bars = React.useRef<(HTMLSpanElement | null)[]>([])
  const levelRef = React.useRef(level)
  levelRef.current = level
  const reduced = useReducedMotion()
  React.useEffect(() => {
    const set = (el: HTMLSpanElement | null, v: number) => { if (el) el.style.transform = `scaleY(${v.toFixed(3)})` }
    if (silent || reduced) { bars.current.forEach((el, i) => set(el, silent ? REST[i] : 0.5)); return }
    let raf = 0, last = 0, env = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60
      last = now
      const v = readLevel(levelRef.current)
      env = approach(env, v, v > env ? 26 : 8, dt)
      bars.current.forEach((el, i) => {
        const jitter = 0.86 + 0.14 * Math.sin(now / 95 + i * 2.1)
        set(el, Math.max(REST[i] ?? 0.4, Math.min(1, env * (WEIGHTS[i] ?? 1) * jitter * 1.7)))
      })
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [reduced, silent])
  return (
    <span aria-hidden="true" data-slot="voice-controls-level" className="flex h-3 items-center gap-[2px]">
      {WEIGHTS.map((_, i) => (
        <span key={i} ref={el => { bars.current[i] = el }} style={{ transform: `scaleY(${REST[i]})` }}
          className="h-full w-[2px] origin-center rounded-full bg-current" />
      ))}
    </span>
  )
}

/** ⏱️ ثوانٍ منذ بدء التسجيل — دقّةٌ كل ثانية والتبويب ظاهر، وتتجمّد أثناء الإيقاف المؤقّت */
function useElapsed(recording: boolean, paused: boolean, seconds?: number, startedAt?: number): number {
  const acc = React.useRef(0)
  const since = React.useRef<number | null>(null)
  const [, tick] = React.useState(0)
  const external = typeof seconds === 'number'
  React.useEffect(() => {
    if (external) return
    if (!recording) { acc.current = 0; since.current = null; return }
    if (paused) { if (since.current != null) { acc.current += Date.now() - since.current; since.current = null } tick(x => x + 1); return }
    if (since.current == null) since.current = acc.current === 0 && startedAt ? Math.min(Date.now(), startedAt) : Date.now()
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') tick(x => x + 1) }, 1000)
    return () => window.clearInterval(iv)
  }, [recording, paused, external, startedAt])
  if (external) return Math.max(0, seconds as number)
  const ms = acc.current + (since.current != null ? Date.now() - since.current : 0)
  return Math.floor(ms / 1000)
}

// ── نافذةٌ صغيرة في `<body>` بمحاذاة زرّ (بديل Popover/Menu من base-ui) ────────────────────────
function Floating({ anchor, open, onClose, children, className, role = 'dialog', label, width = 256 }: {
  anchor: React.RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: React.ReactNode
  className?: string; role?: string; label?: string; width?: number
}) {
  const pop = React.useRef<HTMLDivElement>(null)
  const [pos, setPos] = React.useState<{ left: number; top?: number; bottom?: number; origin: string } | null>(null)
  React.useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      if (!a) return
      const vw = window.innerWidth, vh = window.innerHeight
      const rtl = getComputedStyle(anchor.current as Element).direction === 'rtl'
      const w = Math.min(width, vw - 16)
      const left = Math.max(8, Math.min(vw - w - 8, rtl ? a.right - w : a.left))
      const above = a.top > 220 || a.top > vh - a.bottom
      setPos(above ? { left, bottom: vh - a.top + 8, origin: 'bottom' } : { left, top: a.bottom + 8, origin: 'top' })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, anchor, width])
  React.useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (pop.current?.contains(t) || anchor.current?.contains(t)) return
      onClose()
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); anchor.current?.focus() } }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true) }
  }, [open, onClose, anchor])
  if (!open || !pos || typeof document === 'undefined') return null
  return createPortal(
    <div ref={pop} data-vc="" data-vc-pop="" role={role} aria-label={label}
      style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: Math.min(width, window.innerWidth - 16), ['--vc-origin' as string]: pos.origin }}
      className={cn('vc-pop z-[9999] max-h-[60vh] overflow-y-auto rounded-xl bg-[color:var(--vc-surface)] p-1 text-[color:var(--vc-fg)] [box-shadow:var(--vc-shadow-md)] outline-none', className)}>
      {children}
    </div>,
    document.body,
  )
}

/** 🎛️ قائمة المايكات — تُعدّ عند الفتح وحده */
function MicMenu({ size, disabled, tone, recording, onChange }: {
  size: VoiceControlsSize; disabled?: boolean; tone?: string; recording: boolean; onChange?: (id: string) => void
}) {
  const { t } = useT()
  const btn = React.useRef<HTMLButtonElement>(null)
  const [open, setOpen] = React.useState(false)
  const [devs, setDevs] = React.useState<MicDevice[] | null>(null)
  const [cur, setCur] = React.useState('')
  const close = React.useCallback(() => setOpen(false), [])
  React.useEffect(() => {
    if (!open) return
    setCur(readMicId())
    let alive = true
    void listMics(n => t('voiceCtl.micN', { n })).then(d => { if (alive) setDevs(d) })
    return () => { alive = false }
  }, [open, t])
  const pick = (id: string) => { saveMicId(id); setCur(id); onChange?.(id); setOpen(false) }
  const items: MicDevice[] = [{ id: '', label: t('voiceCtl.systemDefault'), isDefault: true }, ...(devs || [])]
  const unlabeled = devs !== null && devs.length === 0
  return (
    <>
      <button ref={btn} type="button" disabled={disabled} aria-label={t('voiceCtl.chooseMic')} title={t('voiceCtl.chooseMic')}
        aria-haspopup="menu" aria-expanded={open} data-slot="voice-controls-mic-menu" onClick={() => setOpen(v => !v)}
        className={cn(control, box[size], 'min-w-0 rounded-e-full rounded-s-none px-1', size === 'sm' ? 'w-5' : size === 'lg' ? 'w-7' : 'w-6',
          '[&_svg]:!h-3.5 [&_svg]:!w-3.5', open && 'bg-[color:var(--vc-fill-hover)] text-[color:var(--vc-fg)]', tone)}>
        <ChevronDown aria-hidden="true" />
      </button>
      <Floating anchor={btn} open={open} onClose={close} role="menu" label={t('voiceCtl.micHeading')}>
        <div className="flex h-7 items-center px-2 text-[0.75rem] font-bold text-[color:var(--vc-subtle)]">{t('voiceCtl.micHeading')}</div>
        {items.map(d => {
          const on = (cur || '') === d.id
          return (
            <button key={d.id || 'default'} type="button" role="menuitemradio" aria-checked={on} onClick={() => pick(d.id)}
              className="vc-focus flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[0.8125rem] text-[color:var(--vc-fg)] outline-none hover:bg-[color:var(--vc-fill-hover)] focus-visible:bg-[color:var(--vc-fill-hover)] [@media(pointer:coarse)]:min-h-11">
              <span className="min-w-0 flex-1 truncate" dir="auto">{d.label}</span>
              <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center">{on ? <Check className="h-4 w-4" /> : null}</span>
            </button>
          )
        })}
        {devs === null && <div className="flex items-center justify-center py-2 text-[color:var(--vc-subtle)]"><Loader2 className="h-4 w-4 animate-spin" /></div>}
        {(unlabeled || recording) && (
          <p className="px-2 pb-1 pt-1.5 text-[0.6875rem] leading-5 text-[color:var(--vc-subtle)]">
            {unlabeled ? t('voiceCtl.allowToList') : t('voiceCtl.nextRecording')}
          </p>
        )}
      </Floating>
    </>
  )
}

/** زرٌّ دائريّ بمقاس الشريط — للأزرار الإضافية داخل `VoiceControls` */
export interface VoiceControlButtonProps extends Omit<React.ComponentProps<'button'>, 'children'> {
  label: string
  pressed?: boolean
  children: React.ReactNode
}
export function VoiceControlButton({ label, pressed, className, children, ...props }: VoiceControlButtonProps) {
  const size = React.useContext(SizeContext)
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} data-slot="voice-control-button"
      className={cn(control, box[size], pressed && pressedStyle, className)} {...props}>
      {children}
    </button>
  )
}

const ERR: Record<VoiceMicError, [string, string]> = {
  'not-allowed': ['voiceCtl.errBlockedT', 'voiceCtl.errBlocked'],
  'not-found': ['voiceCtl.errNotFoundT', 'voiceCtl.errNotFound'],
  unsupported: ['voiceCtl.errUnsupportedT', 'voiceCtl.errUnsupported'],
  unknown: ['voiceCtl.errUnknownT', 'voiceCtl.errUnknown'],
}

export function VoiceControls({
  recording, onStart, onStop, onCancel, paused = false, onPausedChange, stream, inputLevel, seconds, startedAt,
  transcribing, busy = false, micError, onRetryMicrophone, devicePicker = true, onMicrophoneChange,
  startLabel, stopLabel, stopIcon, statusText, showTimer = true, size = 'md', bare = false, disabled = false,
  className, children, ...props
}: VoiceControlsProps) {
  const { t } = useT()
  const micRef = React.useRef<HTMLButtonElement>(null)
  const [hintOpen, setHintOpen] = React.useState(false)
  React.useEffect(() => { setHintOpen(micError !== undefined) }, [micError])
  const closeHint = React.useCallback(() => setHintOpen(false), [])
  const streamLevel = useStreamLevel(recording ? stream : null)
  const level = inputLevel ?? streamLevel
  const secs = useElapsed(recording, paused, seconds, startedAt)

  const errored = micError !== undefined
  const working = !!transcribing
  const off = disabled || working
  // بعد التركيب وحده — الخادم لا يعرف `navigator`، فلا اختلاف في الترطيب
  const [hasDevices, setHasDevices] = React.useState(false)
  React.useEffect(() => { setHasDevices(!!navigator.mediaDevices?.enumerateDevices) }, [])
  const canPick = devicePicker && hasDevices
  const gap = size === 'lg' ? 'gap-1.5 p-1.5' : size === 'sm' ? 'gap-0.5 p-0.5' : 'gap-1 p-1'
  const shell = cn('inline-flex max-w-full items-center rounded-full', !bare && 'bg-[color:var(--vc-card)] [box-shadow:var(--vc-shadow-sm)]', gap, className)

  // ✍️ يفرّغ — دوّارةٌ ونصٌّ وحدهما، والباقي يعود حين ينتهي
  if (working && !recording) {
    return (
      <div data-vc="" role="status" aria-live="polite" data-slot="voice-controls" data-voice-status="transcribing" className={shell} {...props}>
        <span className={cn('inline-flex items-center gap-1.5 px-2.5 font-bold text-[color:var(--vc-muted)]', box[size])}>
          <Loader2 className="animate-spin" aria-hidden="true" />
          <span className="truncate">{typeof transcribing === 'string' ? transcribing : t('voiceCtl.transcribing')}</span>
        </span>
      </div>
    )
  }

  const micTone = errored ? '' : recording ? (paused ? inverted : live) : ''
  const micLabel = errored ? t(ERR[micError as VoiceMicError][0] as never) : recording ? t('voiceCtl.stop') : (startLabel || t('voiceCtl.record'))
  const StopGlyph = stopIcon === 'send' ? Send : stopIcon === 'check' ? Check : Square
  const showStop = recording && !!onStop && (!!stopLabel || !!stopIcon)

  return (
    <SizeContext.Provider value={size}>
      <div data-vc="" role="group" aria-label={t('voiceCtl.group')} aria-disabled={off || undefined} data-slot="voice-controls"
        data-voice-status={recording ? (paused ? 'paused' : 'recording') : 'idle'} data-size={size} className={shell} {...props}>
        {recording && onCancel && (
          <VoiceControlButton label={t('voiceCtl.cancel')} onClick={onCancel} disabled={off || busy} data-slot="voice-controls-cancel"
            className="hover:text-[color:var(--vc-red)]">
            <Trash2 aria-hidden="true" />
          </VoiceControlButton>
        )}

        {/* المايك + سهم الأجهزة = زرٌّ منقسم واحد */}
        <div data-slot="voice-controls-mic" className="flex items-center">
          <button ref={micRef} type="button" aria-label={micLabel} title={micLabel} aria-pressed={recording}
            disabled={off || busy || (recording ? !onStop : !onStart)} data-slot="voice-controls-mute" data-recording={recording ? '' : undefined}
            onClick={() => { if (errored) { setHintOpen(true); if (!recording) return } (recording ? onStop : onStart)?.() }}
            className={cn(control, box[size], canPick ? 'rounded-e-none rounded-s-full' : '', size === 'sm' ? 'pe-1.5 ps-2' : size === 'lg' ? 'pe-3 ps-3.5' : 'pe-2.5 ps-3', micTone)}>
            <span key={errored ? 'e' : recording ? (paused ? 'p' : 'r') : 'i'} className="vc-swap flex items-center gap-1.5">
              {errored ? <MicOff className="text-[color:var(--vc-red)]" aria-hidden="true" /> : <Mic aria-hidden="true" />}
              <MicLevel level={level} silent={!recording || paused || errored} />
              {!recording && startLabel ? <span className="font-bold">{startLabel}</span> : null}
            </span>
          </button>
          {canPick && <MicMenu size={size} disabled={off} recording={recording} onChange={onMicrophoneChange} tone={micTone} />}
        </div>

        {recording && showTimer && (
          <span className={cn('inline-flex min-w-0 items-center gap-1.5 px-1.5 tabular-nums text-[color:var(--vc-fg)]', size === 'sm' ? 'text-[0.6875rem]' : 'text-[0.8125rem]')} aria-live="off">
            <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', paused ? 'bg-[color:var(--vc-amber)]' : 'vc-blink bg-[color:var(--vc-red)]')} />
            <span dir="ltr" className="font-bold">{fmtRecClock(secs)}</span>
            {(statusText || paused) && (
              <span className="min-w-0 max-w-[14rem] truncate text-[0.6875rem] text-[color:var(--vc-subtle)]" dir="auto">{paused ? t('voiceCtl.paused') : statusText}</span>
            )}
          </span>
        )}

        {recording && onPausedChange && (
          <VoiceControlButton label={paused ? t('voiceCtl.resume') : t('voiceCtl.pause')} pressed={paused} disabled={off || busy}
            onClick={() => onPausedChange(!paused)} data-slot="voice-controls-pause">
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </VoiceControlButton>
        )}

        {children}

        {showStop && (
          <button type="button" disabled={disabled || busy} onClick={onStop} data-slot="voice-controls-end" aria-label={stopLabel || t(stopIcon === 'send' ? 'voiceCtl.send' : 'voiceCtl.stop')}
            title={stopLabel || t(stopIcon === 'send' ? 'voiceCtl.send' : 'voiceCtl.stop')}
            className={cn(control, box[size], inverted, 'font-bold active:scale-[.97]', stopLabel ? (size === 'lg' ? 'ms-1 pe-5 ps-4' : 'ms-0.5 pe-3.5 ps-3') : '')}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <StopGlyph aria-hidden="true" className={cn(stopIcon === 'send' && 'rtl:-scale-x-100', stopIcon === 'stop' || !stopIcon ? 'fill-current' : '')} />}
            {stopLabel}
          </button>
        )}

        <Floating anchor={micRef} open={hintOpen && errored} onClose={closeHint} role="alert" width={288} className="flex flex-col gap-1 p-3">
          {micError ? (
            <>
              <p className="flex items-center gap-1.5 text-[0.8125rem] font-bold">
                <MicOff aria-hidden="true" className="h-4 w-4 text-[color:var(--vc-red)]" />{t(ERR[micError][0] as never)}
              </p>
              <p className="text-[0.75rem] leading-5 text-[color:var(--vc-muted)]">{t(ERR[micError][1] as never)}</p>
              <div className="mt-2 flex justify-end gap-1.5">
                <button type="button" onClick={closeHint} className="vc-focus rounded-lg px-2.5 py-1 text-[0.75rem] font-bold text-[color:var(--vc-muted)] hover:bg-[color:var(--vc-fill-hover)]">{t('voiceCtl.dismiss')}</button>
                {onRetryMicrophone && micError !== 'unsupported' && (
                  <button type="button" onClick={() => { setHintOpen(false); onRetryMicrophone() }}
                    className={cn('vc-focus rounded-lg px-2.5 py-1 text-[0.75rem] font-bold', inverted)}>{t('voiceCtl.retry')}</button>
                )}
              </div>
            </>
          ) : null}
        </Floating>
      </div>
    </SizeContext.Provider>
  )
}

/** خطأ `getUserMedia` ⇒ نوع تلميح المايك */
export function micErrorOf(e: unknown): VoiceMicError {
  const n = String((e as { name?: string })?.name || '')
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'not-allowed'
  if (n === 'NotFoundError' || n === 'NotReadableError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return 'not-found'
  if (n === 'TypeError' || (typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia)) return 'unsupported'
  return 'unknown'
}

export default VoiceControls
