'use client'
// 🧩 قطعٌ مشتركة لواجهة «الووكي توكي»: الأنواع كما يرسلها الخادم، والألوان، والصورة
// الرمزية، والموجة، والنافذة السفلية، ونداءات الشبكة. خفيفة — بلا framer-motion.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { getEmpFileCached, fetchEmpFile } from '@planet/lib/empData'
import { BodyPortal } from '@planet/components/ui/BodyPortal'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { fmtDate, fmtTime, intlTag } from '@planet/lib/intlLocale'
import { uiDir } from '@planet/lib/textDir'

// ── الأنواع (من الخادم) ────────────────────────────────────────────────────────
export interface ShootLinkV { id: string; client: string; type?: string; date?: string; time?: string; endTime?: string; location?: string; lat?: number; lng?: number; closedAt?: string }
export interface ChannelV {
  id: string; name: string; emoji: string; kind: string; dept?: string; retentionDays: number; external: boolean; unread: number
  color?: string; desc?: string; rules?: string; last?: string; locked?: 'pwd' | 'request'; shoot?: ShootLinkV; ai?: boolean
}
export interface ClipV {
  id: string; name: string; at: string; ms: number; prio: boolean; mine: boolean; heard: boolean
  /** مفتاح المتكلّم — للموظف وحده (`emp:<id>`) لعرض صورته */
  u?: string
  type: 'audio' | 'text' | 'image' | 'loc'
  text?: string; cap?: 'live' | 'ai'; peaks?: string; trim?: [number, number]; gain?: number; reply?: string
  loc?: { lat: number; lng: number; acc?: number }; img?: { w: number; h: number }
  rx?: { e: string; n: number; me: boolean }[]; star?: boolean
  acks?: number; acked?: boolean; ackBy?: { n: string; at: string }[]
  /** محلّي: بانتظار الشبكة (وقناته) */
  pending?: 'queued' | 'sending'
  _ch?: string
}
export interface MemberV { u: string; name: string; role: 'owner' | 'mod' | 'member' | 'listen'; muted?: string; banned?: string; on?: boolean }
export interface HomeV {
  me: { kind: string; name: string; manage: boolean; emergency: boolean; s: string; t?: string }
  channels: ChannelV[]; directs: ChannelV[]
  alerts: { id: string; at: string; name: string; ch: string; chName: string }[]
  pings: { id: string; at: string; from: string; ch?: string; chName?: string; kind: string }[]
  limits: { maxMs: number; maxBytes: number; maxImage: number; maxText: number }
  features: { dm: boolean; shoots: boolean }
}
export interface ChannelData {
  channel: ChannelV; clips: ClipV[]; more: number
  voice: { channel: string; peerId: string; name: string; max: number; listenOnly: boolean }
  prioPeers: Record<string, number>; mutedPeers: string[]
  role: 'owner' | 'mod' | 'member' | 'listen'; mod: boolean; canTalk: boolean; mutedUntil?: string
  pinned?: { text: string; at: string; by: string; clip?: string }
  requests?: { u: string; name: string; at: string }[]
  members?: MemberV[]; memberCount: number; online: string[]
  notify: 'all' | 'prio'
  canEmergency: boolean; ai: boolean; dl: boolean; reactions: string[]
  locked?: 'pwd' | 'request'
}

// ── الشبكة ────────────────────────────────────────────────────────────────────
export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  const d = await res.json().catch(() => ({}))
  if (!res.ok || d?.ok === false) throw Object.assign(new Error(String(d?.error || res.status)), { status: res.status })
  return d as T
}
export async function postJson<T = any>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const d = await res.json().catch(() => ({}))
  if (!res.ok || d?.ok === false) throw Object.assign(new Error(String(d?.error || res.status)), { status: res.status })
  return d as T
}
const ERR: Record<string, string> = {
  get rate_limited() { return tNow('vcPttUi.youSentTooMuch') },
  get too_short() { return tNow('vcPttUi.messageTooShortPress') },
  get too_large() { return tNow('vcPttUi.messageIsLargerThan') },
  get bad_type() { return tNow('vcPttUi.formatNotSupported') },
  get forbidden() { return tNow('vcPttUi.notAllowed') },
  get not_found() { return tNow('vcPttUi.notAvailableToYou') },
  get demo_blocked() { return tNow('vcPttUi.notAvailableInThe') },
  get storage_unavailable() { return tNow('vcPttUi.storageIsnTSet') },
  get muted() { return tNow('vcPttUi.youReMutedIn') },
  get bad_password() { return tNow('vcPttUi.wrongPassword') },
  get banned() { return tNow('vcPttUi.youCanTJoin') },
  get cooldown() { return tNow('vcPttUi.youJustCalledThem') },
  get ai_unavailable() { return tNow('vcPttUi.transcriptionIsnTEnabled') },
  get ai_failed() { return tNow('vcPttUi.transcriptionFailedTryLater') },
  get empty() { return tNow('vcPttUi.typeSomethingFirst') },
  get weak_password() { return tNow('vcPttUi.passwordTooShortAt') },
  get too_many() { return tNow('vcPttUi.channelLimitReached') },
}
export const errText = (e: unknown) => ERR[String((e as any)?.message ?? e)] || tNow('vcPttUi.failedTryAgain')

// ── تنسيق ────────────────────────────────────────────────────────────────────
export const fmtDur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
export const fmtClock = (iso: string) => fmtTime(new Date(iso), { hour: 'numeric', minute: '2-digit' })
export function dayLabel(iso: string): string {
  const d = new Date(iso), t = new Date()
  const y = new Date(t); y.setDate(t.getDate() - 1)
  if (d.toDateString() === t.toDateString()) return tNow('uiX.today')
  if (d.toDateString() === y.toDateString()) return tNow('vcPttUi.yesterday')
  return fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== t.getFullYear() ? { year: 'numeric' } : {}) })
}
export function ago(iso?: string): string {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (s < 60) return tNow('uiX.now')
  if (s < 3600) return tNow('vcPttUi.minAgo', { v1: Math.round(s / 60).toLocaleString(intlTag()) })
  if (s < 86400) return tNow('vcPttUi.hAgo', { v1: Math.round(s / 3600).toLocaleString(intlTag()) })
  return fmtDate(new Date(iso), { day: 'numeric', month: 'short' })
}
export const initialsOf = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || tNow('vcPttUi.text')).slice(0, 2)).toUpperCase()
}

// ── الألوان (أسماءٌ ثابتة ⇒ أصنافٌ ثابتة يراها Tailwind) ────────────────────────
export const COLOR: Record<string, { bg: string; soft: string; text: string; ring: string; dot: string }> = {
  violet: { bg: 'from-violet-500 to-violet-700', soft: 'bg-violet-100 dark:bg-violet-500/15', text: 'text-violet-700 dark:text-violet-300', ring: 'ring-violet-300 dark:ring-violet-500/40', dot: 'bg-violet-500' },
  indigo: { bg: 'from-indigo-500 to-indigo-700', soft: 'bg-indigo-100 dark:bg-indigo-500/15', text: 'text-indigo-700 dark:text-indigo-300', ring: 'ring-indigo-300 dark:ring-indigo-500/40', dot: 'bg-indigo-500' },
  sky: { bg: 'from-sky-500 to-sky-700', soft: 'bg-sky-100 dark:bg-sky-500/15', text: 'text-sky-700 dark:text-sky-300', ring: 'ring-sky-300 dark:ring-sky-500/40', dot: 'bg-sky-500' },
  teal: { bg: 'from-teal-500 to-teal-700', soft: 'bg-teal-100 dark:bg-teal-500/15', text: 'text-teal-700 dark:text-teal-300', ring: 'ring-teal-300 dark:ring-teal-500/40', dot: 'bg-teal-500' },
  emerald: { bg: 'from-emerald-500 to-emerald-700', soft: 'bg-emerald-100 dark:bg-emerald-500/15', text: 'text-emerald-700 dark:text-emerald-300', ring: 'ring-emerald-300 dark:ring-emerald-500/40', dot: 'bg-emerald-500' },
  amber: { bg: 'from-amber-500 to-orange-600', soft: 'bg-amber-100 dark:bg-amber-500/15', text: 'text-amber-800 dark:text-amber-300', ring: 'ring-amber-300 dark:ring-amber-500/40', dot: 'bg-amber-500' },
  orange: { bg: 'from-orange-500 to-orange-700', soft: 'bg-orange-100 dark:bg-orange-500/15', text: 'text-orange-700 dark:text-orange-300', ring: 'ring-orange-300 dark:ring-orange-500/40', dot: 'bg-orange-500' },
  rose: { bg: 'from-rose-500 to-rose-700', soft: 'bg-rose-100 dark:bg-rose-500/15', text: 'text-rose-700 dark:text-rose-300', ring: 'ring-rose-300 dark:ring-rose-500/40', dot: 'bg-rose-500' },
  fuchsia: { bg: 'from-fuchsia-500 to-fuchsia-700', soft: 'bg-fuchsia-100 dark:bg-fuchsia-500/15', text: 'text-fuchsia-700 dark:text-fuchsia-300', ring: 'ring-fuchsia-300 dark:ring-fuchsia-500/40', dot: 'bg-fuchsia-500' },
  slate: { bg: 'from-slate-500 to-slate-700', soft: 'bg-slate-100 dark:bg-slate-500/15', text: 'text-slate-700 dark:text-slate-300', ring: 'ring-slate-300 dark:ring-slate-500/40', dot: 'bg-slate-500' },
}
export const colorOf = (c?: { color?: string; external?: boolean; kind?: string }) =>
  COLOR[c?.color || (c?.external ? 'sky' : c?.kind === 'direct' ? 'teal' : 'violet')] || COLOR.violet
const AV = ['bg-violet-500', 'bg-indigo-500', 'bg-sky-600', 'bg-teal-600', 'bg-emerald-600', 'bg-amber-600', 'bg-orange-600', 'bg-rose-600', 'bg-fuchsia-600', 'bg-cyan-600']
export const avatarTone = (name: string) => { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AV[h % AV.length] }

export const STATUS: Record<string, { label: string; dot: string }> = {
  available: { get label() { return tNow('vcPttUi.available') }, dot: 'bg-emerald-500' },
  busy: { get label() { return tNow('vcPttUi.busy') }, dot: 'bg-amber-500' },
  dnd: { get label() { return tNow('vcPttUi.doNotDisturb') }, dot: 'bg-rose-500' },
  listen: { get label() { return tNow('vcPttUi.listenOnly') }, dot: 'bg-sky-500' },
  offline: { get label() { return tNow('vcPttUi.offline') }, dot: 'bg-slate-400' },
}

/**
 * 👤 صورة الموظف أولاً، والحرفان احتياطٌ فقط (بطلب المالك: «صور الموظفين تكون هي
 * اللي ظاهرة» في كل النظام). `u` مفتاح الفاعل (`emp:<id>`) — الخارجي والضيف بلا صورة.
 */
export function Avatar({ name, u, size = 'md', status, ring }: { name: string; u?: string; size?: 'sm' | 'md' | 'lg'; status?: string; ring?: boolean }) {
  const sz = size === 'sm' ? 'h-8 w-8 text-[0.625rem]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-[0.75rem]'
  const empId = u && u.startsWith('emp:') ? u.slice(4) : undefined
  const [photo, setPhoto] = useState<string | null>(empId ? getEmpFileCached(empId, 'photo') : null)
  useEffect(() => {
    let live = true
    setPhoto(empId ? getEmpFileCached(empId, 'photo') : null)
    if (empId) fetchEmpFile(empId, 'photo').then(v => { if (live) setPhoto(v) }).catch(() => {})
    return () => { live = false }
  }, [empId])
  return (
    <span className={cn('relative grid shrink-0 place-items-center rounded-full font-black text-white', sz, avatarTone(name), ring && 'ring-2 ring-rose-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900')} aria-hidden>
      {photo
        ? <img src={photo} alt="" onError={() => setPhoto(null)} className="h-full w-full rounded-full object-cover" />
        : initialsOf(name)}
      {status && <span className={cn('absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900', STATUS[status]?.dot || 'bg-slate-400')} />}
    </span>
  )
}

/**
 * 〰️ موجة المقطع — SVG واحد (لا مئات العناصر)، والتقدّم بقصّ طبقةٍ فوقها. الزمن يجري
 * من اليمين لليسار (RTL): أوّل الرسالة على اليمين، والسحب والأسهم بالاتجاه نفسه.
 * بلا قمم محفوظة (مقاطع قديمة) ⇒ موجةٌ هادئة مشتقّة من المعرّف — شكلٌ لا بيانات.
 */
export function Waveform({ peaks, id, progress = 0, tone = 'violet', onSeek, label, className }: {
  peaks?: string; id: string; progress?: number; tone?: 'violet' | 'rose' | 'white'; onSeek?: (f: number) => void; label?: string; className?: string
}) {
  const { t } = useT()
  const clip = useId().replace(/:/g, '')
  const bars = peaksBars(peaks, id)
  const n = bars.length
  const W = n * 3
  const fg = tone === 'rose' ? 'fill-rose-600 dark:fill-rose-400' : tone === 'white' ? 'fill-white' : 'fill-violet-600 dark:fill-violet-300'
  const bgc = tone === 'white' ? 'fill-white/40' : 'fill-slate-300 dark:fill-slate-600'
  const rects = (cls: string) => bars.map((v, i) => { const h = Math.max(2, v * 22); return <rect key={i} x={(n - 1 - i) * 3} y={12 - h / 2} width={2} height={h} rx={1} className={cls} /> })
  const svg = (
    <svg viewBox={`0 0 ${W} 24`} preserveAspectRatio="none" className={cn('h-7 w-full en:-scale-x-100', className)} aria-hidden>
      <defs><clipPath id={clip}><rect x={W - W * progress} y={0} width={W * progress} height={24} /></clipPath></defs>
      <g>{rects(bgc)}</g>
      <g clipPath={`url(#${clip})`}>{rects(fg)}</g>
    </svg>
  )
  if (!onSeek) return svg
  return (
    <div role="slider" tabIndex={0} aria-label={label || t('vcPttUi.playbackPosition')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}
      className="min-w-0 flex-1 cursor-pointer touch-none rounded outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      onPointerDown={e => {
        const el = e.currentTarget
        const at = (x: number) => { const r = el.getBoundingClientRect(); onSeek(Math.max(0, Math.min(1, (uiDir() === 'rtl' ? r.right - x : x - r.left) / r.width))) }
        at(e.clientX)
        el.setPointerCapture?.(e.pointerId)
        const move = (ev: PointerEvent) => at(ev.clientX)
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
      }}
      onKeyDown={e => {
        const fwd = uiDir() === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
        if (e.key === fwd) { e.preventDefault(); onSeek(Math.min(1, progress + 0.05)) }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onSeek(Math.max(0, progress - 0.05)) }
      }}>
      {svg}
    </div>
  )
}
function peaksBars(peaks: string | undefined, id: string): number[] {
  if (peaks && /^[0-9a-f]+$/.test(peaks) && peaks.length % 2 === 0) {
    const out: number[] = []
    for (let i = 0; i < peaks.length; i += 2) out.push(parseInt(peaks.slice(i, i + 2), 16) / 255)
    // تمديد/ضغط إلى ٤٨ عموداً
    const n = 48
    return Array.from({ length: n }, (_, i) => Math.max(0.08, out[Math.floor((i / n) * out.length)] || 0))
  }
  let h = 7
  for (const ch of id) h = (h * 33 + ch.charCodeAt(0)) >>> 0
  return Array.from({ length: 48 }, (_, i) => { h = (h * 1103515245 + 12345) >>> 0; return 0.18 + ((h >>> 16) % 100) / 100 * 0.35 * Math.sin((i / 48) * Math.PI) })
}

/** 🪟 نافذةٌ سفلية (جوال) / جانبية (حاسوب) — Esc يغلق، والتركيز داخلها */
export function Sheet({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const { t: tr, dir: uiDir } = useT()
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('button,input,select,textarea,[tabindex="0"]')?.focus(), 30)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', key)
    return () => { clearTimeout(t); window.removeEventListener('keydown', key); prev?.focus?.() }
  }, [open, onClose])
  if (!open) return null
  return (
    <BodyPortal>
      <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" dir={uiDir}>
        <button type="button" aria-label={tr('common.close')} onClick={onClose} className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] motion-safe:animate-[pttFade_.15s_ease-out]" />
        <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
          className={cn('relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:rounded-3xl',
            wide ? 'sm:max-w-2xl' : 'sm:max-w-md', 'motion-safe:animate-[pttUp_.2s_ease-out]')}>
          <span className="mx-auto mt-2 block h-1 w-10 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" aria-hidden />
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            <h2 className="min-w-0 flex-1 truncate text-base font-black text-slate-900 dark:text-white">{title}</h2>
            <button type="button" onClick={onClose} aria-label={tr('common.close')} className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">{children}</div>
        </div>
      </div>
    </BodyPortal>
  )
}

/** مفتاح تبديل صغير متاح للوحة المفاتيح وقارئ الشاشة */
export function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-start transition hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800/60">
      <span className="min-w-0 flex-1">
        <span className="block text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{label}</span>
        {hint && <span className="mt-0.5 block text-[0.75rem] font-bold leading-relaxed text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
      <span className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-violet-600' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'start-0.5' : 'start-[1.375rem]')} />
      </span>
    </button>
  )
}
