'use client'
import '@planet/i18n/parts/tail.ar.misc'
// 📼 سجلّ القناة — فواصل الأيام، رسائل صوتية بموجتها (سحبٌ للتنقّل)، ونصوص وصور
// ومواقع، وردودٌ مقتبسة، وتفاعلات، ومفضّلة، وإقرار الطارئ — مع بحثٍ وتصفية وقفزٍ
// لأوّل غير مسموع. لا framer-motion هنا: عشرات الرسائل يجب أن تبقى خفيفة.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Play, Pause, Loader2, Siren, Star, Reply, SmilePlus, MoreHorizontal, MapPin, Download, Pin, VolumeX, Trash2,
  CheckCheck, Eye, EyeOff, FileText, Search, ChevronDown, Check, Clock, CloudOff, Share2, Copy,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@planet/utils/cn'
import { Avatar, Waveform, Sheet, dayLabel, fmtClock, fmtDur, getJson, type ClipV, type ChannelData } from './ui'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { intlTag } from '@planet/lib/intlLocale'

export interface TimelineActions {
  onPlay: (c: ClipV) => void
  onSeek: (c: ClipV, f: number) => void
  onReply: (c: ClipV) => void
  onReact: (c: ClipV, e: string) => void
  onStar: (c: ClipV) => void
  onUnheard: (c: ClipV) => void
  onAck: (c: ClipV) => void
  onTranscribe?: (c: ClipV) => void
  onDelete?: (c: ClipV) => void
  onPin?: (c: ClipV) => void
  onMuteUser?: (c: ClipV) => void
}
type Filter = 'all' | 'unheard' | 'star' | 'prio' | 'audio' | 'text' | 'image'
const FILTERS: { v: Filter; label: string }[] = [
  { v: 'all', get label() { return tNow('common.all') } }, { v: 'unheard', get label() { return tNow('vcPttTimeline.unheard') } }, { v: 'star', get label() { return tNow('vcPttTimeline.starred') } }, { v: 'prio', get label() { return tNow('vcPttTimeline.emergency') } },
  { v: 'audio', get label() { return tNow('vcPttTimeline.voice') } }, { v: 'text', get label() { return tNow('vcPttTimeline.text') } }, { v: 'image', get label() { return tNow('vcPttTimeline.images') } },
]

// 🔗 روابط الصور الموقّعة (٦٠ث) — كاشٌ قصير لكل معرّف
const imgCache = new Map<string, { url: string; at: number }>()
async function signedUrl(api: string, ch: string, id: string): Promise<string> {
  const hit = imgCache.get(id)
  if (hit && Date.now() - hit.at < 45_000) return hit.url
  const d = await getJson<{ url: string }>(`${api}?ch=${encodeURIComponent(ch)}&clip=${id}`)
  imgCache.set(id, { url: d.url, at: Date.now() })
  return d.url
}
export async function downloadClip(api: string, ch: string, c: ClipV, share = false) {
  try {
    const url = await signedUrl(api, ch, c.id)
    const r = await fetch(url)
    if (!r.ok) throw new Error('fetch')
    const blob = await r.blob()
    const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : blob.type.includes('jpeg') ? 'jpg' : blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'webm'
    const name = tNow('vcPttTimeline.onAir', { name: c.name, v2: c.at.slice(0, 16).replace(/[:T]/g, '-'), ext })
    const file = new File([blob], name, { type: blob.type })
    if (share && (navigator as any).canShare?.({ files: [file] })) { await (navigator as any).share({ files: [file], title: tNow('vcPttTimeline.onAir2') }); return }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  } catch (e: any) {
    if (e?.name === 'AbortError') return
    toast.error(tNow('vcPttTimeline.downloadFailed'))
  }
}

export default memo(PttTimeline)
function PttTimeline({ api, data, clips, playing, actions, selectMode, selected, onToggleSel, reactions, focusId, findOpen }: {
  api: string
  data: ChannelData
  clips: ClipV[]
  playing: { id: string | null; on: boolean; loading: boolean; progress: number; speed: number }
  actions: TimelineActions
  selectMode?: boolean
  selected?: Set<string>
  onToggleSel?: (id: string) => void
  reactions: string[]
  focusId?: string | null
  /** الجوال: صفّ التصفية مطويٌّ خلف زرّ البحث في شريط الأدوات */
  findOpen?: boolean
}) {
  const { t } = useT()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [who, setWho] = useState('')
  const [day, setDay] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [menu, setMenu] = useState<ClipV | null>(null)
  const [viewImg, setViewImg] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const atBottom = useRef(true)
  const byId = useMemo(() => new Map(clips.map(c => [c.id, c])), [clips])
  const speakers = useMemo(() => [...new Set(clips.filter(c => !c.mine).map(c => c.name))].sort((a, b) => a.localeCompare(b, 'ar')), [clips])

  const shown = useMemo(() => {
    const s = q.trim()
    return clips.filter(c => {
      if (filter === 'unheard' && (c.heard || c.mine)) return false
      if (filter === 'star' && !c.star) return false
      if (filter === 'prio' && !c.prio) return false
      if ((filter === 'audio' || filter === 'text' || filter === 'image') && c.type !== filter) return false
      if (who && c.name !== who) return false
      if (day && !c.at.startsWith(day) && new Date(c.at).toLocaleDateString('en-CA') !== day) return false
      if (s && !(c.name.includes(s) || (c.text || '').includes(s))) return false
      return true
    })
  }, [clips, q, filter, who, day])
  const filtering = filter !== 'all' || !!q.trim() || !!who || !!day

  // ⬇️ يلحق آخر رسالة إن كنتَ في الأسفل — لا يسحبك وأنت تقرأ القديم
  const last = clips[clips.length - 1]?.id
  useEffect(() => {
    const el = listRef.current
    if (el && atBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [last, data.channel.id])
  useEffect(() => { atBottom.current = true }, [data.channel.id])

  const firstUnheard = clips.find(c => !c.heard && !c.mine)
  const jump = useCallback((id: string) => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-clip="${id}"]`)
    if (!el) { toast(tNow('vcPttTimeline.theMessageIsBeyond')); return }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('motion-safe:animate-[pttFlash_1.2s_ease-out]')
    setTimeout(() => el.classList.remove('motion-safe:animate-[pttFlash_1.2s_ease-out]'), 1300)
  }, [])
  useEffect(() => { if (focusId) setTimeout(() => jump(focusId), 250) }, [focusId]) // eslint-disable-line react-hooks/exhaustive-deps

  let prevDay = ''
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* 🔎 البحث والتصفية */}
      <div className={cn('flex items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-3 py-1.5 [scrollbar-width:none] dark:border-slate-800 sm:px-4', !findOpen && !filtering && 'max-sm:hidden')}>
        <button type="button" onClick={() => setSearchOpen(o => !o)} aria-expanded={searchOpen} aria-label={t('vcPttTimeline.searchAndFilter')}
          className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg transition', searchOpen || filtering ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800')}>
          <Search className="h-4 w-4" />
        </button>
        {FILTERS.map(f => (
          <button key={f.v} type="button" onClick={() => setFilter(f.v)} aria-pressed={filter === f.v}
            className={cn('shrink-0 rounded-full px-2.5 py-1 text-[0.75rem] font-black transition',
              filter === f.v ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700')}>
            {f.label}
          </button>
        ))}
      </div>
      {searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40 sm:px-4">
          <label className="flex min-w-[10rem] flex-1 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900">
            <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('vcPttTimeline.searchNamesTextAnd')} aria-label={t('common.search')}
              className="h-9 min-w-0 flex-1 bg-transparent text-[0.8125rem] font-bold text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100" />
          </label>
          <select value={who} onChange={e => setWho(e.target.value)} aria-label={t('vcPttTimeline.speaker')}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2 text-[0.8125rem] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <option value="">{t('vcPttTimeline.allSpeakers')}</option>
            {speakers.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <input type="date" value={day} onChange={e => setDay(e.target.value)} aria-label={t('uiX.today')}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2 text-[0.8125rem] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" />
          {filtering && <button type="button" onClick={() => { setQ(''); setWho(''); setDay(''); setFilter('all') }} className="rounded-xl px-2 py-1.5 text-[0.75rem] font-black text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800">{t('common.clear')}</button>}
        </div>
      )}

      <div ref={listRef} role="log" aria-label={t('vcPttTimeline.messageLog')} aria-live="polite"
        onScroll={e => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4">
        {data.more > 0 && !filtering && <p className="py-1 text-center text-[0.6875rem] font-bold text-slate-400 dark:text-slate-500">{t('vcPttTimeline.showingTheLast')} <bdi>{clips.length.toLocaleString(intlTag())}</bdi> {t('vcPttTimeline.olderOnesAreKept')}</p>}
        {shown.length === 0 && (
          <div className="py-14 text-center">
            <p className="text-3xl" aria-hidden>{filtering ? '🔎' : '🎙️'}</p>
            <p className="mt-2 text-sm font-bold text-slate-500 dark:text-slate-400">{filtering ? t('vcPttTimeline.nothingMatches') : t('vcPttTimeline.noMessagesYetPress')}</p>
          </div>
        )}
        {shown.map(c => {
          const d = new Date(c.at).toDateString()
          const sep = d !== prevDay
          prevDay = d
          return (
            <div key={c.id}>
              {sep && (
                <div className="sticky top-0 z-[1] my-2 flex justify-center" aria-hidden>
                  <span className="rounded-full bg-white/90 px-3 py-1 text-[0.6875rem] font-black text-slate-500 shadow-sm ring-1 ring-slate-200 backdrop-blur dark:bg-slate-800/90 dark:text-slate-300 dark:ring-slate-700">{dayLabel(c.at)}</span>
                </div>
              )}
              <Bubble
                c={c} api={api} ch={data.channel.id} quoted={c.reply ? byId.get(c.reply) : undefined}
                isPlaying={playing.id === c.id && playing.on} isLoading={playing.id === c.id && playing.loading}
                progress={playing.id === c.id ? playing.progress : 0} speed={playing.speed}
                actions={actions} onMenu={setMenu} onJump={jump} onImage={setViewImg}
                selectMode={selectMode} selected={!!selected?.has(c.id)} onToggleSel={onToggleSel}
              />
            </div>
          )
        })}
      </div>

      {firstUnheard && !filtering && (
        <button type="button" onClick={() => jump(firstUnheard.id)} aria-label={t('vcPttTimeline.jumpToTheFirst')}
          className="absolute bottom-3 end-3 flex items-center gap-1.5 rounded-full bg-violet-600 p-2 text-[0.75rem] font-black text-white shadow-lg shadow-violet-500/30 transition hover:bg-violet-500 sm:px-3">
          <ChevronDown className="h-4 w-4" /> <span className="max-sm:hidden">{t('vcPttTimeline.firstUnheard')}</span>
        </button>
      )}

      {/* ⋯ قائمة الرسالة */}
      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu ? `${menu.mine ? t('vcPttTimeline.yourMessage') : menu.name} · ${fmtClock(menu.at)}` : ''}>
        {menu && (
          <div className="space-y-1 py-2">
            <div className="flex flex-wrap justify-center gap-1.5 pb-2">
              {reactions.map(e => (
                <button key={e} type="button" onClick={() => { actions.onReact(menu, e); setMenu(null) }} aria-label={t('vcPttTimeline.react', { e })}
                  className={cn('grid h-11 w-11 place-items-center rounded-2xl text-xl transition hover:scale-110 hover:bg-slate-100 dark:hover:bg-slate-800', menu.rx?.some(r => r.e === e && r.me) && 'bg-violet-100 dark:bg-violet-500/20')}>{e}</button>
              ))}
            </div>
            <MenuItem icon={<Reply className="h-4 w-4" />} label={t('vcPttTimeline.replyToThisMessage')} onClick={() => { actions.onReply(menu); setMenu(null) }} />
            <MenuItem icon={<Star className="h-4 w-4" />} label={menu.star ? t('vcPttTimeline.removeFromStarred') : t('vcPttTimeline.addToStarred')} onClick={() => { actions.onStar(menu); setMenu(null) }} />
            {!menu.mine && <MenuItem icon={menu.heard ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} label={menu.heard ? t('vcPttTimeline.markAsUnheard') : t('vcPttTimeline.markAsHeard')} onClick={() => { actions.onUnheard(menu); setMenu(null) }} />}
            {menu.text && <MenuItem icon={<Copy className="h-4 w-4" />} label={t('vcPttTimeline.copyText')} onClick={() => { void navigator.clipboard?.writeText(menu.text || ''); toast.success(t('common.copied')); setMenu(null) }} />}
            {menu.type === 'audio' && actions.onTranscribe && !(menu.text && menu.cap === 'ai') && <MenuItem icon={<FileText className="h-4 w-4" />} label={t('vcPttTimeline.transcribeAi')} onClick={() => { actions.onTranscribe!(menu); setMenu(null) }} />}
            {data.dl && (menu.type === 'audio' || menu.type === 'image') && <>
              <MenuItem icon={<Download className="h-4 w-4" />} label={t('chatX.download')} onClick={() => { void downloadClip(api, data.channel.id, menu); setMenu(null) }} />
              {typeof navigator !== 'undefined' && 'share' in navigator && <MenuItem icon={<Share2 className="h-4 w-4" />} label={t('uiX.share')} onClick={() => { void downloadClip(api, data.channel.id, menu, true); setMenu(null) }} />}
            </>}
            {actions.onPin && <MenuItem icon={<Pin className="h-4 w-4" />} label={t('vcPttTimeline.pinAsAChannel')} onClick={() => { actions.onPin!(menu); setMenu(null) }} />}
            {actions.onMuteUser && !menu.mine && menu.u && <MenuItem icon={<VolumeX className="h-4 w-4" />} label={t('vcPttTimeline.muteForAnHour', { name: menu.name })} onClick={() => { actions.onMuteUser!(menu); setMenu(null) }} />}
            {menu.prio && menu.ackBy && (
              <div className="mt-2 rounded-2xl bg-rose-50 p-3 dark:bg-rose-500/10">
                <p className="text-[0.75rem] font-black text-rose-800 dark:text-rose-200">{t('vcPttTimeline.acknowledgedTheAlert')}<bdi>{menu.ackBy.length.toLocaleString(intlTag())}</bdi>)</p>
                <p className="mt-1 text-[0.75rem] font-bold leading-relaxed text-rose-700 dark:text-rose-300">{menu.ackBy.map(a => `${a.n} (${fmtClock(a.at)})`).join(tNow('tailUi.listSep')) || t('vcPttTimeline.noOneYet')}</p>
              </div>
            )}
            {actions.onDelete && <MenuItem danger icon={<Trash2 className="h-4 w-4" />} label={t('vcPttTimeline.deleteMessagePermanentLogged')} onClick={() => { actions.onDelete!(menu); setMenu(null) }} />}
          </div>
        )}
      </Sheet>
      <Sheet open={!!viewImg} onClose={() => setViewImg(null)} title={t('vcPttTimeline.image')} wide>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {viewImg && <img src={viewImg} alt={t('vcPttTimeline.imageFromTheChannel')} className="mx-auto max-h-[75dvh] w-auto rounded-2xl" />}
      </Sheet>
    </div>
  )
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cn('flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-start text-[0.875rem] font-black transition',
        danger ? 'text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800')}>
      {icon}{label}
    </button>
  )
}

const Bubble = memo(function Bubble({ c, api, ch, quoted, isPlaying, isLoading, progress, speed, actions, onMenu, onJump, onImage, selectMode, selected, onToggleSel }: {
  c: ClipV; api: string; ch: string; quoted?: ClipV
  isPlaying: boolean; isLoading: boolean; progress: number; speed: number
  actions: TimelineActions; onMenu: (c: ClipV) => void; onJump: (id: string) => void; onImage: (url: string) => void
  selectMode?: boolean; selected?: boolean; onToggleSel?: (id: string) => void
}) {
  const { t } = useT()
  const [capOpen, setCapOpen] = useState(false)
  const press = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tone = c.prio ? 'rose' : 'violet'
  return (
    <div data-clip={c.id} className={cn('group flex items-end gap-2 rounded-3xl', c.mine ? 'flex-row-reverse' : 'flex-row')}
      onContextMenu={e => { e.preventDefault(); if (!selectMode) onMenu(c) }}
      onTouchStart={() => { press.current = setTimeout(() => { if (!selectMode) onMenu(c) }, 550) }}
      onTouchEnd={() => { if (press.current) clearTimeout(press.current) }} onTouchMove={() => { if (press.current) clearTimeout(press.current) }}>
      {selectMode && (
        <button type="button" role="checkbox" aria-checked={!!selected} aria-label={t('vcPttTimeline.selectMessageFrom', { v1: c.mine ? t('chatX.you') : c.name })} onClick={() => onToggleSel?.(c.id)}
          className={cn('mb-2 grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 transition',
            selected ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white text-transparent hover:border-rose-400 dark:border-slate-600 dark:bg-slate-800')}>
          <Check className="h-4 w-4" />
        </button>
      )}
      {!c.mine && <Avatar name={c.name} u={c.u} size="sm" />}
      <div className={cn('relative min-w-0 max-w-[min(26rem,85%)] rounded-3xl border px-3 py-2 shadow-sm transition',
        c.prio ? 'border-rose-200 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10'
          : c.mine ? 'rounded-ee-lg border-violet-200 bg-violet-50 dark:border-violet-500/30 dark:bg-violet-500/10'
            : 'rounded-es-lg border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800',
        c.type === 'audio' && 'w-[min(22rem,85%)]')}>
        {/* الرأس */}
        <div className="flex items-center gap-1.5">
          {!c.heard && !c.mine && <span className="h-2 w-2 shrink-0 rounded-full bg-violet-600 dark:bg-violet-400" aria-label={t('vcPttTimeline.notHeard')} />}
          {c.prio && <Siren className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300" aria-label={t('vcPttTimeline.emergencyAlert')} />}
          <p className="min-w-0 truncate text-[0.75rem] font-black text-slate-700 dark:text-slate-200">{c.mine ? t('chatX.you') : c.name}</p>
          {c.star && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" aria-label={t('vcPttTimeline.starred2')} />}
          <span className="ms-auto shrink-0 text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{fmtClock(c.at)}</span>
          {c.pending ? <span title={c.pending === 'queued' ? t('vcPttTimeline.waitingForNetwork') : t('vcPttTimeline.sending')}>{c.pending === 'queued' ? <CloudOff className="h-3.5 w-3.5 text-amber-500" aria-label={t('vcPttTimeline.waitingForNetwork')} /> : <Clock className="h-3.5 w-3.5 text-slate-400" aria-label={t('vcPttTimeline.sending')} />}</span>
            : !selectMode && (
              <button type="button" onClick={() => onMenu(c)} aria-label={t('vcPttTimeline.messageOptions')}
                className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-slate-400 opacity-70 transition hover:bg-black/5 hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-slate-200">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
        </div>

        {/* ↩️ الاقتباس */}
        {c.reply && (
          <button type="button" onClick={() => onJump(c.reply!)}
            className="mt-1.5 flex w-full items-center gap-2 rounded-xl border-s-4 border-violet-400 bg-black/[0.04] px-2 py-1 text-start dark:bg-white/[0.06]">
            <Reply className="h-3 w-3 shrink-0 text-violet-500" aria-hidden />
            <span className="min-w-0 truncate text-[0.6875rem] font-bold text-slate-600 dark:text-slate-300">
              {quoted ? `${quoted.mine ? t('chatX.you') : quoted.name}: ${quoted.type === 'audio' ? `🎙️ ${fmtDur(quoted.ms)}` : quoted.type === 'image' ? t('vcPttTimeline.image2') : quoted.type === 'loc' ? t('vcPttTimeline.location') : (quoted.text || '').slice(0, 60)}` : t('vcPttTimeline.replyToAnEarlier')}
            </span>
          </button>
        )}

        {/* المحتوى */}
        {c.type === 'audio' && (
          <div className="mt-1.5 flex items-center gap-2.5">
            <button type="button" onClick={() => actions.onPlay(c)} disabled={!!c.pending} aria-label={isPlaying ? t('vcPttTimeline.pause') : t('vcPttTimeline.playMessageFrom', { v1: c.mine ? t('chatX.you') : c.name })}
              className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full text-white shadow transition active:scale-95 disabled:opacity-50',
                c.prio ? 'bg-rose-600 hover:bg-rose-500' : 'bg-violet-600 hover:bg-violet-500')}>
              {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 -scale-x-100" />}
            </button>
            <Waveform id={c.id} peaks={c.peaks} progress={progress} tone={tone} onSeek={f => actions.onSeek(c, f)} label={t('vcPttTimeline.positionInSMessage', { name: c.name })} />
            <span className="shrink-0 text-[0.6875rem] font-bold tabular-nums text-slate-500 dark:text-slate-400" dir="ltr">
              {fmtDur(c.trim ? c.trim[1] - c.trim[0] : c.ms)}{isPlaying && speed !== 1 ? ` ${speed}×` : ''}
            </span>
          </div>
        )}
        {c.type === 'audio' && c.text && (
          <button type="button" onClick={() => setCapOpen(o => !o)} aria-expanded={capOpen}
            className="mt-1.5 block w-full rounded-xl bg-black/[0.04] px-2 py-1.5 text-start dark:bg-white/[0.06]">
            <span className="text-[0.625rem] font-black text-slate-500 dark:text-slate-400">{c.cap === 'ai' ? t('vcPttTimeline.transcriptAi') : t('vcPttTimeline.liveCaptions')}</span>
            <span className={cn('block whitespace-pre-wrap text-[0.8125rem] font-bold leading-relaxed text-slate-700 dark:text-slate-200', !capOpen && 'line-clamp-2')} dir="auto">{c.text}</span>
          </button>
        )}
        {c.type === 'text' && <p className="mt-1 whitespace-pre-wrap break-words text-[0.875rem] font-bold leading-relaxed text-slate-800 dark:text-slate-100" dir="auto">{c.text}</p>}
        {c.type === 'image' && <ImageMsg api={api} ch={ch} c={c} onOpen={onImage} />}
        {c.type === 'loc' && c.loc && (
          <a href={`https://www.google.com/maps?q=${c.loc.lat},${c.loc.lng}`} target="_blank" rel="noopener noreferrer"
            className="mt-1.5 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-emerald-800 transition hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20">
            <MapPin className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0">
              <span className="block text-[0.8125rem] font-black">{t('vcPttTimeline.sharedLocationOpenThe')}</span>
              <span className="block text-[0.6875rem] font-bold opacity-80" dir="ltr">{c.loc.lat.toFixed(5)}, {c.loc.lng.toFixed(5)}{c.loc.acc ? ` · ±${c.loc.acc}m` : ''}</span>
            </span>
          </a>
        )}

        {/* التذييل: تفاعلات · إقرار الطارئ */}
        {(c.rx?.length || (c.prio && !c.mine) || (c.prio && c.acks !== undefined)) ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {c.rx?.map(r => (
              <button key={r.e} type="button" onClick={() => actions.onReact(c, r.e)} aria-pressed={r.me} aria-label={`${r.e} ${r.n}`}
                className={cn('flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.75rem] font-black ring-1 transition',
                  r.me ? 'bg-violet-100 text-violet-800 ring-violet-300 dark:bg-violet-500/20 dark:text-violet-100 dark:ring-violet-500/40' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700')}>
                <span aria-hidden>{r.e}</span><bdi>{r.n}</bdi>
              </button>
            ))}
            <button type="button" onClick={() => onMenu(c)} aria-label={t('vcPttTimeline.addAReaction')} className="grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:bg-black/5 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-slate-200"><SmilePlus className="h-3.5 w-3.5" /></button>
            {c.prio && !c.mine && (
              c.acked
                ? <span className="ms-auto flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[0.6875rem] font-black text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"><CheckCheck className="h-3.5 w-3.5" /> {t('vcPttTimeline.acknowledged')}</span>
                : <button type="button" onClick={() => actions.onAck(c)} className="ms-auto rounded-full bg-rose-600 px-2.5 py-1 text-[0.6875rem] font-black text-white shadow-sm hover:bg-rose-500">{t('vcPttTimeline.gotItAcknowledge')}</button>
            )}
            {c.prio && c.mine && c.acks !== undefined && <span className="ms-auto text-[0.6875rem] font-black text-rose-700 dark:text-rose-300">{t('vcPttTimeline.acknowledged2')} <bdi>{c.acks.toLocaleString(intlTag())}</bdi></span>}
          </div>
        ) : null}
      </div>
    </div>
  )
})

function ImageMsg({ api, ch, c, onOpen }: { api: string; ch: string; c: ClipV; onOpen: (u: string) => void }) {
  const { t } = useT()
  const [url, setUrl] = useState<string | null>(null)
  const [err, setErr] = useState(false)
  const ref = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (c.pending) return
    const el = ref.current
    if (!el) return
    // 👁️ تُجلب حين تظهر وحدها — لا تنزيل لصورٍ لم تُرَ
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return
      io.disconnect()
      signedUrl(api, ch, c.id).then(setUrl).catch(() => setErr(true))
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [api, ch, c.id, c.pending])
  const ratio = c.img ? Math.min(1.6, Math.max(0.5, c.img.h / c.img.w)) : 0.75
  return (
    <>
      <button ref={ref} type="button" onClick={() => url && onOpen(url)} aria-label={t('vcPttTimeline.openImage')}
        className="mt-1.5 block w-60 max-w-full overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-700" style={{ aspectRatio: `1 / ${ratio}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={c.text || t('vcPttTimeline.image')} loading="lazy" className="h-full w-full object-cover" onError={() => { imgCache.delete(c.id); setErr(true) }} />
          : <span className="grid h-full w-full place-items-center text-[0.75rem] font-bold text-slate-400">{err ? t('vcPttTimeline.failedToLoad') : <Loader2 className="h-5 w-5 animate-spin" />}</span>}
      </button>
      {c.text && <p className="mt-1 whitespace-pre-wrap text-[0.8125rem] font-bold text-slate-700 dark:text-slate-200" dir="auto">{c.text}</p>}
    </>
  )
}

