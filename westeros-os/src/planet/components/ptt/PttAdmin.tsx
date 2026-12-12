'use client'
// ⚙️ إدارة «الووكي توكي» — القنوات وأعضاؤها ومدّة الاحتفاظ، ومشاركة قناةٍ مع حساباتٍ
// خارجية، والأدوار (مشرف · استماع فقط)، وكلمة السر وطلبات الانضمام، والوصف والقواعد
// واللون، والتفريغ النصّي، والإحصاءات وتصدير السجلّ (ZIP: الصوت والصور + بيانٌ CSV/JSON)،
// والإعدادات العامّة (المحادثة الخارجية · قنوات التصوير التلقائية)، وسجلّ التدقيق.
// للإدارة وحدها — والخادم يفرض ذلك (`canManage`).
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowRight, Plus, Archive, ArchiveRestore, Save, Loader2, ShieldCheck, Search, X, BarChart3, Download } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { HoldToConfirmButton } from '@planet/components/ui/hold-to-confirm-button'
import { Toggle, COLOR } from './ui'
import { StatsView } from './PttSheets'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.ptt'
import { fmtDate, intlTag } from '@planet/lib/intlLocale'
import { showPersonNow } from '@planet/lib/nameDisplay'

type Kind = 'team' | 'dept' | 'custom' | 'external'
type ExtKind = 'guest' | 'prospect' | 'applicant'
interface Channel {
  id?: string; name: string; emoji: string; kind: Kind; dept?: string; members: string[]
  ext: { all: ExtKind[]; ids: string[] }; retentionDays: number; archived?: boolean; createdBy?: string; updatedAt?: string
  color?: string; desc?: string; rules?: string; hasPwd?: boolean; joinable?: boolean; transcribe?: boolean
  roles?: Record<string, 'owner' | 'mod' | 'listen'>; shoot?: { client: string; date?: string }; autoArchiveAt?: string
  /** للكتابة وحدها — لا تُقرأ كلمة السرّ أبداً */
  password?: string; clearPassword?: boolean
}
interface Settings { extDm: boolean; extToExt: boolean; shootAuto: boolean; shootArchiveHours: number; dmRetention: number }
interface AdminData {
  channels: Channel[]
  employees: { id: string; name: string; dept?: string }[]
  depts: string[]
  guests: { id: string; name: string }[]
  audit: { at: string; by: string; action: string; target: string; detail?: string }[]
  settings: Settings
  ai: boolean
}

const KINDS: { v: Kind; label: string; hint: string }[] = [
  { v: 'team', get label() { return tNow('vcPttAdmin.wholeTeam') }, get hint() { return tNow('vcPttAdmin.everyEmployeeExceptFreelancers') } },
  { v: 'dept', get label() { return tNow('vcPttAdmin.department') }, get hint() { return tNow('vcPttAdmin.departmentStaffAnyoneYou') } },
  { v: 'custom', get label() { return tNow('vcPttAdmin.custom') }, get hint() { return tNow('vcPttAdmin.onlyThePeopleYou') } },
  { v: 'external', get label() { return tNow('vcPttAdmin.sharedWithOutsiders') }, get hint() { return tNow('vcPttAdmin.externalAccountsYouPick') } },
]
const EXT: { v: ExtKind; label: string }[] = [
  { v: 'guest', get label() { return tNow('vcPttAdmin.allActiveGuests') } }, { v: 'prospect', get label() { return tNow('vcPttAdmin.allProspects') } }, { v: 'applicant', get label() { return tNow('vcPttAdmin.allJobApplicants') } },
]
const ACTION_AR: Record<string, string> = {
  get channel_create() { return tNow('vcPttAdmin.createdAChannel') }, get channel_update() { return tNow('vcPttAdmin.editedAChannel') }, get channel_archive() { return tNow('vcPttAdmin.archivedAChannel') }, get channel_restore() { return tNow('vcPttAdmin.restoredAChannel') }, get emergency_alert() { return tNow('vcPttAdmin.sentAnEmergencyAlert') },
  get clips_delete() { return tNow('vcPttAdmin.deletedRecordings') }, get clips_clear() { return tNow('vcPttAdmin.clearedAllOfA') }, get channel_delete() { return tNow('vcPttAdmin.permanentlyDeletedAnArchived') },
  get channel_export() { return tNow('vcPttAdmin.exportedAChannelLog') }, get settings() { return tNow('vcPttAdmin.editedSettings') }, get channel_join() { return tNow('vcPttAdmin.joinedAChannel') }, get channel_meta() { return tNow('vcPttAdmin.editedAChannelDescription') },
  get pin() { return tNow('vcPttAdmin.pinnedAnAnnouncement') }, get unpin() { return tNow('vcPttAdmin.removedAnAnnouncement') }, get mute() { return tNow('vcPttAdmin.mutedAMember') }, get unmute() { return tNow('vcPttAdmin.unmutedAMember') }, get member_kick() { return tNow('vcPttAdmin.kickedAMember') }, get member_block() { return tNow('vcPttAdmin.blockedAMember') },
  get member_unblock() { return tNow('vcPttAdmin.unblockedAMember') }, get member_role() { return tNow('vcPttAdmin.changedAMemberS') }, get request_approve() { return tNow('vcPttAdmin.approvedAJoinRequest') }, get request_reject() { return tNow('vcPttAdmin.declinedAJoinRequest') },
}
const blank = (): Channel => ({ name: '', emoji: '📻', kind: 'custom', members: [], ext: { all: [], ids: [] }, retentionDays: 30 })

export default function PttAdmin({ api, onClose }: { api: string; onClose: () => void }) {
  const { t: tr } = useT()
  const [d, setD] = useState<AdminData | null>(null)
  const [edit, setEdit] = useState<Channel | null>(null)
  const [saving, setSaving] = useState(false)
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<'channels' | 'settings' | 'audit'>('channels')
  const [stats, setStats] = useState<{ id: string; s: any } | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${api}?admin=1`, { cache: 'no-store' })
      const j = await res.json()
      if (!res.ok || !j?.ok) throw new Error(j?.error)
      setD(j)
    } catch { toast.error(tNow('vcPttAdmin.couldnTLoadAdmin')) }
  }, [api])
  useEffect(() => { void load() }, [load])

  const post = async (body: unknown) => {
    const res = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok || !j?.ok) throw new Error(String(j?.error || res.status))
    return j
  }
  const save = async () => {
    if (!edit) return
    if (!edit.name.trim()) return toast.error(tr('vcPttAdmin.typeTheChannelName'))
    if (edit.kind === 'dept' && !edit.dept) return toast.error(tr('vcPttAdmin.pickTheDepartment'))
    setSaving(true)
    try { await post({ action: 'save_channel', channel: edit }); toast.success(tr('vcPttAdmin.channelSaved')); setEdit(null); await load() }
    catch (e: any) { toast.error(e?.message === 'kind_locked' ? tr('vcPttAdmin.aChannelSType') : tr('tourAdmin.saveFailed')) }
    finally { setSaving(false) }
  }
  const archive = async (c: Channel, archived: boolean) => {
    try { await post({ action: 'archive', id: c.id, archived }); await load() } catch { toast.error(tr('vcPttAdmin.failed')) }
  }

  // 🗑️ الخطوة الثانية بعد الأرشفة: حذفٌ نهائي للقناة وكل تسجيلاتها
  const purge = async (c: Channel) => {
    try { const r = await post({ action: 'delete_channel', id: c.id }); toast.success(tr('vcPttAdmin.deletedAndRecordings', { name: c.name, v2: Number(r?.removed || 0).toLocaleString(intlTag()) })); await load() }
    catch { toast.error(tr('vcPttAdmin.couldnTDelete')) }
  }

  // 📦 تصدير سجلّ قناة: الخادم يعطي البيان وروابط موقّعة (١٠ دقائق) بعد فحص الإدارة ويسجّله،
  // والضغط هنا على الجهاز (jszip يُحمَّل عند الطلب) — لا ذاكرة خادمٍ لملفّاتٍ كبيرة
  const exportZip = async (c: Channel) => {
    setExporting(c.id!)
    const tid = toast.loading(tr('vcPttAdmin.preparingTheExport'))
    try {
      const res = await fetch(`${api}?export=${encodeURIComponent(c.id!)}`, { cache: 'no-store' })
      const j = await res.json()
      if (!res.ok || !j?.ok) throw new Error(j?.error)
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      zip.file('manifest.csv', j.csv)
      zip.file('manifest.json', JSON.stringify({ channel: j.channel, exportedAt: new Date().toISOString(), rows: j.rows.map((r: any) => ({ ...r, url: undefined })) }, null, 2))
      let n = 0, failed = 0
      for (const r of j.rows as { file: string; url: string | null; type: string }[]) {
        if (!r.file || !r.url) continue
        try {
          const b = await fetch(r.url)
          if (!b.ok) throw new Error()
          zip.file(`${r.type === 'image' ? 'images' : 'audio'}/${r.file}`, await b.blob())
          n++
          if (n % 10 === 0) toast.loading(tr('vcPttAdmin.collecting', { v1: n.toLocaleString(intlTag()) }), { id: tid })
        } catch { failed++ }
      }
      const blob = await zip.generateAsync({ type: 'blob' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = tr('vcPttAdmin.onAirZip', { name: c.name, v2: new Date().toISOString().slice(0, 10) })
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      toast.success(tr('vcPttAdmin.exportedFiles', { v1: n.toLocaleString(intlTag()), v2: failed ? tr('vcPttAdmin.failed2', { v1: failed.toLocaleString(intlTag()) }) : '' }), { id: tid })
    } catch { toast.error(tr('vcPttAdmin.exportFailed'), { id: tid }) }
    finally { setExporting(null) }
  }

  const empName = useMemo(() => new Map((d?.employees || []).map(e => [e.id, e.name])), [d])
  const guestName = useMemo(() => new Map((d?.guests || []).map(g => [`guest:${g.id}`, g.name])), [d])
  const filteredEmps = useMemo(() => (d?.employees || []).filter(e => !q || e.name.includes(q) || (e.dept || '').includes(q)), [d, q])

  if (!d) return <div className="grid place-items-center py-20"><Loader2 className="h-7 w-7 animate-spin text-violet-500" /></div>

  return (
    <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onClose} className="flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm font-black text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <ArrowRight className="h-4 w-4" /> {tr('common.back')}
        </button>
        <h2 className="flex items-center gap-2 text-lg font-black leading-snug text-slate-900 dark:text-white"><ShieldCheck className="h-5 w-5 text-violet-600 dark:text-violet-300" /> {tr('vcPttAdmin.manageOnAir')}</h2>
        <div className="ms-auto flex rounded-xl bg-slate-100 p-0.5 text-[0.8125rem] font-black dark:bg-slate-800">
          {(['channels', 'settings', 'audit'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={cn('rounded-lg px-3 py-1.5 transition', tab === t ? 'bg-white text-violet-700 shadow-sm dark:bg-slate-700 dark:text-violet-200' : 'text-slate-500 dark:text-slate-400')}>
              {t === 'channels' ? tr('vcPttAdmin.channels') : t === 'settings' ? tr('shell.settings') : tr('vcPttAdmin.auditLog')}
            </button>
          ))}
        </div>
      </div>

      {tab === 'settings' ? (
        <SettingsPanel initial={d.settings} post={post} onSaved={load} />
      ) : tab === 'audit' ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {d.audit.length === 0 && <li className="py-8 text-center text-sm font-bold text-slate-500 dark:text-slate-400">{tr('vcPttAdmin.nothingYet')}</li>}
          {d.audit.map((r, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-2 py-2 text-[0.8125rem]">
              <span className="font-black text-slate-800 dark:text-slate-100">{r.by}</span>
              <span className="text-slate-600 dark:text-slate-300">{ACTION_AR[r.action] || r.action}</span>
              <span className="font-bold text-violet-700 dark:text-violet-300">{r.target}</span>
              {r.detail && <span className="text-[0.75rem] text-slate-500 dark:text-slate-400">{r.detail}</span>}
              <span className="ms-auto text-[0.6875rem] text-slate-500 dark:text-slate-400">{new Date(r.at).toLocaleString(intlTag())}</span>
            </li>
          ))}
        </ul>
      ) : edit ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[5rem_1fr_9rem]">
            <label className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.icon')}
              <input value={edit.emoji} maxLength={4} onChange={e => setEdit({ ...edit, emoji: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-center text-xl dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.channelName')}
              <input value={edit.name} maxLength={40} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder={tr('vcPttAdmin.eGShootTeam')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
            </label>
            <label className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.retentionDays')}
              <input type="number" min={1} max={365} value={edit.retentionDays} onChange={e => setEdit({ ...edit, retentionDays: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" dir="ltr" />
            </label>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('portalX.type')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {KINDS.map(k => (
                <button key={k.v} type="button" disabled={!!edit.id && (edit.kind === 'external') !== (k.v === 'external')}
                  onClick={() => setEdit({ ...edit, kind: k.v })} aria-pressed={edit.kind === k.v}
                  className={cn('rounded-2xl border p-3 text-start transition disabled:opacity-40',
                    edit.kind === k.v ? 'border-violet-400 bg-violet-50 dark:border-violet-500/50 dark:bg-violet-500/10' : 'border-slate-200 hover:border-violet-200 dark:border-slate-700')}>
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">{k.label}</p>
                  <p className="text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{k.hint}</p>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.description')}
              <input value={edit.desc || ''} maxLength={300} onChange={e => setEdit({ ...edit, desc: e.target.value })} placeholder={tr('vcPttAdmin.whatSThisChannel')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
            </label>
            <label className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.rules')}
              <input value={edit.rules || ''} maxLength={600} onChange={e => setEdit({ ...edit, rules: e.target.value })} placeholder={tr('vcPttAdmin.eGWorkMessages')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={tr('vcPttAdmin.channelColor')}>
            <span className="me-1 text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.color')}</span>
            {Object.keys(COLOR).map(k => (
              <button key={k} type="button" role="radio" aria-checked={edit.color === k} aria-label={k} onClick={() => setEdit({ ...edit, color: k })}
                className={cn('h-7 w-7 rounded-full bg-gradient-to-br ring-offset-2 ring-offset-white transition dark:ring-offset-slate-900', COLOR[k].bg, edit.color === k ? 'ring-2 ring-slate-900 dark:ring-white' : '')} />
            ))}
          </div>
          {edit.kind === 'custom' && (
            <div className="space-y-1 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.access')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input type="password" autoComplete="new-password" value={edit.password || ''} onChange={e => setEdit({ ...edit, password: e.target.value, clearPassword: false })}
                  placeholder={edit.hasPwd ? tr('vcPttAdmin.passwordSavedTypeTo') : tr('vcPttAdmin.passwordOptional4Characters')} aria-label={tr('vcPttAdmin.channelPassword')}
                  className="h-10 min-w-[12rem] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                {edit.hasPwd && <button type="button" onClick={() => setEdit({ ...edit, password: '', clearPassword: !edit.clearPassword })} aria-pressed={!!edit.clearPassword}
                  className={cn('rounded-xl px-3 py-2 text-[0.75rem] font-black', edit.clearPassword ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                  {edit.clearPassword ? tr('vcPttAdmin.thePasswordWillBe') : tr('vcPttAdmin.removePassword')}</button>}
              </div>
              <Toggle on={!!edit.joinable} onChange={v => setEdit({ ...edit, joinable: v })} label={tr('vcPttAdmin.acceptsJoinRequests')} hint={tr('vcPttAdmin.showsAsLockedTo')} />
              <p className="text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{tr('vcPttAdmin.withAPasswordIt')}</p>
            </div>
          )}
          <Toggle on={!!edit.transcribe} onChange={v => setEdit({ ...edit, transcribe: v })} label={tr('vcPttAdmin.allowTranscriptionAiIn')}
            hint={d.ai ? tr('vcPttAdmin.onRequestOnlyPer') : tr('vcPttAdmin.noVoiceKeyConfigured')} />
          {edit.kind === 'dept' && (
            <label className="block text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.department2')}
              <select value={edit.dept || ''} onChange={e => setEdit({ ...edit, dept: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                <option value="">{tr('common.choose')}</option>
                {d.depts.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          )}
          {edit.kind === 'external' && (
            <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/60 p-3 dark:border-sky-500/30 dark:bg-sky-500/10">
              <p className="text-[0.75rem] font-black text-sky-900 dark:text-sky-100">{tr('vcPttAdmin.fromOutsideTheTeam')}</p>
              <div className="flex flex-wrap gap-2">
                {EXT.map(x => {
                  const on = edit.ext.all.includes(x.v)
                  return (
                    <button key={x.v} type="button" aria-pressed={on}
                      onClick={() => setEdit({ ...edit, ext: { ...edit.ext, all: on ? edit.ext.all.filter(k => k !== x.v) : [...edit.ext.all, x.v] } })}
                      className={cn('rounded-full border px-3 py-1 text-[0.75rem] font-black transition', on ? 'border-sky-500 bg-sky-600 text-white' : 'border-sky-200 bg-white text-sky-800 dark:border-sky-500/30 dark:bg-slate-800 dark:text-sky-200')}>
                      {x.label}
                    </button>
                  )
                })}
              </div>
              {d.guests.length > 0 && (
                <div>
                  <p className="mb-1 text-[0.6875rem] font-bold text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.orGuestsByName')}</p>
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                    {d.guests.map(g => {
                      const key = `guest:${g.id}`
                      const on = edit.ext.ids.includes(key)
                      return (
                        <button key={g.id} type="button" aria-pressed={on}
                          onClick={() => setEdit({ ...edit, ext: { ...edit.ext, ids: on ? edit.ext.ids.filter(k => k !== key) : [...edit.ext.ids, key] } })}
                          className={cn('rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-bold transition', on ? 'border-sky-500 bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-100' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                          {g.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {edit.ext.ids.filter(k => !guestName.has(k)).length > 0 && (
                <p className="text-[0.6875rem] font-bold text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.otherIncludedAccounts')} <bdi>{edit.ext.ids.filter(k => !guestName.has(k)).length}</bdi></p>
              )}
            </div>
          )}
          {edit.kind !== 'team' && (
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <p className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{tr('vcPttAdmin.employeesByName')} <bdi>({edit.members.length})</bdi></p>
                <label className="ms-auto flex items-center gap-1 rounded-xl border border-slate-200 px-2 dark:border-slate-700">
                  <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                  <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('common.search')} aria-label={tr('vcPttAdmin.searchForAnEmployee')}
                    className="w-28 bg-transparent py-1 text-[0.75rem] font-bold text-slate-700 outline-none dark:text-slate-200" />
                </label>
              </div>
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {filteredEmps.map(e => {
                  const on = edit.members.includes(e.id)
                  return (
                    <button key={e.id} type="button" aria-pressed={on}
                      onClick={() => setEdit({ ...edit, members: on ? edit.members.filter(x => x !== e.id) : [...edit.members, e.id] })}
                      className={cn('rounded-full border px-2.5 py-1 text-[0.75rem] font-bold transition', on ? 'border-violet-500 bg-violet-100 text-violet-900 dark:bg-violet-500/20 dark:text-violet-100' : 'border-slate-200 bg-white text-slate-600 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                      {showPersonNow(e)}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <RolesPicker edit={edit} setEdit={setEdit} employees={d.employees} />
          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-black text-white transition hover:bg-violet-500 disabled:opacity-60">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {tr('common.save')}
            </button>
            <button type="button" onClick={() => setEdit(null)} className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-black text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><X className="h-4 w-4" /> {tr('common.cancel')}</button>
          </div>
          <p className="text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{tr('vcPttAdmin.managementHasAccessTo')}</p>
        </div>
      ) : (
        <div className="space-y-2">
          <button type="button" onClick={() => setEdit(blank())}
            className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-sm font-black text-white transition hover:bg-violet-500"><Plus className="h-4 w-4" /> {tr('vcPttAdmin.newChannel')}</button>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {d.channels.map(c => (
              <li key={c.id} className={cn('flex items-center gap-3 py-2.5', c.archived && 'opacity-60')}>
                <span className="text-2xl" aria-hidden>{c.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-slate-800 dark:text-slate-100">{c.name}{c.archived ? tr('vcPttAdmin.archived') : ''}</p>
                  <p className="truncate text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">
                    {KINDS.find(k => k.v === c.kind)?.label}{c.dept ? ` · ${c.dept}` : ''} {tr('vcPttAdmin.retention')} <bdi>{c.retentionDays}</bdi> {tr('vcPttAdmin.days')}
                    {c.members.length ? ` · ${c.members.slice(0, 3).map(m => empName.get(m) || tr('vcPttAdmin.text')).join(tr('dash.listSep'))}${c.members.length > 3 ? ` +${c.members.length - 3}` : ''}` : ''}
                    {c.hasPwd ? ' · 🔑' : ''}{c.joinable ? ' · 🙋' : ''}{c.transcribe ? ' · ✍️' : ''}{c.shoot ? ` · 🎬 ${c.shoot.client}${c.autoArchiveAt ? tr('vcPttAdmin.archives', { v1: fmtDate(new Date(c.autoArchiveAt)) }) : ''}` : ''}
                  </p>
                  {stats && stats.id === c.id && <StatsView s={stats.s} />}
                </div>
                <button type="button" onClick={() => stats?.id === c.id ? setStats(null) : void fetch(`${api}?stats=${encodeURIComponent(c.id!)}`, { cache: 'no-store' }).then(r => r.json()).then(j => { if (j?.ok) setStats({ id: c.id!, s: j.stats }); else toast.error(tr('vcPttAdmin.failed')) }).catch(() => toast.error(tr('vcPttAdmin.failed')))}
                  aria-label={tr('vcPttAdmin.statsFor', { name: c.name })} title={tr('vcPttAdmin.stats')} className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"><BarChart3 className="h-4 w-4" /></button>
                <button type="button" disabled={!!exporting} onClick={() => void exportZip(c)} aria-label={tr('vcPttAdmin.exportLogFor', { name: c.name })} title={tr('vcPttAdmin.exportZip')}
                  className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800">{exporting === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}</button>
                <button type="button" onClick={() => setEdit({ ...c, password: '', clearPassword: false })} className="rounded-xl px-3 py-1.5 text-[0.75rem] font-black text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10">{tr('common.edit')}</button>
                <button type="button" onClick={() => void archive(c, !c.archived)} aria-label={c.archived ? tr('vcPttAdmin.restore') : tr('vcPttAdmin.archive')} title={c.archived ? tr('vcPttAdmin.restore') : tr('vcPttAdmin.archive')}
                  className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
                  {c.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                </button>
                {c.archived && (
                  <HoldToConfirmButton size="sm" label={tr('uiX.purge')} confirmedLabel={tr('vcPttAdmin.deleted')} onConfirm={() => void purge(c)} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** 🎭 الأدوار: مشرفون (كتم · طرد · تثبيت · قبول طلبات) واستماعٌ فقط — من الموظفين */
function RolesPicker({ edit, setEdit, employees }: { edit: Channel; setEdit: (c: Channel) => void; employees: { id: string; name: string }[] }) {
  const { t } = useT()
  const [q, setQ] = useState('')
  const roles = edit.roles || {}
  const set = (id: string, r: 'mod' | 'listen' | null) => {
    const next = { ...roles }
    if (r) next[`emp:${id}`] = r; else delete next[`emp:${id}`]
    setEdit({ ...edit, roles: next })
  }
  const withRole = employees.filter(e => roles[`emp:${e.id}`])
  const list = q ? employees.filter(e => e.name.includes(q)).slice(0, 12) : []
  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="text-[0.75rem] font-black text-slate-600 dark:text-slate-300">{t('vcPttAdmin.channelRolesModeratorsMute')}</p>
      <div className="flex flex-wrap gap-1.5">
        {withRole.map(e => (
          <span key={e.id} className="flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[0.75rem] font-black text-violet-900 dark:bg-violet-500/20 dark:text-violet-100">
            {showPersonNow(e)} · {roles[`emp:${e.id}`] === 'mod' ? t('vcPttAdmin.moderator') : t('vcPttAdmin.listenOnly')}
            <button type="button" onClick={() => set(e.id, null)} aria-label={t('vcPttAdmin.removeSRole', { name: e.name })} className="grid h-5 w-5 place-items-center rounded-full hover:bg-violet-200 dark:hover:bg-violet-500/30"><X className="h-3 w-3" /></button>
          </span>
        ))}
        {!withRole.length && <span className="text-[0.75rem] font-bold text-slate-500 dark:text-slate-400">{t('vcPttAdmin.noRolesEveryoneIs')}</span>}
      </div>
      <label className="flex items-center gap-1 rounded-xl border border-slate-200 px-2 dark:border-slate-700">
        <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('vcPttAdmin.searchToAddA')} aria-label={t('vcPttAdmin.searchForAnEmployee2')} className="min-w-0 flex-1 bg-transparent py-1.5 text-[0.75rem] font-bold text-slate-700 outline-none dark:text-slate-200" />
      </label>
      {list.map(e => (
        <div key={e.id} className="flex items-center gap-2 text-[0.75rem] font-bold text-slate-700 dark:text-slate-200">
          <span className="min-w-0 flex-1 truncate">{showPersonNow(e)}</span>
          <button type="button" onClick={() => { set(e.id, 'mod'); setQ('') }} className="rounded-lg bg-violet-600 px-2 py-1 font-black text-white">{t('vcPttAdmin.moderator')}</button>
          <button type="button" onClick={() => { set(e.id, 'listen'); setQ('') }} className="rounded-lg bg-slate-200 px-2 py-1 font-black text-slate-800 dark:bg-slate-700 dark:text-slate-100">{t('vcPttAdmin.listenOnly')}</button>
        </div>
      ))}
    </div>
  )
}

/** ⚙️ الإعدادات العامّة — كلّها مُطفأة افتراضياً */
function SettingsPanel({ initial, post, onSaved }: { initial: Settings; post: (b: unknown) => Promise<any>; onSaved: () => void }) {
  const { t } = useT()
  const [s, setS] = useState<Settings>(initial)
  const [busy, setBusy] = useState(false)
  return (
    <div className="max-w-xl space-y-1">
      <p className="px-2 pb-1 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{t('vcPttAdmin.directMessages')}</p>
      <Toggle on={s.extDm} onChange={v => setS({ ...s, extDm: v })} label={t('vcPttAdmin.externalAccountsEmployeesDirectly')} hint={t('vcPttAdmin.onlyWithEmployeesListed')} />
      <Toggle on={s.extToExt} onChange={v => setS({ ...s, extToExt: v })} label={t('vcPttAdmin.externalAccountsEachOther')} hint={t('vcPttAdmin.betweenThoseSharingAn')} />
      <label className="flex items-center gap-3 px-2 py-2 text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{t('vcPttAdmin.directMessageRetentionDays')}
        <input type="number" min={1} max={365} value={s.dmRetention} onChange={e => setS({ ...s, dmRetention: Number(e.target.value) })} dir="ltr"
          className="w-20 rounded-xl border border-slate-200 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
      </label>
      <p className="px-2 pb-1 pt-3 text-[0.75rem] font-black text-slate-500 dark:text-slate-400">{t('vcPttAdmin.shootChannels')}</p>
      <Toggle on={s.shootAuto} onChange={v => setS({ ...s, shootAuto: v })} label={t('vcPttAdmin.anAutomaticChannelFor')} hint={t('vcPttAdmin.twoDaysBeforeThe')} />
      <label className="flex items-center gap-3 px-2 py-2 text-[0.875rem] font-black text-slate-800 dark:text-slate-100">{t('vcPttAdmin.archiveTheChannelThis')}
        <input type="number" min={1} max={720} value={s.shootArchiveHours} onChange={e => setS({ ...s, shootArchiveHours: Number(e.target.value) })} dir="ltr"
          className="w-20 rounded-xl border border-slate-200 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
      </label>
      <p className="px-2 text-[0.6875rem] font-bold text-slate-500 dark:text-slate-400">{t('vcPttAdmin.archivingDeletesNothingPermanent')}</p>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); void post({ action: 'save_settings', settings: s }).then(() => { toast.success(t('tourAdmin.saved')); onSaved() }).catch(() => toast.error(t('tourAdmin.saveFailed'))).finally(() => setBusy(false)) }}
        className="mt-2 flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-black text-white hover:bg-violet-500 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t('vcPttAdmin.saveSettings')}
      </button>
    </div>
  )
}
