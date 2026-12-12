'use client'
import '@planet/i18n/parts/tail.ar.misc'
// 📻 «الووكي توكي» — اللاسلكي: اضغط وتكلّم (على نمط Zello · Voxer · Teams Walkie-Talkie).
//
// واجهةٌ واحدة للموظفين وللحسابات الخارجية — الفرق **مسار الخادم** (`api`) وحده،
// والخادم هو من يقرّر أي قنواتٍ تظهر، ومن يتكلّم (الأدوار والكتم)، ومن يحادث من.
//
//   • فتح قناة = حضورٌ واستماعٌ حيّ (WebRTC) لمن فيها الآن — **المايك لا يُفتح
//     إلا عند أول ضغطةٍ على «تكلّم»** بإذن المتصفّح.
//   • اضغط مطوّلاً (أو مفتاح التكلّم) وتكلّم؛ 🔒 للتثبيت بلا إمساك؛ زرّ السمّاعة إن فُعّل.
//     الصوت يصل الحاضرين حيّاً ويُسجَّل معاً (Opus/AAC) — ثم يُحلَّل: موجة، قصّ صمت، تطبيع.
//   • شخصٌ واحد على الخطّ (الدور): «مشغول» بمن يتكلّم، و«دوري»، والأعلى أولويةً يقاطع.
//   • السجلّ: موجةٌ تُسحب، سرعات ٠٫٧٥–٢×، تخطّي الصمت، طابور غير المسموع، ويكمل التشغيل
//     وأنت تتنقّل (مشغّلٌ واحد للتطبيق)، ونصوص وصور ومواقع وردود وتفاعلات ومفضّلة.
//   • شبكةٌ مقطوعة لا تضيّع رسالة: طابورٌ على الجهاز يُرسَل حين يعود الاتصال.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import {
  Radio, Lock, Unlock, Siren, CheckCheck, Settings2, Headphones, Users, Loader2, Trash2, ChevronRight, Search,
  MessageCirclePlus, Image as ImageIcon, MapPin, Send, X, Reply, Pause, Play, SkipBack, SkipForward, RotateCcw,
  Pin, ChevronDown, Info, Hand, KeyRound, Volume2, VolumeX, Radar, Mic, MicOff, Clapperboard,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { HoldToConfirmButton } from '@planet/components/ui/hold-to-confirm-button'
import { useVoiceMesh, isTypingTarget } from '@planet/components/voice/useVoiceMesh'
import type { MeshCredentials } from '@planet/lib/voiceMesh'
import type { SignalMsg } from '@planet/lib/webrtc'
import { floorHolder, mustYield, canInterrupt, queueOrder, inDnd, shouldAlert, scanPick, isRetryable, backoffMs, type FloorClaim } from '@planet/lib/ptt/model'
import { loadPrefs, savePrefs, levelOf, minuteNow, SPEEDS, DEFAULT_PREFS, type Prefs } from '@planet/lib/ptt/prefs'
import { pickMime, recordBitrate, analyzeClip, playTone, vibrate, unlockAudio, headerText, compressImage, startCaptions, type Tone } from '@planet/lib/ptt/audio'
import { pttPlayer, type PlayerState, type PlayItem } from '@planet/lib/ptt/player'
import { outboxAll, outboxPut, outboxFlush, type StoredOutbox } from '@planet/lib/ptt/outbox'
import {
  Avatar, Waveform, Sheet, STATUS, colorOf, getJson, postJson, errText, fmtDur, ago,
  type ChannelV, type ClipV, type HomeV, type ChannelData,
} from './ui'
import PttTimeline, { type TimelineActions } from './PttTimeline'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { fmtTime, intlTag } from '@planet/lib/intlLocale'
import { fwdArrow } from '@planet/lib/textDir'

const Loading = () => <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-violet-500" /></div>
const PttAdmin = dynamic(() => import('./PttAdmin'), { ssr: false, loading: Loading })
const SettingsSheet = dynamic(() => import('./PttSheets').then(m => m.SettingsSheet), { ssr: false })
const ChannelInfoSheet = dynamic(() => import('./PttSheets').then(m => m.ChannelInfoSheet), { ssr: false })
const ContactsSheet = dynamic(() => import('./PttSheets').then(m => m.ContactsSheet), { ssr: false })
const OnboardingSheet = dynamic(() => import('./PttSheets').then(m => m.OnboardingSheet), { ssr: false })

const KIND_LABEL: Record<string, string> = { get team() { return tNow('vcPttApp.wholeTeam') }, get dept() { return tNow('vcPttApp.department') }, get custom() { return tNow('vcPttApp.custom') }, get external() { return tNow('vcPttApp.shared') }, get direct() { return tNow('vcPttApp.direct') } }
const ROLE_PRIO: Record<string, number> = { owner: 2, mod: 1, member: 0, listen: 0 }
const QUEUE_TTL = 60_000

export default function PttApp({ api, title = tNow('vcPttApp.onAir'), onPosted, footer }: {
  api: string
  title?: string
  /** بعد إرسالٍ ناجح (اللوحة: تنبيهٌ بلا محتوى لبقيّة المتصفّحات) */
  onPosted?: (info: { ch: string; prio: boolean; ping?: boolean }) => void
  footer?: ReactNode
}) {
  const { t: tr, dir: uiDir } = useT()
  const [home, setHome] = useState<HomeV | null>(null)
  const [homeErr, setHomeErr] = useState('')
  const [chId, setChId] = useState<string | null>(null)
  const [data, setData] = useState<ChannelData | null>(null)
  const [admin, setAdmin] = useState(false)
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS)
  const [sheet, setSheet] = useState<null | 'settings' | 'info' | 'contacts' | 'onboard' | 'loc'>(null)
  const [q, setQ] = useState('')
  const [focusClip, setFocusClip] = useState<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  useEffect(() => { setPrefsState(loadPrefs()) }, [])
  const setPrefs = useCallback((fn: (p: Prefs) => Prefs) => setPrefsState(p => { const n = fn(p); savePrefs(n); return n }), [])
  const prefsRef = useRef(prefs)
  useEffect(() => { prefsRef.current = prefs })
  const isEmpApi = api === '/api/ptt'

  const dndNow = useCallback(() => inDnd(prefsRef.current.dnd, minuteNow()), [])
  const tone = useCallback((t: Tone) => { if (prefsRef.current.sounds && !(t !== 'permit' && t !== 'roger' && dndNow())) playTone(t) }, [dndNow])
  const buzz = useCallback((p: number | number[]) => { if (prefsRef.current.vibrate) vibrate(p) }, [])

  // ── 🏠 القنوات ──
  const homeRef = useRef<HomeV | null>(null)
  useEffect(() => { homeRef.current = home })
  const loadHome = useCallback(async () => {
    try { const d = await getJson<HomeV>(api); setHome(d); setHomeErr('') }
    catch (e: any) { setHomeErr(errText(e)) }
  }, [api])
  useEffect(() => {
    void loadHome()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void loadHome() }, prefs.scanOn ? 15_000 : 30_000)
    return () => clearInterval(t)
  }, [loadHome, prefs.scanOn])
  // فتح قناة من الرابط (?ch=) أو الأولى على الحاسوب
  useEffect(() => {
    if (!home || chId) return
    const want = typeof window !== 'undefined' ? new URLSearchParams(location.search).get('ch') : null
    const all = [...home.channels, ...home.directs]
    if (want && all.some(c => c.id === want)) setChId(want)
    else if (home.channels.length && typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) setChId(home.channels.find(c => !c.locked)?.id || null)
  }, [home, chId])
  useEffect(() => { if (home && !prefs.onboarded) setSheet(s => s || 'onboard') }, [home, prefs.onboarded])

  // ── 📻 القناة المفتوحة ──
  const voiceRef = useRef<ChannelData['voice'] | null>(null)
  const chIdRef = useRef<string | null>(null)
  useEffect(() => { chIdRef.current = chId }, [chId])
  const loadChannel = useCallback(async (id: string) => {
    try {
      const d = await getJson<ChannelData>(`${api}?ch=${encodeURIComponent(id)}`)
      if (chIdRef.current !== id) return
      if (!d.locked) voiceRef.current = d.voice
      setData(d)
    } catch (e: any) { if (chIdRef.current === id) toast.error(errText(e)) }
  }, [api])
  useEffect(() => {
    setData(null); voiceRef.current = null
    if (!chId) return
    void loadChannel(chId)
    const t = setInterval(() => { if (document.visibilityState === 'visible') void loadChannel(chId) }, 20_000)
    try { const u = new URL(location.href); u.searchParams.set('ch', chId); history.replaceState(null, '', u) } catch { /* */ }
    return () => clearInterval(t)
  }, [chId, loadChannel])

  // 🟢 الحضور: نبضٌ كل دقيقة (حالتي + القناة المفتوحة)
  const myStatus = home?.me.s || 'available'
  const sendPresence = useCallback((s?: string, t?: string) => {
    const h = homeRef.current
    void postJson(api, { action: 'presence', s: s || h?.me.s || 'available', t: t ?? h?.me.t ?? '', ch: chIdRef.current || undefined }).catch(() => {})
  }, [api])
  useEffect(() => {
    if (!home) return
    sendPresence()
    const t = setInterval(() => { if (document.visibilityState === 'visible') sendPresence() }, 60_000)
    return () => clearInterval(t)
  }, [!!home, chId, sendPresence]) // eslint-disable-line react-hooks/exhaustive-deps
  const setStatus = useCallback((s: string, t?: string) => {
    setHome(h => h ? { ...h, me: { ...h.me, s, t } } : h)
    sendPresence(s, t)
    toast.success(tNow('vcPttApp.yourStatus', { v1: STATUS[s]?.label || s }))
  }, [sendPresence])

  // 🗑️ وضع الحذف (المشرفون) — يُصفَّر عند تبديل القناة
  const [selMode, setSelMode] = useState(false)
  const [sel, setSel] = useState<Set<string>>(() => new Set())
  const [reply, setReply] = useState<ClipV | null>(null)
  useEffect(() => { setSelMode(false); setSel(new Set()); setReply(null) }, [chId])
  const removeClips = useCallback(async (ids: string[] | null) => {
    const id = chIdRef.current
    if (!id) return
    try {
      const r = await postJson(api, ids ? { action: 'delete_clips', ch: id, ids } : { action: 'clear_channel', ch: id })
      setData(d => d && d.channel.id === id ? { ...d, clips: ids ? d.clips.filter(c => !ids.includes(c.id)) : [] } : d)
      setSel(new Set()); setSelMode(false)
      toast.success(tNow('vcPttApp.deletedRecordings', { v1: Number(r?.removed || 0).toLocaleString(intlTag()) }))
      void loadHome()
    } catch { toast.error(tNow('vcPttApp.couldnTDeleteNothing')) }
  }, [api, loadHome])

  // ── 🎧 الشبكة الحيّة ──
  const onMessage = useRef<(m: SignalMsg) => void>(() => {})
  const credentials = useCallback(async (): Promise<MeshCredentials | 'denied' | null> => {
    const v = voiceRef.current
    return v ? { channel: v.channel, peerId: v.peerId, name: v.name, listenOnly: v.listenOnly } : null
  }, [])
  const vm = useVoiceMesh({ room: `ptt:${chId || '-'}`, credentials, maxPeers: data?.voice?.max || 8, onMessage: m => onMessage.current(m) })
  const voiceReady = !!data?.voice && !data.locked
  useEffect(() => {
    if (!chId || !voiceReady) return
    void vm.join().then(() => vm.setMode('ptt'))
  }, [chId, voiceReady, vm.join, vm.setMode]) // eslint-disable-line react-hooks/exhaustive-deps
  const chPrefs = (chId && prefs.ch[chId]) || {}
  const level = levelOf(chPrefs)
  useEffect(() => { vm.setMaster(chPrefs.vol ?? 1, level === 'mute' || (!!prefs.solo && prefs.solo !== chId)) }, [chPrefs.vol, level, prefs.solo, chId, vm.setMaster, vm.snap.peers.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { vm.setBusy(myStatus === 'busy' || myStatus === 'dnd') }, [myStatus, vm.setBusy, vm.snap.status])
  // 🔇 من كتمه المشرف (أو «استماع فقط»): صوته الحيّ لا يُسمع عندي ولا يأخذ الدور
  const mutedPeers = useMemo(() => new Set(data?.mutedPeers || []), [data?.mutedPeers])
  useEffect(() => { for (const id of mutedPeers) vm.setPeerMuted(id, true) }, [mutedPeers, vm.setPeerMuted, vm.snap.peers.length])
  useEffect(() => { if (vm.snap.micReady) void vm.mesh.current?.setProcessing(prefs.noise) }, [prefs.noise, vm.snap.micReady]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 🎙️ الدور (Floor) والطابور ──
  const claims = useRef(new Map<string, { at: number; prio: number }>())
  const queue = useRef(new Map<string, number>())
  const [tick, bump] = useState(0)
  const rerender = useCallback(() => bump(x => x + 1), [])
  useEffect(() => { claims.current.clear(); queue.current.clear() }, [chId])
  const prioOf = useCallback((peer: string, text?: string) => {
    const base = data?.prioPeers?.[peer] || 0
    return base >= 2 && text === 'prio' ? 3 : base
  }, [data?.prioPeers])
  const othersClaims = useCallback((): (FloorClaim & { name: string })[] => {
    const out: (FloorClaim & { name: string })[] = []
    for (const p of vm.snap.peers) {
      if (!p.talking || mutedPeers.has(p.id)) continue
      const c = claims.current.get(p.id)
      out.push({ peer: p.id, at: c?.at ?? 0, prio: c?.prio ?? (data?.prioPeers?.[p.id] || 0), name: p.name })
    }
    return out
  }, [vm.snap.peers, mutedPeers, data?.prioPeers])
  const holder = useMemo(() => floorHolder(othersClaims()) as (FloorClaim & { name: string }) | null, [othersClaims, tick])
  const queueList = useMemo(() => {
    const now = Date.now()
    for (const [k, at] of queue.current) if (now - at > QUEUE_TTL) queue.current.delete(k)
    return queueOrder([...queue.current].map(([peer, at]) => ({ peer, at })), holder?.peer)
  }, [holder, vm.snap.peers, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const myPeer = data?.voice?.peerId || ''
  const inQueue = queueList.includes(myPeer)
  const nameOfPeer = useCallback((id: string) => id === myPeer ? tNow('chatX.you') : vm.snap.peers.find(p => p.id === id)?.name || tNow('vcPttApp.participant'), [vm.snap.peers, myPeer])

  // ── ▶️ المشغّل الواحد ──
  const player = useMemo(() => (typeof window !== 'undefined' ? pttPlayer() : null), [])
  const [ps, setPs] = useState<PlayerState | null>(null)
  useEffect(() => player?.subscribe(setPs), [player])
  const markHeard = useCallback((ch: string, ids: string[]) => {
    if (!ids.length) return
    setData(d => d && d.channel.id === ch ? { ...d, clips: d.clips.map(c => ids.includes(c.id) ? { ...c, heard: true } : c) } : d)
    setHome(h => h ? {
      ...h,
      channels: h.channels.map(c => c.id === ch ? { ...c, unread: Math.max(0, c.unread - ids.length) } : c),
      directs: h.directs.map(c => c.id === ch ? { ...c, unread: Math.max(0, c.unread - ids.length) } : c),
    } : h)
    void postJson(api, { action: 'heard', ch, ids }).catch(() => { /* يُعاد عند التحديث */ })
  }, [api])
  useEffect(() => {
    player?.setOptions({
      volume: chPrefs.vol ?? 1, skipSilence: prefs.skipSilence, lowData: prefs.lowData, speed: prefs.speed,
      onHeard: it => { if (!it.clip.mine && !it.clip.heard) markHeard(it.ch, [it.clip.id]) },
    })
  }, [player, chPrefs.vol, prefs.skipSilence, prefs.lowData, prefs.speed, markHeard])

  const itemOf = useCallback((c: ClipV, ch?: ChannelV | null): PlayItem => ({ api, ch: ch?.id || chIdRef.current || '', chName: ch?.name || data?.channel.name || '', clip: c }), [api, data?.channel.name])
  const playClip = useCallback(async (c: ClipV, opts: { queue?: boolean; at?: number } = {}) => {
    if (!player || !data) return
    unlockAudio()
    if (player.isCurrent(c.id) && opts.at === undefined) { player.toggle(); return }
    const following = opts.queue !== false && prefsRef.current.autoplay
      ? data.clips.filter(x => x.type === 'audio' && !x.heard && !x.mine && x.at > c.at && x.id !== c.id).map(x => itemOf(x, data.channel))
      : []
    try {
      await player.play(itemOf(c, data.channel), { queue: following })
      if (opts.at !== undefined) player.seek(opts.at)
    } catch { toast.error(tNow('vcPttApp.couldnTPlayThe')) }
  }, [player, data, itemOf])
  const playRef = useRef(playClip)
  useEffect(() => { playRef.current = playClip })

  // تشغيلٌ تلقائي لما وصل ولم يُسمع (حين لا شيء يعمل)
  const canAuto = useCallback((prio: boolean, ch: string, direct: boolean) => {
    const p = prefsRef.current
    const st = homeRef.current?.me.s
    if (!prio && (st === 'busy' || st === 'dnd' || !p.autoplay)) return false
    return shouldAlert({ level: levelOf(p.ch[ch]), prio, direct, dnd: dndNow(), solo: p.solo, ch })
  }, [dndNow])
  useEffect(() => {
    if (!data?.clips || data.locked || ps?.cur || talkingRef.current) return
    if (document.visibilityState !== 'visible') return
    const recent = Date.now() - 2 * 60_000
    const fresh = data.clips.filter(c => c.type === 'audio' && !c.heard && !c.mine && !c.pending && Date.parse(c.at) > recent)
    if (!fresh.length || !canAuto(fresh.some(c => c.prio), data.channel.id, data.channel.kind === 'direct')) return
    void playRef.current(fresh[0])
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 📡 رسائل الشبكة ──
  const talkingRef = useRef(false)
  const myClaim = useRef<FloorClaim | null>(null)
  useEffect(() => {
    onMessage.current = (m: SignalMsg) => {
      if (!chId) return
      if (m.t === 'talk') {
        if (mutedPeers.has(m.from)) return
        if (m.text === 'queue') { queue.current.set(m.from, Date.now()); rerender(); return }
        if (m.text === 'unqueue') { queue.current.delete(m.from); rerender(); return }
        if (m.talking) {
          const at = Number(m.at) || Date.now()
          claims.current.set(m.from, { at, prio: prioOf(m.from, m.text) })
          queue.current.delete(m.from)
          if (!talkingRef.current && level !== 'mute') tone('incoming')
          // ✋ تزامنٌ أو مقاطعةٌ أعلى: الأحقّ يبقى، والآخر يتوقّف ويُرسَل ما قاله
          if (talkingRef.current && myClaim.current && mustYield(myClaim.current, [{ peer: m.from, at, prio: prioOf(m.from, m.text) }])) {
            toast(tNow('vcPttApp.tookTheTurn', { v1: m.fromName || tNow('vcPttApp.participant') }), { icon: '📻' })
            void stopRef.current()
          }
        } else {
          claims.current.delete(m.from)
          // 🙋 دوري؟
          const order = queueOrder([...queue.current].map(([peer, at]) => ({ peer, at })))
          if (order[0] && order[0] === myPeer && !talkingRef.current) { tone('turn'); buzz([40, 60, 40]); toast(tNow('vcPttApp.yourTurnNowPress'), { duration: 6000 }) }
        }
        rerender()
        return
      }
      if (m.t !== 'clip' || !m.clip) return
      const peer = vm.snap.peers.find(p => p.id === m.from)
      const heardLive = !!peer?.connected && level !== 'mute' && !peer.mutedByMe
      void loadChannel(chId).then(() => { if (heardLive && m.clip) markHeard(chId, [m.clip]) })
      if (m.text === 'prio') toast(tNow('vcPttApp.emergencyAlertFrom', { v1: peer?.name || tNow('home.management') }), { duration: 6000 })
    }
  })

  // ── 🎙️ الإرسال ──
  const [locked, setLocked] = useState(false)
  const [prio, setPrio] = useState(false)
  const [sending, setSending] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [liveCap, setLiveCap] = useState('')
  const [pending, setPending] = useState<ClipV[]>([])
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; at: number; timer: ReturnType<typeof setTimeout>; warn: ReturnType<typeof setTimeout>; levels: number[]; meter: ReturnType<typeof setInterval>; caps: (() => string) | null } | null>(null)
  const maxMs = home?.limits.maxMs || 60_000
  const snapRef = useRef(vm.snap)
  useEffect(() => { snapRef.current = vm.snap })

  const myBasePrio = ROLE_PRIO[data?.role || 'member'] || 0
  const listenOnly = !!data && (!data.canTalk || myStatus === 'listen')

  const startTalk = useCallback(async () => {
    if (talkingRef.current || !chId || !data || sending || data.locked) return
    unlockAudio()
    if (!data.canTalk) { tone('error'); toast.error(data.mutedUntil !== undefined ? tNow('vcPttApp.youReMutedIn', { v1: data.mutedUntil ? tNow('vcPttApp.until', { v1: fmtTime(new Date(data.mutedUntil), { hour: 'numeric', minute: '2-digit' }) }) : '' }) : tNow('vcPttApp.yourRoleInThis')); return }
    if (myStatus === 'listen') { toast(tNow('vcPttApp.yourStatusIsListen'), { icon: '🎧' }); return }
    // الطارئ (للإدارة) ٣ يقاطع الجميع · المالك ٢ · المشرف ١ · العضو ٠
    const myPrio = prio && data.canEmergency ? 3 : myBasePrio
    const h = floorHolder(othersClaims())
    if (h && !canInterrupt(myPrio, h.prio)) {
      tone('busy'); buzz([60, 40, 60])
      toast(tNow('vcPttApp.isTalkingPressMy', { v1: (h as any).name || tNow('vcPttApp.aColleague') }), { id: 'ptt-busy' })
      return
    }
    talkingRef.current = true
    player?.pause()
    const ok = await vm.enableMic()
    const track = vm.mesh.current?.micTrack()
    if (!ok || !track || !talkingRef.current) {
      talkingRef.current = false
      if (!ok) toast.error(tNow('vcPttApp.allowTheBrowserTo'))
      return
    }
    const at = Date.now()
    myClaim.current = { peer: myPeer, at, prio: myPrio }
    if (inQueue) vm.mesh.current?.setHolding(false, { text: 'unqueue' })
    vm.setHolding(true, { at: String(at), text: prio ? 'prio' : '' })
    tone('permit'); buzz(35)
    try {
      const mime = pickMime()
      const opts: MediaRecorderOptions = mime ? { mimeType: mime, audioBitsPerSecond: recordBitrate(mime, prefsRef.current.lowData) } : {}
      const mr = new MediaRecorder(new MediaStream([track]), opts)
      const chunks: Blob[] = []
      const levels: number[] = []
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      const timer = setTimeout(() => { void stopRef.current() }, maxMs - 250)
      const warn = setTimeout(() => { buzz([30, 30, 30]); tone('incoming') }, Math.max(0, maxMs - 10_000))
      const meter = setInterval(() => levels.push(snapRef.current.myLevel || 0), 100)
      const caps = prefsRef.current.captions ? startCaptions(setLiveCap) : null
      recRef.current = { mr, chunks, at, timer, warn, levels, meter, caps }
      mr.start(250)
    } catch {
      recRef.current = null
      toast.error(tNow('vcPttApp.recordingIsnTSupported'))
    }
  }, [chId, data, sending, myStatus, myBasePrio, prio, othersClaims, tone, buzz, player, vm, myPeer, inQueue, maxMs])

  const sendBlob = useCallback(async (item: StoredOutbox, tempId: string) => {
    let status = 0
    try {
      const res = await fetch(`${api}?${item.query}`, { method: 'POST', headers: { 'content-type': item.contentType, ...(item.headers || {}) }, body: item.body })
      status = res.status
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d?.ok) throw Object.assign(new Error(String(d?.error || res.status)), { status })
      setPending(p => p.filter(x => x.id !== tempId))
      setData(cur => cur && cur.channel.id === item.ch ? { ...cur, clips: [...cur.clips.filter(c => c.id !== d.clip.id), d.clip] } : cur)
      vm.mesh.current?.send({ t: 'clip', clip: d.clip.id, text: d.clip.prio ? 'prio' : '' })
      onPosted?.({ ch: item.ch, prio: !!d.clip.prio })
      return true
    } catch (e: any) {
      if (isRetryable(status) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        await outboxPut({ ...item, nextAt: Date.now() + backoffMs(0) })
        setPending(p => p.map(x => x.id === tempId ? { ...x, pending: 'queued' } : x))
        toast(tNow('vcPttApp.waitingForNetworkIt'), { id: 'ptt-queued' })
      } else {
        setPending(p => p.filter(x => x.id !== tempId))
        toast.error(errText(e))
      }
      return false
    }
  }, [api, vm.mesh, onPosted])

  const stopTalk = useCallback(async () => {
    if (!talkingRef.current) return
    talkingRef.current = false
    myClaim.current = null
    setLocked(false)
    vm.setHolding(false)
    tone('roger'); buzz(25)
    const rec = recRef.current
    recRef.current = null
    setLiveCap('')
    if (!rec || !chId) return
    clearTimeout(rec.timer); clearTimeout(rec.warn); clearInterval(rec.meter)
    const capText = rec.caps ? rec.caps() : ''
    const ms = Math.min(Date.now() - rec.at, maxMs)
    const blob: Blob = await new Promise(res => {
      rec.mr.onstop = () => res(new Blob(rec.chunks, { type: (rec.mr.mimeType || 'audio/webm').split(';')[0] }))
      try { rec.mr.stop() } catch { res(new Blob(rec.chunks, { type: 'audio/webm' })) }
    })
    if (ms < 400 || blob.size < 600) { toast(tNow('vcPttApp.pressAndHoldTo')); return }
    setSending(true)
    try {
      const wasPrio = prio && !!data?.canEmergency
      const an = await analyzeClip(blob, ms, rec.levels)
      const qs = new URLSearchParams({ ch: chId, ms: String(ms) })
      if (wasPrio) qs.set('prio', '1')
      if (an.peaks) qs.set('peaks', an.peaks)
      if (an.trim) { qs.set('ts', String(an.trim[0])); qs.set('te', String(an.trim[1])) }
      if (an.gain) qs.set('gain', String(an.gain))
      if (reply) qs.set('reply', reply.id)
      const tempId = `p${Date.now().toString(36)}`
      const local: ClipV = { id: tempId, _ch: chId, name: tNow('chatX.you'), at: new Date().toISOString(), ms, prio: wasPrio, mine: true, heard: true, type: 'audio', peaks: an.peaks, trim: an.trim, pending: 'sending', ...(reply ? { reply: reply.id } : {}), ...(capText ? { text: capText, cap: 'live' as const } : {}) }
      setPending(p => [...p, local])
      setReply(null); setPrio(false)
      const item: StoredOutbox = {
        id: tempId, ch: chId, api, kind: 'audio', at: Date.now(), tries: 0, nextAt: Date.now(), query: qs.toString(),
        contentType: blob.type || 'audio/webm', ...(capText ? { headers: { 'x-ptt-text': headerText(capText.slice(0, 2000)) } } : {}), body: blob,
        preview: { ms, type: 'audio', ...(capText ? { text: capText } : {}) },
      }
      await sendBlob(item, tempId)
    } finally { setSending(false) }
  }, [vm, tone, buzz, chId, maxMs, prio, data?.canEmergency, reply, api, sendBlob])
  const stopRef = useRef(stopTalk)
  useEffect(() => { stopRef.current = stopTalk })
  const startRef = useRef(startTalk)
  useEffect(() => { startRef.current = startTalk })
  useEffect(() => () => { if (talkingRef.current) void stopRef.current() }, [chId])
  // 🙊 تبويبٌ مخفي = نهاية الإرسال (يُرسَل ما سُجّل حتى الآن، ولا يُفتح المايك وحده عند العودة)
  useEffect(() => {
    const vis = () => { if (document.visibilityState === 'hidden' && talkingRef.current) void stopRef.current() }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])
  useEffect(() => {
    if (!vm.snap.transmitting) { setElapsed(0); return }
    const at = Date.now()
    const t = setInterval(() => setElapsed(Date.now() - at), 200)
    return () => clearInterval(t)
  }, [vm.snap.transmitting])

  // 🙋 دوري
  const toggleQueue = useCallback(() => {
    if (!myPeer) return
    if (inQueue) { queue.current.delete(myPeer); vm.mesh.current?.setHolding(false, { text: 'unqueue' }) }
    else { queue.current.set(myPeer, Date.now()); vm.mesh.current?.setHolding(false, { text: 'queue' }); toast(tNow('vcPttApp.youReInThe')) }
    rerender()
  }, [myPeer, inQueue, vm.mesh, rerender])

  // ⌨️ مفتاح التكلّم (المسافة افتراضياً — قابلٌ للتغيير)
  useEffect(() => {
    if (!chId || admin || sheet) return
    const key = prefs.hotkey || 'Space'
    const down = (e: KeyboardEvent) => {
      if (e.code !== key || e.repeat || isTypingTarget(e.target)) return
      if (key === 'Space' && (e.target as HTMLElement)?.closest?.('button,[role="button"],a,[role="slider"]')) return
      e.preventDefault(); void startRef.current()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code !== key || locked) return
      if (talkingRef.current) { e.preventDefault(); void stopRef.current() }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [chId, admin, sheet, locked, prefs.hotkey])

  // 🎧 زرّ السمّاعة = تكلّم (Media Session) — حين لا يُشغَّل شيء
  useEffect(() => {
    if (!prefs.headset || !chId || ps?.cur) return
    const ms = (navigator as any).mediaSession
    if (!ms) return
    // صوتٌ صامت يُبقي جلسة الوسائط حيّة كي تصل أزرار السمّاعة للصفحة
    const silent = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=')
    silent.loop = true
    void silent.play().catch(() => {})
    const toggle = () => { if (talkingRef.current) void stopRef.current(); else { setLocked(true); void startRef.current() } }
    try { ms.setActionHandler('play', toggle); ms.setActionHandler('pause', toggle); ms.playbackState = 'paused' } catch { /* */ }
    return () => { silent.pause(); try { ms.setActionHandler('play', null); ms.setActionHandler('pause', null) } catch { /* */ } }
  }, [prefs.headset, chId, !!ps?.cur]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 📤 الطابور دون اتصال ──
  useEffect(() => {
    let alive = true
    const load = () => outboxAll().then(items => { if (!alive) return; setPending(p => [...p.filter(x => x.pending === 'sending'), ...items.map(i => ({ id: i.id, name: tNow('chatX.you'), at: new Date(i.at).toISOString(), ms: i.preview?.ms || 0, prio: false, mine: true, heard: true, type: (i.preview?.type || 'audio') as ClipV['type'], ...(i.preview?.text ? { text: i.preview.text } : {}), pending: 'queued' as const, _ch: i.ch } as ClipV))]) }).catch(() => {})
    const flush = () => void outboxFlush((it, clip: any) => {
      setPending(p => p.filter(x => x.id !== it.id))
      if (clip && chIdRef.current === it.ch) setData(cur => cur ? { ...cur, clips: [...cur.clips.filter(c => c.id !== clip.id), clip] } : cur)
      if (clip?.id) vm.mesh.current?.send({ t: 'clip', clip: clip.id, text: '' })
    }).then(n => { if (n) { toast.success(tNow('vcPttApp.sentFromTheQueue', { v1: n.toLocaleString(intlTag()) })); void loadHome() } load() })
    load()
    flush()
    window.addEventListener('online', flush)
    const t = setInterval(flush, 20_000)
    return () => { alive = false; window.removeEventListener('online', flush); clearInterval(t) }
  }, [loadHome]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── ✍️ نصّ · 🖼️ صورة · 📍 موقع ──
  const [text, setText] = useState('')
  const imgRef = useRef<HTMLInputElement | null>(null)
  const sendText = useCallback(async () => {
    const t = text.trim()
    if (!t || !chId) return
    const tempId = `p${Date.now().toString(36)}`
    setPending(p => [...p, { id: tempId, _ch: chId, name: tNow('chatX.you'), at: new Date().toISOString(), ms: 0, prio: false, mine: true, heard: true, type: 'text', text: t, pending: 'sending', ...(reply ? { reply: reply.id } : {}) }])
    setText(''); setReply(null)
    await sendBlob({ id: tempId, ch: chId, api, kind: 'text', at: Date.now(), tries: 0, nextAt: Date.now(), query: '', contentType: 'application/json', body: JSON.stringify({ action: 'text', ch: chId, text: t, ...(reply ? { reply: reply.id } : {}) }), preview: { type: 'text', text: t } }, tempId)
  }, [text, chId, reply, api, sendBlob])
  const sendImage = useCallback(async (f: File) => {
    if (!chId) return
    const c = await compressImage(f)
    if (!c) { toast.error(tNow('vcPttApp.couldnTReadThe')); return }
    if (c.blob.size > (home?.limits.maxImage || 2_500_000)) { toast.error(tNow('vcPttApp.theImageIsLarger')); return }
    const tempId = `p${Date.now().toString(36)}`
    const cap = text.trim().slice(0, 500)
    setPending(p => [...p, { id: tempId, _ch: chId, name: tNow('chatX.you'), at: new Date().toISOString(), ms: 0, prio: false, mine: true, heard: true, type: 'image', img: { w: c.w, h: c.h }, pending: 'sending', ...(cap ? { text: cap } : {}) }])
    setText(''); setReply(null)
    const qs = new URLSearchParams({ ch: chId, w: String(c.w), h: String(c.h), ...(reply ? { reply: reply.id } : {}) })
    await sendBlob({ id: tempId, ch: chId, api, kind: 'image', at: Date.now(), tries: 0, nextAt: Date.now(), query: qs.toString(), contentType: 'image/jpeg', ...(cap ? { headers: { 'x-ptt-text': headerText(cap) } } : {}), body: c.blob, preview: { type: 'image', ...(cap ? { text: cap } : {}) } }, tempId)
  }, [chId, text, reply, api, sendBlob, home?.limits.maxImage])
  const sendLocation = useCallback(() => {
    setSheet(null)
    if (!chId || !navigator.geolocation) { toast.error(tNow('vcPttApp.locationIsnTAvailable')); return }
    const id = toast.loading(tNow('vcPttApp.findingYourLocation'))
    navigator.geolocation.getCurrentPosition(pos => {
      toast.dismiss(id)
      const tempId = `p${Date.now().toString(36)}`
      const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }
      setPending(p => [...p, { id: tempId, _ch: chId, name: tNow('chatX.you'), at: new Date().toISOString(), ms: 0, prio: false, mine: true, heard: true, type: 'loc', loc, pending: 'sending' }])
      void sendBlob({ id: tempId, ch: chId, api, kind: 'loc', at: Date.now(), tries: 0, nextAt: Date.now(), query: '', contentType: 'application/json', body: JSON.stringify({ action: 'loc', ch: chId, ...loc, ...(reply ? { reply: reply.id } : {}) }), preview: { type: 'loc' } }, tempId)
      setReply(null)
    }, () => { toast.dismiss(id); toast.error(tNow('vcPttApp.locationNotAllowed')) }, { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 })
  }, [chId, api, reply, sendBlob])

  // ── 👍 ⭐ ✅ أفعال الرسائل ──
  const patchClip = useCallback((id: string, fn: (c: ClipV) => ClipV) => setData(d => d ? { ...d, clips: d.clips.map(c => c.id === id ? fn(c) : c) } : d), [])
  const actions: TimelineActions = useMemo(() => ({
    onPlay: c => void playClip(c),
    onSeek: (c, f) => { if (player?.isCurrent(c.id)) player.seek(f); else void playClip(c, { at: f, queue: false }) },
    onReply: c => { setReply(c); document.getElementById('ptt-text')?.focus() },
    onReact: (c, e) => {
      patchClip(c.id, x => {
        const rx = [...(x.rx || [])]
        const i = rx.findIndex(r => r.e === e)
        if (i >= 0) { const r = rx[i]; rx[i] = { ...r, n: r.n + (r.me ? -1 : 1), me: !r.me }; if (!rx[i].n) rx.splice(i, 1) } else rx.push({ e, n: 1, me: true })
        return { ...x, rx }
      })
      void postJson(api, { action: 'react', ch: chIdRef.current, clip: c.id, e }).catch(err => toast.error(errText(err)))
    },
    onStar: c => { patchClip(c.id, x => ({ ...x, star: !x.star })); void postJson(api, { action: 'star', ch: chIdRef.current, clip: c.id }).catch(() => {}) },
    onUnheard: c => {
      const ch = chIdRef.current!
      if (c.heard) { patchClip(c.id, x => ({ ...x, heard: false })); void postJson(api, { action: 'unheard', ch, ids: [c.id] }).then(() => void loadHome()).catch(() => {}) }
      else markHeard(ch, [c.id])
    },
    onAck: c => { patchClip(c.id, x => ({ ...x, acked: true, acks: (x.acks || 0) + 1 })); void postJson(api, { action: 'ack', ch: chIdRef.current, clip: c.id }).then(() => toast.success(tNow('vcPttApp.alertAcknowledged'))).catch(e => toast.error(errText(e))) },
    ...(data?.ai ? { onTranscribe: (c: ClipV) => {
      const id = toast.loading(tNow('vcPttApp.transcribing'))
      void postJson<{ text: string }>(api, { action: 'transcribe', ch: chIdRef.current, clip: c.id }).then(r => { toast.dismiss(id); patchClip(c.id, x => ({ ...x, text: r.text, cap: 'ai' })) }).catch(e => { toast.dismiss(id); toast.error(errText(e)) })
    } } : {}),
    ...(data?.mod ? {
      onDelete: (c: ClipV) => { setSelMode(true); setSel(new Set([c.id])); toast(tNow('vcPttApp.selectThenLongPress'), { icon: '🗑️' }) },
      onPin: (c: ClipV) => void postJson(api, { action: 'pin', ch: chIdRef.current, clip: c.id, ...(c.text ? { text: c.text } : {}) }).then(() => { toast.success(tNow('vcPttApp.pinned')); if (chIdRef.current) void loadChannel(chIdRef.current) }).catch(e => toast.error(errText(e))),
      onMuteUser: (c: ClipV) => void postJson(api, { action: 'mute', ch: chIdRef.current, u: c.u, minutes: 60 }).then(() => { toast.success(tNow('vcPttApp.mutedForAnHour', { name: c.name })); if (chIdRef.current) void loadChannel(chIdRef.current) }).catch(e => toast.error(errText(e))),
    } : {}),
  }), [playClip, player, patchClip, api, markHeard, loadHome, loadChannel, data?.ai, data?.mod])

  // ── 📡 وضع المسح: أيّ قناةٍ في القائمة وصلها جديد تُشغَّل (الطارئ أولاً) ──
  const scanSeen = useRef(new Map<string, string>())
  useEffect(() => {
    if (!home || !prefs.scanOn || !prefs.scan.length || ps?.cur || talkingRef.current) return
    const cands = home.channels.filter(c => !c.locked && c.unread > 0 && c.last && c.id !== chId && (scanSeen.current.get(c.id) || '') < (c.last || ''))
      .map(c => ({ ch: c.id, at: c.last!, prio: home.alerts.some(a => a.ch === c.id) }))
    const pick = scanPick(cands, prefs.scan)
    if (!pick || !canAuto(pick.prio, pick.ch, false)) return
    scanSeen.current.set(pick.ch, pick.at)
    const chv = home.channels.find(c => c.id === pick.ch)!
    void getJson<ChannelData>(`${api}?ch=${encodeURIComponent(pick.ch)}`).then(d => {
      const items = d.clips.filter(c => c.type === 'audio' && !c.heard && !c.mine).slice(-10).map(c => ({ api, ch: chv.id, chName: chv.name, clip: c }))
      if (items.length && player && !player.state.cur) { toast(`📡 ${chv.name}`, { icon: chv.emoji }); void player.play(items[0], { queue: items.slice(1) }).catch(() => {}) }
    }).catch(() => {})
  }, [home]) // eslint-disable-line react-hooks/exhaustive-deps

  // 📞 النداءات للحسابات الخارجية (الموظف تصله من محرّك القشرة على أي صفحة)
  useEffect(() => {
    if (isEmpApi || !home?.pings?.length) return
    let seen: string[] = []
    try { seen = JSON.parse(sessionStorage.getItem('ptt:pings-seen') || '[]') } catch { /* */ }
    const fresh = home.pings.filter(p => !seen.includes(p.id))
    if (!fresh.length) return
    try { sessionStorage.setItem('ptt:pings-seen', JSON.stringify([...seen, ...fresh.map(p => p.id)].slice(-100))) } catch { /* */ }
    if (!dndNow()) { tone('ping'); buzz([80, 60, 80]) }
    toast(tNow('vcPttApp.isCallingYou', { from: fresh[0].from, v2: fresh[0].chName ? tNow('vcPttApp.in', { chName: fresh[0].chName }) : '' }), { duration: 8000 })
  }, [home?.pings]) // eslint-disable-line react-hooks/exhaustive-deps

  // 📞 بعد نداءٍ ناجح: تنبيهٌ بلا محتوى لبقيّة المتصفّحات (المنادى يرنّ فوراً لا بعد دقيقتين)
  useEffect(() => {
    const on = () => onPosted?.({ ch: chIdRef.current || '', prio: false, ping: true })
    window.addEventListener('ptt:pinged', on)
    return () => window.removeEventListener('ptt:pinged', on)
  }, [onPosted])

  // ── العرض ──
  // ثابتٌ بين رسمات مقياس الصوت (٨/ث): السجلّ لا يُعاد رسمه إلا لتغيّر المشغّل
  const playingInfo = useMemo(() => ({ id: ps?.cur?.clip.id || null, on: !!ps?.playing, loading: !!ps?.loading, progress: ps?.dur ? Math.min(1, ps.pos / ps.dur) : 0, speed: prefs.speed }),
    [ps?.cur?.clip.id, ps?.playing, ps?.loading, ps?.pos, ps?.dur, prefs.speed])
  const toggleSel = useCallback((id: string) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])
  const allCh = useMemo(() => [...(home?.channels || []), ...(home?.directs || [])], [home])
  const channel = data?.channel || allCh.find(c => c.id === chId) || null
  const clips = useMemo(() => {
    if (!data?.clips) return []
    const mine = pending.filter(p => p._ch === data.channel.id)
    return [...data.clips, ...mine.filter(p => !data.clips.some(c => c.id === p.id))]
  }, [data, pending])
  const unheard = data?.clips?.filter(c => !c.heard && !c.mine).length || 0
  const live = vm.snap.status === 'live'
  const speakers = useMemo(() => vm.snap.peers.filter(p => (p.talking || p.speaking) && !mutedPeers.has(p.id)), [vm.snap.peers, mutedPeers])
  const lastOther = useMemo(() => [...(data?.clips || [])].reverse().find(c => c.type === 'audio' && !c.mine), [data?.clips])
  const shown = useMemo(() => {
    const s = q.trim()
    const f = (list: ChannelV[]) => (s ? list.filter(c => c.name.includes(s) || (c.dept || '').includes(s) || (c.shoot?.client || '').includes(s)) : list)
    const byLast = (a: ChannelV, b: ChannelV) => (b.last || '').localeCompare(a.last || '')
    return { channels: f(home?.channels || []), directs: f([...(home?.directs || [])].sort(byLast)) }
  }, [home, q])

  if (!home) {
    return (
      <div className="grid min-h-[50vh] place-items-center" dir={uiDir}>
        {homeErr ? <p className="text-sm font-bold text-slate-500 dark:text-slate-400">{homeErr}</p>
          : <Loader2 className="h-7 w-7 animate-spin text-violet-500" aria-label={tr('vcPttApp.loading')} />}
      </div>
    )
  }

  if (admin && home.me.manage) {
    return (
      <div dir={uiDir} className="mx-auto max-w-5xl">
        <PttAdmin api={api} onClose={() => { setAdmin(false); void loadHome() }} />
      </div>
    )
  }

  const tint = colorOf(channel || undefined)
  const transmitting = vm.snap.transmitting
  const st = STATUS[myStatus] || STATUS.available

  return (
    <div dir={uiDir} className="mx-auto flex h-[calc(100dvh-8.5rem)] min-h-[32rem] max-w-6xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      {/* ── 🗂️ القنوات ── */}
      <aside className={cn('flex w-full shrink-0 flex-col border-e border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900 md:w-80', chId && 'hidden md:flex')} aria-label={tr('vcPttApp.channels')}>
        <div className="relative overflow-hidden px-4 pb-3 pt-4">
          <div className="pointer-events-none absolute -end-10 -top-16 h-40 w-40 rounded-full bg-violet-400/20 blur-3xl dark:bg-violet-500/20" aria-hidden />
          <div className="relative flex items-center gap-2.5">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/30"><Radio className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-black leading-snug text-slate-900 dark:text-white">{title}</h1>
              <button type="button" onClick={() => setSheet('settings')} className="flex max-w-full items-center gap-1.5 text-[0.75rem] font-bold text-slate-600 hover:text-violet-700 dark:text-slate-300 dark:hover:text-violet-300" aria-label={tr('vcPttApp.yourStatusChangeIt', { label: st.label })}>
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', st.dot)} aria-hidden />
                <span className="truncate">{st.label}{home.me.t ? ` · ${home.me.t}` : ''}</span>
                {prefs.dnd.on && inDnd(prefs.dnd, minuteNow()) && <span className="shrink-0 rounded bg-rose-100 px-1 text-[0.625rem] font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-200">🌙</span>}
                {prefs.scanOn && <Radar className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label={tr('vcPttApp.scanningIsOn')} />}
              </button>
            </div>
            {home.features.dm && (
              <IconBtn label={tr('vcPttApp.directChatOrGroup')} onClick={() => setSheet('contacts')}><MessageCirclePlus className="h-5 w-5" /></IconBtn>
            )}
            <IconBtn label={tr('shell.settings')} onClick={() => setSheet('settings')}><Settings2 className="h-5 w-5" /></IconBtn>
            {home.me.manage && <IconBtn label={tr('vcPttApp.manageChannels')} onClick={() => setAdmin(true)}><KeyRound className="h-5 w-5" /></IconBtn>}
          </div>
          <label className="relative mt-3 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <Search className="h-4 w-4 text-slate-400" aria-hidden />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('vcPttApp.searchChannelsAndChats')} aria-label={tr('vcPttApp.searchChannels')}
              className="h-10 min-w-0 flex-1 bg-transparent text-[0.8125rem] font-bold text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100" />
          </label>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2 pb-4">
          {shown.channels.length === 0 && shown.directs.length === 0 && (
            <p className="px-4 py-10 text-center text-sm font-bold text-slate-500 dark:text-slate-400">{q ? tr('uiX.noResults') : tr('vcPttApp.noChannelsAvailableTo')}</p>
          )}
          {shown.channels.map(c => <ChannelRow key={c.id} c={c} on={c.id === chId} prefs={prefs} onClick={() => setChId(c.id)} />)}
          {shown.directs.length > 0 && <p className="px-3 pb-1 pt-4 text-[0.6875rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttApp.directMessages')}</p>}
          {shown.directs.map(c => <ChannelRow key={c.id} c={c} on={c.id === chId} prefs={prefs} onClick={() => setChId(c.id)} />)}
        </nav>
        {footer}
      </aside>

      {/* ── 📻 القناة ── */}
      <section className={cn('relative flex min-w-0 flex-1 flex-col', !chId && 'hidden md:flex')} aria-label={channel ? tr('vcPttApp.channel', { name: channel.name }) : tr('vcPttApp.channel2')}>
        {!channel ? (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div>
              <Headphones className="mx-auto h-10 w-10 text-violet-400" />
              <p className="mt-3 text-sm font-bold text-slate-500 dark:text-slate-400">{tr('vcPttApp.pickAChannelTo')}</p>
            </div>
          </div>
        ) : data?.locked ? (
          <JoinPanel api={api} channel={channel} locked={data.locked} onBack={() => setChId(null)} onJoined={() => { void loadHome(); void loadChannel(channel.id) }} />
        ) : (
          <>
            {/* الرأس */}
            <header className="flex items-center gap-2 border-b border-slate-200 px-2 py-2 dark:border-slate-700 sm:px-3">
              <IconBtn label={tr('vcPttApp.channels')} className="md:hidden" onClick={() => setChId(null)}><ChevronRight className="h-5 w-5" /></IconBtn>
              <button type="button" onClick={() => setSheet('info')} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-1 py-1 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60" aria-label={tr('vcPttApp.infoFor', { name: channel.name })}>
                <span className={cn('relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-xl shadow-sm', tint.bg)} aria-hidden>
                  {channel.emoji}
                  {live && <span className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-black text-slate-900 dark:text-white">{channel.name}</span>
                  <span className="flex items-center gap-1.5 truncate text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">
                    {live ? <>{tr('vcPttApp.present')} <bdi>{(vm.snap.peers.length + 1).toLocaleString(intlTag())}</bdi></> : vm.snap.status === 'full' ? tr('vcPttApp.liveIsFullMessages') : tr('vcPttApp.connecting')}
                    {data && <> · <Users className="inline h-3 w-3" aria-hidden /> <bdi>{data.memberCount.toLocaleString(intlTag())}</bdi></>}
                    {channel.shoot && <> · 🎬 {channel.shoot.date || ''} {channel.shoot.time || ''}</>}
                    {!channel.shoot && <> · {KIND_LABEL[channel.kind] || ''}</>}
                  </span>
                </span>
              </button>
              <PresenceStack peers={vm.snap.peers} />
              <IconBtn label={level === 'mute' ? tr('vcPttApp.unmuteChannel') : tr('vcPttApp.muteChannel')} pressed={level === 'mute'}
                onClick={() => setPrefs(p => ({ ...p, ch: { ...p.ch, [channel.id]: { ...p.ch[channel.id], muted: !(p.ch[channel.id]?.muted || p.ch[channel.id]?.level === 'mute'), level: (p.ch[channel.id]?.muted || p.ch[channel.id]?.level === 'mute') ? 'prio' : 'mute' } } }))}
                className={level === 'mute' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300' : ''}>
                {level === 'mute' ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </IconBtn>
              <IconBtn label={tr('vcPttApp.channelInfoAndMembers')} onClick={() => setSheet('info')}><Info className="h-5 w-5" /></IconBtn>
            </header>

            {/* أدوات الاستماع */}
            <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap border-b border-slate-100 px-3 py-1.5 text-[0.75rem] font-bold [scrollbar-width:none] dark:border-slate-800 sm:flex-wrap">
              <button type="button" onClick={() => setFindOpen(o => !o)} aria-expanded={findOpen} aria-label={tr('vcPttApp.searchAndFilter')} className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-lg sm:hidden', findOpen ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200' : 'text-slate-500 dark:text-slate-400')}><Search className="h-4 w-4" /></button>
              <div className="flex shrink-0 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800" role="radiogroup" aria-label={tr('vcPttApp.playbackSpeed')}>
                {SPEEDS.map(s => (
                  <button key={s} type="button" role="radio" aria-checked={prefs.speed === s} onClick={() => setPrefs(p => ({ ...p, speed: s }))}
                    className={cn('rounded-lg px-1.5 py-1 transition', prefs.speed === s ? 'bg-white text-violet-700 shadow-sm dark:bg-slate-700 dark:text-violet-200' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100')}>
                    <bdi>{s}×</bdi>
                  </button>
                ))}
              </div>
              <Pill on={prefs.autoplay} onClick={() => setPrefs(p => ({ ...p, autoplay: !p.autoplay }))}>{tr('vcPttApp.auto')}</Pill>
              <Pill on={prefs.skipSilence} onClick={() => setPrefs(p => ({ ...p, skipSilence: !p.skipSilence }))}>{tr('vcPttApp.skipSilence')}</Pill>
              {lastOther && <Pill on={false} onClick={() => { if (player && lastOther) { unlockAudio(); void player.replay(itemOf(lastOther, channel)).catch(() => toast.error(tr('vcPttApp.couldnTPlay'))) } }}><RotateCcw className="inline h-3.5 w-3.5" /> {tr('vcPttApp.replayLastMessage')}</Pill>}
              {data?.mod && (
                <Pill on={selMode} danger onClick={() => { setSelMode(m => !m); setSel(new Set()) }}><Trash2 className="inline h-3.5 w-3.5" /> {tr('common.delete')}</Pill>
              )}
              {unheard > 0 && (
                <button type="button" onClick={() => { if (!chId) return; void postJson(api, { action: 'heard_all', ch: chId }).then(() => { setData(d => d ? { ...d, clips: d.clips.map(c => ({ ...c, heard: true })) } : d); setHome(h => h ? { ...h, channels: h.channels.map(c => c.id === chId ? { ...c, unread: 0 } : c), directs: h.directs.map(c => c.id === chId ? { ...c, unread: 0 } : c) } : h) }).catch(() => toast.error(tr('vcPttApp.failed'))) }}
                  className="flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:ms-auto">
                  <CheckCheck className="h-3.5 w-3.5" /> {tr('vcPttApp.heardAll')}<bdi>{unheard.toLocaleString(intlTag())}</bdi>)
                </button>
              )}
            </div>

            {/* 📌 الإعلان المثبّت */}
            {data?.pinned && <Pinned p={data.pinned} onJump={id => setFocusClip(id)} />}

            {/* 🗑️ شريط الحذف — المشرفون، والحذف بضغطٍ مطوّل */}
            {selMode && data?.mod && data && (
              <div className="flex flex-wrap items-center gap-2 border-b border-rose-100 bg-rose-50/70 px-3 py-2 text-[0.75rem] font-bold dark:border-rose-500/20 dark:bg-rose-500/10 sm:px-4">
                <span className="text-rose-800 dark:text-rose-200">{tr('vcPttApp.selectRecordingsDeletionIs')}</span>
                <button type="button" onClick={() => setSel(s => s.size === data.clips.length ? new Set() : new Set(data.clips.map(c => c.id)))}
                  className="rounded-xl px-2.5 py-1 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800">
                  {sel.size === data.clips.length && sel.size > 0 ? tr('vcPttApp.clearSelection') : tr('vcPttApp.selectAll')}
                </button>
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  <HoldToConfirmButton size="sm" disabled={!sel.size} label={tr('vcPttApp.deleteSelected', { v1: sel.size.toLocaleString(intlTag()) })} confirmedLabel={tr('vcPttApp.deleted')}
                    onConfirm={() => void removeClips([...sel])} />
                  {home.me.manage && <HoldToConfirmButton size="sm" disabled={!data.clips.length} label={tr('vcPttApp.clearAllChannelRecordings')} confirmedLabel={tr('vcPttApp.cleared')}
                    onConfirm={() => void removeClips(null)} />}
                </div>
              </div>
            )}

            {/* 🔴 من يتكلّم الآن + الدور */}
            {(speakers.length > 0 && level !== 'mute') || queueList.length > 0 ? (
              <div className="mx-3 mt-2 space-y-1.5 sm:mx-4" aria-live="polite">
                {speakers.length > 0 && level !== 'mute' && (
                  <div className={cn('flex items-center gap-3 rounded-2xl px-4 py-2 text-white shadow-lg motion-safe:animate-[pttUp_.18s_ease-out]',
                    holder && holder.prio >= 3 ? 'bg-gradient-to-l from-rose-600 to-red-700 shadow-rose-500/30' : 'bg-gradient-to-l from-rose-500 to-fuchsia-600 shadow-rose-500/25')}>
                    <span className="relative flex h-3 w-3" aria-hidden><span className="absolute inset-0 rounded-full bg-white motion-safe:animate-ping" /><span className="relative h-3 w-3 rounded-full bg-white" /></span>
                    <p className="min-w-0 flex-1 truncate text-[0.8125rem] font-black">{holder && holder.prio >= 3 ? '🚨 ' : ''}{speakers.map(s => s.name).join(tNow('tailUi.listSep'))} {tr('vcPttApp.talkingNow')}</p>
                    <LiveBars level={Math.max(...speakers.map(s => s.level), 0.3)} />
                  </div>
                )}
                {queueList.length > 0 && (
                  <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-[0.75rem] font-black text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
                    <Hand className="h-3.5 w-3.5" /> {tr('vcPttApp.queue')} {queueList.map(nameOfPeer).join(` ${fwdArrow()} `)}
                  </p>
                )}
              </div>
            ) : null}

            {/* 📼 السجلّ + 🎙️ زرّ الكلام (جنباً إلى جنب في الوضع الأفقي القصير) */}
            <div className="flex min-h-0 flex-1 flex-col [@media(orientation:landscape)_and_(max-height:540px)]:flex-row">
              {!data ? <div className="grid flex-1 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-violet-500" /></div> : (
                <PttTimeline api={api} data={data} clips={clips} playing={playingInfo} actions={actions} reactions={data.reactions}
                  selectMode={selMode} selected={sel} focusId={focusClip} onToggleSel={toggleSel} findOpen={findOpen} />
              )}

              <footer className="relative shrink-0 border-t border-slate-200 bg-gradient-to-t from-violet-50/80 to-white pb-[calc(env(safe-area-inset-bottom)+0.5rem)] dark:border-slate-700 dark:from-slate-900 dark:to-slate-900 [@media(orientation:landscape)_and_(max-height:540px)]:w-72 [@media(orientation:landscape)_and_(max-height:540px)]:border-s [@media(orientation:landscape)_and_(max-height:540px)]:border-t-0 [@media(orientation:landscape)_and_(max-height:540px)]:overflow-y-auto">
                {ps?.cur && <PlayerBar ps={ps} speed={prefs.speed} onSpeed={s => setPrefs(p => ({ ...p, speed: s }))} />}

                {reply && (
                  <div className="mx-3 mt-2 flex items-center gap-2 rounded-xl border-s-4 border-violet-500 bg-violet-50 px-3 py-1.5 dark:bg-violet-500/10">
                    <Reply className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[0.75rem] font-bold text-violet-900 dark:text-violet-100">{tr('vcPttApp.replyTo')} {reply.mine ? tr('vcPttApp.yourMessage') : reply.name}: {reply.type === 'audio' ? `🎙️ ${fmtDur(reply.ms)}` : reply.type === 'image' ? '🖼️' : reply.type === 'loc' ? '📍' : (reply.text || '').slice(0, 50)}</span>
                    <button type="button" onClick={() => setReply(null)} aria-label={tr('vcPttApp.cancelReply')} className="grid h-7 w-7 place-items-center rounded-lg text-violet-700 hover:bg-violet-100 dark:text-violet-200 dark:hover:bg-violet-500/20"><X className="h-4 w-4" /></button>
                  </div>
                )}

                {/* الحاسوب العريض: الكتابة وزرّ الكلام في صفٍّ واحد — مساحةٌ أكبر للسجلّ */}
                <div className="lg:flex lg:items-center lg:gap-2 lg:px-2">
                {!listenOnly && (
                  <div className="flex items-center gap-1.5 px-3 pt-2 lg:order-last lg:flex-1 lg:px-1 lg:pt-3">
                    <input ref={imgRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void sendImage(f) }} />
                    <IconBtn label={tr('vcPttApp.sendImage')} onClick={() => imgRef.current?.click()}><ImageIcon className="h-5 w-5" /></IconBtn>
                    <IconBtn label={tr('vcPttApp.shareYourLocation')} onClick={() => setSheet('loc')}><MapPin className="h-5 w-5" /></IconBtn>
                    <label className="flex min-w-0 flex-1 items-center rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-violet-400 dark:border-slate-700 dark:bg-slate-800">
                      <input id="ptt-text" value={text} onChange={e => setText(e.target.value.slice(0, home.limits.maxText || 1000))} maxLength={home.limits.maxText || 1000}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendText() } }}
                        placeholder={tr('vcPttApp.typeAMessage')} aria-label={tr('vcPttApp.textMessage')} dir="auto"
                        className="h-10 min-w-0 flex-1 bg-transparent text-[0.875rem] font-bold text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100" />
                    </label>
                    {text.trim() && <IconBtn label={tr('vcPttApp.send')} onClick={() => void sendText()} className="bg-violet-600 text-white hover:bg-violet-500 hover:text-white dark:text-white"><Send className="h-5 w-5 -scale-x-100" /></IconBtn>}
                  </div>
                )}

                <div className="flex items-center justify-center gap-5 px-4 pt-2 sm:pt-3 lg:gap-3 lg:px-1">
                  <button type="button" disabled={listenOnly} onClick={() => { unlockAudio(); if (locked && talkingRef.current) { void stopTalk() } else { setLocked(true); void startTalk() } }}
                    aria-pressed={locked} aria-label={locked ? tr('vcPttApp.endLockedTalk') : tr('vcPttApp.talkHandsFreeLock')} title={tr('vcPttApp.lockTalk')}
                    className={cn('grid h-12 w-12 place-items-center rounded-full border transition disabled:opacity-40',
                      locked ? 'border-rose-300 bg-rose-50 text-rose-600 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300' : 'border-slate-200 bg-white text-slate-500 hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-violet-300')}>
                    {locked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
                  </button>
                  <TalkButton
                    active={transmitting} level={vm.snap.myLevel} sending={sending} disabled={!live || listenOnly}
                    busyBy={holder ? holder.name : undefined} locked={locked} prio={prio} progress={transmitting ? elapsed / maxMs : 0}
                    listenOnly={listenOnly}
                    onDown={() => { if (!locked) void startTalk() }}
                    onUp={() => { if (!locked) void stopTalk() }}
                    onTapWhileLocked={() => { if (locked) void stopTalk() }}
                  />
                  {holder && !transmitting && !listenOnly ? (
                    <button type="button" onClick={toggleQueue} aria-pressed={inQueue} aria-label={inQueue ? tr('vcPttApp.leaveTheQueue') : tr('vcPttApp.myTurnTellMe')}
                      className={cn('grid h-12 w-12 place-items-center rounded-full border transition',
                        inQueue ? 'border-amber-400 bg-amber-100 text-amber-800 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-100' : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                      <Hand className="h-5 w-5" />
                    </button>
                  ) : data?.canEmergency ? (
                    <button type="button" onClick={() => setPrio(p => !p)} aria-pressed={prio} aria-label={tr('vcPttApp.emergencyAlert')} title={tr('vcPttApp.anEmergencyAlertThat')}
                      className={cn('grid h-12 w-12 place-items-center rounded-full border transition',
                        prio ? 'border-rose-500 bg-rose-600 text-white shadow-lg shadow-rose-500/40' : 'border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-rose-300')}>
                      <Siren className="h-5 w-5" />
                    </button>
                  ) : <span className="h-12 w-12" aria-hidden />}
                </div>
                </div>
                <p className="mt-2 min-h-[1.25rem] px-4 text-center text-[0.75rem] font-bold text-slate-500 dark:text-slate-400" aria-live="polite">
                  {transmitting ? <>{tr('vcPttApp.onAir2')} <bdi dir="ltr">{fmtDur(elapsed)}</bdi> / <bdi dir="ltr">{fmtDur(maxMs)}</bdi>{locked ? tr('vcPttApp.pressTheButtonTo') : ''}</>
                    : sending ? tr('vcPttApp.sending')
                      : listenOnly ? (data?.mutedUntil !== undefined ? tr('vcPttApp.youReMutedHere') : tr('vcPttApp.listenOnly'))
                        : prio ? tr('vcPttApp.theNextMessageIs')
                          : holder ? tr('vcPttApp.isTalking', { name: holder.name, v2: inQueue ? tr('vcPttApp.youReInThe2') : tr('vcPttApp.pressToTakeYour') })
                            : tr('vcPttApp.pressAndHoldTo2', { v1: prefs.hotkey === 'Space' ? tr('vcPttApp.space') : prefs.hotkey })}
                </p>
                {liveCap && <p className="mx-4 mt-1 line-clamp-2 rounded-xl bg-slate-100 px-3 py-1.5 text-center text-[0.75rem] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="auto">💬 {liveCap}</p>}
              </footer>
            </div>
          </>
        )}
      </section>

      {/* النوافذ (تُحمَّل عند فتحها) */}
      {sheet === 'settings' && <SettingsSheet open onClose={() => setSheet(null)} prefs={prefs} setPrefs={setPrefs} channels={home.channels} status={{ s: myStatus, t: home.me.t }} onStatus={setStatus} />}
      {sheet === 'info' && data && !data.locked && <ChannelInfoSheet open onClose={() => setSheet(null)} api={api} data={data} prefs={prefs} setPrefs={setPrefs} isEmp={home.me.kind === 'emp'} manage={home.me.manage} onChanged={() => chId && void loadChannel(chId)} onLeft={() => { setSheet(null); setChId(null); void loadHome() }} />}
      {sheet === 'contacts' && <ContactsSheet open onClose={() => setSheet(null)} api={api} onOpened={c => { setHome(h => h && !h.directs.some(x => x.id === c.id) ? { ...h, directs: [c, ...h.directs] } : h); setChId(c.id) }} />}
      {sheet === 'onboard' && <OnboardingSheet open onClose={() => { setSheet(null); setPrefs(p => ({ ...p, onboarded: true })) }} hotkey={prefs.hotkey} />}
      <Sheet open={sheet === 'loc'} onClose={() => setSheet(null)} title={tr('vcPttApp.shareYourLocation2')}>
        <div className="space-y-3 py-3">
          <p className="text-[0.875rem] font-bold leading-relaxed text-slate-700 dark:text-slate-200">{tr('vcPttApp.yourCurrentLocationWill')} <b>{tr('vcPttApp.once')}</b> {tr('vcPttApp.to')}{channel?.name}{tr('vcPttApp.andItsMembersSee')}</p>
          <button type="button" onClick={sendLocation} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-[0.875rem] font-black text-white hover:bg-emerald-500"><MapPin className="h-5 w-5" /> {tr('vcPttApp.yesShareMyLocation')}</button>
        </div>
      </Sheet>
    </div>
  )
}

// ── 🧩 أجزاء ──────────────────────────────────────────────────────────────────

function IconBtn({ label, onClick, children, className, pressed }: { label: string; onClick: () => void; children: ReactNode; className?: string; pressed?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={pressed}
      className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-violet-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-violet-300', className)}>
      {children}
    </button>
  )
}
function Pill({ on, onClick, children, danger }: { on: boolean; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn('rounded-xl px-2.5 py-1 transition', on ? (danger ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200' : 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200') : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800')}>
      {children}
    </button>
  )
}

function ChannelRow({ c, on, prefs, onClick }: { c: ChannelV; on: boolean; prefs: Prefs; onClick: () => void }) {
  const { t: tr } = useT()
  const t = colorOf(c)
  const lv = levelOf(prefs.ch[c.id])
  const active = !!c.last && Date.now() - Date.parse(c.last) < 3 * 60_000
  return (
    <button type="button" onClick={onClick} aria-current={on ? 'true' : undefined}
      className={cn('group flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-start transition',
        on ? 'bg-white shadow-sm ring-1 ring-violet-200 dark:bg-slate-800 dark:ring-violet-500/40' : 'hover:bg-white/80 dark:hover:bg-slate-800/70')}>
      <span className={cn('relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-xl text-white shadow-sm transition group-hover:scale-105', t.bg, c.locked && 'opacity-60 grayscale')} aria-hidden>
        {c.emoji}
        {active && <span className="absolute -end-0.5 -top-0.5 flex h-3 w-3"><span className="absolute inset-0 rounded-full bg-emerald-400 motion-safe:animate-ping" /><span className="relative h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" /></span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{c.name}</span>
          {c.shoot && <Clapperboard className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-label={tr('vcPttApp.shootChannel')} />}
        </span>
        <span className="block truncate text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">
          {c.locked ? (c.locked === 'pwd' ? tr('vcPttApp.password') : tr('vcPttApp.joinRequest')) : c.last ? `${active ? tr('vcPttApp.activeNow') : ago(c.last)}` : (KIND_LABEL[c.kind] || '')}{c.dept ? ` · ${c.dept}` : ''}
        </span>
      </span>
      {prefs.solo === c.id && <Headphones className="h-4 w-4 text-amber-500" aria-label={tr('vcPttApp.soloChannel')} />}
      {prefs.scanOn && prefs.scan.includes(c.id) && <Radar className="h-4 w-4 text-emerald-500" aria-label={tr('vcPttApp.inScan')} />}
      {lv === 'mute' && <VolumeX className="h-4 w-4 text-slate-400" aria-label={tr('vcPttApp.muted')} />}
      {lv === 'all' && <span className="text-[0.625rem]" aria-label={tr('vcPttApp.allMessages')}>🔔</span>}
      {c.locked && <Lock className="h-4 w-4 text-slate-400" aria-hidden />}
      {c.unread > 0 && (
        <span className={cn('min-w-[1.5rem] rounded-full px-1.5 py-0.5 text-center text-[0.6875rem] font-black text-white', lv === 'mute' ? 'bg-slate-400 dark:bg-slate-600' : 'bg-violet-600')} dir="ltr">{c.unread > 99 ? '99+' : c.unread}</span>
      )}
    </button>
  )
}

function PresenceStack({ peers }: { peers: { id: string; name: string; busy: boolean; talking: boolean; speaking: boolean }[] }) {
  const { t } = useT()
  if (!peers.length) return null
  const shown = peers.slice(0, 3)
  return (
    <div className="hidden items-center sm:flex" title={peers.map(p => `${p.name}${p.busy ? t('vcPttApp.busy') : ''}`).join(tNow('tailUi.listSep'))} aria-label={t('vcPttApp.present2', { v1: peers.map(p => p.name).join(tNow('tailUi.listSep')) })}>
      <div className="flex -space-x-2 rtl:space-x-reverse">
        {shown.map(p => <Avatar key={p.id} name={p.name} u={p.id} size="sm" status={p.busy ? 'busy' : 'available'} ring={p.talking || p.speaking} />)}
        {peers.length > shown.length && <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-slate-100 text-[0.625rem] font-black text-slate-600 dark:border-slate-900 dark:bg-slate-800 dark:text-slate-300" dir="ltr">+{peers.length - shown.length}</span>}
      </div>
    </div>
  )
}

function Pinned({ p, onJump }: { p: { text: string; at: string; by: string; clip?: string }; onJump: (id: string) => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  // روابط الخرائط في الإعلان تُعرض روابطَ — بلا HTML حرّ
  const parts = p.text.split(/(https:\/\/www\.google\.com\/maps\?q=[-0-9.,]+)/g)
  return (
    <div className="border-b border-amber-100 bg-amber-50/80 px-3 py-2 dark:border-amber-500/20 dark:bg-amber-500/10 sm:px-4">
      <div className="flex items-start gap-2">
        <Pin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="min-w-0 flex-1 text-start">
          <span className={cn('block whitespace-pre-wrap text-[0.8125rem] font-bold leading-relaxed text-amber-950 dark:text-amber-100', !open && 'line-clamp-1')} dir="auto">
            {parts.map((s, i) => /^https:\/\/www\.google\.com\/maps/.test(s)
              ? <a key={i} href={s} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="font-black underline">{t('vcPttApp.openMap')}</a>
              : <span key={i}>{s}</span>)}
          </span>
          <span className="text-[0.6875rem] font-bold text-amber-700 dark:text-amber-300">📌 {p.by} · {ago(p.at)}</span>
        </button>
        {p.clip && <button type="button" onClick={() => onJump(p.clip!)} className="shrink-0 rounded-lg px-2 py-1 text-[0.75rem] font-black text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-500/20">{t('vcPttApp.go')}</button>}
        <ChevronDown className={cn('mt-0.5 h-4 w-4 shrink-0 text-amber-600 transition-transform dark:text-amber-300', open && 'rotate-180')} aria-hidden />
      </div>
    </div>
  )
}

function PlayerBar({ ps, speed, onSpeed }: { ps: PlayerState; speed: number; onSpeed: (s: number) => void }) {
  const { t } = useT()
  const p = pttPlayer()
  const c = ps.cur!.clip
  const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]
  return (
    <div className="mx-3 mt-2 flex items-center gap-2 rounded-2xl bg-slate-900 px-2.5 py-2 text-white shadow-lg dark:bg-slate-800" role="region" aria-label={t('vcPttApp.player')}>
      <button type="button" onClick={() => void p.prev()} aria-label={t('vcPttApp.previous')} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white/10"><SkipForward className="h-4 w-4" /></button>
      <button type="button" onClick={() => p.toggle()} aria-label={ps.playing ? t('vcPttApp.pause') : t('vcPttApp.play')} className="grid h-9 w-9 place-items-center rounded-full bg-white text-slate-900">
        {ps.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : ps.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 -scale-x-100" />}
      </button>
      <button type="button" onClick={() => void p.next()} disabled={!ps.queue.length} aria-label={t('vcPttApp.next')} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-30"><SkipBack className="h-4 w-4" /></button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.75rem] font-black">{c.prio ? '🚨 ' : ''}{c.mine ? t('chatX.you') : c.name} <span className="font-bold text-white/60">· {ps.cur!.chName}{ps.queue.length ? t('vcPttApp.next2', { v1: ps.queue.length.toLocaleString(intlTag()) }) : ''}</span></p>
        <Waveform id={c.id} peaks={c.peaks} progress={ps.dur ? ps.pos / ps.dur : 0} tone="white" onSeek={f => p.seek(f)} label={t('vcPttApp.playbackPosition')} />
      </div>
      <span className="shrink-0 text-[0.6875rem] font-bold tabular-nums text-white/70" dir="ltr">{fmtDur(ps.pos * 1000)}</span>
      <button type="button" onClick={() => onSpeed(next)} aria-label={t('vcPttApp.speedChangeIt', { speed })} className="shrink-0 rounded-lg bg-white/10 px-1.5 py-1 text-[0.6875rem] font-black hover:bg-white/20"><bdi>{speed}×</bdi></button>
      <button type="button" onClick={() => p.stop()} aria-label={t('vcPttApp.closePlayer')} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white/10"><X className="h-4 w-4" /></button>
    </div>
  )
}

function LiveBars({ level }: { level: number }) {
  return (
    <span className="flex h-5 items-center gap-[3px]" aria-hidden>
      {[0.5, 0.8, 1, 0.8, 0.5].map((w, i) => (
        <span key={i} className="h-full w-[3px] origin-center rounded-full bg-white motion-safe:animate-[pttBar_.7s_ease-in-out_infinite]"
          style={{ animationDelay: `${i * 90}ms`, transform: `scaleY(${Math.max(0.3, Math.min(1, level * 2.2 * w))})` }} />
      ))}
    </span>
  )
}

/**
 * 🎙️ زرّ الكلام الكبير — حالاته: خامل · يرسل (حلقة المؤقّت + توهّج المستوى) · مشغول
 * (رمادي باسم المتكلّم) · مثبّت · طارئ · استماع فقط. حلقة SVG واحدة للمؤقّت (لا رسوم ثقيلة).
 */
function TalkButton({ active, level, sending, disabled, busyBy, onDown, onUp, onTapWhileLocked, locked, prio, progress, listenOnly }: {
  active: boolean; level: number; sending: boolean; disabled: boolean; busyBy?: string; listenOnly: boolean
  onDown: () => void; onUp: () => void; onTapWhileLocked: () => void; locked: boolean; prio: boolean; progress: number
}) {
  const { t } = useT()
  const R = 54, C = 2 * Math.PI * R
  const warn = progress > 0.83
  return (
    <div className="relative grid h-28 w-28 place-items-center sm:h-32 sm:w-32">
      {active && [0, 1].map(i => (
        <span key={i} className={cn('absolute inset-2 rounded-full motion-safe:animate-[pttRing_1.6s_ease-out_infinite]', prio ? 'bg-rose-500/25' : 'bg-fuchsia-500/25')} style={{ animationDelay: `${i * 0.8}s` }} aria-hidden />
      ))}
      <svg viewBox="0 0 120 120" className="pointer-events-none absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={R} className="fill-none stroke-slate-200 dark:stroke-slate-700" strokeWidth="5" />
        {active && <circle cx="60" cy="60" r={R} className={cn('fill-none transition-[stroke-dashoffset] duration-200', warn ? 'stroke-amber-500' : prio ? 'stroke-rose-500' : 'stroke-fuchsia-500')} strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, progress))} />}
      </svg>
      <button
        type="button"
        disabled={disabled || sending}
        onPointerDown={e => { if (locked) return; e.currentTarget.setPointerCapture?.(e.pointerId); onDown() }}
        onPointerUp={() => { if (locked) { onTapWhileLocked(); return } onUp() }}
        onPointerCancel={() => { if (!locked) onUp() }}
        onContextMenu={e => e.preventDefault()}
        style={{ transform: `scale(${active ? 1 + Math.min(0.07, level * 0.14) : 1})` }}
        aria-label={listenOnly ? t('vcPttApp.listenOnly2') : busyBy && !active ? t('vcPttApp.isTalkingBusy', { busyBy }) : active ? t('vcPttApp.releaseToSendThe') : t('vcPttApp.pressAndHoldTo3')}
        aria-pressed={active}
        className={cn('relative grid h-24 w-24 touch-none select-none place-items-center rounded-full text-white shadow-2xl outline-none transition-[transform,box-shadow,background-color] duration-150 active:scale-95 focus-visible:ring-4 focus-visible:ring-violet-300 disabled:opacity-60',
          active
            ? (prio ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/50' : 'bg-gradient-to-br from-rose-500 to-fuchsia-600 shadow-fuchsia-500/50')
            : listenOnly ? 'bg-gradient-to-br from-slate-400 to-slate-500 dark:from-slate-600 dark:to-slate-700'
              : busyBy ? 'bg-gradient-to-br from-slate-400 to-slate-500 shadow-slate-400/30 dark:from-slate-600 dark:to-slate-700'
                : 'bg-gradient-to-br from-violet-600 to-indigo-600 shadow-violet-500/40 hover:shadow-violet-500/60')}
      >
        <span className="absolute inset-1 rounded-full bg-gradient-to-b from-white/25 to-transparent" aria-hidden />
        {sending ? <Loader2 className="relative h-8 w-8 animate-spin" />
          : active ? <LiveBars level={Math.max(level, 0.25)} />
            : listenOnly ? <MicOff className="relative h-9 w-9" />
              : busyBy ? <span className="relative px-2 text-center text-[0.6875rem] font-black leading-tight">✋<br />{busyBy.split(' ')[0]}</span>
                : <Mic className="relative h-9 w-9" />}
        {locked && active && <Lock className="absolute bottom-2 h-3.5 w-3.5 opacity-80" aria-hidden />}
      </button>
    </div>
  )
}

function JoinPanel({ api, channel, locked, onBack, onJoined }: { api: string; channel: ChannelV; locked: 'pwd' | 'request'; onBack: () => void; onJoined: () => void }) {
  const { t: tr } = useT()
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const t = colorOf(channel)
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-slate-200 px-2 py-2 dark:border-slate-700 md:hidden">
        <IconBtn label={tr('vcPttApp.channels')} onClick={onBack}><ChevronRight className="h-5 w-5" /></IconBtn>
      </header>
      <div className="grid flex-1 place-items-center p-6">
        <div className="w-full max-w-sm text-center">
          <span className={cn('mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br text-3xl text-white shadow-lg', t.bg)} aria-hidden>{channel.emoji}</span>
          <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">{channel.name}</h2>
          {channel.desc && <p className="mt-1 text-[0.8125rem] font-bold text-slate-600 dark:text-slate-300">{channel.desc}</p>}
          {locked === 'pwd' ? (
            <form className="mt-5 space-y-2" onSubmit={e => {
              e.preventDefault(); setBusy(true)
              void postJson(api, { action: 'join', ch: channel.id, password: pw }).then(() => { toast.success(tr('vcPttApp.joinedTheChannel')); onJoined() }).catch(err => toast.error(errText(err))).finally(() => setBusy(false))
            }}>
              <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder={tr('vcPttApp.channelPassword')} aria-label={tr('vcPttApp.channelPassword')} autoComplete="off"
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-center text-[0.9375rem] font-bold text-slate-800 outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
              <button type="submit" disabled={busy || pw.length < 1} className="h-12 w-full rounded-2xl bg-violet-600 text-[0.9375rem] font-black text-white hover:bg-violet-500 disabled:opacity-50">{tr('vcPttApp.join')}</button>
            </form>
          ) : (
            <button type="button" disabled={busy} onClick={() => { setBusy(true); void postJson(api, { action: 'request_join', ch: channel.id }).then(() => toast.success(tr('vcPttApp.yourRequestWasSent'))).catch(err => toast.error(errText(err))).finally(() => setBusy(false)) }}
              className="mt-5 h-12 w-full rounded-2xl bg-violet-600 text-[0.9375rem] font-black text-white hover:bg-violet-500 disabled:opacity-50">{tr('vcPttApp.requestToJoin')}</button>
          )}
        </div>
      </div>
    </div>
  )
}

