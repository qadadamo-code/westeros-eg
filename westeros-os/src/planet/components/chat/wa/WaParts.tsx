'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 🧩 قطع واتساب الصغيرة — تستعملها صفحة الدردشات والمرسى معاً فيبقى الشكل واحداً
// أينما كتبت: علامات التسليم، صورة المحادثة، مشغّل الرسالة الصوتية بموجاته،
// معاينة الرابط، «قراءة المزيد»، لوحة الإيموجي، والقائمة المنسدلة، وسطر القائمة.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pause, Play, Pin, BellOff, Globe, Star, Headphones, PhoneMissed } from 'lucide-react'
import { isRowUnread } from '@planet/lib/chatUnread'
import { cn } from '@planet/utils/cn'
import { EmpAvatar } from '@planet/components/EmpAvatar'
import { ClientLogo } from '@planet/components/ClientLogo'
import { MentionText, type MentionPerson } from '@planet/components/MentionInput'
import {
  READ_MORE_CHARS, firstLink, hostOf, youtubeIdOf, pseudoWave, listTimeLabel,
  type Receipt, type WaConv,
} from '@planet/lib/waChat'
import { useT, tNow } from '@planet/i18n/client'
import { showNameNow, pageLocale } from '@planet/lib/nameDisplay'
import { deptLabel } from '@planet/lib/deptGroups'

// ── ✓ / ✓✓ ─────────────────────────────────────────────────────────────────
export function Ticks({ status, className }: { status: Receipt; className?: string }) {
  const { t: tr } = useT()
  if (status === 'pending') {
    return (
      <svg viewBox="0 0 16 16" className={cn('h-3 w-3 text-current opacity-70', className)} fill="none" stroke="currentColor" strokeWidth="1.6" aria-label={tr('waParts.sending')}>
        <circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.2 1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (status === 'failed') {
    return <span className={cn('text-[0.6875rem] font-black text-red-500', className)} aria-label={tr('waParts.notSent')}>!</span>
  }
  const double = status !== 'sent'
  return (
    <svg viewBox="0 0 16 11" className={cn('h-[11px] w-4 shrink-0', status === 'read' ? 'text-[#53bdeb]' : 'wa-tick-grey', className)}
      fill="currentColor" aria-label={status === 'read' ? tr('waParts.read') : double ? tr('waParts.delivered') : tr('waParts.sent')}>
      <path d="M11.07.65a.5.5 0 0 0-.7.06L5.6 6.3 3.7 4.36a.5.5 0 1 0-.7.7l2.3 2.35a.5.5 0 0 0 .74-.03l5.09-6.02a.5.5 0 0 0-.06-.71z" />
      {double && <path d="M15.07.65a.5.5 0 0 0-.7.06L9.6 6.3l-.6-.6a.5.5 0 1 0-.7.7l1 1a.5.5 0 0 0 .74-.02l5.09-6.02a.5.5 0 0 0-.06-.71z" />}
    </svg>
  )
}

/** 🔤 عنوان المحادثة **للعرض**: محادثةُ شخصٍ أو عميل تتبع لغة المشاهد (`lib/nameDisplay`)؛ المجموعات كما كُتبت.
 *  `conv.title` نفسه يبقى للبحث والمكالمات والإرسال. */
export const convTitleShown = (conv: Pick<WaConv, 'type' | 'title'> & { key?: string }): string => {
  if (conv.type === 'dm' || conv.type === 'client') return showNameNow(conv.title)
  // 🌐 قنوات النظام (`useWaChat`): «كل الفريق» و«فريق <القسم>» — العنوان العربي يبقى للإشعارات
  // والبحث، وفي الإنجليزية يُبنى من مفتاح القناة واسم القسم بلغته
  if (pageLocale() === 'en') {
    if (conv.type === 'all') return 'Whole team'
    if (conv.type === 'dept' && conv.key?.startsWith('grp_dept_')) return `${deptLabel(conv.key.slice('grp_dept_'.length))} team`
  }
  return conv.title
}

// ── 🖼️ صورة المحادثة ─────────────────────────────────────────────────────────
const GROUP_BG: Record<WaConv['type'], string> = {
  all: 'bg-emerald-100', dept: 'bg-sky-100', custom: 'bg-amber-100', client: 'bg-slate-100', dm: 'bg-slate-100',
}
export function ConvAvatar({ conv, size = 49, className }: { conv: WaConv; size?: number; className?: string }) {
  if (conv.type === 'dm' && conv.dmWith) {
    return <EmpAvatar id={conv.dmWith} name={conv.title} size={size} link={false} hoverActions={false} className={cn('shrink-0', className)} />
  }
  if (conv.type === 'client') return <ClientLogo name={conv.title} size={size} className={className} />
  return (
    <span style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
      className={cn('grid shrink-0 place-items-center rounded-full', GROUP_BG[conv.type], className)}>
      {conv.icon || '👥'}
    </span>
  )
}

// ── 🎤 مشغّل الرسالة الصوتية بموجاته ─────────────────────────────────────────
/**
 * موجاتٌ حقيقية حين يسمح الخادم بقراءة الملف (فكّ الصوت بـWebAudio)، وإلا
 * موجاتٌ ثابتة مشتقّة من الرابط — فلا تتبدّل بين فتحةٍ وأخرى.
 */
const waveCache = new Map<string, number[]>()
function useWaveform(url: string, bars: number): number[] {
  const [wave, setWave] = useState<number[]>(() => waveCache.get(url) || pseudoWave(url, bars))
  useEffect(() => {
    if (waveCache.has(url)) { setWave(waveCache.get(url)!); return }
    let cancelled = false
    ;(async () => {
      try {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext
        if (!Ctx) return
        const buf = await (await fetch(url)).arrayBuffer()
        const ctx = new Ctx()
        const audio: AudioBuffer = await ctx.decodeAudioData(buf)
        void ctx.close?.()
        const data = audio.getChannelData(0)
        const step = Math.max(1, Math.floor(data.length / bars))
        const out: number[] = []
        for (let i = 0; i < bars; i++) {
          let peak = 0
          for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 16) peak = Math.max(peak, Math.abs(data[j]))
          out.push(peak)
        }
        const max = Math.max(...out, 0.01)
        const norm = out.map(v => 0.18 + (v / max) * 0.82)
        waveCache.set(url, norm)
        if (!cancelled) setWave(norm)
      } catch { /* CORS أو صيغة غير مدعومة ⇒ الموجات الثابتة */ }
    })()
    return () => { cancelled = true }
  }, [url, bars])
  return wave
}

const fmt = (s: number) => {
  if (!isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

export function VoiceNote({ url, fromId, fromName, mine, compact, durationSec }: {
  url: string; fromId: string; fromName: string; mine: boolean; compact?: boolean; durationSec?: number
}) {
  const { t: tr } = useT()
  const bars = compact ? 26 : 36
  const wave = useWaveform(url, bars)
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(durationSec && durationSec > 0 ? durationSec : 0)
  const [rate, setRate] = useState(1)
  const progress = dur ? t / dur : 0
  const toggle = () => {
    const a = ref.current
    if (!a) return
    if (a.paused) {
      // تشغيل رسالةٍ يوقف غيرها — كواتساب
      document.querySelectorAll('audio[data-wa-voice]').forEach(el => { if (el !== a) (el as HTMLAudioElement).pause() })
      void a.play()
    } else a.pause()
  }
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = ref.current
    if (!a || !dur) return
    const r = e.currentTarget.getBoundingClientRect()
    // الموجات تُقرأ من اليسار لليمين كالوقت نفسه (dir=ltr)
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur
  }
  return (
    <div className={cn('flex items-center gap-2 py-1', compact ? 'w-[210px]' : 'w-[260px] max-w-full')} dir="ltr">
      <audio ref={ref} src={url} preload="metadata" data-wa-voice
        onLoadedMetadata={e => {
          const a = e.currentTarget
          const d = a.duration
          if (isFinite(d) && d > 0) { setDur(d); return }
          // 🎙️ **ملفّ webm من كروم بلا مدّة** (`Infinity`) — فكان المشغّل يعرض
          // جزءاً ويتوقّف: «الفويس ما وصلش كامل». القفز لآخر الملف يجبر المتصفّح
          // على حساب المدّة الحقيقية، ثم نعود للبداية
          a.dataset.fixing = '1'
          a.currentTime = 1e101
        }}
        onDurationChange={e => { const d = e.currentTarget.duration; if (isFinite(d) && d > 0) setDur(d) }}
        onTimeUpdate={e => {
          const a = e.currentTarget
          if (a.dataset.fixing) {
            delete a.dataset.fixing
            if (isFinite(a.duration) && a.duration > 0) setDur(a.duration)
            a.currentTime = 0
            return
          }
          setT(a.currentTime)
        }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setT(0) }} />
      {!compact && (
        <span className="relative shrink-0">
          <EmpAvatar id={fromId} name={fromName} size={40} link={false} hoverActions={false} />
          <Headphones className={cn('absolute -bottom-0.5 -start-0.5 h-4 w-4 rounded-full p-0.5', mine ? 'bg-[#d9fdd3] text-[#00a884]' : 'bg-white text-[#00a884]')} />
        </span>
      )}
      <button type="button" onClick={toggle} aria-label={playing ? tr('waParts.pause') : tr('waParts.play')}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:opacity-80">
        {playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex h-7 cursor-pointer items-center gap-[2px]" onClick={seek} data-no-reply>
          {wave.map((v, i) => (
            <span key={i} style={{ height: `${Math.round(v * 100)}%` }}
              className={cn('w-[3px] flex-1 rounded-full transition-colors',
                i / wave.length < progress ? (mine ? 'bg-[#00a884]' : 'bg-[#00a884]') : 'wa-wave-idle')} />
          ))}
        </div>
        <div className="flex items-center justify-between text-[0.6875rem] wa-muted tabular-nums">
          <span>{fmt(playing || t ? t : dur)}</span>
          <button type="button" onClick={() => {
            const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1
            setRate(next)
            if (ref.current) ref.current.playbackRate = next
          }} className="rounded-full bg-black/10 px-1.5 text-[0.625rem] font-black">{rate}×</button>
        </div>
      </div>
    </div>
  )
}

// ── 🔗 معاينة الرابط ─────────────────────────────────────────────────────────
/**
 * معاينةٌ بلا جلبٍ من الخادم: يوتيوب بصورته المصغّرة المعروفة، وغيره باسم
 * النطاق. جلبُ صفحاتٍ خارجية من خادمنا لقراءة وسومها يفتح باب طلباتٍ لأي
 * عنوان داخلي (SSRF) — فلا نفعله.
 */
export function LinkPreview({ text }: { text: string }) {
  const url = firstLink(text)
  if (!url) return null
  const yt = youtubeIdOf(url)
  const host = hostOf(url)
  if (!host) return null
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="mb-1 block overflow-hidden rounded-md bg-black/5 hover:bg-black/10 transition-colors" dir="ltr">
      {yt && <img src={`https://img.youtube.com/vi/${yt}/mqdefault.jpg`} alt="" className="aspect-video w-full object-cover" loading="lazy" />}
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <Globe className="h-4 w-4 shrink-0 wa-muted" />
        <div className="min-w-0">
          <p className="truncate text-[0.78125rem] font-bold">{yt ? 'YouTube' : host}</p>
          <p className="truncate text-[0.6875rem] wa-muted">{url.replace(/^https?:\/\//, '')}</p>
        </div>
      </div>
    </a>
  )
}

// ── 📖 «قراءة المزيد» ───────────────────────────────────────────────────────
export function ReadMoreText({ text, people, className, highlight }: {
  text: string; people?: MentionPerson[]; className?: string; highlight?: string
}) {
  const { t: tr } = useT()
  const [open, setOpen] = useState(false)
  const long = text.length > READ_MORE_CHARS
  const shown = long && !open ? `${text.slice(0, READ_MORE_CHARS).replace(/\s+\S*$/, '')}…` : text
  if (highlight && highlight.trim()) {
    const q = highlight.trim()
    const parts = shown.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
    return (
      <span className={cn('block whitespace-pre-wrap break-words', className)}>
        {parts.map((p, i) => p.toLowerCase() === q.toLowerCase()
          ? <mark key={i} className="rounded bg-yellow-200 px-0.5 text-inherit">{p}</mark> : <span key={i}>{p}</span>)}
      </span>
    )
  }
  return (
    <>
      <MentionText text={shown} className={className} people={people} />
      {long && (
        <button type="button" onClick={() => setOpen(v => !v)} className="text-[0.8125rem] font-bold text-[#027eb5] hover:underline">
          {open ? tr('waParts.showLess') : tr('waParts.readMore')}
        </button>
      )}
    </>
  )
}

// ── 😀 لوحة الإيموجي ─────────────────────────────────────────────────────────
export const EMOJI_GROUPS: { label: string; icon: string; items: string[] }[] = [
  { get label() { return tNow('waParts.faces') }, icon: '😀', items: ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','🙂','😉','😍','😘','😎','🤩','🥳','😇','🤔','🫡','😌','🥲','😴','🤯','😱','😢','😭','😡','😤','🙄','😬','🤗','🤫'] },
  { get label() { return tNow('waParts.gestures') }, icon: '👍', items: ['👍','👎','👌','🙏','👏','🙌','🤝','💪','✍️','👀','🫶','✌️','🤞','👋','🖐️','🤲'] },
  { get label() { return tNow('waParts.symbols') }, icon: '✅', items: ['✅','☑️','❌','⚠️','❓','❗','💯','⭐','🌟','✨','🔥','⚡','🎯','🏆','🥇','🎉'] },
  { get label() { return tNow('waParts.work') }, icon: '📌', items: ['📌','📎','📝','📣','📞','🎥','📸','⏰','📅','📊','📈','📁','🗂️','💼','🔒','🔑','💰','🧾','🖥️','⌨️'] },
  { get label() { return tNow('waParts.hearts') }, icon: '❤️', items: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','💖','💔','💕','💝'] },
  { get label() { return tNow('waParts.other') }, icon: '🚀', items: ['🚀','🎨','🎬','☕','🍕','🌱','🌍','🎵','⚽','🏖️','🚗','🎁'] },
]

export function EmojiPanel({ onPick, onClose, className }: {
  onPick: (e: string) => void; onClose: () => void; className?: string
}) {
  const { t: tr } = useT()
  const [tab, setTab] = useState(0)
  const [q, setQ] = useState('')
  const items = q ? EMOJI_GROUPS.filter(g => g.label.includes(q.trim())).flatMap(g => g.items) : EMOJI_GROUPS[tab].items
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className={cn('absolute z-40 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl', className)}>
        <div className="flex gap-0.5 border-b border-slate-100 px-2 pt-2">
          {EMOJI_GROUPS.map((g, i) => (
            <button key={g.label} type="button" onClick={() => { setTab(i); setQ('') }} title={g.label}
              className={cn('flex-1 border-b-2 pb-1.5 text-lg transition-colors', tab === i && !q ? 'border-[#00a884]' : 'border-transparent opacity-60 hover:opacity-100')}>
              {g.icon}
            </button>
          ))}
        </div>
        <div className="p-2">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waParts.searchFacesHeartsSymbols')}
            className="w-full rounded-lg bg-slate-100 px-3 py-1.5 text-xs outline-none" />
        </div>
        <div className="grid max-h-52 grid-cols-8 gap-1 overflow-y-auto px-2 pb-2">
          {items.map(e => (
            <button key={e} type="button" onClick={() => onPick(e)}
              className="grid h-8 w-8 place-items-center rounded-lg text-xl transition-transform hover:bg-slate-100 active:scale-90">{e}</button>
          ))}
          {!items.length && <p className="col-span-8 py-4 text-center text-xs text-slate-400">{tr('waParts.noResults')}</p>}
        </div>
      </div>
    </>
  )
}

// ── ⋮ قائمة منسدلة ──────────────────────────────────────────────────────────
export interface MenuItem { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; hidden?: boolean }
export function DropMenu({ items, onClose, className }: { items: MenuItem[]; onClose: () => void; className?: string }) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={e => { e.stopPropagation(); onClose() }} />
      <div className={cn('absolute z-50 min-w-[210px] overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-2xl animate-pop', className)}
        onClick={e => e.stopPropagation()}>
        {items.filter(i => !i.hidden).map(i => (
          <button key={i.label} type="button" onClick={() => { onClose(); i.onClick() }}
            className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-start text-[0.875rem] transition-colors hover:bg-slate-100',
              i.danger ? 'text-red-600' : 'text-slate-700')}>
            {i.icon && <span className="grid h-5 w-5 place-items-center opacity-70">{i.icon}</span>}
            {i.label}
          </button>
        ))}
      </div>
    </>
  )
}

// ── 🗂️ سطر المحادثة في القائمة ───────────────────────────────────────────────
export interface ChatRowData {
  conv: WaConv
  subtitle: string
  lastAt: string
  lastFromMe: boolean
  lastReceipt?: Receipt
  unread: number
  manualUnread: boolean
  /** مكالماتٌ فائتة غير مقروءة — جزءٌ من `unread` (لا تُضاف فوقه) */
  missedCalls?: number
  pinned: boolean
  muted: boolean
  fav: boolean
  typing: string[]
}

export function ChatListRow({ row, active, onClick, onMenu, compact }: {
  row: ChatRowData; active?: boolean; onClick: () => void
  onMenu?: (e: React.MouseEvent | React.TouchEvent) => void; compact?: boolean
}) {
  const { t: tr } = useT()
  const hasUnread = isRowUnread(row)
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typing = row.typing.length > 0
  return (
    <div role="button" tabIndex={0} onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter') onClick() }}
      onContextMenu={e => { if (onMenu) { e.preventDefault(); onMenu(e) } }}
      onTouchStart={e => { if (!onMenu) return; const ev = e; longPress.current = setTimeout(() => onMenu(ev), 550) }}
      onTouchEnd={() => { if (longPress.current) clearTimeout(longPress.current) }}
      onTouchMove={() => { if (longPress.current) clearTimeout(longPress.current) }}
      className={cn('group relative flex w-full cursor-pointer items-center gap-3 text-start transition-colors wa-row',
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5', active && 'wa-row-active')}>
      <ConvAvatar conv={row.conv} size={compact ? 40 : 49} />
      <div className="min-w-0 flex-1 border-b wa-divider pb-2.5 -mb-2.5 group-last:border-transparent">
        <div className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate wa-text', compact ? 'text-[0.875rem]' : 'text-[1rem]', hasUnread && 'font-bold')}>
            {convTitleShown(row.conv)}
          </span>
          <span className={cn('shrink-0 text-[0.75rem]', hasUnread && !row.muted ? 'font-bold text-[#00a884]' : 'wa-muted')}>
            {listTimeLabel(row.lastAt)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className={cn('flex min-w-0 flex-1 items-center gap-1 truncate text-[0.84375rem]', typing ? 'font-bold text-[#00a884]' : 'wa-muted')}>
            {typing
              ? (row.conv.type === 'dm' ? tr('waParts.typing') : tr('waParts.isTyping', { v1: row.typing[0] }))
              : <>
                  {(row.missedCalls || 0) > 0
                    ? <>
                        <PhoneMissed className="h-4 w-4 shrink-0 text-red-500" />
                        <span className="truncate text-red-500">{row.missedCalls === 1 ? tr('waParts.missedCall') : tr('waParts.missedCalls', { missedCalls: row.missedCalls ?? 0 })}</span>
                      </>
                    : <>
                        {row.lastFromMe && row.lastReceipt && <Ticks status={row.lastReceipt} />}
                        <span className="truncate">{row.subtitle}</span>
                      </>}
                </>}
          </span>
          {row.muted && <BellOff className="h-4 w-4 shrink-0 wa-muted" />}
          {row.fav && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />}
          {row.pinned && <Pin className="h-4 w-4 shrink-0 rotate-45 wa-muted" />}
          {hasUnread && (
            <span className={cn('grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[0.71875rem] font-bold text-white',
              row.muted ? 'bg-slate-400' : 'bg-[#25d366]')}>
              {row.unread > 0 ? (row.unread > 99 ? '99+' : row.unread) : ''}
            </span>
          )}
          {onMenu && (
            <button type="button" aria-label={tr('waParts.chatOptions')}
              onClick={e => { e.stopPropagation(); onMenu(e) }}
              className="hidden shrink-0 rounded wa-muted md:group-hover:block">
              <svg viewBox="0 0 19 20" className="h-5 w-5" fill="currentColor"><path d="M3.8 6.7l5.7 5.7 5.7-5.7 1.6 1.6-7.3 7.2-7.3-7.2 1.6-1.6z" /></svg>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** يبني سطر المعاينة: «أنت: …» / «فلان: …» في الجروب، والنصّ وحده في الفردية */
export function useRowSubtitle() {
  return useMemo(() => (conv: WaConv, preview: string, fromId: string, fromName: string, me: string) => {
    if (!preview) return ''
    if (conv.type === 'dm' || fromId === me) return preview
    const first = (fromName || '').split(' ')[0]
    return first ? `${first}: ${preview}` : preview
  }, [])
}
