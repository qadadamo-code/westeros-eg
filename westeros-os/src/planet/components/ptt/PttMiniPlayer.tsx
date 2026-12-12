'use client'
// ▶️ شريط «الووكي توكي» الصغير — يظهر في أي صفحة حين يكمل المشغّل رسائلك وأنت تتنقّل
// (المشغّل واحدٌ للتطبيق: `lib/ptt/player`). يُحمَّل عند أوّل تشغيلٍ وحده.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Pause, Play, SkipBack, SkipForward, X, Radio, Loader2 } from 'lucide-react'
import { pttPlayer, type PlayerState } from '@planet/lib/ptt/player'
import { useT } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { intlTag } from '@planet/lib/intlLocale'

export default function PttMiniPlayer() {
  const { t, dir: uiDir } = useT()
  const [s, setS] = useState<PlayerState | null>(null)
  useEffect(() => pttPlayer().subscribe(setS), [])
  if (!s?.cur) return null
  const p = pttPlayer()
  const c = s.cur.clip
  const pct = s.dur ? Math.min(100, (s.pos / s.dur) * 100) : 0
  return (
    <div dir={uiDir} role="region" aria-label={t('vcPttMiniPlayer.onAirPlayer')} data-floating="fade"
      className="ptt-mini fixed inset-x-3 z-[70] mx-auto max-w-md overflow-hidden rounded-2xl bg-slate-900 text-white shadow-2xl ring-1 ring-white/10 motion-safe:animate-[pttUp_.2s_ease-out]">
      <div className="flex items-center gap-2 px-2.5 py-2">
        <Link href={`/walkie?ch=${encodeURIComponent(s.cur.ch)}`} aria-label={t('vcPttMiniPlayer.open', { chName: s.cur.chName })} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-600"><Radio className="h-4 w-4" /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-black">{c.prio ? '🚨 ' : ''}{c.mine ? t('chatX.you') : c.name}</p>
          <p className="truncate text-[0.6875rem] font-bold text-white/60">{s.cur.chName}{s.queue.length ? t('vcPttMiniPlayer.next', { v1: s.queue.length.toLocaleString(intlTag()) }) : ''}</p>
        </div>
        <button type="button" onClick={() => void p.prev()} aria-label={t('vcPttMiniPlayer.previous')} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10"><SkipForward className="h-4 w-4" /></button>
        <button type="button" onClick={() => p.toggle()} aria-label={s.playing ? t('vcPttMiniPlayer.pause') : t('vcPttMiniPlayer.play')} className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-900">
          {s.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : s.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 -scale-x-100" />}
        </button>
        <button type="button" onClick={() => void p.next()} disabled={!s.queue.length} aria-label={t('vcPttMiniPlayer.next2')} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-30"><SkipBack className="h-4 w-4" /></button>
        <button type="button" onClick={() => p.stop()} aria-label={t('vcPttMiniPlayer.closePlayer')} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10"><X className="h-4 w-4" /></button>
      </div>
      <div className="h-1 bg-white/10" aria-hidden><div className="h-full origin-right bg-violet-400 transition-transform duration-150" style={{ transform: `scaleX(${pct / 100})` }} /></div>
    </div>
  )
}
