'use client'
import '@planet/i18n/parts/work.ar.common'
// 🗂️ مواضيع المحادثة — القائمة الجانبية · الشريط · نوافذ الحالة/التسمية/النقل · سطر رسالة النظام.
// المنطق كلّه في `lib/chatTopics` (نقيّ ومُختبَر)؛ هنا العرض والتخزين وحدهما.
//
// التخزين: `chat_topics_<المحادثة>` (عنصرٌ لكل موضوع، تعديلٌ بالعنصر فلا يُدهس موضوع زميل) و
// `chatwa_topic_reads_<المحادثة>` (`<أنا>|<الموضوع>` ⇒ آخر قراءة). الخادم يحكم المفتاحين بحكم
// المحادثة نفسها (`lib/ownerOnly.dmConvOfKey`).
import { useCallback, useMemo, useRef, useState } from 'react'
import { Plus, X, Check, MoreVertical, Pencil, Archive, ArchiveRestore, CircleDot, Hourglass, CheckCircle2, ChevronDown, ListTree, ArrowRightLeft, Link2, ListPlus } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { useKeyedList } from '@planet/hooks/useWaChat'
import { useT } from '@planet/i18n/client'
import type { TKey, Vars } from '@planet/i18n/core'
import { DropMenu } from './WaParts'
import {
  TOPIC_TITLE_MAX, RESOLUTION_MAX, chatTopicsKey, chatTopicReadsKey, topicReadId, isGeneral, statusOf,
  orderTopics, archivedTopics, myTopicReads, canManageTopic, canChangeStatus,
  type ChatTopic, type TopicReadMark, type TopicStatus,
} from '@planet/lib/chatTopics'
import type { WaMessage, WaSystemEvent } from '@planet/lib/waChat'
import type { TopicLink } from '@planet/lib/chatTopicLinks'
import { LinkChip, LinkPickerModal, linkTypeLabel } from './ChatTopicLink'

type TrFn = (k: TKey, v?: Vars) => string

// ── 🧰 الهوك: المواضيع وقراءاتي ─────────────────────────────────────────────
export function useChatTopics(convKey: string, me: string, enabled: boolean) {
  const { map, update, loaded } = useKeyedList<ChatTopic>(enabled && convKey ? chatTopicsKey(convKey) : '')
  const { map: readMap, update: updateRead } = useKeyedList<TopicReadMark>(enabled && convKey && me ? chatTopicReadsKey(convKey) : '')
  const topics = useMemo(() => Object.values(map).filter(t => t && t.id && t.title), [map])
  const reads = useMemo(() => myTopicReads(readMap, me), [readMap, me])
  const readsRef = useRef(reads)
  readsRef.current = reads
  const byId = useCallback((id: string): ChatTopic | undefined => map[id], [map])
  /** أعلن قراءتي لموضوعٍ حتى `at` — ولا كتابة إن لم يتقدّم شيء */
  const markTopicRead = useCallback((topicId: string, at: string) => {
    if (!enabled || !convKey || !me || !at) return
    if ((readsRef.current[topicId] || '') >= at) return
    readsRef.current = { ...readsRef.current, [topicId]: at }
    const id = topicReadId(me, topicId)
    // تعديلٌ بالعنصر مع عرضٍ متفائل — العدّاد ينطفئ فوراً
    updateRead(id, () => ({ id, at }))
  }, [enabled, convKey, me, updateRead])
  return { topics, byId, update, loaded, reads, markTopicRead }
}

// ── 🎨 الحالة ──────────────────────────────────────────────────────────────
const STATUS_META: Record<TopicStatus, { key: TKey; cls: string; icon: typeof CircleDot }> = {
  open: { key: 'waTopics.statusOpen', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30', icon: CircleDot },
  waiting: { key: 'waTopics.statusWaiting', cls: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/30', icon: Hourglass },
  closed: { key: 'waTopics.statusClosed', cls: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:ring-slate-500/40', icon: CheckCircle2 },
}

export function StatusChip({ topic, small }: { topic: ChatTopic; small?: boolean }) {
  const { t: tr } = useT()
  if (isGeneral(topic.id)) return null
  const st = statusOf(topic)
  const meta = STATUS_META[st]
  const Icon = meta.icon
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full font-bold ring-1', meta.cls, small ? 'px-1.5 py-px text-[0.625rem]' : 'px-2 py-0.5 text-[0.6875rem]')}>
      <Icon className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {st === 'waiting' && topic.waitingOnName ? tr('waTopics.waitingOn', { name: topic.waitingOnName }) : tr(meta.key)}
    </span>
  )
}

export const topicTitleShown = (t: ChatTopic | undefined, tr: TrFn) =>
  !t || isGeneral(t.id) ? tr('waTopics.general') : t.title

// ── 📋 القائمة ─────────────────────────────────────────────────────────────
export function TopicsList({ topics, current, unread, lastAt, me, admin, onPick, onCreate, onUnarchive, className }: {
  topics: ChatTopic[]
  current: string
  unread: Record<string, number>
  lastAt: Record<string, string>
  me: string
  admin: boolean
  onPick: (id: string) => void
  /** 🔗 `link` اختياري — يُربط الموضوع بسجلّ لحظة إنشائه (`lib/chatTopicLinks`) */
  onCreate: (title: string, link?: TopicLink | null) => void
  onUnarchive: (t: ChatTopic) => void
  className?: string
}) {
  const { t: tr } = useT()
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [newLink, setNewLink] = useState<TopicLink | null>(null)
  const [picking, setPicking] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const ordered = useMemo(() => orderTopics(topics, id => lastAt[id] || ''), [topics, lastAt])
  const archived = useMemo(() => archivedTopics(topics), [topics])
  const submit = () => {
    const t = title.trim()
    if (!t) return
    onCreate(t, newLink)
    setTitle(''); setAdding(false); setNewLink(null)
  }
  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex shrink-0 items-center gap-2 px-3 pb-1.5 pt-3">
        <ListTree className="h-4 w-4 wa-muted" />
        <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold wa-text">{tr('waTopics.topics')}</span>
        <button type="button" onClick={() => setAdding(v => !v)} title={tr('waTopics.newTopic')} aria-label={tr('waTopics.newTopic')}
          className="grid h-7 w-7 place-items-center rounded-full text-[#00a884] hover:bg-black/5">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {adding && (
        <div className="flex shrink-0 items-center gap-1 px-2 pb-2">
          <input autoFocus value={title} maxLength={TOPIC_TITLE_MAX} onChange={e => setTitle(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } if (e.key === 'Escape') setAdding(false) }}
            placeholder={tr('waTopics.topicTitlePh')}
            className="min-w-0 flex-1 rounded-lg bg-black/5 px-2.5 py-1.5 text-[0.8125rem] outline-none wa-text" />
          <button type="button" onClick={() => setPicking(true)} title={tr('waLinks.link')} aria-label={tr('waLinks.link')}
            className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-black/5', newLink ? 'text-sky-600' : 'wa-muted')}><Link2 className="h-4 w-4" /></button>
          <button type="button" onClick={submit} disabled={!title.trim()} aria-label={tr('waTopics.create')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#00a884] text-white disabled:opacity-40"><Check className="h-4 w-4" /></button>
        </div>
      )}
      {adding && newLink && (
        <div className="flex shrink-0 items-center gap-1 px-3 pb-2">
          <LinkChip link={newLink} small onClick={() => setPicking(true)} />
          <button type="button" onClick={() => setNewLink(null)} aria-label={tr('waLinks.unlink')} className="grid h-5 w-5 place-items-center rounded-full wa-muted hover:bg-black/5"><X className="h-3 w-3" /></button>
        </div>
      )}
      {picking && <LinkPickerModal current={newLink} onSave={l => setNewLink(l)} onClose={() => setPicking(false)} />}
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {ordered.map(t => {
          const n = unread[t.id] || 0
          const on = t.id === current
          return (
            <button key={t.id} type="button" onClick={() => onPick(t.id)}
              className={cn('flex w-full items-start gap-2 px-3 py-2 text-start transition-colors', on ? 'bg-[#00a884]/10' : 'hover:bg-black/5')}>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-[0.84375rem] wa-text', (on || n > 0) && 'font-bold')}>{topicTitleShown(t, tr)}</span>
                {!isGeneral(t.id) && (
                  <span className="mt-0.5 flex min-w-0 items-center gap-1">
                    <StatusChip topic={t} small />
                    {t.link && <LinkChip link={t.link} small />}
                  </span>
                )}
              </span>
              {n > 0 && (
                <span className="mt-0.5 grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[#25d366] px-1 text-[0.6875rem] font-bold text-white tabular-nums">{n > 99 ? '99+' : n}</span>
              )}
            </button>
          )
        })}
        {ordered.length === 1 && !adding && (
          <p className="px-3 py-2 text-[0.75rem] leading-5 wa-muted">{tr('waTopics.hint')}</p>
        )}
        {archived.length > 0 && (
          <div className="mt-1 border-t wa-divider pt-1">
            <button type="button" onClick={() => setShowArchived(v => !v)}
              className="flex w-full items-center gap-1.5 px-3 py-1.5 text-start text-[0.75rem] font-bold wa-muted hover:bg-black/5">
              <Archive className="h-3.5 w-3.5" />
              <span className="min-w-0 flex-1">{tr('waTopics.archivedN', { n: archived.length })}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showArchived && 'rotate-180')} />
            </button>
            {showArchived && archived.map(t => (
              <div key={t.id} className={cn('flex items-center gap-1 px-3 py-1.5', t.id === current && 'bg-[#00a884]/10')}>
                <button type="button" onClick={() => onPick(t.id)} className="min-w-0 flex-1 truncate text-start text-[0.8125rem] wa-muted">{t.title}</button>
                {canManageTopic(t, me, admin) && (
                  <button type="button" onClick={() => onUnarchive(t)} title={tr('waTopics.unarchive')} aria-label={tr('waTopics.unarchive')}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><ArchiveRestore className="h-3.5 w-3.5" /></button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── 🏷️ شريط الموضوع المفتوح ────────────────────────────────────────────────
export function TopicBar({ topic, me, admin, onStatus, onRename, onArchive, onOpenList, onLink, onOpenLink }: {
  topic: ChatTopic
  me: string
  admin: boolean
  onStatus: () => void
  onRename: () => void
  onArchive: (on: boolean) => void
  /** 🔗 اربط/غيّر الربط (أي عضو — وكل تغيير رسالة نظام) */
  onLink?: () => void
  /** 🔗 الشريحة: افتح لوحة السجلّ المربوط */
  onOpenLink?: () => void
  /** الجوال: فتح القائمة من العنوان */
  onOpenList?: () => void
}) {
  const { t: tr } = useT()
  const [menu, setMenu] = useState(false)
  const general = isGeneral(topic.id)
  const st = statusOf(topic)
  const manage = canManageTopic(topic, me, admin)
  return (
    <div className="relative flex shrink-0 flex-col border-b wa-divider wa-panel px-3 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onOpenList} disabled={!onOpenList}
          className="flex min-w-0 flex-1 items-center gap-2 text-start disabled:cursor-default">
          <span className="min-w-0 truncate text-[0.875rem] font-bold wa-text">{topicTitleShown(topic, tr)}</span>
          <StatusChip topic={topic} />
          {onOpenList && <ChevronDown className="h-4 w-4 shrink-0 wa-muted lg:hidden" />}
        </button>
        {!general && topic.link && <LinkChip link={topic.link} onClick={onOpenLink} />}
        {!general && (
          <div className="relative">
            <button type="button" onClick={() => setMenu(v => !v)} aria-label={tr('waTopics.changeStatus')}
              className="grid h-8 w-8 place-items-center rounded-full wa-muted hover:bg-black/5"><MoreVertical className="h-4 w-4" /></button>
            {menu && (
              <DropMenu onClose={() => setMenu(false)} className="end-0 top-9" items={[
                { label: tr('waTopics.changeStatus'), icon: <CircleDot className="h-4 w-4" />, onClick: onStatus, hidden: !canChangeStatus(topic) },
                { label: topic.link ? tr('waLinks.changeLink') : tr('waLinks.link'), icon: <Link2 className="h-4 w-4" />, onClick: () => onLink?.(), hidden: !onLink || !canChangeStatus(topic) },
                { label: tr('waTopics.rename'), icon: <Pencil className="h-4 w-4" />, onClick: onRename, hidden: !manage },
                { label: topic.archivedAt ? tr('waTopics.unarchive') : tr('waTopics.archive'), icon: topic.archivedAt ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />, onClick: () => onArchive(!topic.archivedAt), hidden: !manage },
              ]} />
            )}
          </div>
        )}
      </div>
      {!general && topic.resolution && (
        <p className={cn('mt-0.5 truncate text-[0.75rem]', st === 'closed' ? 'font-bold text-slate-600 dark:text-slate-300' : 'wa-muted')} title={topic.resolution}>
          {st === 'closed' ? tr('waTopics.resolution', { text: topic.resolution }) : tr('waTopics.lastResolution', { text: topic.resolution })}
        </p>
      )}
    </div>
  )
}

// ── 🧾 سطر رسالة النظام ────────────────────────────────────────────────────
export function systemLineText(s: WaSystemEvent, byName: string, me: string, fromId: string, tr: TrFn): string {
  const who = fromId && fromId === me ? tr('waTopics.you') : (byName || tr('waTopics.system'))
  const tName = (id: string | undefined, title: string | undefined) => (id && isGeneral(id)) || (!id && !title) ? tr('waTopics.general') : (title || '')
  switch (s.kind) {
    case 'topic_created': return tr('waTopics.sysCreated', { who, title: s.topicTitle || '' })
    case 'topic_renamed': return tr('waTopics.sysRenamed', { who, from: s.from || '', to: s.to || '' })
    case 'topic_archived': return tr('waTopics.sysArchived', { who, title: s.topicTitle || '' })
    case 'topic_unarchived': return tr('waTopics.sysUnarchived', { who, title: s.topicTitle || '' })
    case 'topic_status':
      if (s.status === 'closed') return tr('waTopics.sysClosed', { who, text: s.resolution || '' })
      if (s.status === 'waiting') return tr('waTopics.sysWaiting', { who, name: s.waitingOnName || '' })
      return s.reopened ? tr('waTopics.sysReopened', { who }) : tr('waTopics.sysOpen', { who })
    case 'member_added': return tr('waTopics.sysAdded', { who, names: (s.names || []).join(tr('waTopics.listSep')) })
    case 'member_removed': return tr('waTopics.sysRemoved', { who, names: (s.names || []).join(tr('waTopics.listSep')) })
    case 'message_moved': return tr('waTopics.sysMoved', { who, from: tName(s.fromTopic, s.from), to: tName(s.toTopic, s.to) })
    case 'topic_linked': return s.prevLinkName
      ? tr('waLinks.sysRelinked', { who, prev: s.prevLinkName, type: linkTypeLabel(tr, s.linkType), name: s.linkName || '' })
      : tr('waLinks.sysLinked', { who, type: linkTypeLabel(tr, s.linkType), name: s.linkName || '' })
    case 'topic_unlinked': return tr('waLinks.sysUnlinked', { who, type: linkTypeLabel(tr, s.linkType), name: s.linkName || '' })
    case 'task_created': return s.assigneeName
      ? tr('waTasks.sysCreatedFor', { title: s.taskTitle || '', name: s.assigneeName, who })
      : tr('waTasks.sysCreated', { title: s.taskTitle || '', who })
    default: return who
  }
}

export function SystemLine({ m, me, onJump }: { m: WaMessage; me: string; onJump?: (id: string) => void }) {
  const { t: tr } = useT()
  if (!m.system) return null
  const text = systemLineText(m.system, m.fromName, me, m.fromId, tr)
  const jumpable = (m.system.kind === 'message_moved' || m.system.kind === 'task_created') && m.system.msgId && onJump
  return (
    <div className="my-1.5 flex justify-center" data-system-msg>
      <button type="button" disabled={!jumpable} onClick={() => jumpable && onJump!(m.system!.msgId!)}
        className={cn('glass-solid max-w-[85%] rounded-lg bg-white/90 px-3 py-1 text-center text-[0.75rem] leading-5 wa-muted shadow-[0_1px_.5px_rgba(11,20,26,.13)] wa-date-chip',
          m.system.kind === 'topic_status' && m.system.status === 'closed' && 'font-bold', jumpable ? 'hover:underline' : 'cursor-default')}>
        {m.system.kind === 'message_moved' && <ArrowRightLeft className="me-1 inline h-3 w-3 align-[-2px]" />}
        {(m.system.kind === 'topic_linked' || m.system.kind === 'topic_unlinked') && <Link2 className="me-1 inline h-3 w-3 align-[-2px]" />}
        {m.system.kind === 'task_created' && <ListPlus className="me-1 inline h-3 w-3 align-[-2px]" />}
        {text}
      </button>
    </div>
  )
}

// ── 🪟 نافذةٌ صغيرة مشتركة ────────────────────────────────────────────────
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t: tr } = useT()
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 bg-[#00a884] px-4 py-3 text-white">
          <button type="button" onClick={onClose} aria-label={tr('waTopics.cancel')}><X className="h-5 w-5" /></button>
          <p className="min-w-0 flex-1 truncate text-[1rem] font-bold">{title}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

/** تغيير الحالة: مفتوح · مستني رد (من؟) · مغلق («شو انعمل» إلزامي) */
export function StatusModal({ topic, members, onSave, onClose }: {
  topic: ChatTopic
  members: { id: string; name: string }[]
  onSave: (status: TopicStatus, extra: { waitingOn?: { id: string; name: string }; resolution?: string }) => boolean
  onClose: () => void
}) {
  const { t: tr } = useT()
  const [status, setStatus] = useState<TopicStatus>(statusOf(topic))
  const [who, setWho] = useState(topic.waitingOn || '')
  const [res, setRes] = useState(statusOf(topic) === 'closed' ? topic.resolution || '' : '')
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const list = members.filter(p => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60)
  const save = () => {
    if (status === 'closed' && !res.trim()) { setErr(tr('waTopics.needsResolution')); return }
    if (status === 'waiting' && !who) { setErr(tr('waTopics.needsMember')); return }
    const p = members.find(x => x.id === who)
    if (onSave(status, { waitingOn: status === 'waiting' && p ? p : undefined, resolution: status === 'closed' ? res : undefined })) onClose()
  }
  return (
    <Modal title={tr('waTopics.changeStatus')} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="mb-3 truncate text-[0.8125rem] font-bold text-slate-700">{topic.title}</p>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {(['open', 'waiting', 'closed'] as TopicStatus[]).map(s => {
            const meta = STATUS_META[s]
            const Icon = meta.icon
            return (
              <button key={s} type="button" onClick={() => { setStatus(s); setErr('') }}
                className={cn('flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 text-[0.75rem] font-bold ring-1 transition', status === s ? meta.cls + ' ring-2' : 'text-slate-500 ring-slate-200 hover:bg-slate-50')}>
                <Icon className="h-4 w-4" />{tr(meta.key)}
              </button>
            )
          })}
        </div>
        {status === 'waiting' && (
          <div>
            <label className="mb-1 block text-[0.8125rem] font-bold text-slate-700">{tr('waTopics.pickAwaited')}</label>
            {members.length > 8 && (
              <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waChat.search')}
                className="mb-2 w-full rounded-lg bg-slate-100 px-3 py-2 text-[0.8125rem] outline-none" />
            )}
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-100">
              {list.map(p => (
                <button key={p.id} type="button" onClick={() => { setWho(p.id); setErr('') }}
                  className={cn('flex w-full items-center gap-2 px-3 py-2 text-start text-[0.8125rem] hover:bg-slate-50', who === p.id && 'bg-amber-50 font-bold')}>
                  <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-full border-2', who === p.id ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-300')}>
                    {who === p.id && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {status === 'closed' && (
          <div>
            <label className="mb-1 block text-[0.8125rem] font-bold text-slate-700">{tr('waTopics.resolutionLabel')}</label>
            <input autoFocus value={res} maxLength={RESOLUTION_MAX} onChange={e => { setRes(e.target.value); setErr('') }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save() } }}
              placeholder={tr('waTopics.resolutionPh')}
              className="w-full rounded-lg bg-slate-100 px-3 py-2 text-[0.875rem] outline-none" />
          </div>
        )}
        {err && <p className="mt-2 text-[0.75rem] font-bold text-red-600">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
        <button type="button" onClick={onClose} className="rounded-full px-4 py-1.5 text-[0.8125rem] font-bold text-slate-500 hover:bg-slate-100">{tr('waTopics.cancel')}</button>
        <button type="button" onClick={save} className="rounded-full bg-[#00a884] px-4 py-1.5 text-[0.8125rem] font-bold text-white hover:brightness-105">{tr('waTopics.save')}</button>
      </div>
    </Modal>
  )
}

export function RenameModal({ topic, onSave, onClose }: { topic: ChatTopic; onSave: (title: string) => void; onClose: () => void }) {
  const { t: tr } = useT()
  const [v, setV] = useState(topic.title)
  const save = () => { if (v.trim()) { onSave(v); onClose() } }
  return (
    <Modal title={tr('waTopics.renameTitle')} onClose={onClose}>
      <div className="p-4">
        <input autoFocus value={v} maxLength={TOPIC_TITLE_MAX} onChange={e => setV(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save() } }}
          className="w-full rounded-lg bg-slate-100 px-3 py-2 text-[0.875rem] outline-none" />
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
        <button type="button" onClick={onClose} className="rounded-full px-4 py-1.5 text-[0.8125rem] font-bold text-slate-500 hover:bg-slate-100">{tr('waTopics.cancel')}</button>
        <button type="button" onClick={save} disabled={!v.trim()} className="rounded-full bg-[#00a884] px-4 py-1.5 text-[0.8125rem] font-bold text-white disabled:opacity-50">{tr('waTopics.save')}</button>
      </div>
    </Modal>
  )
}

/** «انقل لموضوع…» — كل المواضيع الحيّة ما عدا موضوع الرسالة الحالي */
export function MoveModal({ topics, fromTopic, preview, onPick, onClose }: {
  topics: ChatTopic[]; fromTopic: string; preview: string; onPick: (topicId: string) => void; onClose: () => void
}) {
  const { t: tr } = useT()
  const list = orderTopics(topics).filter(t => t.id !== fromTopic)
  return (
    <Modal title={tr('waTopics.moveTitle')} onClose={onClose}>
      <p className="mx-3 mt-3 truncate rounded bg-slate-50 px-2 py-1 text-[0.75rem] text-slate-500">{preview}</p>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {list.map(t => (
          <button key={t.id} type="button" onClick={() => { onPick(t.id); onClose() }}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-start hover:bg-slate-50">
            <span className="min-w-0 flex-1 truncate text-[0.875rem] text-slate-800">{topicTitleShown(t, tr)}</span>
            <StatusChip topic={t} small />
          </button>
        ))}
      </div>
    </Modal>
  )
}

/** 📱 الجوال: زرٌّ عائم يفتح المواضيع في ورقةٍ من الأسفل */
export function TopicsFab({ count, onClick, bottom }: { count: number; onClick: () => void; bottom: number }) {
  const { t: tr } = useT()
  return (
    <button type="button" onClick={onClick} aria-label={tr('waTopics.openTopics')} title={tr('waTopics.topics')}
      className="absolute start-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white text-[#00a884] shadow-lg ring-1 ring-black/5 min-[1680px]:hidden"
      style={{ bottom }}>
      <ListTree className="h-5 w-5" />
      {count > 0 && <span className="absolute -top-1.5 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#25d366] px-1 text-[0.6875rem] font-bold text-white">{count > 99 ? '99+' : count}</span>}
    </button>
  )
}

export function TopicsSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[85] flex items-end lg:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/30" />
      <div className="relative flex max-h-[75vh] w-full flex-col overflow-hidden rounded-t-2xl wa-panel pb-[env(safe-area-inset-bottom)] shadow-2xl animate-pop" onClick={e => e.stopPropagation()}>
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-black/15" />
        {children}
      </div>
    </div>
  )
}

