'use client'
import '@planet/i18n/parts/work.ar.common'
// 🔗 ربط موضوع الدردشة بسجلّ (المرحلة ٢) — المنتقي · الشريحة في رأس الموضوع · اللوحة الجانبية ·
// قائمة «المحادثات» في صفحات السجلّات. المنطق في `lib/chatTopicLinks`، والتفاصيل والقوائم من الخادم
// **بصلاحيات القارئ** (`/api/chat/link-details` · `/api/chat/topic-links` · `/api/chat/link-search`).
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  X, Link2, Unlink, Search, ExternalLink, Users, User, CheckSquare, Receipt, FileSignature, Megaphone, Image as ImageIcon,
  Loader2, MessageSquare, Lock,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { useT } from '@planet/i18n/client'
import type { TKey } from '@planet/i18n/core'
import { deptLabel } from '@planet/lib/deptGroups'
import {
  LINK_TYPES, recordHref, type LinkType, type TopicLink, type LinkDetails,
} from '@planet/lib/chatTopicLinks'

export const LINK_TYPE_KEY: Record<LinkType, TKey> = {
  client: 'waLinks.tClient', employee: 'waLinks.tEmployee', task: 'waLinks.tTask', invoice: 'waLinks.tInvoice',
  contract: 'waLinks.tContract', campaign: 'waLinks.tCampaign', post: 'waLinks.tPost',
}
const LINK_TYPE_ICON: Record<LinkType, typeof Users> = {
  client: Users, employee: User, task: CheckSquare, invoice: Receipt, contract: FileSignature, campaign: Megaphone, post: ImageIcon,
}
export const linkTypeLabel = (tr: (k: TKey) => string, t: string | undefined) =>
  t && (LINK_TYPES as readonly string[]).includes(t) ? tr(LINK_TYPE_KEY[t as LinkType]) : ''

function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const { t: tr } = useT()
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className={cn('relative flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-xl', wide ? 'max-w-lg' : 'max-w-md')}
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 bg-[#00a884] px-4 py-3 text-white">
          <button type="button" onClick={onClose} aria-label={tr('waLinks.close')}><X className="h-5 w-5" /></button>
          <p className="min-w-0 flex-1 truncate text-[1rem] font-bold">{title}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

interface Hit { type: LinkType; id: string; name: string; sub?: string; href?: string }

/** 🔎 منتقي السجلّ — النوع ثم البحث بالاسم أو الرقم (بصلاحيات الباحث على الخادم) */
export function LinkPickerModal({ current, onSave, onClose }: {
  current?: TopicLink | null
  onSave: (l: TopicLink | null) => void
  onClose: () => void
}) {
  const { t: tr } = useT()
  const [type, setType] = useState<LinkType>(current?.type || 'client')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setHits([]); setBusy(false); return }
    const n = ++seq.current
    setBusy(true)
    const h = setTimeout(() => {
      fetch(`/api/chat/link-search?${new URLSearchParams({ type, q: term }).toString()}`, { cache: 'no-store' })
        .then(r => r.json()).then(d => { if (n === seq.current) setHits(Array.isArray(d?.hits) ? d.hits : []) })
        .catch(() => { if (n === seq.current) setHits([]) })
        .finally(() => { if (n === seq.current) setBusy(false) })
    }, 250)
    return () => clearTimeout(h)
  }, [q, type])
  return (
    <Sheet title={tr('waLinks.linkTitle')} onClose={onClose} wide>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="mb-3 text-[0.75rem] leading-5 text-slate-500">{tr('waLinks.optional')}</p>
        {current && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 dark:bg-emerald-500/10">
            <LinkChip link={current} />
            <span className="flex-1" />
            <button type="button" onClick={() => { onSave(null); onClose() }}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.75rem] font-bold text-red-600 hover:bg-red-50">
              <Unlink className="h-3.5 w-3.5" />{tr('waLinks.unlink')}
            </button>
          </div>
        )}
        <div className="mb-3 flex flex-wrap gap-1.5">
          {LINK_TYPES.map(t => {
            const Icon = LINK_TYPE_ICON[t]
            return (
              <button key={t} type="button" onClick={() => { setType(t); setHits([]) }}
                className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.75rem] font-bold ring-1 transition',
                  type === t ? 'bg-[#00a884] text-white ring-[#00a884]' : 'text-slate-600 ring-slate-200 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700')}>
                <Icon className="h-3.5 w-3.5" />{tr(LINK_TYPE_KEY[t])}
              </button>
            )
          })}
        </div>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waLinks.searchPh')}
            className="w-full rounded-lg bg-slate-100 py-2 pe-3 ps-9 text-[0.875rem] outline-none dark:bg-slate-800 dark:text-slate-100" />
        </div>
        <div className="min-h-[6rem] rounded-lg border border-slate-100 dark:border-slate-800">
          {q.trim().length < 2 ? (
            <p className="px-3 py-4 text-center text-[0.75rem] text-slate-400">{tr('waLinks.typeMore')}</p>
          ) : busy && !hits.length ? (
            <p className="flex items-center justify-center gap-2 px-3 py-4 text-[0.75rem] text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" />{tr('waLinks.searching')}</p>
          ) : !hits.length ? (
            <p className="px-3 py-4 text-center text-[0.75rem] text-slate-400">{tr('waLinks.noResults')}</p>
          ) : hits.map(h => (
            <button key={`${h.type}-${h.id}`} type="button"
              onClick={() => { onSave({ type: h.type, id: h.id, name: h.name, ...(h.href ? { href: h.href } : {}) }); onClose() }}
              className="flex w-full items-center gap-2 border-b border-slate-50 px-3 py-2 text-start last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.84375rem] font-bold text-slate-800 dark:text-slate-100">{h.name}</span>
                {h.sub && <span className="block truncate text-[0.6875rem] text-slate-500">{h.sub}</span>}
              </span>
              <Link2 className="h-4 w-4 shrink-0 text-[#00a884]" />
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <button type="button" onClick={onClose} className="rounded-full px-4 py-1.5 text-[0.8125rem] font-bold text-slate-500 hover:bg-slate-100">{tr('waTopics.cancel')}</button>
      </div>
    </Sheet>
  )
}

/** 🏷️ شريحة السجلّ المربوط — في رأس الموضوع وفي المنتقي */
export function LinkChip({ link, onClick, small }: { link: TopicLink; onClick?: () => void; small?: boolean }) {
  const { t: tr } = useT()
  const Icon = LINK_TYPE_ICON[link.type] || Link2
  const cls = cn('inline-flex min-w-0 max-w-[14rem] shrink items-center gap-1 rounded-full bg-sky-50 font-bold text-sky-800 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-400/30',
    small ? 'px-1.5 py-px text-[0.625rem]' : 'px-2 py-0.5 text-[0.6875rem]', onClick && 'hover:brightness-95')
  const body = (
    <>
      <Icon className={small ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'} />
      <span className="truncate">{link.name}</span>
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} className={cls} title={`${tr(LINK_TYPE_KEY[link.type])}: ${link.name}`}>{body}</button>
    : <span className={cls} title={`${tr(LINK_TYPE_KEY[link.type])}: ${link.name}`}>{body}</span>
}

// ── 🧭 مواضيع السجلّ في كل المحادثات (مصفّاةً بعضوية القارئ على الخادم) ──────────
interface LinkedItem {
  convKey: string; topicId: string; title: string; status: string; archived: boolean; at: string
  conv: { type: string; label: string }; href: string
}
function useLinkedTopics(type: LinkType | '', id: string, exclude = '') {
  const [items, setItems] = useState<LinkedItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!type || !id) { setItems([]); return }
    let alive = true
    setItems(null); setFailed(false)
    fetch(`/api/chat/topic-links?${new URLSearchParams({ type, id, ...(exclude ? { exclude } : {}) }).toString()}`, { cache: 'no-store' })
      .then(r => r.json()).then(d => { if (alive) { if (d?.ok) setItems(Array.isArray(d.items) ? d.items : []); else { setItems([]); setFailed(true) } } })
      .catch(() => { if (alive) { setItems([]); setFailed(true) } })
    return () => { alive = false }
  }, [type, id, exclude])
  return { items, failed }
}

function convLabel(c: LinkedItem['conv'], tr: (k: TKey, v?: Record<string, string | number>) => string): string {
  switch (c.type) {
    case 'dm': return c.label ? tr('waLinks.convDm', { name: c.label }) : tr('waLinks.convDmAnon')
    case 'all': return tr('waLinks.convAll')
    case 'dept': return tr('waLinks.convDept', { name: deptLabel(c.label as any) || c.label })
    case 'client': return tr('waLinks.convClient', { name: c.label })
    case 'custom': return tr('waLinks.convCustom', { name: c.label })
    default: return c.label
  }
}

const STATUS_KEY: Record<string, TKey> = { open: 'waTopics.statusOpen', waiting: 'waTopics.statusWaiting', closed: 'waTopics.statusClosed' }

function LinkedRows({ items, onNavigate }: { items: LinkedItem[]; onNavigate?: () => void }) {
  const { t: tr } = useT()
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map(it => (
        <li key={`${it.convKey}|${it.topicId}`}>
          <Link href={it.href} onClick={onNavigate}
            className="flex items-center gap-2 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">
            <MessageSquare className="h-4 w-4 shrink-0 text-[#00a884]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.84375rem] font-bold text-slate-800 dark:text-slate-100">{it.title}</span>
              <span className="block truncate text-[0.6875rem] text-slate-500">{convLabel(it.conv, tr)}</span>
            </span>
            {it.archived
              ? <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[0.625rem] font-bold text-slate-500 dark:bg-slate-800">{tr('waLinks.archived')}</span>
              : <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[0.625rem] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{tr(STATUS_KEY[it.status] || 'waTopics.statusOpen')}</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** 📂 لوحة السجلّ المربوط — التفاصيل (بصلاحيات القارئ) · «افتح الملف» · المواضيع الأخرى */
export function LinkPanel({ convKey, topicId, link, canEdit, onEdit, onClose }: {
  convKey: string; topicId: string; link: TopicLink; canEdit: boolean; onEdit: () => void; onClose: () => void
}) {
  const { t: tr } = useT()
  const [d, setD] = useState<LinkDetails | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    setD(null); setFailed(false)
    fetch(`/api/chat/link-details?${new URLSearchParams({ type: link.type, id: link.id, name: link.name }).toString()}`, { cache: 'no-store' })
      .then(r => r.json()).then(x => { if (alive) { if (x?.ok && x.details) setD(x.details); else setFailed(true) } })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [link.type, link.id, link.name])
  const others = useLinkedTopics(link.type, link.id, `${convKey}|${topicId}`)
  const href = d?.href || recordHref(link)
  return (
    <div className="fixed inset-0 z-[88] flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/30" />
      <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl dark:bg-slate-900" onClick={e => e.stopPropagation()}
        aria-label={tr('waLinks.details')}>
        <div className="flex items-center gap-3 bg-[#00a884] px-4 py-3 text-white">
          <button type="button" onClick={onClose} aria-label={tr('waLinks.close')}><X className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.6875rem] opacity-90">{tr(LINK_TYPE_KEY[link.type])}</p>
            <p className="truncate text-[1rem] font-bold">{d?.name || link.name}</p>
          </div>
          {canEdit && (
            <button type="button" onClick={onEdit} title={tr('waLinks.changeLink')} aria-label={tr('waLinks.changeLink')}
              className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/15"><Link2 className="h-4 w-4" /></button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Link href={href} onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#00a884] px-4 py-1.5 text-[0.8125rem] font-bold text-white hover:brightness-105">
              <ExternalLink className="h-4 w-4" />{tr('waLinks.openFile')}
            </Link>
          </div>
          <div className="px-4 py-3">
            {!d && !failed && <p className="flex items-center gap-2 text-[0.8125rem] text-slate-400"><Loader2 className="h-4 w-4 animate-spin" />{tr('waLinks.searching')}</p>}
            {failed && <p className="text-[0.8125rem] font-bold text-red-600">{tr('waLinks.loadFailed')}</p>}
            {d?.restricted && (
              <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[0.8125rem] leading-5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />{tr('waLinks.restricted')}
              </p>
            )}
            {d && !d.restricted && d.sections.map((s, i) => (
              <section key={i} className="mb-3">
                <h3 className="mb-1 text-[0.75rem] font-bold text-slate-500">{s.title || (s.k ? tr(s.k as TKey) : '')}</h3>
                <dl className="rounded-lg border border-slate-100 dark:border-slate-800">
                  {s.fields.map((f, j) => (
                    <div key={j} className="flex gap-3 border-b border-slate-50 px-3 py-1.5 text-[0.8125rem] last:border-0 dark:border-slate-800">
                      <dt className="w-28 shrink-0 text-slate-500">{f.label || (f.k ? tr(f.k as TKey) : '')}</dt>
                      <dd className={cn('min-w-0 flex-1 break-words text-slate-800 dark:text-slate-100', f.kind === 'long' && 'whitespace-pre-line', f.kind === 'money' && 'tabular-nums')}>{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
            <h3 className="mb-1 text-[0.75rem] font-bold text-slate-500">{tr('waLinks.otherTopics')}</h3>
            {others.items === null
              ? <p className="text-[0.75rem] text-slate-400"><Loader2 className="inline h-3.5 w-3.5 animate-spin" /></p>
              : others.items.length
                ? <div className="rounded-lg border border-slate-100 dark:border-slate-800"><LinkedRows items={others.items} onNavigate={onClose} /></div>
                : <p className="text-[0.75rem] text-slate-400">{tr('waLinks.noOtherTopics')}</p>}
          </div>
        </div>
      </aside>
    </div>
  )
}

/** 💬 تبويب «المحادثات» في صفحة السجلّ — مواضيعه المربوطة التي يراها القارئ */
export function LinkedTopicsList({ type, id, className }: { type: LinkType; id: string; className?: string }) {
  const { t: tr } = useT()
  const { items, failed } = useLinkedTopics(type, id)
  return (
    <div className={cn('rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900', className)} data-tour="record-conversations">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <MessageSquare className="h-4 w-4 text-[#00a884]" />
        <h2 className="text-[0.9375rem] font-bold text-slate-800 dark:text-slate-100">{tr('waLinks.conversations')}</h2>
      </div>
      <p className="px-4 pt-2 text-[0.75rem] text-slate-500">{tr('waLinks.convHint')}</p>
      <div className="p-2">
        {items === null
          ? <p className="flex items-center gap-2 px-2 py-4 text-[0.8125rem] text-slate-400"><Loader2 className="h-4 w-4 animate-spin" />{tr('waLinks.searching')}</p>
          : failed
            ? <p className="px-2 py-4 text-[0.8125rem] font-bold text-red-600">{tr('waLinks.loadFailed')}</p>
            : items.length
              ? <LinkedRows items={items} />
              : <p className="px-2 py-4 text-[0.8125rem] text-slate-400">{tr('waLinks.noConversations')}</p>}
      </div>
    </div>
  )
}
