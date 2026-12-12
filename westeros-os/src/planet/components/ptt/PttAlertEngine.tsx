'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 🚨📻 محرّك «الووكي توكي» في القشرة — على **أي صفحة**:
//   • التنبيه الطارئ يرنّ كنداءٍ عاجل (`ringBus`) حتى تسمعه أو تُقرّ به («✅ وصلني»)
//   • 📞 النداء (Call alert) وفتح قناة تصوير: نغمةٌ قصيرة وإشعارٌ بزرّ «افتح»
//     — يحترم «لا تزعج» بجدول و«قناةٌ واحدة» والكتم (الطارئ يعبرها كلّها إلا الكتم)
//   • ▶️ شريط المشغّل الصغير حين تكمل رسائل «الووكي توكي» وأنت في صفحةٍ أخرى
//
// خفيف: لا واجهة اللاسلكي ولا WebRTC هنا — يسأل الخادم عند تنبيهٍ بلا محتوى
// (`planet-sync` · `type: 'ptt'`) ومرّةً كل دقيقتين احتياطاً، والتبويب ظاهر.
// والمشغّل الصغير يُحمَّل عند أوّل تشغيلٍ فقط (`next/dynamic`).
import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import toast from 'react-hot-toast'
import { subscribeSync } from '@planet/lib/realtime'
import { ringStart, ringStop } from '@planet/lib/ringBus'
import { tNow } from '@planet/i18n/client'
import { planetHref } from '@planet/lib/env'

const PttMiniPlayer = dynamic(() => import('./PttMiniPlayer'), { ssr: false })

const SEEN_KEY = 'ptt:alerts-seen'
const PINGS_KEY = 'ptt:pings-seen'
const PREFS_KEY = 'ptt:prefs:v1'

function seen(key: string): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(key) || '[]')) } catch { return new Set() }
}
function remember(key: string, ids: string[]) {
  try { sessionStorage.setItem(key, JSON.stringify([...seen(key), ...ids].slice(-200))) } catch { /* */ }
}
function prefs(): { muted: Set<string>; dnd: boolean; solo: string | null; vibrate: boolean } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
    const muted = new Set(Object.entries(p?.ch || {}).filter(([, v]: [string, any]) => v?.muted || v?.level === 'mute').map(([k]) => k))
    const d = p?.dnd
    let dnd = false
    if (d?.on) {
      const m = (s: string) => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return x ? +x[1] * 60 + +x[2] : NaN }
      const a = m(d.from), b = m(d.to), now = new Date().getHours() * 60 + new Date().getMinutes()
      if (Number.isFinite(a) && Number.isFinite(b) && a !== b) dnd = a < b ? now >= a && now < b : now >= a || now < b
    }
    return { muted, dnd, solo: typeof p?.solo === 'string' ? p.solo : null, vibrate: p?.vibrate !== false }
  } catch { return { muted: new Set(), dnd: false, solo: null, vibrate: true } }
}
/** نغمة نداءٍ قصيرة — مركّبة، بلا ملفّات */
function chirp() {
  try {
    const C = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!C) return
    const c: AudioContext = (window as any).__pttChirp ||= new C()
    if (c.state === 'suspended') void c.resume().catch(() => {})
    const t0 = c.currentTime + 0.01
    for (const [f, at] of [[1175, 0], [880, 0.12], [1175, 0.24]] as const) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(0.16, t0 + at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.1)
      o.connect(g).connect(c.destination); o.start(t0 + at); o.stop(t0 + at + 0.12)
    }
  } catch { /* */ }
}

export function PttAlertEngine() {
  const off = useRef(false)
  const path = usePathname() || ''
  const [player, setPlayer] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setPlayer(!!(e as CustomEvent).detail?.active)
    window.addEventListener('ptt:player', on)
    return () => window.removeEventListener('ptt:player', on)
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const check = async () => {
      if (off.current || document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/api/ptt', { cache: 'no-store' })
        // لا صلاحية (عرض تجريبي · حساب محجوب) ⇒ يتوقّف المحرّك بهدوء
        if (res.status === 401 || res.status === 403) { off.current = true; return }
        const d = await res.json().catch(() => null)
        if (!d?.ok) return
        const p = prefs()

        // 📞 النداءات (وفتح قنوات التصوير)
        const pings = (Array.isArray(d.pings) ? d.pings : []) as { id: string; from: string; ch?: string; chName?: string; kind: string }[]
        const oldP = seen(PINGS_KEY)
        const freshP = pings.filter(x => !oldP.has(x.id))
        if (freshP.length) {
          remember(PINGS_KEY, freshP.map(x => x.id))
          const x = freshP[0]
          const quiet = p.dnd || (!!x.ch && p.muted.has(x.ch)) || (!!p.solo && !!x.ch && p.solo !== x.ch)
          if (!quiet) { chirp(); if (p.vibrate) { try { navigator.vibrate?.([80, 60, 80]) } catch { /* */ } } }
          const href = planetHref(x.ch ? `/walkie?ch=${encodeURIComponent(x.ch)}` : '/walkie')
          toast(t => (
            <span className="flex items-center gap-3">
              <span className="text-[0.8125rem] font-black">{x.kind === 'shoot' ? tNow('vcPttAlertEngine.openedTheChannel', { from: x.from, v2: x.chName || tNow('vcPttAlertEngine.shoot') }) : tNow('vcPttAlertEngine.isCallingYou', { from: x.from, v2: x.chName ? tNow('vcPttAlertEngine.in', { chName: x.chName }) : '' })}</span>
              <a href={href} onClick={() => toast.dismiss(t.id)} className="shrink-0 rounded-lg bg-violet-600 px-2.5 py-1 text-[0.75rem] font-black text-white">{tNow('common.open')}</a>
            </span>
          ), { duration: 12_000, id: `ptt-ping-${x.id}` })
        }

        // 🚨 الطارئ
        if (!Array.isArray(d.alerts)) return
        const old = seen(SEEN_KEY)
        const fresh = (d.alerts as { id: string; ch: string; chName: string; name: string }[]).filter(a => !old.has(a.id) && !p.muted.has(a.ch))
        if (!fresh.length) return
        remember(SEEN_KEY, fresh.map(a => a.id))
        const a = fresh[0]
        const key = `ptt-${a.id}`
        ringStart(key, 'summon-urgent', {
          maxMs: 45_000,
          notice: { title: tNow('vcPttAlertEngine.emergencyAlertOnAir'), body: `${a.name || tNow('home.management')} · ${a.chName}`, tag: key },
        })
        toast(t => (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[0.8125rem] font-black">🚨 {a.name || tNow('home.management')} {tNow('vcPttAlertEngine.emergencyAlertIn')}{a.chName}»</span>
            <a href={planetHref(`/walkie?ch=${encodeURIComponent(a.ch)}`)} onClick={() => { ringStop(key); toast.dismiss(t.id) }}
              className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-[0.75rem] font-black text-white">{tNow('vcPttAlertEngine.listen')}</a>
            <button type="button" onClick={() => {
              ringStop(key); toast.dismiss(t.id)
              void fetch('/api/ptt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ack', ch: a.ch, clip: a.id }) })
                .then(r => { if (r.ok) toast.success(tNow('vcPttAlertEngine.alertAcknowledged')) }).catch(() => {})
            }} className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[0.75rem] font-black text-white">{tNow('vcPttAlertEngine.gotIt')}</button>
          </span>
        ), { duration: 40_000, id: key })
      } catch { /* شبكة — المحاولة التالية */ }
    }
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void check(), 1500) }
    const unsub = subscribeSync(p => { if (p?.type === 'ptt' && (p?.prio || p?.ping)) schedule() })
    const poll = setInterval(() => void check(), 120_000)
    const first = setTimeout(() => void check(), 8000)
    return () => { unsub(); clearInterval(poll); clearTimeout(first); if (timer) clearTimeout(timer) }
  }, [])

  // ▶️ الشريط الصغير خارج صفحة اللاسلكي وحدها (فيها مشغّلها الكامل)
  return player && !path.startsWith('/walkie') ? <PttMiniPlayer /> : null
}
