'use client'
import '@planet/i18n/parts/work.ar.common'
import '@planet/i18n/parts/work.ar.wa'
// ℹ️ لوحة معلومات المحادثة — «معلومات جهة الاتصال / المجموعة» كواتساب ويب:
// الصورة والاسم، ثم الوسائط والروابط والمستندات والمميّزة بنجمة (تبويبات)،
// ثم الكتم والمفضّلة والأرشفة، وأعضاء الجروب. كل ما فيها **قراءةٌ من الرسائل
// نفسها** — لا فهرس ثانٍ للوسائط يتعفّن.
import { useMemo, useState } from 'react'
import { normalizeAttachments } from '@planet/lib/attachments'
import { isInlineViewable, downloadUrlFor } from '@planet/lib/fileView'
import { FileViewer } from '@planet/components/files/FileViewer'
import Link from 'next/link'
import {
  X, Phone, Video, Search, BellOff, Bell, Star, Archive, ArchiveRestore, Eraser, UserPlus,
  Trash2, FileText, Globe, ChevronLeft, Pin,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { useSharedList } from '@planet/hooks/useSharedList'
import { EmpAvatar } from '@planet/components/EmpAvatar'
import { linksIn } from '@planet/lib/linkify'
import { clockOf, dayLabel, hostOf, visibleFor, type ChatPref, type StarredRef, type WaConv, type WaMessage } from '@planet/lib/waChat'
import { ConvAvatar, convTitleShown } from './WaParts'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import { stepIn } from '@planet/lib/overlayStack'
import { useT } from '@planet/i18n/client'
import { showNameNow } from '@planet/lib/nameDisplay'

export type InfoTab = 'media' | 'links' | 'docs' | 'starred'

export function ChatInfoPanel({
  conv, subtitle, members, me, pref, starred, management, initialTab = 'media',
  onClose, onCall, onSearch, onJump, onToggleMute, onToggleFav, onToggleArchive, onClear,
  onManageMembers, onDeleteGroup, onOpenDm, extra,
}: {
  conv: WaConv
  subtitle: string
  members: { id: string; name: string; sub?: string }[]
  me: string
  pref?: ChatPref
  starred: StarredRef[]
  management: boolean
  initialTab?: InfoTab
  onClose: () => void
  onCall: (mode: 'audio' | 'video') => void
  onSearch: () => void
  onJump: (msgId: string) => void
  onToggleMute: () => void
  onToggleFav: () => void
  onToggleArchive: () => void
  onClear: () => void
  onManageMembers?: () => void
  onDeleteGroup?: () => void
  onOpenDm: (empId: string) => void
  /** إضافات النظام (العضو الآلي …) */
  extra?: React.ReactNode
}) {
  const { t: tr } = useT()
  const { list } = useSharedList<WaMessage>(conv.key)
  const [tab, setTab] = useState<InfoTab>(initialTab)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [viewFile, setViewFile] = useState<{ url: string; name: string } | null>(null)
  const msgs = useMemo(() => list.filter(m => m && !m.deletedAt && visibleFor(m, pref)), [list, pref])
  // 📎 رسالةٌ بعدّة مرفقات تُفرَد هنا مرفقاً مرفقاً — كلٌّ في مكانه من الوسائط/المستندات
  const flat = useMemo(() => msgs.flatMap(m => {
    const many = normalizeAttachments(m)
    return many.length > 1 ? many.map((a, i) => ({ ...m, id: `${m.id}#${i}`, fileUrl: a.url, fileName: a.name, fileKind: a.kind })) : [m]
  }), [msgs])
  const media = useMemo(() => flat.filter(m => m.fileUrl && (m.fileKind === 'image' || m.fileKind === 'video')).reverse(), [flat])
  // 🖼️ Esc يُغلق الصورة وحدها (لا اللوحة)، و→/← بين صور الوسائط بترتيب الشبكة
  const mediaImages = useMemo(() => media.filter(m => m.fileKind === 'image').map(m => m.fileUrl as string), [media])
  const lightboxStep = (dir: 1 | -1) => { const n = stepIn(mediaImages, lightbox, dir); if (n) setLightbox(n) }
  useOverlayKeys(!!lightbox, { onClose: () => setLightbox(null), onPrev: () => lightboxStep(-1), onNext: () => lightboxStep(1) })
  const docs = useMemo(() => flat.filter(m => m.fileUrl && (m.fileKind === 'file' || (!m.fileKind && !/\.(png|jpe?g|gif|webp|mp4|mov|webm)(\?|$)/i.test(m.fileName || m.fileUrl || '')))).reverse(), [flat])
  const links = useMemo(() => msgs.flatMap(m => linksIn(m.content || '').map(url => ({ url, m }))).reverse(), [msgs])
  const mine = useMemo(() => starred.filter(s => s.conv === conv.key), [starred, conv.key])
  const pinnedCount = msgs.filter(m => m.pinned).length

  const tabs: { id: InfoTab; label: string; n: number }[] = [
    { id: 'media', label: tr('chatInfo.media'), n: media.length },
    { id: 'links', label: tr('chatInfo.links'), n: links.length },
    { id: 'docs', label: tr('chatInfo.docs'), n: docs.length },
    { id: 'starred', label: tr('chatInfo.starred'), n: mine.length },
  ]

  return (
    <aside className="flex h-full min-h-0 w-full flex-col wa-panel">
      <div className="flex h-[59px] shrink-0 items-center gap-6 px-5 wa-panel">
        <button onClick={onClose} aria-label={tr('chatInfo.close')} className="wa-muted hover:opacity-70"><X className="h-6 w-6" /></button>
        <p className="text-[1rem] wa-text">{conv.type === 'dm' ? tr('chatInfo.contactInfo') : tr('chatInfo.groupInfo')}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* الرأس */}
        <div className="flex flex-col items-center px-6 pb-5 pt-7 wa-list">
          <ConvAvatar conv={conv} size={180} />
          <p className="mt-4 text-center text-[1.375rem] wa-text">{convTitleShown(conv)}</p>
          <p className="mt-1 text-center text-[0.875rem] wa-muted">{subtitle}</p>
          <div className="mt-5 flex gap-3">
            {[
              { label: tr('chatInfo.voice'), icon: <Phone className="h-5 w-5" />, run: () => onCall('audio') },
              { label: tr('chatInfo.video'), icon: <Video className="h-5 w-5" />, run: () => onCall('video') },
              { label: tr('chatInfo.search'), icon: <Search className="h-5 w-5" />, run: onSearch },
            ].map(a => (
              <button key={a.label} onClick={a.run}
                className="flex w-20 flex-col items-center gap-1.5 rounded-xl border wa-divider py-3 text-[#00a884] hover:bg-black/5">
                {a.icon}<span className="text-[0.8125rem] wa-text">{a.label}</span>
              </button>
            ))}
          </div>
        </div>

        {extra && <div className="mt-2 px-5 py-3 wa-list">{extra}</div>}

        {/* الوسائط والروابط والمستندات والمميّزة */}
        <div className="mt-2 wa-list">
          <div className="flex border-b wa-divider">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={cn('flex-1 border-b-[3px] py-3 text-[0.84375rem] transition-colors',
                  tab === t.id ? 'border-[#00a884] font-bold text-[#00a884]' : 'border-transparent wa-muted')}>
                {t.label}{t.n ? ` ${t.n}` : ''}
              </button>
            ))}
          </div>
          <div className="max-h-[340px] overflow-y-auto p-3">
            {tab === 'media' && (media.length ? (
              <div className="grid grid-cols-3 gap-1">
                {media.map(m => (
                  <button key={m.id} onClick={() => m.fileKind === 'image' ? setLightbox(m.fileUrl!) : window.open(m.fileUrl, '_blank')}
                    className="relative aspect-square overflow-hidden rounded bg-black/5">
                    {m.fileKind === 'image'
                      ? <img src={m.fileUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                      : <video src={m.fileUrl} className="h-full w-full object-cover" muted />}
                    {m.fileKind === 'video' && <span className="absolute bottom-1 end-1 rounded bg-black/50 px-1 text-[0.625rem] text-white">▶</span>}
                  </button>
                ))}
              </div>
            ) : <Empty text={tr('chatInfo.noMediaInThis')} />)}
            {tab === 'links' && (links.length ? links.map(({ url, m }, i) => (
              <a key={`${m.id}-${i}`} href={url} target="_blank" rel="noopener noreferrer"
                className="mb-1.5 flex items-center gap-3 rounded-lg p-2 hover:bg-black/5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-black/5"><Globe className="h-5 w-5 wa-muted" /></span>
                <span className="min-w-0 flex-1" dir="ltr">
                  <span className="block truncate text-[0.84375rem] font-bold wa-text">{hostOf(url)}</span>
                  <span className="block truncate text-[0.75rem] text-[#027eb5]">{url}</span>
                </span>
              </a>
            )) : <Empty text={tr('chatInfo.noLinks')} />)}
            {tab === 'docs' && (docs.length ? docs.map(m => {
              const inner = (
                <>
                  <span className="grid h-11 w-9 shrink-0 place-items-center rounded bg-black/5"><FileText className="h-5 w-5 text-[#7f66ff]" /></span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-[0.84375rem] wa-text">{m.fileName || tr('chatInfo.document')}</span>
                    <span className="block text-[0.71875rem] wa-muted">{showNameNow(m.fromName)} · {dayLabel(m.createdAt)}</span>
                  </span>
                </>
              )
              // HTML/PDF يُعرض في الكارد الكبير — رابط التخزين يُظهر HTML كوداً خاماً
              return isInlineViewable(m.fileUrl!, m.fileName || '') ? (
                <button key={m.id} type="button" onClick={() => setViewFile({ url: m.fileUrl!, name: m.fileName || tr('chatInfo.document') })}
                  className="mb-1.5 flex w-full items-center gap-3 rounded-lg p-2 hover:bg-black/5">{inner}</button>
              ) : (
                <a key={m.id} href={downloadUrlFor(m.fileUrl!, m.fileName || '')} download={m.fileName}
                  className="mb-1.5 flex items-center gap-3 rounded-lg p-2 hover:bg-black/5">{inner}</a>
              )
            }) : <Empty text={tr('chatInfo.noDocuments')} />)}
            {viewFile && <FileViewer url={viewFile.url} name={viewFile.name} onClose={() => setViewFile(null)} />}
            {tab === 'starred' && (mine.length ? mine.map(s => (
              <button key={s.id} onClick={() => onJump(s.msgId)} className="mb-1.5 block w-full rounded-lg p-2 text-start hover:bg-black/5">
                <span className="flex items-center gap-2 text-[0.75rem] wa-muted">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{showNameNow(s.fromName)} · {dayLabel(s.createdAt)} {clockOf(s.createdAt)}
                </span>
                <span className="mt-0.5 block truncate text-[0.84375rem] wa-text">{s.preview}</span>
              </button>
            )) : <Empty text={tr('chatInfo.noStarredMessages')} />)}
          </div>
        </div>

        {/* الإعدادات */}
        <div className="mt-2 wa-list">
          <Row icon={pref?.muted ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
            label={pref?.muted ? tr('chatInfo.unmuteNotifications') : tr('chatInfo.muteNotifications')} onClick={onToggleMute} />
          <Row icon={<Star className={cn('h-5 w-5', pref?.fav && 'fill-amber-400 text-amber-400')} />}
            label={pref?.fav ? tr('chatInfo.removeFromFavorites') : tr('chatInfo.addToFavorites')} onClick={onToggleFav} />
          <Row icon={pref?.archived ? <ArchiveRestore className="h-5 w-5" /> : <Archive className="h-5 w-5" />}
            label={pref?.archived ? tr('chatInfo.unarchiveChat') : tr('chatInfo.archiveChat')} onClick={onToggleArchive} />
          {pinnedCount > 0 && <Row icon={<Pin className="h-5 w-5" />} label={tr('chatInfo.pinnedMessages', { pinnedCount })} onClick={() => { const p = msgs.filter(m => m.pinned).pop(); if (p) onJump(p.id) }} />}
        </div>

        {/* الأعضاء */}
        {conv.type !== 'dm' && members.length > 0 && (
          <div className="mt-2 wa-list">
            <div className="flex items-center justify-between px-5 pb-1 pt-4">
              <p className="text-[0.875rem] wa-muted">{members.length} {tr('chatInfo.members')}</p>
              {onManageMembers && (
                <button onClick={onManageMembers} className="flex items-center gap-1 text-[0.8125rem] font-bold text-[#00a884]"><UserPlus className="h-4 w-4" /> {tr('chatInfo.admin')}</button>
              )}
            </div>
            {members.slice(0, 80).map(e => (
              <button key={e.id} onClick={() => e.id !== me && onOpenDm(e.id)}
                className="flex w-full items-center gap-3 px-5 py-2.5 text-start wa-row">
                <EmpAvatar id={e.id} name={e.name} size={40} link={false} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] wa-text">{e.id === me ? tr('chatInfo.you') : e.name}</span>
                  {e.sub && <span className="block truncate text-[0.78125rem] wa-muted">{e.sub}</span>}
                </span>
                {e.id !== me && <ChevronLeft className="h-4 w-4 wa-muted" />}
              </button>
            ))}
          </div>
        )}
        {conv.type === 'dm' && conv.dmWith && (
          <div className="mt-2 wa-list">
            <Link href={`/team/${conv.dmWith}`} className="flex items-center gap-4 px-5 py-4 text-[0.9375rem] text-[#00a884] hover:bg-black/5">
              <UserPlus className="h-5 w-5" /> {tr('chatInfo.viewProfile')}
            </Link>
          </div>
        )}

        <div className="mb-6 mt-2 wa-list">
          <Row icon={<Eraser className="h-5 w-5" />} label={tr('chatInfo.clearChatForMe')} danger onClick={onClear} />
          {management && onDeleteGroup && <Row icon={<Trash2 className="h-5 w-5" />} label={tr('chatInfo.deleteGroup')} danger onClick={onDeleteGroup} />}
        </div>
      </div>
      {lightbox && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/90 p-4" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" className="max-h-full max-w-full rounded object-contain" />
        </div>
      )}
    </aside>
  )
}

function Row({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn('flex w-full items-center gap-5 px-6 py-3.5 text-start text-[0.9375rem] wa-row', danger ? 'text-red-600' : 'wa-text')}>
      <span className={danger ? 'text-red-600' : 'wa-muted'}>{icon}</span>{label}
    </button>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-[0.8125rem] wa-muted">{text}</p>
}

