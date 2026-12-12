'use client'
import '@planet/i18n/parts/tail.ar.misc'
// 🧩 أجزاء نظام التعليقات الفيسبوكي — مكوّنات ثابتة الهوية (خارج صفحات الفيد)
// حتى لا يُعاد تركيب حقل الكتابة مع كل حرف فيفقد التركيز (باج الكتابة حرف-حرف)
import { splitLinks, hrefOf } from '@planet/lib/linkify'
import { useRef, useState } from 'react'
import { cn } from '@planet/utils/cn'
import { dirProps } from '@planet/lib/textDir'
import { Camera, ImagePlus, Paperclip, Send, SmilePlus } from 'lucide-react'
import { VoiceControls } from '@planet/components/ui/voice-controls'
import type { PostComment } from '@planet/lib/announcements'
import { MentionInput, MentionText, type MentionPerson, type MentionTarget } from '@planet/components/MentionInput'
import { useSharedList } from '@planet/hooks/useSharedList'
import { useStore } from '@planet/store/useStore'
import { useShallow } from 'zustand/react/shallow'
import { uploadDataUrl } from '@planet/lib/upload'
import { resolveMedia } from '@planet/lib/postMedia'
import { MediaViewer } from '@planet/components/feed/MediaViewer'
import { FileViewer } from '@planet/components/files/FileViewer'
import { isInlineViewable, downloadUrlFor } from '@planet/lib/fileView'
import type { AttachTray } from '@planet/hooks/useAttachTray'
import { AttachTrayStrip, AttachmentGallery, pickFilesFrom } from '@planet/components/attach/AttachTray'
import { normalizeAttachments, MAX_ATTACHMENTS } from '@planet/lib/attachments'
import { EmpHoverWrap } from '@planet/components/emp/EmpHover'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/misc.ar.d/mxFeed'
import { showNameNow } from '@planet/lib/nameDisplay'

export const FEED_EMOJIS = ['👍', '❤️', '🎉', '👏', '😂', '😮']
export const STICKERS = ['🔥', '👏', '😂', '🎉', '💪', '🚀', '🏆', '💯', '✨', '👀', 'تمام يا نجم ✨', 'خلصانة ✅', 'جامد 🔥', 'شد حيلك 💪', 'عايزينها نار 🚀', 'كده الكلام 👏'] // i18n-keep

export type PendingFile = { url: string; name: string; kind: 'image' | 'video' | 'audio' | 'file' }
export interface StickerAsset { id: string; name: string; url: string; byId?: string; byName?: string; createdAt: string }

const stickerSvg = (emoji: string, bg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop stop-color="${bg.split('|')[0]}"/><stop offset="1" stop-color="${bg.split('|')[1]}"/></linearGradient></defs><rect width="220" height="220" rx="52" fill="url(#g)"/><circle cx="172" cy="48" r="46" fill="rgba(255,255,255,.22)"/><text x="110" y="137" text-anchor="middle" font-size="92" font-family="Apple Color Emoji,Segoe UI Emoji">${emoji}</text></svg>`)}`

export const defaultStickerLibrary = (): StickerAsset[] => [
  { id: 'st-fire', name: 'حماس', url: stickerSvg('🔥', '#ff6b00|#ffd166'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
  { id: 'st-bravo', name: 'كفو', url: stickerSvg('👏', '#2563eb|#7c3aed'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
  { id: 'st-done', name: 'خلصانة', url: stickerSvg('✅', '#059669|#34d399'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
  { id: 'st-rocket', name: 'نار', url: stickerSvg('🚀', '#0ea5e9|#22c55e'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
  { id: 'st-star', name: 'نجم', url: stickerSvg('🏆', '#f59e0b|#ef4444'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
  { id: 'st-smile', name: 'ضحك', url: stickerSvg('😂', '#f97316|#ec4899'), createdAt: '2026-07-22T00:00:00.000Z' }, // i18n-keep
]

export const feedTimeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return tNow('mxFeed.now')
  if (mins < 60) return tNow('mxFeed.mins', { n: mins })
  const h = Math.floor(mins / 60)
  if (h < 24) return tNow('mxFeed.hours', { n: h })
  const d = Math.floor(h / 24)
  return d === 1 ? tNow('mxFeed.yesterday') : tNow('mxFeed.days', { n: d })
}

// نص فيه روابط → روابط قابلة للضغط
// 🔤 اتجاه النص من لغته: الجملة الإنجليزية بمحاذاة اليمين تُقرأ متعثّرة،
// وعلامةُ نهايتها تقفز إلى بدايتها. `dir` هنا يجعل كل نصّ يتبع لغته هو،
// ويمكن تجاوزه بتمرير `dir` صراحةً.
export const Linkified = ({ text, className, dir }: { text: string; className?: string; dir?: 'rtl' | 'ltr' }) => {
  const auto = dirProps(text)
  return (
    <p dir={dir || auto.dir} className={cn('whitespace-pre-wrap break-words', !dir && auto.className, className)}>
      {/* المنطق من `lib/linkify` — يلتقط `www.` أيضاً ويقصّ الترقيم الملتصق */}
      {splitLinks(text).map((part, i) =>
        part.type === 'link'
          ? <a key={i} href={hrefOf(part.value)} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline break-all">{part.value}</a>
          : part.value)}
    </p>
  )
}

// مرفق حسب نوعه: صورة / فيديو / فويس / ملف
export const AttachmentView = ({ url, name, kind }: { url: string; name?: string; kind?: string }) => {
  const target = name || url
  const inferredKind = kind
    || (/^data:image|(\.(png|jpe?g|gif|webp|avif)(\?|$))/i.test(target) ? 'image' : '')
    || (/^data:video|(\.(mp4|mov|webm|m4v)(\?|$))/i.test(target) ? 'video' : '')
    || (/^data:audio|(\.(mp3|wav|m4a|ogg|webm)(\?|$))/i.test(target) ? 'audio' : '')
  // 🔍 الصورة تُفتح في العارض داخل التطبيق — لا `window.open` إلى موقع آخر
  if (inferredKind === 'image') return <AttachmentImage url={url} name={name} />
  if (inferredKind === 'video') return <video src={url} controls className="rounded-xl max-h-56 mt-1.5 w-full" />
  if (inferredKind === 'audio') return <audio src={url} controls className="mt-1.5 w-full h-9" />
  const isPdf = kind === 'pdf' || /\.pdf(\?|$)/i.test(name || url) || /^data:application\/pdf/i.test(url)
  if (isPdf) {
    return (
      <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-white">
          <span className="text-[0.6875rem] font-bold text-slate-600 truncate">📎 {name || tNow('mxFeed.pdf')}</span>
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-[0.625rem] font-bold text-blue-600">{tNow('mxFeed.openBig')}</a>
        </div>
        <iframe src={url} title={name || tNow('mxFeed.attached')} className="w-full h-64 bg-white" />
      </div>
    )
  }
  return <AttachmentFile url={url} name={name} />
}

/** ملف عامّ — HTML يُعاين في الكارد الكبير (رابط التخزين يُظهره كوداً خاماً) */
function AttachmentFile({ url, name }: { url: string; name?: string }) {
  const [view, setView] = useState(false)
  const viewable = isInlineViewable(url, name || '')
  return (
    <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-bold text-slate-700 truncate">📎 {name || tNow('mxFeed.attached')}</p>
      <div className="flex items-center gap-3">
        {viewable && <button type="button" onClick={() => setView(true)} className="text-[0.625rem] font-bold text-blue-600">{tNow('mxFeed.preview')}</button>}
        <a href={downloadUrlFor(url, name || '')} download={name} className="text-[0.625rem] font-bold text-blue-600">{tNow('mxFeed.download')}</a>
      </div>
      {view && <FileViewer url={url} name={name || tNow('mxFeed.attached')} onClose={() => setView(false)} />}
    </div>
  )
}

function AttachmentImage({ url, name }: { url: string; name?: string }) {
  const [open, setOpen] = useState(false)
  const item = resolveMedia(url, 'image', name) || { src: url, original: url, kind: 'image' as const, name }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 block cursor-zoom-in" aria-label={tNow('mxFeed.viewImg')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.src} alt="" className="block max-h-56 max-w-full rounded-xl" />
      </button>
      {open && <MediaViewer items={[item]} index={0} onIndexChange={() => {}} onClose={() => setOpen(false)} />}
    </>
  )
}

export function StickerPicker({ onPick, onClose }: {
  onPick: (sticker: StickerAsset) => void
  onClose?: () => void
}) {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const { list, setList } = useSharedList<StickerAsset>('sticker_library', defaultStickerLibrary)
  const inputRef = useRef<HTMLInputElement>(null)
  const addSticker = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { return }
    if (file.size > 6 * 1024 * 1024) { return }
    const reader = new FileReader()
    reader.onload = async ev => {
      const url = await uploadDataUrl(ev.target?.result as string, `sticker-${Date.now()}-${file.name}`)
      const sticker: StickerAsset = {
        id: `st-${Date.now()}`, name: file.name.replace(/\.[^.]+$/, '') || 'ستيكر', // i18n-keep
        url, byId: currentUser?.id, byName: currentUser?.name, createdAt: new Date().toISOString(),
      }
      setList([sticker, ...list])
      onPick(sticker)
      onClose?.()
    }
    reader.readAsDataURL(file)
  }
  const stickers = list.length ? list : defaultStickerLibrary()
  return (
    <div className="w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-xs font-black text-slate-700">{tNow('mxFeed.library')}</p>
        <button type="button" onClick={() => inputRef.current?.click()}
          className="text-[0.625rem] font-bold text-blue-700 bg-blue-50 rounded-lg px-2 py-1 inline-flex items-center gap-1">
          <ImagePlus className="w-3.5 h-3.5" /> {tNow('mxFeed.make')}
        </button>
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={e => addSticker(e.target.files?.[0])} />
      </div>
      <div className="grid grid-cols-4 gap-2 max-h-64 overflow-y-auto">
        {stickers.map(st => (
          <button key={st.id} type="button" onClick={() => { onPick(st); onClose?.() }}
            className="aspect-square rounded-2xl border border-slate-100 bg-slate-50 hover:border-amber-300 hover:bg-amber-50 overflow-hidden p-1"
            title={st.name}>
            <img src={st.url} alt={st.name} className="w-full h-full object-contain" />
          </button>
        ))}
      </div>
    </div>
  )
}

// تطبيق دالة على كل تعليق وردوده بأي عمق — ترجع null للحذف
export function mapComments(list: PostComment[] | undefined, fn: (c: PostComment) => PostComment | null): PostComment[] {
  const out: PostComment[] = []
  for (const c of list || []) {
    const mapped = fn(c)
    if (mapped === null) continue
    out.push({ ...mapped, replies: mapComments(mapped.replies, fn) })
  }
  return out
}

// السياق الذي تمرره صفحة الفيد للمكوّنات الثابتة — دوال وحالة من الصفحة الأم
export interface FeedCtx {
  myName: string
  canModerate: boolean
  // Avatar كدالة رسم (تُستدعى ولا تُركَّب) — بلا هوكس فلا مشكلة هوية
  avatar: (p: { id?: string; name: string; cls: string; grad?: string }) => React.ReactNode
  commentText: Record<string, string>
  setText: (key: string, v: string) => void
  /** 📎 صينية المرفقات لكل حقل (مفتاحها `feedInputKey`) — عدّة ملفات في تعليقٍ واحد */
  tray: AttachTray
  recKey: string | null
  /** دفق المايك الجاري (`recorder.stream`) — للأعمدة الحيّة في الشريط الموحّد؛ اختياري */
  recStream?: MediaStream | null
  startVoice: (key: string) => void
  stopVoice: () => void
  pickFile: (key: string) => void
  pickCamera?: (key: string) => void
  sendSticker?: (key: string, sticker: StickerAsset) => void
  send: (postId: string, parentId?: string) => void
  reactComment: (postId: string, cid: string, emoji: string) => void
  editComment: (postId: string, c: PostComment) => void
  deleteComment: (postId: string, cid: string) => void
  isMine: (c: PostComment) => boolean
  replyTo: string | null
  setReplyTo: (id: string | null) => void
  setRxView: (rx: Record<string, string[]>) => void
  clientBadge?: (name: string) => boolean   // "· العميل" في فيد حساب العميل
  /** 🔒 بطاقة «راسله · نادِه · ملفه» على أسماء الفريق — للموظفين وحدهم (الفيد يُعرض في بوابة العميل أيضاً) */
  staffView?: boolean
  mentionPeople?: MentionPerson[]           // قائمة المنشن (أشخاص/أقسام)
  mentionsRef?: React.MutableRefObject<MentionTarget[]>
}

export const feedInputKey = (postId: string, parentId?: string) => parentId ? `${postId}|${parentId}` : postId

// ── صندوق كتابة تعليق/رد: نص + 📎 مرفق + 🎤 فويس ──
export function FeedCommentInput({ ctx, postId, parentId, placeholder }: {
  ctx: FeedCtx; postId: string; parentId?: string; placeholder: string
}) {
  const key = feedInputKey(postId, parentId)
  const items = ctx.tray.itemsOf(key)
  const busy = ctx.tray.busy(key)
  const [stickersOpen, setStickersOpen] = useState(false)
  // 📋 لصق/إفلات عدّة ملفات في الحقل ⇒ الصينية
  const onPaste = (e: React.ClipboardEvent) => {
    const files = pickFilesFrom(e.clipboardData)
    if (files.length) { e.preventDefault(); ctx.tray.add(files, key) }
  }
  return (
    <div onPaste={onPaste}
      onDragOver={e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault() }}
      data-own-drop onDrop={e => { const files = pickFilesFrom(e.dataTransfer); if (files.length) { e.preventDefault(); ctx.tray.add(files, key) } }}>
      <AttachTrayStrip items={items} onRemove={ctx.tray.remove} onRetry={ctx.tray.retry} dense className="mb-1 pt-1.5" />
      <div className="flex items-center gap-1.5">
        {ctx.mentionPeople ? (
          <MentionInput value={ctx.commentText[key] || ''} onChange={v => ctx.setText(key, v)}
            onEnter={() => ctx.send(postId, parentId)} people={ctx.mentionPeople} mentionsRef={ctx.mentionsRef}
            className="form-input flex-1 text-xs py-1.5 rounded-full w-full" placeholder={placeholder} />
        ) : (
          <input value={ctx.commentText[key] || ''} onChange={e => ctx.setText(key, e.target.value)}
            onKeyDown={e => e.key === 'Enter' && ctx.send(postId, parentId)}
            className="form-input flex-1 text-xs py-1.5 rounded-full" placeholder={placeholder} />
        )}
        <button onClick={() => ctx.pickFile(key)}
          className="p-1.5 text-slate-400 hover:text-blue-600" title={tNow('mxFeed.attachT', { n: MAX_ATTACHMENTS })}>
          <Paperclip className="w-3.5 h-3.5" />
        </button>
        {ctx.pickCamera && (
          <button onClick={() => ctx.pickCamera?.(key)}
            className="p-1.5 text-slate-400 hover:text-emerald-600" title={tNow('mxFeed.camera')}>
            <Camera className="w-3.5 h-3.5" />
          </button>
        )}
        <div className="relative">
          <button onClick={() => setStickersOpen(v => !v)}
            className="p-1.5 text-slate-400 hover:text-amber-600" title={tNow('mxFeed.stickers')}>
            <SmilePlus className="w-3.5 h-3.5" />
          </button>
          {stickersOpen && (
            <div className="absolute bottom-8 end-0 z-30">
              <StickerPicker onPick={st => {
                if (ctx.sendSticker) ctx.sendSticker(key, st)
                else ctx.setText(key, `${ctx.commentText[key] || ''}${st.url} `)
              }} onClose={() => setStickersOpen(false)} />
            </div>
          )}
        </div>
        {/* 🎙️ الشريط الموحّد — مايك بمستوى حيّ · مؤقّت · اختيار الجهاز (المنطق كلّه عند الصفحة) */}
        <VoiceControls size="sm" bare devicePicker={ctx.recKey === key} recording={ctx.recKey === key} stream={ctx.recKey === key ? ctx.recStream : null}
          onStart={() => ctx.startVoice(key)} onStop={ctx.stopVoice} title={ctx.recKey === key ? tNow('mxFeed.stopRec') : tNow('mxFeed.rec')} />
        <button onClick={() => ctx.send(postId, parentId)} disabled={busy} title={busy ? tNow('mxFeed.uploading') : tNow('mxFeed.send')}
          className="btn-primary p-1.5 rounded-full disabled:opacity-50"><Send className="w-3.5 h-3.5" /></button>
      </div>
    </div>
  )
}

// ── تعليق واحد وردوده المتداخلة — زي فيسبوك ──
export function FeedCommentItem({ ctx, postId, c, depth }: {
  ctx: FeedCtx; postId: string; c: PostComment; depth: number
}) {
  const isMine = ctx.isMine(c)
  const rxTotal = Object.values(c.reactions || {}).reduce((s, a) => s + a.length, 0)
  const [showPicker, setShowPicker] = useState(false)
  return (
    <div className={cn('flex items-start gap-2', depth > 0 && 'mt-2')}>
      {(() => {
        const av = ctx.avatar({ id: c.byId, name: c.byName, cls: cn('rounded-full', depth > 0 ? 'w-6 h-6 text-[0.5625rem]' : 'w-7 h-7 text-[0.625rem]') })
        const rid = ctx.mentionPeople?.find(p => p.name === c.byName)?.id || c.byId
        return rid && !ctx.clientBadge?.(c.byName)
          ? <a href={`/team/${rid}`} className="flex-shrink-0" title={tNow('mxFeed.profile', { name: c.byName })}>{av}</a>
          : av
      })()}
      <div className="flex-1 min-w-0">
        <div className="bg-slate-50 rounded-2xl rounded-ss-sm px-3 py-2 inline-block max-w-full">
          <p className="text-[0.6875rem] font-bold text-slate-700">
            {(() => {
              const rid = ctx.mentionPeople?.find(p => p.name === c.byName)?.id || c.byId
              return rid && !ctx.clientBadge?.(c.byName)
                ? <EmpHoverWrap id={rid} name={c.byName} hoverActions={!!ctx.staffView}><a href={`/team/${rid}`} className="hover:text-blue-600 hover:underline">{showNameNow(c.byName)}</a></EmpHoverWrap>
                : c.byName
            })()}
            {ctx.clientBadge?.(c.byName) && <span className="text-[0.5625rem] text-purple-500 font-bold ms-1">{tNow('mxFeed.client')}</span>}
            <span className="font-normal text-slate-300"> · {feedTimeAgo(c.at)}</span>
          </p>
          {c.text && <MentionText text={c.text} className="text-sm text-slate-600" people={ctx.mentionPeople} />}
          {/* 📎 أكثر من مرفق ⇒ معرض؛ والمرفق الواحد (القديم والجديد) كما كان حرفياً */}
          {normalizeAttachments(c).length > 1
            ? <AttachmentGallery items={normalizeAttachments(c)} compact className="mt-1.5" />
            : c.fileUrl && <AttachmentView url={c.fileUrl} name={c.fileName} kind={c.fileKind} />}
        </div>
        {/* أفعال التعليق: إيموجي · رد · من تفاعل؟ · تعديل/حذف */}
        <div className="flex items-center gap-2 mt-0.5 ms-1 flex-wrap">
          {Object.entries(c.reactions || {}).map(([em, names]) => (
            <button key={em} onClick={() => ctx.reactComment(postId, c.id, em)} title={names.join(tNow('tailUi.listSep'))}
              className={cn('flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border',
                names.includes(ctx.myName) ? 'bg-blue-50 border-blue-300' : 'bg-white border-slate-200')}>
              {em}<span className="text-[0.5625rem] font-bold text-slate-500">{names.length}</span>
            </button>
          ))}
          <div className="relative">
            <button onClick={() => setShowPicker(v => !v)} className="text-[0.625rem] text-slate-400 hover:text-blue-600 font-bold">{tNow('mxFeed.emoji')}</button>
            {showPicker && (
              <div className="absolute bottom-6 start-0 bg-white border border-slate-200 rounded-full shadow-lg px-2 py-1 flex gap-1 z-20">
                {FEED_EMOJIS.map(em => (
                  <button key={em} onClick={() => { ctx.reactComment(postId, c.id, em); setShowPicker(false) }}
                    className="text-base hover:scale-125 transition-transform">{em}</button>
                ))}
              </div>
            )}
          </div>
          <button onClick={() => ctx.setReplyTo(ctx.replyTo === c.id ? null : c.id)}
            className="text-[0.625rem] text-slate-400 hover:text-blue-600 font-bold">{tNow('mxFeed.reply')}</button>
          {rxTotal > 0 && (
            <button onClick={() => ctx.setRxView(c.reactions || {})} className="text-[0.625rem] text-slate-300 hover:text-blue-600">
              {tNow('mxFeed.whoReacted', { n: rxTotal })}
            </button>
          )}
          {isMine && <button onClick={() => ctx.editComment(postId, c)} className="text-[0.625rem] text-slate-300 hover:text-blue-500" title={tNow('mxFeed.edit')}>✏️</button>}
          {(isMine || ctx.canModerate) && <button onClick={() => ctx.deleteComment(postId, c.id)} className="text-[0.625rem] text-slate-300 hover:text-red-400" title={tNow('mxFeed.delete')}>✕</button>}
        </div>
        {(c.replies || []).length > 0 && (
          <div className="border-s-2 border-slate-100 ps-3 mt-1">
            {(c.replies || []).map(r => <FeedCommentItem key={r.id} ctx={ctx} postId={postId} c={r} depth={depth + 1} />)}
          </div>
        )}
        {ctx.replyTo === c.id && (
          <div className="mt-1.5">
            <FeedCommentInput ctx={ctx} postId={postId} parentId={c.id}
              placeholder={tNow('mxFeed.replyTo', { name: c.byName.split(' ')[0] })} />
          </div>
        )}
      </div>
    </div>
  )
}

// 👀 مودال "من تفاعل؟" — الأسماء لكل إيموجي
export function ReactionsModal({ rx, avatar, onClose }: {
  rx: Record<string, string[]>
  avatar: (p: { name: string; cls: string }) => React.ReactNode
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-[10100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xs max-h-[70vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-slate-100">
          <p className="font-black text-slate-800 text-sm">{tNow('mxFeed.reactions')}</p>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400">✕</button>
        </div>
        <div className="p-4 space-y-3">
          {Object.entries(rx).map(([em, names]) => (
            <div key={em}>
              <p className="text-sm font-bold text-slate-600 mb-1.5">{em} <span className="text-[0.625rem] text-slate-400">({names.length})</span></p>
              {names.map(n => (
                <div key={n} className="flex items-center gap-2 py-1">
                  {avatar({ name: n, cls: 'w-6 h-6 rounded-full text-[0.5625rem]' })}
                  <span className="text-xs text-slate-700">{n}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
