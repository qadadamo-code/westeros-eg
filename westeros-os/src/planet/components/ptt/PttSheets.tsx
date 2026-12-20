'use client'
import '@planet/i18n/parts/tail.ar.misc'
// 🪟 نوافذ «الووكي توكي» — تُحمَّل عند فتحها وحدها (`next/dynamic`):
//   • الإعدادات (أصوات · اهتزاز · مفتاح التكلّم · السمّاعة · الترجمة الحيّة · بيانات أقلّ ·
//     تخطّي الصمت · تنقية الضجيج · لا تزعج بجدول · المسح · القناة الواحدة)
//   • معلومات القناة والإشراف (الإشعار · الأعضاء · كتم/طرد/حظر/أدوار · الطلبات · الإعلان المثبّت ·
//     الوصف والقواعد واللون · الإحصاءات · النداء · المغادرة)
//   • جهات الاتصال (محادثة مباشرة · مجموعة سريعة · نداء) — والخادم يقرّر من يظهر
//   • التعريف الأوّل
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  Bell, BellOff, BellRing, Users, Pin, PhoneCall, ShieldCheck, LogOut, BarChart3, Loader2, Search, MessageCircle,
  ArrowUp, ArrowDown, MapPin, Keyboard, Crown, Headphones, Check,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { Sheet, Toggle, Avatar, STATUS, COLOR, getJson, postJson, errText, ago, fmtDur, type ChannelData, type ChannelV, type MemberV } from './ui'
import { type Prefs, type Level, levelOf } from '@planet/lib/ptt/prefs'
import { captionsSupported } from '@planet/lib/ptt/audio'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { intlTag } from '@planet/lib/intlLocale'
import { showPersonNow } from '@planet/lib/nameDisplay'

const ROLE_AR: Record<string, string> = { get owner() { return tNow('vcPttSheets.owner') }, get mod() { return tNow('vcPttSheets.moderator') }, get member() { return tNow('vcPttSheets.member') }, get listen() { return tNow('vcPttSheets.listenOnly') } }
const KEY_NAMES: Record<string, string> = { get Space() { return tNow('vcPttSheets.space') }, get ControlRight() { return tNow('vcPttSheets.rightCtrl') }, get ControlLeft() { return tNow('vcPttSheets.leftCtrl') }, get AltRight() { return tNow('vcPttSheets.rightAlt') }, get ShiftRight() { return tNow('vcPttSheets.rightShift') }, F8: 'F8', F9: 'F9', Backquote: '`' }
export const keyName = (code: string) => KEY_NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '')

// ═══════════════════════════════════════════════════════════════════════════
export function SettingsSheet({ open, onClose, prefs, setPrefs, channels, status, onStatus }: {
  open: boolean; onClose: () => void; prefs: Prefs; setPrefs: (fn: (p: Prefs) => Prefs) => void
  channels: ChannelV[]; status: { s: string; t?: string }; onStatus: (s: string, t?: string) => void
}) {
  const { t: tr } = useT()
  const [capture, setCapture] = useState(false)
  const [txt, setTxt] = useState(status.t || '')
  useEffect(() => { setTxt(status.t || '') }, [status.t])
  useEffect(() => {
    if (!capture) return
    const k = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation()
      if (e.code === 'Escape') { setCapture(false); return }
      setPrefs(p => ({ ...p, hotkey: e.code })); setCapture(false)
      toast.success(tNow('vcPttSheets.talkKey', { v1: keyName(e.code) }))
    }
    window.addEventListener('keydown', k, { capture: true })
    return () => window.removeEventListener('keydown', k, { capture: true })
  }, [capture, setPrefs])
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs(p => ({ ...p, [k]: v }))
  const scanList = prefs.scan.filter(id => channels.some(c => c.id === id))
  const move = (id: string, dir: -1 | 1) => setPrefs(p => {
    const a = p.scan.filter(x => channels.some(c => c.id === x))
    const i = a.indexOf(id), j = i + dir
    if (i < 0 || j < 0 || j >= a.length) return p
    ;[a[i], a[j]] = [a[j], a[i]]
    return { ...p, scan: a }
  })
  return (
    <Sheet open={open} onClose={onClose} title={tr('vcPttSheets.onAirSettings')} wide>
      <section className="space-y-1 py-2">
        <h3 className="px-2 pt-2 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttSheets.myStatus')}</h3>
        <div className="flex flex-wrap gap-1.5 px-2">
          {(['available', 'busy', 'dnd', 'listen'] as const).map(s => (
            <button key={s} type="button" onClick={() => onStatus(s, txt)} aria-pressed={status.s === s}
              className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.8125rem] font-black ring-1 transition',
                status.s === s ? 'bg-slate-900 text-white ring-slate-900 dark:bg-white dark:text-slate-900 dark:ring-white' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700')}>
              <span className={cn('h-2.5 w-2.5 rounded-full', STATUS[s].dot)} aria-hidden />{STATUS[s].label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 px-2 pt-1">
          <input value={txt} onChange={e => setTxt(e.target.value.slice(0, 60))} placeholder={tr('vcPttSheets.statusTextEG')} aria-label={tr('vcPttSheets.statusText')}
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[0.8125rem] font-bold text-slate-800 outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          <button type="button" onClick={() => onStatus(status.s, txt)} className="rounded-xl bg-violet-600 px-3 text-[0.8125rem] font-black text-white hover:bg-violet-500">{tr('common.save')}</button>
        </div>
        <p className="px-2 text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{tr('vcPttSheets.busyAndDoNot')}</p>
      </section>

      <section className="space-y-0.5 border-t border-slate-100 py-2 dark:border-slate-800">
        <h3 className="px-2 pt-2 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttSheets.sending')}</h3>
        <Toggle on={prefs.sounds} onChange={v => set('sounds', v)} label={tr('vcPttSheets.startToneAndRoger')} hint={tr('vcPttSheets.likeAWalkieTalkie')} />
        <Toggle on={prefs.vibrate} onChange={v => set('vibrate', v)} label={tr('vcPttSheets.vibration')} hint={tr('vcPttSheets.onStartAndEnd')} />
        <Toggle on={prefs.noise} onChange={v => set('noise', v)} label={tr('vcPttSheets.noiseSuppressionAndEcho')} hint={tr('vcPttSheets.turnItOffSomewhere')} />
        <Toggle on={prefs.captions} disabled={!captionsSupported()} onChange={v => set('captions', v)} label={tr('vcPttSheets.writeMySpeechAs')}
          hint={captionsSupported() ? tr('vcPttSheets.theTextIsSaved') : tr('vcPttSheets.notSupportedInThis')} />
        <div className="flex items-center gap-3 rounded-2xl px-2 py-2.5">
          <Keyboard className="h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{tr('vcPttSheets.talkKeyOnA')}</span>
            <span className="block text-[0.75rem] font-bold text-slate-500 dark:text-slate-400">{tr('vcPttSheets.pressAndHoldIt')}</span>
          </span>
          <button type="button" onClick={() => setCapture(true)} aria-label={tr('vcPttSheets.changeTalkKey')}
            className={cn('min-w-[6rem] rounded-xl border px-3 py-2 text-[0.8125rem] font-black transition', capture ? 'animate-pulse border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200' : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200')}>
            {capture ? tr('vcPttSheets.pressAKey') : keyName(prefs.hotkey)}
          </button>
        </div>
        <Toggle on={prefs.headset} onChange={v => set('headset', v)} label={tr('vcPttSheets.headsetBluetoothButtonTalk')}
          hint={tr('vcPttSheets.onePressOnThe')} />
      </section>

      <section className="space-y-0.5 border-t border-slate-100 py-2 dark:border-slate-800">
        <h3 className="px-2 pt-2 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttSheets.listening')}</h3>
        <Toggle on={prefs.autoplay} onChange={v => set('autoplay', v)} label={tr('vcPttSheets.autoplayUnheardMessagesIn')} />
        <Toggle on={prefs.skipSilence} onChange={v => set('skipSilence', v)} label={tr('vcPttSheets.skipSilence')} hint={tr('vcPttSheets.jumpsOverLongPauses')} />
        <Toggle on={prefs.lowData} onChange={v => set('lowData', v)} label={tr('vcPttSheets.lessData')} hint={tr('vcPttSheets.slightlyLowerSendQuality')} />
      </section>

      <section className="space-y-1 border-t border-slate-100 py-2 dark:border-slate-800">
        <h3 className="px-2 pt-2 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttSheets.doNotDisturb')}</h3>
        <Toggle on={prefs.dnd.on} onChange={v => set('dnd', { ...prefs.dnd, on: v })} label={tr('vcPttSheets.dailyDoNotDisturb')} hint={tr('vcPttSheets.noAutoplayAndNo')} />
        {prefs.dnd.on && (
          <div className="flex items-center gap-2 px-2 text-[0.8125rem] font-bold text-slate-700 dark:text-slate-200">
            {tr('portal.report.from')} <input type="time" value={prefs.dnd.from} onChange={e => set('dnd', { ...prefs.dnd, from: e.target.value })} aria-label={tr('vcPttSheets.doNotDisturbStart')} className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
            {tr('portal.report.to')} <input type="time" value={prefs.dnd.to} onChange={e => set('dnd', { ...prefs.dnd, to: e.target.value })} aria-label={tr('vcPttSheets.doNotDisturbEnd')} className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
          </div>
        )}
      </section>

      <section className="space-y-1 border-t border-slate-100 py-2 dark:border-slate-800">
        <h3 className="px-2 pt-2 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{tr('vcPttSheets.scanAndSoloChannel')}</h3>
        <Toggle on={prefs.scanOn} onChange={v => set('scanOn', v)} label={tr('vcPttSheets.scanMode')} hint={tr('vcPttSheets.listensToSeveralChannels')} />
        {prefs.scanOn && (
          <div className="space-y-1 px-2">
            {channels.filter(c => !c.locked).map(c => {
              const on = scanList.includes(c.id)
              const i = scanList.indexOf(c.id)
              return (
                <div key={c.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <input type="checkbox" checked={on} onChange={() => setPrefs(p => ({ ...p, scan: on ? p.scan.filter(x => x !== c.id) : [...p.scan, c.id] }))} aria-label={tr('vcPttSheets.scan', { name: c.name })} className="h-4 w-4 accent-violet-600" />
                  <span aria-hidden>{c.emoji}</span>
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-slate-700 dark:text-slate-200">{c.name}</span>
                  {on && <span className="text-[0.6875rem] font-black text-violet-700 dark:text-violet-300">#{i + 1}</span>}
                  {on && <button type="button" onClick={() => move(c.id, -1)} aria-label={tr('vcPttSheets.higherPriority')} className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"><ArrowUp className="h-4 w-4" /></button>}
                  {on && <button type="button" onClick={() => move(c.id, 1)} aria-label={tr('vcPttSheets.lowerPriority')} className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"><ArrowDown className="h-4 w-4" /></button>}
                </div>
              )
            })}
          </div>
        )}
        {prefs.solo && (
          <div className="mx-2 flex items-center gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-[0.8125rem] font-bold text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <Headphones className="h-4 w-4" /> {tr('vcPttSheets.soloChannel')}{channels.find(c => c.id === prefs.solo)?.name || '—'}»
            <button type="button" onClick={() => set('solo', null)} className="ms-auto rounded-lg px-2 py-1 font-black hover:bg-amber-100 dark:hover:bg-amber-500/20">{tr('common.cancel')}</button>
          </div>
        )}
      </section>
    </Sheet>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
export function ChannelInfoSheet({ open, onClose, api, data, prefs, setPrefs, isEmp, manage, onChanged, onLeft }: {
  open: boolean; onClose: () => void; api: string; data: ChannelData; prefs: Prefs; setPrefs: (fn: (p: Prefs) => Prefs) => void
  isEmp: boolean; manage: boolean; onChanged: () => void; onLeft: () => void
}) {
  const { t } = useT()
  const ch = data.channel
  const level = levelOf(prefs.ch[ch.id])
  const [pinTxt, setPinTxt] = useState(data.pinned?.text || '')
  const [meta, setMeta] = useState({ desc: ch.desc || '', rules: ch.rules || '', color: ch.color || '' })
  const [stats, setStats] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  useEffect(() => { setPinTxt(data.pinned?.text || ''); setMeta({ desc: ch.desc || '', rules: ch.rules || '', color: ch.color || '' }) }, [data.pinned?.text, ch.desc, ch.rules, ch.color])
  const owner = data.role === 'owner'

  const act = useCallback(async (body: Record<string, unknown>, ok = tNow('common.done')) => {
    setBusy(true)
    try {
      await postJson(api, { ch: ch.id, ...body }); toast.success(ok); onChanged()
      if (body.action === 'call_alert') window.dispatchEvent(new Event('ptt:pinged'))
    }
    catch (e) { toast.error(errText(e)) }
    finally { setBusy(false) }
  }, [api, ch.id, onChanged])
  const setLevel = (lv: Level) => {
    setPrefs(p => ({ ...p, ch: { ...p.ch, [ch.id]: { ...p.ch[ch.id], level: lv, muted: lv === 'mute' } } }))
    if (isEmp && ch.kind !== 'direct') void postJson(api, { action: 'notify_level', ch: ch.id, level: lv }).catch(() => {})
  }
  const members = useMemo(() => (data.members || []).filter(m => !q || m.name.includes(q)).sort((a, b) => Number(!!b.on) - Number(!!a.on) || a.name.localeCompare(b.name, 'ar')), [data.members, q])

  return (
    <Sheet open={open} onClose={onClose} title={`${ch.emoji} ${ch.name}`} wide>
      <div className="space-y-4 py-2">
        {(ch.desc || ch.rules || ch.shoot) && (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
            {ch.desc && <p className="text-[0.8125rem] font-bold leading-relaxed text-slate-700 dark:text-slate-200">{ch.desc}</p>}
            {ch.rules && <p className="whitespace-pre-wrap text-[0.75rem] font-bold leading-relaxed text-slate-600 dark:text-slate-300">📜 {ch.rules}</p>}
            {ch.shoot && (
              <div className="rounded-xl bg-amber-50 p-2.5 text-[0.8125rem] font-bold text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
                🎬 {ch.shoot.client}{ch.shoot.type ? ` — ${ch.shoot.type}` : ''}<br />
                {ch.shoot.date && <>📅 <bdi>{ch.shoot.date}</bdi>{ch.shoot.time ? <> · <bdi>{ch.shoot.time}</bdi></> : null}<br /></>}
                {ch.shoot.location && <>📍 {ch.shoot.location} </>}
                {ch.shoot.lat !== undefined && ch.shoot.lng !== undefined && <a href={`https://www.google.com/maps?q=${ch.shoot.lat},${ch.shoot.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline"><MapPin className="h-3.5 w-3.5" /> {t('vcPttSheets.map')}</a>}
              </div>
            )}
          </div>
        )}

        <section>
          <h3 className="mb-1.5 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{t('vcPttSheets.notificationsInThisChannel')}</h3>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t('vcPttSheets.notificationLevel')}>
            {([['all', t('vcPttSheets.allMessages'), BellRing], ['prio', t('vcPttSheets.emergencyAndImportant'), Bell], ['mute', t('vcPttSheets.muted'), BellOff]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" role="radio" aria-checked={level === v} onClick={() => setLevel(v)}
                className={cn('flex flex-col items-center gap-1 rounded-2xl border px-2 py-2.5 text-[0.75rem] font-black transition',
                  level === v ? 'border-violet-400 bg-violet-50 text-violet-800 dark:border-violet-500/50 dark:bg-violet-500/15 dark:text-violet-100' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800')}>
                <Icon className="h-5 w-5" />{label}
              </button>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-3 px-1 text-[0.8125rem] font-bold text-slate-700 dark:text-slate-200">
            {t('vcPttSheets.volume')}
            <input type="range" min={0} max={1} step={0.05} value={prefs.ch[ch.id]?.vol ?? 1} aria-label={t('vcPttSheets.channelVolume')}
              onChange={e => { const v = Number(e.target.value); setPrefs(p => ({ ...p, ch: { ...p.ch, [ch.id]: { ...p.ch[ch.id], vol: v } } })) }}
              className="h-1 flex-1 accent-violet-600" />
          </label>
          <div className="mt-2">
            <Toggle on={prefs.solo === ch.id} onChange={v => setPrefs(p => ({ ...p, solo: v ? ch.id : null }))} label={t('vcPttSheets.thisChannelOnly')} hint={t('vcPttSheets.noAlertsOrPlayback')} />
          </div>
        </section>

        {data.mod && (
          <section className="space-y-2 rounded-2xl border border-violet-200 p-3 dark:border-violet-500/30">
            <h3 className="flex items-center gap-1.5 text-[0.8125rem] font-black text-violet-800 dark:text-violet-200"><ShieldCheck className="h-4 w-4" /> {t('vcPttSheets.channelModeration')}</h3>
            <label className="block text-[0.75rem] font-black text-slate-600 dark:text-slate-300"><Pin className="mb-0.5 inline h-3.5 w-3.5" /> {t('vcPttSheets.pinnedAnnouncement')}</label>
            <textarea value={pinTxt} onChange={e => setPinTxt(e.target.value.slice(0, 600))} rows={3} aria-label={t('vcPttSheets.pinnedAnnouncementText')}
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[0.8125rem] font-bold text-slate-800 outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !pinTxt.trim()} onClick={() => void act({ action: 'pin', text: pinTxt }, t('vcPttSheets.announcementPinned'))} className="rounded-xl bg-violet-600 px-3 py-2 text-[0.8125rem] font-black text-white hover:bg-violet-500 disabled:opacity-50">{t('shell.pinAdd')}</button>
              {data.pinned && <button type="button" disabled={busy} onClick={() => void act({ action: 'unpin' }, t('vcPttSheets.announcementRemoved'))} className="rounded-xl px-3 py-2 text-[0.8125rem] font-black text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">{t('vcPttSheets.unpin')}</button>}
              <button type="button" disabled={busy} onClick={() => void act({ action: 'call_alert' }, t('vcPttSheets.callSent'))} className="ms-auto flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-[0.8125rem] font-black text-amber-900 hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-100"><PhoneCall className="h-4 w-4" /> {t('vcPttSheets.callTheChannel')}</button>
            </div>
            {!!data.requests?.length && (
              <div className="space-y-1 pt-1">
                <p className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{t('vcPttSheets.joinRequests')}</p>
                {data.requests.map(r => (
                  <div key={r.u} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2 py-1.5 dark:bg-slate-800/60">
                    <Avatar name={r.name} u={r.u} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-slate-800 dark:text-slate-100">{r.name}<span className="ms-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">{ago(r.at)}</span></span>
                    <button type="button" onClick={() => void act({ action: 'approve', u: r.u }, t('vcPttSheets.approved'))} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[0.75rem] font-black text-white">{t('vcPttSheets.approve')}</button>
                    <button type="button" onClick={() => void act({ action: 'reject', u: r.u }, t('vcPttSheets.declined'))} className="rounded-lg px-2.5 py-1 text-[0.75rem] font-black text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700">{t('vcPttSheets.decline')}</button>
                  </div>
                ))}
              </div>
            )}
            {owner && (
              <div className="space-y-2 border-t border-violet-100 pt-2 dark:border-violet-500/20">
                <input value={meta.desc} onChange={e => setMeta(m => ({ ...m, desc: e.target.value.slice(0, 300) }))} placeholder={t('vcPttSheets.channelDescription')} aria-label={t('vcPttSheets.channelDescription')}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[0.8125rem] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                <textarea value={meta.rules} onChange={e => setMeta(m => ({ ...m, rules: e.target.value.slice(0, 600) }))} rows={2} placeholder={t('vcPttSheets.channelRules')} aria-label={t('vcPttSheets.channelRules')}
                  className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[0.8125rem] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t('vcPttSheets.channelColor')}>
                  {Object.keys(COLOR).map(k => (
                    <button key={k} type="button" role="radio" aria-checked={meta.color === k} aria-label={k} onClick={() => setMeta(m => ({ ...m, color: k }))}
                      className={cn('h-7 w-7 rounded-full bg-gradient-to-br ring-offset-2 ring-offset-white transition dark:ring-offset-slate-900', COLOR[k].bg, meta.color === k ? 'ring-2 ring-slate-900 dark:ring-white' : '')} />
                  ))}
                  <button type="button" disabled={busy} onClick={() => void act({ action: 'set_meta', ...meta }, t('vcPttSheets.saved'))} className="ms-auto rounded-xl bg-slate-900 px-3 py-2 text-[0.8125rem] font-black text-white dark:bg-white dark:text-slate-900">{t('common.save')}</button>
                </div>
              </div>
            )}
          </section>
        )}

        {(owner || manage) && ch.kind !== 'direct' && (
          <section>
            <button type="button" onClick={() => void getJson(`${api}?stats=${encodeURIComponent(ch.id)}`).then((d: any) => setStats(d)).catch(e => toast.error(errText(e)))}
              className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[0.8125rem] font-black text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
              <BarChart3 className="h-4 w-4" /> {t('vcPttSheets.channelStats')}
            </button>
            {stats && <StatsView s={stats.stats} />}
          </section>
        )}

        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[0.75rem] font-black text-slate-500 dark:text-slate-400"><Users className="h-4 w-4" /> {t('vcPttSheets.members')}<bdi>{data.memberCount.toLocaleString(intlTag())}</bdi>)
            {data.online.length > 0 && <span className="font-bold text-emerald-700 dark:text-emerald-300"> {t('vcPttSheets.present')} {data.online.join(tNow('tailUi.listSep'))}</span>}
          </h3>
          {data.mod && data.members ? (
            <>
              <label className="mb-2 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-800">
                <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('vcPttSheets.searchForAMember')} aria-label={t('vcPttSheets.searchMembers')} className="h-9 min-w-0 flex-1 bg-transparent text-[0.8125rem] font-bold text-slate-800 outline-none dark:text-slate-100" />
              </label>
              <ul className="space-y-1">
                {members.slice(0, 150).map(m => <MemberRow key={m.u} m={m} owner={owner} manage={manage} busy={busy} act={act} />)}
              </ul>
            </>
          ) : <p className="text-[0.75rem] font-bold text-slate-500 dark:text-slate-400">{t('vcPttSheets.memberManagementIsFor')}</p>}
        </section>

        {ch.kind === 'custom' && isEmp && !manage && data.role !== 'owner' && (
          <button type="button" onClick={() => void postJson(api, { action: 'leave', ch: ch.id }).then(() => { toast.success(t('vcPttSheets.youLeftTheChannel')); onLeft() }).catch(e => toast.error(errText(e)))}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[0.8125rem] font-black text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10">
            <LogOut className="h-4 w-4" /> {t('vcPttSheets.leaveChannel')}
          </button>
        )}
      </div>
    </Sheet>
  )
}

function MemberRow({ m, owner, manage, busy, act }: { m: MemberV; owner: boolean; manage: boolean; busy: boolean; act: (b: Record<string, unknown>, ok?: string) => Promise<void> }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const protectedRow = m.role === 'owner' && !manage
  return (
    <li className="rounded-xl bg-slate-50 dark:bg-slate-800/60">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} disabled={protectedRow} className="flex w-full items-center gap-2 px-2 py-1.5 text-start disabled:cursor-default">
        <Avatar name={m.name} u={m.u} size="sm" status={m.on ? 'available' : undefined} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.8125rem] font-black text-slate-800 dark:text-slate-100">{showPersonNow(m)}</span>
          <span className="flex flex-wrap gap-1 text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">
            {m.role !== 'member' && <span className="flex items-center gap-0.5">{m.role === 'owner' && <Crown className="h-3 w-3" />}{ROLE_AR[m.role]}</span>}
            {m.muted !== undefined && <span className="text-amber-700 dark:text-amber-300">{t('vcPttSheets.muted2')}{m.muted ? t('vcPttSheets.until', { v1: new Date(m.muted).toLocaleString(intlTag(), { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) }) : t('vcPttSheets.forever')}</span>}
            {m.banned !== undefined && <span className="text-rose-700 dark:text-rose-300">⛔ {m.banned ? t('vcPttSheets.temporarilyKicked') : t('vcPttSheets.blocked')}</span>}
          </span>
        </span>
      </button>
      {open && !protectedRow && (
        <div className="flex flex-wrap gap-1.5 px-2 pb-2">
          <Chip onClick={() => void act({ action: 'call_alert', to: m.u }, t('vcPttSheets.callSent'))} disabled={busy}>{t('vcPttSheets.call')}</Chip>
          {m.muted === undefined
            ? <>
              <Chip onClick={() => void act({ action: 'mute', u: m.u, minutes: 15 }, t('vcPttSheets.mutedFor15Minutes'))} disabled={busy}>{t('vcPttSheets.n15Min')}</Chip>
              <Chip onClick={() => void act({ action: 'mute', u: m.u, minutes: 60 }, t('vcPttSheets.mutedForAnHour'))} disabled={busy}>{t('vcPttSheets.hour')}</Chip>
              <Chip onClick={() => void act({ action: 'mute', u: m.u, minutes: 1440 }, t('vcPttSheets.mutedForADay'))} disabled={busy}>{t('vcPttSheets.day')}</Chip>
              <Chip onClick={() => void act({ action: 'mute', u: m.u, minutes: 0 }, t('vcPttSheets.muted3'))} disabled={busy}>{t('vcPttSheets.forever2')}</Chip>
            </>
            : <Chip onClick={() => void act({ action: 'unmute', u: m.u }, t('vcPttSheets.unmuted'))} disabled={busy}>{t('vcPttSheets.unmute')}</Chip>}
          {m.banned === undefined
            ? <>
              <Chip danger onClick={() => void act({ action: 'kick', u: m.u, minutes: 10 }, t('vcPttSheets.kickedFor10Minutes'))} disabled={busy}>{t('vcPttSheets.kick')}</Chip>
              <Chip danger onClick={() => void act({ action: 'block', u: m.u }, t('vcPttSheets.blocked2'))} disabled={busy}>{t('vcPttSheets.block')}</Chip>
            </>
            : <Chip onClick={() => void act({ action: 'unblock', u: m.u }, t('vcPttSheets.unblocked'))} disabled={busy}>{t('vcPttSheets.unblock')}</Chip>}
          {owner && m.role !== 'owner' && (['mod', 'member', 'listen'] as const).filter(r => r !== m.role).map(r => (
            <Chip key={r} onClick={() => void act({ action: 'set_role', u: m.u, role: r }, t('vcPttSheets.now', { v1: ROLE_AR[r] }))} disabled={busy}>{t('vcPttSheets.makeThem')} {ROLE_AR[r]}</Chip>
          ))}
        </div>
      )}
    </li>
  )
}
function Chip({ children, onClick, disabled, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={cn('rounded-lg px-2.5 py-1 text-[0.75rem] font-black ring-1 transition disabled:opacity-50',
        danger ? 'bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/30' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800')}>
      {children}
    </button>
  )
}

export function StatsView({ s }: { s: { total: number; bytes: number; ms: number; perDay: { day: string; n: number }[]; top: { name: string; n: number; ms: number }[]; medianResponseMs: number | null; types?: Record<string, number> } }) {
  const { t: tr } = useT()
  const max = Math.max(1, ...s.perDay.map(d => d.n))
  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[[tr('vcPttSheets.messages'), s.total.toLocaleString(intlTag())], [tr('vcPttSheets.talkTime'), fmtDur(s.ms)], [tr('vcPttSheets.storage'), `${(s.bytes / 1_048_576).toFixed(1)} MB`]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 py-2 dark:bg-slate-800/60">
            <p className="text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{k}</p>
            <p className="text-sm font-black text-slate-900 dark:text-white" dir="ltr">{v}</p>
          </div>
        ))}
      </div>
      <div>
        <p className="mb-1 text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttSheets.messagesPerDayLast')}</p>
        <div className="flex h-20 items-end gap-1" dir="ltr" role="img" aria-label={tr('vcPttSheets.messagesPerDay', { v1: s.perDay.map(d => `${d.day} ${d.n}`).join(tNow('tailUi.listSep')) })}>
          {s.perDay.map(d => (
            <div key={d.day} className="flex-1 rounded-t bg-violet-500/80 dark:bg-violet-400/80" style={{ height: `${Math.max(3, (d.n / max) * 100)}%` }} title={`${d.day}: ${d.n}`} />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttSheets.mostTalkative')}</p>
        <ul className="space-y-0.5">
          {s.top.map(t => <li key={t.name} className="flex justify-between text-[0.8125rem] font-bold text-slate-700 dark:text-slate-200"><span>{t.name}</span><span className="text-slate-500 dark:text-slate-400"><bdi>{t.n.toLocaleString(intlTag())}</bdi> · <bdi dir="ltr">{fmtDur(t.ms)}</bdi></span></li>)}
        </ul>
      </div>
      <p className="text-[0.75rem] font-bold text-slate-600 dark:text-slate-300">{tr('vcPttSheets.medianReplyTime')} {s.medianResponseMs === null ? '—' : <bdi dir="ltr">{fmtDur(s.medianResponseMs)}</bdi>}</p>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
interface Contact { u: string; name: string; kind: string; s: string; t?: string; seen?: string }
export function ContactsSheet({ open, onClose, api, onOpened }: { open: boolean; onClose: () => void; api: string; onOpened: (ch: ChannelV) => void }) {
  const { t } = useT()
  const [list, setList] = useState<Contact[] | null>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setSel([]); setTitle('')
    getJson<{ contacts: Contact[] }>(`${api}?contacts=1`).then(d => setList(d.contacts)).catch(e => { setList([]); toast.error(errText(e)) })
  }, [open, api])
  const shown = (list || []).filter(c => !q || c.name.includes(q) || c.kind.includes(q)).sort((a, b) => Number(b.s !== 'offline') - Number(a.s !== 'offline') || a.name.localeCompare(b.name, 'ar'))
  const start = async (to: string[]) => {
    setBusy(true)
    try { const r = await postJson<{ channel: ChannelV }>(api, { action: 'dm_open', to, ...(to.length > 1 && title.trim() ? { title } : {}) }); onOpened(r.channel); onClose() }
    catch (e) { toast.error(errText(e)) }
    finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('vcPttSheets.directChatOrQuick')}>
      <div className="space-y-2 py-2">
        <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-800">
          <Search className="h-4 w-4 text-slate-400" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('vcPttSheets.searchByNameOr')} aria-label={t('vcPttSheets.searchContacts')} className="h-10 min-w-0 flex-1 bg-transparent text-[0.875rem] font-bold text-slate-800 outline-none dark:text-slate-100" />
        </label>
        {sel.length > 1 && (
          <input value={title} onChange={e => setTitle(e.target.value.slice(0, 40))} placeholder={t('vcPttSheets.groupNameOptional')} aria-label={t('vcPttSheets.groupName')}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[0.875rem] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        )}
        {!list ? <div className="grid place-items-center py-10"><Loader2 className="h-6 w-6 animate-spin text-violet-500" /></div>
          : shown.length === 0 ? <p className="py-8 text-center text-sm font-bold text-slate-500 dark:text-slate-400">{t('vcPttSheets.noContactsAvailable')}</p>
            : (
              <ul className="space-y-1">
                {shown.map(c => {
                  const on = sel.includes(c.u)
                  return (
                    <li key={c.u} className={cn('flex items-center gap-2 rounded-2xl px-2 py-1.5 transition', on ? 'bg-violet-50 dark:bg-violet-500/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60')}>
                      <button type="button" role="checkbox" aria-checked={on} aria-label={t('vcPttSheets.select', { name: c.name })} onClick={() => setSel(s => on ? s.filter(x => x !== c.u) : s.length >= 7 ? s : [...s, c.u])}
                        className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-md border-2', on ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-300 text-transparent dark:border-slate-600')}><Check className="h-4 w-4" /></button>
                      <Avatar name={c.name} u={c.u} size="sm" status={c.s} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{c.name}</span>
                        <span className="block truncate text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{STATUS[c.s]?.label || ''}{c.t ? ` · ${c.t}` : ''}{c.s === 'offline' && c.seen ? t('vcPttSheets.lastSeen', { v1: ago(c.seen) }) : ''}{c.kind ? ` · ${c.kind}` : ''}</span>
                      </span>
                      <button type="button" onClick={() => void postJson(api, { action: 'call_alert', to: c.u }).then(() => { toast.success(t('vcPttSheets.called', { name: c.name })); window.dispatchEvent(new Event('ptt:pinged')) }).catch(e => toast.error(errText(e)))} aria-label={t('vcPttSheets.call2', { name: c.name })}
                        className="grid h-9 w-9 place-items-center rounded-xl text-amber-600 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/10"><PhoneCall className="h-4 w-4" /></button>
                      <button type="button" disabled={busy} onClick={() => void start([c.u])} aria-label={t('vcPttSheets.chatWith', { name: c.name })}
                        className="grid h-9 w-9 place-items-center rounded-xl text-violet-600 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10"><MessageCircle className="h-4 w-4" /></button>
                    </li>
                  )
                })}
              </ul>
            )}
        {sel.length > 1 && (
          <button type="button" disabled={busy} onClick={() => void start(sel)}
            className="sticky bottom-0 w-full rounded-2xl bg-violet-600 py-3 text-[0.875rem] font-black text-white shadow-lg hover:bg-violet-500 disabled:opacity-60">
            {t('vcPttSheets.quickGroupWith')} <bdi>{sel.length.toLocaleString(intlTag())}</bdi>
          </button>
        )}
      </div>
    </Sheet>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
export function OnboardingSheet({ open, onClose, hotkey }: { open: boolean; onClose: () => void; hotkey: string }) {
  const { t: tr } = useT()
  const tips: [string, string, string][] = [
    ['🎙️', tr('vcPttSheets.pressAndHoldTo'), tr('vcPttSheets.releaseToSendOn', { v1: keyName(hotkey) })],
    ['📡', tr('vcPttSheets.liveAndSaved'), tr('vcPttSheets.everyoneInTheChannel')],
    ['✋', tr('vcPttSheets.onePersonTalks'), tr('vcPttSheets.ifTheLineIs')],
    ['⏩', tr('vcPttSheets.listenYourWay'), tr('vcPttSheets.speeds0752')],
    ['💬', tr('vcPttSheets.moreThanVoice'), tr('vcPttSheets.typeSendAnImage')],
    ['⚙️', tr('vcPttSheets.madeForYou'), tr('vcPttSheets.yourStatusScheduledDo')],
  ]
  return (
    <Sheet open={open} onClose={onClose} title={tr('vcPttSheets.welcomeToOnAir')}>
      <ul className="space-y-2 py-2">
        {tips.map(([e, t, b]) => (
          <li key={t} className="flex gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <span className="text-2xl" aria-hidden>{e}</span>
            <span><span className="block text-[0.875rem] font-black text-slate-900 dark:text-white">{t}</span><span className="block text-[0.8125rem] font-bold leading-relaxed text-slate-600 dark:text-slate-300">{b}</span></span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onClose} className="mb-2 w-full rounded-2xl bg-violet-600 py-3 text-[0.875rem] font-black text-white hover:bg-violet-500">{tr('vcPttSheets.gotItLetS')}</button>
    </Sheet>
  )
}
