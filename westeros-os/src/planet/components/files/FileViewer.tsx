'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 👁️ عارض ملفات داخل النظام — PDF وHTML تفاعلي وصور، في كاردٍ كبير.
//
// الملف المرفوع كان رابطاً يُفتح في تبويب خارجي: العميل يخرج من بوابته،
// والفريق يخرج من كارد العميل، وملفات HTML تظهر كوداً خاماً (Supabase يقدّمها
// `text/plain` عمداً). هنا يُعرض كل شيء في مكانه:
//   • كارد شبه ملء الشاشة على اللابتوب، و**ملء الشاشة كاملاً على الجوال**.
//   • أزرار: فتح في المتصفح (صفحةً معروضة لا كوداً) · تنزيل فعلي · ملء الشاشة · إغلاق.
//   • Esc يغلق، والتمرير خلفه مقفول، ويُرسَم في `document.body` (بوابة) فلا
//     يحبسه `transform` أو `overflow` في فقاعة الدردشة.
//
// 🔒 HTML يمرّ عبر `/api/files/html` داخل إطار معزول (sandbox بلا
// allow-same-origin) — يشغّل سكربتاته بأصلٍ معتم ولا يصل لجلسة النظام أو تخزينه.
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { X, ExternalLink, Download, FileText, Puzzle, Image as ImageIcon, Maximize2, Minimize2, Loader2 } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import { downloadFile } from '@planet/lib/downloadFile'
import { viewKindOf, htmlPreviewUrl, downloadUrlFor, type ViewKind } from '@planet/lib/fileView'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/misc.ar.d/mxViewer'

const ICON: Record<ViewKind, typeof FileText> = {
  pdf: FileText, html: Puzzle, image: ImageIcon, other: FileText,
}
const LABEL: Record<ViewKind, string> = {
  get pdf() { return tNow('mxViewer.pdf') }, get html() { return tNow('mxViewer.html') }, get image() { return tNow('mxViewer.image') }, get other() { return tNow('mxViewer.other') },
}

/** صلاحيات إطار HTML — بلا allow-same-origin عمداً (أصلٌ معتم) */
export const HTML_SANDBOX = 'allow-scripts allow-popups allow-forms'

export function FileViewer({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const kind = viewKindOf(url, name)
  const Icon = ICON[kind]
  const panelRef = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const [loading, setLoading] = useState(kind === 'html' || kind === 'pdf')
  const [mounted, setMounted] = useState(false)

  const viewUrl = kind === 'html' ? htmlPreviewUrl(url) : url
  const dlUrl = downloadUrlFor(url, name)
  // `download` يُتجاهَل عبر النطاقات ⇒ تنزيلٌ فعلي بالمساعد المشترك (blob ⇒ `?download=`)
  const onDownload = (e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); void downloadFile(url, name) }

  useEffect(() => { setMounted(true) }, [])

  // ⌨️ Esc يغلق (والمتصفح يخرج من ملء الشاشة الأصلي بأول Esc وحده) · قفل التمرير
  useOverlayKeys(true, { onClose: () => { if (!document.fullscreenElement) onClose() } })
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // ملء الشاشة: الأصلي حيث يُدعم، وإلا يتمدّد الكارد على كامل النافذة
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false) }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {})
    }
  }, [])
  const toggleFull = () => {
    const el = panelRef.current
    if (!full) {
      setFull(true)
      if (el?.requestFullscreen) void el.requestFullscreen().catch(() => { /* iOS: يكفي التمدّد */ })
    } else {
      setFull(false)
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {})
    }
  }

  const btn = 'grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'

  const ui = (
    <div className={cn('fixed inset-0 z-[200] flex items-center justify-center bg-black/75', full ? 'p-0' : 'p-0 sm:p-4')}
      onClick={onClose} role="dialog" aria-modal="true" aria-label={name}>
      <div ref={panelRef} onClick={e => e.stopPropagation()}
        className={cn('flex w-full flex-col overflow-hidden bg-white dark:bg-slate-900',
          full ? 'h-full max-w-none rounded-none' : 'h-full max-w-none rounded-none sm:h-[94vh] sm:max-w-6xl sm:rounded-2xl')}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
          <Icon className="h-4 w-4 shrink-0 text-violet-600" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-slate-800 dark:text-slate-100" title={name}>{name}</p>
            <p className="text-[0.625rem] text-slate-400">{LABEL[kind]}</p>
          </div>
          <a href={viewUrl} target="_blank" rel="noopener noreferrer"
            className="flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-[0.75rem] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            title={tNow('mxViewer.openBrowser')} aria-label={tNow('mxViewer.openBrowser')}>
            <ExternalLink className="h-4 w-4" /><span className="hidden sm:inline">{tNow('mxViewer.openBrowser')}</span>
          </a>
          <a href={dlUrl} download={name} onClick={onDownload} className={btn} title={tNow('tailUi.download')} aria-label={tNow('tailUi.download')}>
            <Download className="h-4 w-4" />
          </a>
          {kind !== 'other' && (
            <button type="button" onClick={toggleFull} className={btn}
              title={full ? tNow('mxViewer.shrink') : tNow('mxViewer.fs')} aria-label={full ? tNow('mxViewer.shrink') : tNow('mxViewer.fs')}>
              {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}
          <button type="button" onClick={onClose} className={btn} title={tNow('tailUi.close')} aria-label={tNow('tailUi.close')}><X className="h-5 w-5" /></button>
        </div>

        <div className="relative flex-1 overflow-hidden bg-slate-100 dark:bg-slate-950">
          {loading && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-slate-400">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
          )}
          {kind === 'html' ? (
            <iframe src={viewUrl} sandbox={HTML_SANDBOX} referrerPolicy="no-referrer" onLoad={() => setLoading(false)}
              className="relative h-full w-full border-0 bg-white" title={name} />
          ) : kind === 'pdf' ? (
            <iframe src={url} onLoad={() => setLoading(false)} className="relative h-full w-full border-0" title={name} />
          ) : kind === 'image' ? (
            <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={name} className="max-h-full max-w-full object-contain" />
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-slate-400">
              <FileText className="h-10 w-10 opacity-40" />
              <p className="text-sm">{tNow('mxViewer.noPreview')}</p>
              <a href={dlUrl} download={name} onClick={onDownload}
                className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-black text-white hover:bg-violet-700">
                تنزيل الملف
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  if (!mounted) return null
  return createPortal(ui, document.body)
}
