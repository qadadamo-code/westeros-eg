'use client'
// 🎧 الصوت المباشر على أي صفحة (Mohammed 2026-12-12: «مش شرط أكون فاتح شاشة الووكي توكي علشان اسمع الصوت مباشرة»).
// Outside the walkie page, the device joins the live voice rooms of the person's channels in listen mode
// (no mic), so whoever holds «تكلّم» is heard at once on the cashier, orders, any page. A small pill shows
// who is talking and opens the channel. Muted channels and «قناة واحدة» (solo) from the walkie settings are respected.
// The walkie page itself runs its own full mesh, so this one leaves there (same peer id).
import { useEffect, useRef, useState } from 'react'
import { VoiceMesh, type MeshSnapshot } from '@planet/lib/voiceMesh'
import { getJson, type ChannelData, type HomeV } from './ui'
import { planetHref } from '@planet/lib/env'

const PREFS_KEY = 'ptt:prefs:v1'
const MAX_ROOMS = 4

interface Room { id: string; name: string; emoji: string; mesh: VoiceMesh; muted: Set<string> }

function readPrefs(): { muted: Set<string>; solo: string | null; vol: Record<string, number> } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
    const ch = (p?.ch || {}) as Record<string, { muted?: boolean; level?: string; vol?: number }>
    const muted = new Set(Object.entries(ch).filter(([, v]) => v?.muted || v?.level === 'mute').map(([k]) => k))
    const vol: Record<string, number> = {}
    for (const [k, v] of Object.entries(ch)) if (typeof v?.vol === 'number') vol[k] = v.vol
    return { muted, solo: typeof p?.solo === 'string' ? p.solo : null, vol }
  } catch { return { muted: new Set(), solo: null, vol: {} } }
}

export function PttLiveListener() {
  const rooms = useRef(new Map<string, Room>())
  const [talking, setTalking] = useState<{ ch: string; chName: string; emoji: string; name: string } | null>(null)
  const snaps = useRef(new Map<string, MeshSnapshot>())

  useEffect(() => {
    let dead = false
    const refreshTalking = () => {
      for (const [id, s] of snaps.current) {
        const r = rooms.current.get(id)
        if (!r) continue
        const p = s.peers.find(x => x.connected && !x.mutedByMe && !r.muted.has(x.id) && (x.talking || x.speaking))
        if (p) { setTalking({ ch: id, chName: r.name, emoji: r.emoji, name: p.name }); return }
      }
      setTalking(null)
    }
    const drop = (id: string) => {
      const r = rooms.current.get(id)
      if (!r) return
      r.mesh.leave(); rooms.current.delete(id); snaps.current.delete(id)
    }
    const sync = async () => {
      if (document.visibilityState === 'hidden' && rooms.current.size) return
      let home: HomeV
      try { home = await getJson<HomeV>('/api/ptt') } catch { return }
      if (dead) return
      const pr = readPrefs()
      const all = [...home.channels, ...home.directs]
        .filter(c => !c.locked && !pr.muted.has(c.id) && (!pr.solo || c.id === pr.solo))
        .sort((a, b) => (b.last || '').localeCompare(a.last || ''))
        .slice(0, MAX_ROOMS)
      const want = new Set(all.map(c => c.id))
      for (const id of [...rooms.current.keys()]) if (!want.has(id)) drop(id)
      for (const c of all) {
        const have = rooms.current.get(c.id)
        if (have) { have.mesh.setMaster(pr.vol[c.id] ?? 1, false); continue }
        let d: ChannelData
        try { d = await getJson<ChannelData>(`/api/ptt?ch=${encodeURIComponent(c.id)}`) } catch { continue }
        if (dead || !d?.voice || rooms.current.has(c.id)) continue
        const v = d.voice
        const muted = new Set(d.mutedPeers || [])
        const mesh = new VoiceMesh({
          room: `ptt:${c.id}`,
          maxPeers: v.max || 8,
          muteWhenHidden: false,
          credentials: async () => ({ channel: v.channel, peerId: v.peerId, name: v.name, listenOnly: true }),
          onChange: s => {
            snaps.current.set(c.id, s)
            for (const p of s.peers) if (muted.has(p.id) && !p.mutedByMe) mesh.setPeerMuted(p.id, true)
            refreshTalking()
          },
        })
        rooms.current.set(c.id, { id: c.id, name: c.name, emoji: c.emoji, mesh, muted })
        void mesh.join().then(() => { mesh.setMode('ptt'); mesh.setMaster(pr.vol[c.id] ?? 1, false) })
      }
    }
    void sync()
    const t = setInterval(() => void sync(), 45_000)
    const onVis = () => { if (document.visibilityState === 'visible') void sync() }
    const onStorage = (e: StorageEvent) => { if (e.key === PREFS_KEY) void sync() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('storage', onStorage)
    return () => {
      dead = true
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('storage', onStorage)
      for (const id of [...rooms.current.keys()]) drop(id)
    }
  }, [])

  if (!talking) return null
  return (
    <a
      href={planetHref(`/walkie?ch=${encodeURIComponent(talking.ch)}`)}
      dir="rtl"
      className="fixed bottom-24 left-1/2 z-[99990] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border border-emerald-400/40 bg-slate-950/90 py-2 pe-4 ps-2 text-white shadow-2xl shadow-emerald-500/20 backdrop-blur-md transition hover:bg-slate-900 sm:bottom-6"
    >
      <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-lg">
        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/60" />
        <span className="relative">🎙️</span>
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[0.875rem] font-black">{talking.name} بيتكلم دلوقتي</span>
        <span className="block truncate text-[0.75rem] font-bold text-emerald-200/80">{talking.emoji} {talking.chName} · دوس للرد</span>
      </span>
    </a>
  )
}
