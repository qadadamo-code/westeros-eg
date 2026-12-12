'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 📎 واجهة المرفقات المتعدّدة — مشتركة بين النظام والبوابة (انظر `hooks/useAttachTray`
// و`lib/attachments`):
//   • `AttachTrayStrip` — شريط المعاينة فوق حقل الكتابة: مصغّرات للصور والفيديو،
//     وأيقونة + اسم + حجم لغيرها، ونسبة الرفع لكلٍّ منها، و✕ للإزالة، و⟳ لإعادة الفاشل.
//   • `AttachmentGallery` — عرض مرفقات رسالةٍ/تعليقٍ/منشور: الصور والفيديو شبكةٌ تُفتح
//     في عارض الوسائط (تنقّلٌ بينها)، والصوت مشغّل، والملفات قائمة بتنزيلٍ ومعاينة.
//   • `pickFilesFrom` — ملفات الإفلات/اللصق كلها لا الأول وحده.
import { useState } from 'react'
import { X, RotateCw, FileText, Download, Eye, Play, Loader2, AlertTriangle } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { formatBytes, type Attachment } from '@planet/lib/attachments'
import { resolveMedia, type MediaItem } from '@planet/lib/postMedia'
import { isInlineViewable, downloadUrlFor } from '@planet/lib/fileView'
import { MediaViewer } from '@planet/components/feed/MediaViewer'
import { FileViewer } from '@planet/components/files/FileViewer'
import type { TrayItem } from '@planet/hooks/useAttachTray'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/misc.ar.d/mxAttach'
import { firstFrameSrc } from '@planet/lib/mediaPreview'

/** كل الملفات من حدث إفلاتٍ أو لصق */
export function pickFilesFrom(dt: DataTransfer | null | undefined): File[] {
  return Array.from(dt?.files || [])
}

const extOf = (name = '') => (name.includes('.') ? name.split('.').pop() || '' : '').slice(0, 5).toUpperCase()

export function AttachTrayStrip({ items, onRemove, onRetry, className, dense }: {
  items: TrayItem[]
  onRemove: (id: string) => void
  onRetry: (id: string) => void
  className?: string
  /** حجمٌ أصغر لحقول التعليقات */
  dense?: boolean
}) {
  if (!items.length) return null
  const box = dense ? 'h-14 w-14' : 'h-16 w-16'
  return (
    <div className={cn('flex gap-2 overflow-x-auto pb-1', className)} aria-label={tNow('mxAttach.list', { n: items.length })}>
      {items.map(it => {
        const visual = (it.kind === 'image' || it.kind === 'video') && (it.previewUrl || it.url)
        const src = it.previewUrl || it.url || ''
        return (
          <div key={it.id} className="relative shrink-0" title={`${it.name}${it.size ? ` · ${formatBytes(it.size)}` : ''}`}>
            {visual ? (
              <div className={cn(box, 'relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100')}>
                {it.kind === 'video'
                  ? <video src={src} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={src} alt="" className="h-full w-full object-cover" />}
                {it.kind === 'video' && <Play className="absolute inset-0 m-auto h-5 w-5 text-white drop-shadow" />}
              </div>
            ) : (
              <div className={cn(dense ? 'h-14 w-36' : 'h-16 w-40', 'flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2')}>
                <span className="grid h-9 w-8 shrink-0 place-items-center rounded bg-white text-[#7f66ff] dark:text-[#a594ff] ring-1 ring-slate-200">
                  {it.kind === 'audio' ? <span className="text-sm">🎤</span> : <FileText className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1 text-start">
                  <span className="block truncate text-[0.71875rem] font-bold text-slate-700">{it.name}</span>
                  <span className="block text-[0.625rem] text-slate-400">{[extOf(it.name), formatBytes(it.size)].filter(Boolean).join(' · ') || 'ملف'}</span>
                </span>
              </div>
            )}
            {/* ⏳ التقدّم · ⚠️ الفشل */}
            {it.status === 'uploading' && (
              <div className="absolute inset-0 grid place-items-center rounded-lg bg-black/35 text-[0.65625rem] font-black text-white">
                <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{Math.round(it.progress * 100)}%</span>
                <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-white/30">
                  <span className="block h-full rounded-full bg-white transition-all" style={{ width: `${Math.round(it.progress * 100)}%` }} />
                </span>
              </div>
            )}
            {it.status === 'error' && (
              <button type="button" onClick={() => onRetry(it.id)} title={tNow('mxAttach.retryT', { e: it.error ? ` (${it.error})` : '' })}
                className="absolute inset-0 grid place-items-center rounded-lg bg-red-600/70 text-[0.625rem] font-black text-white">
                <span className="flex flex-col items-center gap-0.5"><AlertTriangle className="h-4 w-4" /><span className="flex items-center gap-0.5"><RotateCw className="h-3 w-3" /> {tNow('mxAttach.retry')}</span></span>
              </button>
            )}
            <button type="button" onClick={() => onRemove(it.id)} aria-label={tNow('mxAttach.remove', { n: it.name })}
              className="absolute -end-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-slate-800 text-white shadow ring-2 ring-white hover:bg-red-600">
              <X className="h-3 w-3" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** ملخّص الصينية للزرّ/التلميح: «3 مرفقات · يُرفع 1» */
export function trayStatusText(items: TrayItem[]): string {
  if (!items.length) return ''
  const up = items.filter(i => i.status === 'uploading').length
  const bad = items.filter(i => i.status === 'error').length
  return [tNow(items.length === 1 ? 'mxAttach.one' : 'mxAttach.many', { n: items.length }), up ? tNow('mxAttach.up', { n: up }) : '', bad ? tNow('mxAttach.bad', { n: bad }) : ''].filter(Boolean).join(' · ')
}

/**
 * 🖼️ عرض مرفقات سجلٍّ واحد — الصور والفيديو شبكة (حتى ٤ ظاهرة و«+ن» للباقي)
 * تُفتح في `MediaViewer` بالتنقّل بينها، والصوت مشغّل، والملفات قائمة.
 */
export function AttachmentGallery({ items, className, compact, renderAudio }: {
  items: Attachment[]
  className?: string
  compact?: boolean
  /** مشغّل الصوت الخاص بالشاشة (موجات الدردشة) — وإلا `<audio>` */
  renderAudio?: (a: Attachment, i: number) => React.ReactNode
}) {
  const [viewAt, setViewAt] = useState<number | null>(null)
  const [viewFile, setViewFile] = useState<{ url: string; name: string } | null>(null)
  const media: { a: Attachment; m: MediaItem }[] = []
  const audio: Attachment[] = []
  const files: Attachment[] = []
  for (const a of items) {
    const m = a.kind === 'image' || a.kind === 'video' ? resolveMedia(a.url, a.kind, a.name) : null
    if (m) media.push({ a, m })
    else if (a.kind === 'audio') audio.push(a)
    else files.push(a)
  }
  const shown = media.slice(0, 4)
  const extra = media.length - shown.length
  const cols = shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
  return (
    <div className={cn('space-y-1.5', className)}>
      {shown.length > 0 && (
        <div className={cn('grid gap-1 overflow-hidden rounded-md', cols, compact ? 'max-w-[240px]' : 'max-w-[340px]')}>
          {shown.map(({ a, m }, i) => (
            <button key={a.url} type="button" onClick={() => setViewAt(i)} aria-label={a.name || tNow('tailUi.view')}
              className={cn('relative block overflow-hidden bg-black/5', shown.length === 3 && i === 0 ? 'col-span-2 aspect-[2/1]' : 'aspect-square')}>
              {m.kind === 'image'
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={m.src} alt={a.name || ''} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                : <video src={m.kind === 'video' ? firstFrameSrc(m.src) : undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />}
              {m.kind !== 'image' && <Play className="absolute inset-0 m-auto h-8 w-8 rounded-full bg-black/40 p-1.5 text-white" />}
              {i === shown.length - 1 && extra > 0 && (
                <span className="absolute inset-0 grid place-items-center bg-black/55 text-2xl font-black text-white">+{extra}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {audio.map((a, i) => (
        <div key={a.url}>{renderAudio ? renderAudio(a, i) : <audio src={a.url} controls className="h-9 w-full max-w-[300px]" />}</div>
      ))}
      {files.map(a => {
        const viewable = isInlineViewable(a.url, a.name || '')
        const open = () => setViewFile({ url: a.url, name: a.name || 'ملف' })
        const label = (
          <>
            <span className="grid h-10 w-9 shrink-0 place-items-center rounded bg-white text-[#7f66ff] wa-doc-icon"><FileText className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1 text-start">
              <span className="block truncate text-[0.8125rem] font-bold wa-text">{a.name || 'ملف'}</span>
              <span className="block text-[0.6875rem] wa-muted">{[extOf(a.name), formatBytes(a.size)].filter(Boolean).join(' · ') || 'ملف'}</span>
            </span>
          </>
        )
        return (
          <div key={a.url} className="flex min-w-[200px] max-w-[320px] items-center gap-1.5 rounded-md bg-black/5 p-1.5 wa-quote">
            {/* القابل للعرض (HTML · PDF) يُفتح بالضغط على الكارد كله في العارض الكبير */}
            {viewable
              ? <button type="button" onClick={open} title={tNow('tailUi.preview')} className="flex min-w-0 flex-1 items-center gap-2.5 rounded p-0.5 hover:bg-black/5">{label}</button>
              : <span className="flex min-w-0 flex-1 items-center gap-2.5 p-0.5">{label}</span>}
            {viewable && (
              <button type="button" onClick={open} title={tNow('tailUi.preview')} aria-label={tNow('tailUi.preview')}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><Eye className="h-4 w-4" /></button>
            )}
            <a href={downloadUrlFor(a.url, a.name || '')} download={a.name} title={tNow('tailUi.download')} aria-label={tNow('tailUi.download')}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><Download className="h-4 w-4" /></a>
          </div>
        )
      })}
      {viewAt !== null && media.length > 0 && (
        <MediaViewer items={media.map(x => x.m)} index={Math.min(viewAt, media.length - 1)}
          onIndexChange={setViewAt} onClose={() => setViewAt(null)} />
      )}
      {viewFile && <FileViewer url={viewFile.url} name={viewFile.name} onClose={() => setViewFile(null)} />}
    </div>
  )
}

/**
 * 🖼️ صورٌ محفوظة مسبقاً في منشورٍ يُعدَّل — صورةٌ واحدة تُعرض كبيرةً كما كانت،
 * وأكثر ⇒ مصغّرات بـ✕ لكلٍّ منها (الجديدة تظهر بجوارها في `AttachTrayStrip`).
 */
export function KeptImagesStrip({ urls, onRemove, big }: {
  urls: string[]
  onRemove: (url: string) => void
  /** صورةٌ واحدة بلا جديد ⇒ المعاينة الكبيرة القديمة */
  big?: boolean
}) {
  if (!urls.length) return null
  if (big && urls.length === 1) {
    return (
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={urls[0]} alt="" className="rounded-xl max-h-56 w-full object-cover" />
        <button type="button" onClick={() => onRemove(urls[0])} className="absolute top-2 end-2 bg-black/60 text-white rounded-full w-7 h-7">✕</button>
      </div>
    )
  }
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 pt-1.5">
      {urls.map(u => (
        <div key={u} className="relative h-16 w-16 shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="" className="h-full w-full rounded-lg border border-slate-200 object-cover" />
          <button type="button" onClick={() => onRemove(u)} aria-label={tNow('tailUi.remove')}
            className="absolute -end-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-slate-800 text-white ring-2 ring-white hover:bg-red-600">
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  )
}
