'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 🔍 عارض الوسائط داخل التطبيق — الضغط على صورة أو فيديو منشور **لا يفتح
// موقعاً آخر أبداً**، بل هذه الشاشة، على نمطين:
//
// 🖼️ صورة (نمط فيسبوك):
//   • لابتوب: خلفية سوداء كاملة، الصورة في الوسط بمقاس الشاشة، ولوحة تفاعل
//     بعرض ٣٦٠px (الناشر، النص، التفاعل، التعليقات، حقل الكتابة). الواجهة
//     عربية فالمشهد مرآة فيسبوك: اللوحة على **اليسار**، والإغلاق أعلى اليمين،
//     والتكبير وملء الشاشة أعلى اليسار. زرّ لإخفاء اللوحة ورؤية الصورة وحدها.
//   • جوال/آيباد: الصورة تملأ الشاشة، والتعليقات «ورقة سفلية» تُسحب باليد.
//   • تكبير بالأزرار وعجلة الفأرة والقرص بإصبعين والنقر المزدوج، وسحبٌ للتنقّل
//     داخل الصورة المكبّرة. سحب أفقي = الصورة التالية/السابقة، وسحب للأسفل
//     على اللمس = إغلاق. الأسهم في لوحة المفاتيح بمنطق RTL: ← التالي، → السابق.
//
// 🎬 فيديو (نمط ريلز إنستغرام):
//   • بطاقة عمودية مدوّرة في الوسط على أسود، ضغطة = تشغيل/إيقاف، زرّ كتم،
//     شريط تقدّم رفيع، عمود أفعال (إعجاب/تعليق/مشاركة بالأعداد) على اليسار
//     (مرآة الريلز)، والناشر والنص بـ«عرض المزيد» أسفلها.
//   • لابتوب: أسهم ↑/↓ للانتقال بين منشورات الفيديو، والتعليقات لوحة جانبية.
//
// الروابط الخارجية (Drive/YouTube) تُعرض داخل iframe؛ «فتح الأصل» فعلٌ ثانوي.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { downloadFile } from '@planet/lib/downloadFile'
import {
  X, ZoomIn, ZoomOut, Maximize, Minimize, Download, ExternalLink, ChevronLeft, ChevronRight,
  ChevronUp, ChevronDown, PanelLeftClose, PanelLeftOpen, Volume2, VolumeX, Play, MessageCircle, Share2, Heart,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import type { MediaItem } from '@planet/lib/postMedia'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import { useT } from '@planet/i18n/client'
import { showPersonNow } from '@planet/lib/nameDisplay'

export interface ViewerAuthor { name: string; avatar?: ReactNode; time?: string; href?: string }
export interface ViewerActions {
  /** تفاعلي الحالي (إيموجي) — فارغ = لم أتفاعل */
  myReaction?: string
  reactionCount: number
  commentCount: number
  onLike: () => void
  onShare?: () => void
}

const MIN_ZOOM = 1
const MAX_ZOOM = 5
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** اكتب في حقل؟ مفاتيح العارض لا تسرق الأسهم وEsc من التعليق الذي تكتبه */
const typingIn = (el: EventTarget | null) => {
  const t = el as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

/** تنزيلٌ حقيقي كملف (المساعد المشترك: blob ⇒ `?download=` ⇒ تبويب كملاذٍ أخير) */
function downloadMedia(item: MediaItem) {
  if (item.kind === 'embed') { window.open(item.original, '_blank', 'noopener'); return }
  return downloadFile(item.original, item.name || '')
}

export function MediaViewer({
  items, index, onIndexChange, onClose, author, caption, actions, panel, onPrevPost, onNextPost,
}: {
  items: MediaItem[]
  index: number
  onIndexChange: (i: number) => void
  onClose: () => void
  author?: ViewerAuthor
  caption?: string
  actions?: ViewerActions
  /** لوحة التفاعل الكاملة (ترويسة + نص + تفاعل + تعليقات + حقل كتابة) */
  panel?: ReactNode
  /** وضع الريلز: الانتقال لمنشور الفيديو السابق/التالي */
  onPrevPost?: () => void
  onNextPost?: () => void
}) {
  const { t: tr } = useT()
  const item = items[clamp(index, 0, Math.max(0, items.length - 1))]
  const rootRef = useRef<HTMLDivElement>(null)
  const [panelOpen, setPanelOpen] = useState(true)          // لوحة اللابتوب (صورة)
  const [reelPanel, setReelPanel] = useState(false)         // تعليقات الريلز — مغلقة حتى تُطلب
  const [sheetOpen, setSheetOpen] = useState(false)         // ورقة الجوال/التعليقات
  const [isFs, setIsFs] = useState(false)
  const [fsSupported, setFsSupported] = useState(false)
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const hasPrev = index > 0
  const hasNext = index < items.length - 1
  const reel = item?.kind === 'video'

  const go = useCallback((dir: 1 | -1) => {
    const n = index + dir
    if (n >= 0 && n < items.length) onIndexChange(n)
  }, [index, items.length, onIndexChange])

  // كل عنصر يبدأ بلا تكبير
  useEffect(() => { setScale(1); setPan({ x: 0, y: 0 }) }, [index])

  // 🔒 الصفحة خلف العارض لا تتمرّر
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // ⛶ ملء الشاشة — يُخفى الزرّ حيث لا يدعمه المتصفح (آيفون)
  useEffect(() => {
    setFsSupported(!!document.fullscreenEnabled)
    const on = () => setIsFs(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => {
      document.removeEventListener('fullscreenchange', on)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void rootRef.current?.requestFullscreen?.().catch(() => {})
  }

  const zoomBy = (f: number) => setScale(s => {
    const n = clamp(s * f, MIN_ZOOM, MAX_ZOOM)
    if (n === 1) setPan({ x: 0, y: 0 })
    else setPan(p => ({ x: p.x * (n / s), y: p.y * (n / s) }))
    return n
  })

  // ⌨️ Esc والأسهم عبر مكدّس النوافذ (src/lib/overlayStack.ts): Esc يُغلق العارض
  // وحده (لا مودال «المنشور والتفاعل» الذي فُتح منه)، ← التالي · → السابق (RTL)،
  // ↓ ↑ المنشور التالي/السابق حين يُمرَّران
  useOverlayKeys(true, {
    onClose: () => { if (sheetOpen) setSheetOpen(false); else onClose() },
    onPrev: () => go(-1), onNext: () => go(1),
    onDown: onNextPost ? () => onNextPost() : undefined,
    onUp: onPrevPost ? () => onPrevPost() : undefined,
    ref: rootRef,
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target)) return
      let handled = true
      if ((e.key === '+' || e.key === '=') && !reel) zoomBy(1.4)
      else if (e.key === '-' && !reel) zoomBy(1 / 1.4)
      else handled = false
      if (handled) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [reel])

  if (!item) return null
  const hasPanel = !!panel

  // ── أزرار الشريط العلوي — مشتركة بين النمطين ──
  const iconBtn = 'grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur-sm transition-colors hover:bg-white/20 disabled:opacity-30'
  const topBar = (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent px-3 pb-8"
      style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
      {/* يمين (بداية RTL): الإغلاق — مرآة ✕ فيسبوك أعلى اليسار */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button onClick={onClose} className={iconBtn} aria-label={tr('cmMediaViewer.close')} title={tr('cmMediaViewer.closeEsc')}><X className="h-5 w-5" /></button>
        {items.length > 1 && (
          <span className="rounded-full bg-black/40 px-2.5 py-1 text-[0.75rem] font-bold text-white/90" dir="ltr">{index + 1} / {items.length}</span>
        )}
      </div>
      {/* يسار: التكبير وملء الشاشة والتنزيل */}
      <div className="pointer-events-auto flex items-center gap-2">
        {!reel && item.kind === 'image' && (
          <>
            <button onClick={() => zoomBy(1.4)} disabled={scale >= MAX_ZOOM} className={iconBtn} title={tr('cmMediaViewer.zoomIn')} aria-label={tr('cmMediaViewer.zoomIn')}><ZoomIn className="h-5 w-5" /></button>
            <button onClick={() => zoomBy(1 / 1.4)} disabled={scale <= MIN_ZOOM} className={iconBtn} title={tr('cmMediaViewer.zoomOut')} aria-label={tr('cmMediaViewer.zoomOut')}><ZoomOut className="h-5 w-5" /></button>
          </>
        )}
        {fsSupported && (
          <button onClick={toggleFs} className={cn(iconBtn, 'hidden sm:grid')} title={isFs ? tr('cmMediaViewer.exitFullScreen') : tr('cmMediaViewer.fullScreen')} aria-label={tr('cmMediaViewer.fullScreen')}>
            {isFs ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
        )}
        <button onClick={() => void downloadMedia(item)} className={iconBtn} title={item.kind === 'embed' ? tr('cmMediaViewer.openOriginal') : tr('cmMediaViewer.download')} aria-label={tr('cmMediaViewer.download')}>
          {item.kind === 'embed' ? <ExternalLink className="h-5 w-5" /> : <Download className="h-5 w-5" />}
        </button>
        {hasPanel && !reel && (
          <button onClick={() => setPanelOpen(v => !v)} className={cn(iconBtn, 'hidden lg:grid')}
            title={panelOpen ? tr('cmMediaViewer.hidePanel') : tr('cmMediaViewer.showPanel')} aria-label={tr('cmMediaViewer.panel')}>
            {panelOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
          </button>
        )}
      </div>
    </div>
  )

  // أسهم التنقّل بين عناصر نفس المنشور — التالي يساراً (اتجاه القراءة العربية)
  const itemArrows = items.length > 1 && (
    <>
      {hasPrev && (
        <button onClick={() => go(-1)} aria-label={tr('cmMediaViewer.previous')}
          className="absolute start-3 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/25 sm:grid">
          <ChevronRight className="h-7 w-7" />
        </button>
      )}
      {hasNext && (
        <button onClick={() => go(1)} aria-label={tr('cmMediaViewer.next')}
          className="absolute end-3 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/25 sm:grid">
          <ChevronLeft className="h-7 w-7" />
        </button>
      )}
    </>
  )

  const sheet = hasPanel && (
    <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={tr('cmMediaViewer.comments')} className="lg:hidden">
      {panel}
    </BottomSheet>
  )

  return (
    <div ref={rootRef} role="dialog" aria-modal="true"
      className="fixed inset-0 z-[10020] flex bg-black text-white overscroll-none">
      {reel ? (
        <ReelLayout item={item} author={author} caption={caption} actions={actions}
          onComments={() => { if (!hasPanel) return; if (window.matchMedia('(min-width: 1024px)').matches) setReelPanel(v => !v); else setSheetOpen(true) }}
          onPrevPost={onPrevPost} onNextPost={onNextPost}
          onPrevItem={hasPrev ? () => go(-1) : undefined} onNextItem={hasNext ? () => go(1) : undefined}
          onClose={onClose} topBar={topBar} itemArrows={itemArrows}
          sidePanel={hasPanel && reelPanel ? panel : null} />
      ) : (
        <>
          {/* 🖼️ منطقة الوسائط — أول عنصر في صفّ RTL فتقع يميناً، واللوحة يسارها */}
          <div className="relative min-w-0 flex-1">
            {topBar}
            {item.kind === 'image'
              ? <ZoomStage key={item.src} item={item} scale={scale} pan={pan} setScale={setScale} setPan={setPan}
                  onSwipe={dir => go(dir)} onSwipeDown={onClose} />
              : <EmbedStage item={item} onSwipe={dir => go(dir)} />}
            {itemArrows}

            {/* 📱 شريط سفلي للجوال/الآيباد: الناشر والنص والأعداد وزرّ التعليقات */}
            {(author || caption || actions) && (
              <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-4 pt-10 lg:hidden"
                style={{ paddingBottom: 'max(0.9rem, env(safe-area-inset-bottom))' }}>
                {author && <AuthorLine author={author} />}
                {caption && <ExpandableCaption text={caption} className="mt-1.5" />}
                {actions && (
                  <div className="mt-3 flex items-center gap-2 border-t border-white/15 pt-2.5 text-[0.8125rem] font-bold">
                    <button onClick={actions.onLike} className="flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 hover:bg-white/10">
                      {actions.myReaction ? <span className="text-[1rem] leading-none">{actions.myReaction}</span> : <Heart className="h-[18px] w-[18px]" />}
                      {actions.reactionCount > 0 ? actions.reactionCount : tr('cmMediaViewer.like')}
                    </button>
                    {hasPanel && (
                      <button onClick={() => setSheetOpen(true)} className="flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 hover:bg-white/10">
                        <MessageCircle className="h-[18px] w-[18px]" /> {actions.commentCount > 0 ? tr('cmMediaViewer.comments2', { commentCount: actions.commentCount }) : tr('cmMediaViewer.comments')}
                      </button>
                    )}
                    {actions.onShare && (
                      <button onClick={actions.onShare} className="flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 hover:bg-white/10">
                        <Share2 className="h-[18px] w-[18px]" />{' '}{tr('cmMediaViewer.share')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 💻 لوحة التفاعل — يسار الصورة (مرآة فيسبوك)، تُخفى بزرّ */}
          {hasPanel && panelOpen && (
            <aside className="hidden h-full w-[360px] shrink-0 flex-col overflow-y-auto border-s border-slate-200 bg-white text-slate-900 lg:flex">
              {panel}
            </aside>
          )}
        </>
      )}
      {sheet}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 🔍 مسرح الصورة: تكبير (عجلة/قرص/نقر مزدوج/أزرار) وسحب وتنقّل بالإيماءات
function ZoomStage({ item, scale, pan, setScale, setPan, onSwipe, onSwipeDown }: {
  item: MediaItem
  scale: number
  pan: { x: number; y: number }
  setScale: (s: number) => void
  setPan: (p: { x: number; y: number }) => void
  onSwipe: (dir: 1 | -1) => void
  onSwipeDown: () => void
}) {
  const { t: tr } = useT()
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>())
  const start = useRef({ scale: 1, x: 0, y: 0, dist: 0, px: 0, py: 0, moved: false })
  const lastTap = useRef(0)
  const [drag, setDrag] = useState({ dx: 0, dy: 0 })
  const [gesturing, setGesturing] = useState(false)
  const [failed, setFailed] = useState(false)
  // المرجع الحيّ — مستمع العجلة الأصلي يُسجَّل مرّة ويقرأ آخر قيمة
  const live = useRef({ scale, pan })
  live.current = { scale, pan }

  /** حدود السحب: لا تُسحب الصورة المكبّرة خارج إطارها */
  const bound = useCallback((x: number, y: number, s: number) => {
    const r = stageRef.current?.getBoundingClientRect()
    if (!r) return { x, y }
    const mx = (r.width * (s - 1)) / 2
    const my = (r.height * (s - 1)) / 2
    return { x: clamp(x, -mx, mx), y: clamp(y, -my, my) }
  }, [])

  /** تكبير حول نقطة (نسبةً لمركز المسرح) فتبقى النقطة تحت المؤشر */
  const zoomAt = useCallback((next: number, cx: number, cy: number) => {
    const { scale: s, pan: p } = live.current
    const n = clamp(next, MIN_ZOOM, MAX_ZOOM)
    if (n === 1) { setScale(1); setPan({ x: 0, y: 0 }); return }
    const k = n / s
    setScale(n)
    setPan(bound(cx - (cx - p.x) * k, cy - (cy - p.y) * k, n))
  }, [bound, setPan, setScale])

  const rel = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect()
    return { cx: clientX - (r.left + r.width / 2), cy: clientY - (r.top + r.height / 2) }
  }

  // 🖱️ العجلة: مستمع أصلي غير سلبي كي يمنع تمرير الصفحة
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { cx, cy } = rel(e.clientX, e.clientY)
      zoomAt(live.current.scale * Math.exp(-e.deltaY * 0.0022), cx, cy)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onDown = (e: React.PointerEvent) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      start.current = { ...start.current, scale, dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), x: pan.x, y: pan.y, moved: true }
    } else if (pts.length === 1) {
      start.current = { scale, x: pan.x, y: pan.y, dist: 0, px: e.clientX, py: e.clientY, moved: false }
    }
    setGesturing(true)
  }
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
    const pts = [...pointers.current.values()]
    if (pts.length === 2 && start.current.dist) {
      // 🤏 القرص: نسبة المسافة بين الإصبعين حول منتصفهما
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const mid = rel((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      const n = clamp(start.current.scale * (d / start.current.dist), MIN_ZOOM, MAX_ZOOM)
      const k = n / start.current.scale
      setScale(n)
      setPan(n === 1 ? { x: 0, y: 0 } : bound(mid.cx - (mid.cx - start.current.x) * k, mid.cy - (mid.cy - start.current.y) * k, n))
      return
    }
    const dx = e.clientX - start.current.px
    const dy = e.clientY - start.current.py
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) start.current.moved = true
    if (scale > 1) setPan(bound(start.current.x + dx, start.current.y + dy, scale))
    else setDrag({ dx, dy: e.pointerType === 'mouse' ? 0 : Math.max(0, dy) })
  }
  const onUp = (e: React.PointerEvent) => {
    const wasPinch = pointers.current.size > 1
    pointers.current.delete(e.pointerId)
    if (pointers.current.size > 0) {
      // بقي إصبعٌ بعد القرص: يكمل سحباً من موضعه الحالي لا من بداية الإيماءة
      const rest = [...pointers.current.values()][0]
      start.current = { ...start.current, px: rest.x, py: rest.y, x: pan.x, y: pan.y, moved: true }
      return
    }
    setGesturing(false)
    const { dx, dy } = drag
    setDrag({ dx: 0, dy: 0 })
    if (wasPinch || start.current.dist) { start.current.dist = 0; return }
    if (scale <= 1 && start.current.moved) {
      // 👉 RTL: سحب الإصبع يميناً يُظهر التالي (يأتي من اليسار)
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { onSwipe(dx > 0 ? 1 : -1); return }
      if (dy > 110 && dy > Math.abs(dx)) { onSwipeDown(); return }
    }
    // 👆👆 نقر مزدوج باللمس (dblclick لا يصل موثوقاً مع touch-action:none)
    if (!start.current.moved && e.pointerType !== 'mouse') {
      const now = Date.now()
      if (now - lastTap.current < 300) {
        const { cx, cy } = rel(e.clientX, e.clientY)
        zoomAt(scale > 1 ? 1 : 2.5, cx, cy)
        lastTap.current = 0
      } else lastTap.current = now
    }
  }

  const dragging = drag.dx !== 0 || drag.dy !== 0
  const fade = drag.dy > 0 ? Math.max(0.35, 1 - drag.dy / 400) : 1

  return (
    <div ref={stageRef}
      className={cn('absolute inset-0 flex select-none items-center justify-center overflow-hidden', scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in')}
      style={{ touchAction: 'none', opacity: fade }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onDoubleClick={e => { const { cx, cy } = rel(e.clientX, e.clientY); zoomAt(scale > 1 ? 1 : 2.5, cx, cy) }}>
      {failed ? (
        <div className="mx-6 max-w-sm rounded-2xl bg-white/10 p-6 text-center">
          <p className="text-sm font-bold">{tr('cmMediaViewer.couldntDisplayTheImage')}</p>
          <a href={item.original} target="_blank" rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8125rem] font-black text-slate-900">
            <ExternalLink className="h-4 w-4" />{' '}{tr('cmMediaViewer.openOriginal')}
          </a>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.src} alt="" draggable={false} onError={() => setFailed(true)}
          className="max-h-full max-w-full object-contain"
          style={{
            transform: `translate3d(${pan.x + drag.dx}px, ${pan.y + drag.dy}px, 0) scale(${scale})`,
            transition: gesturing || dragging ? 'none' : 'transform 180ms ease-out',
            willChange: 'transform',
          }} />
      )}
    </div>
  )
}

/** تضمين خارجي (فيديو Drive / YouTube) — iframe بمقاس الشاشة، وسحبٌ من الحواف للتنقّل */
function EmbedStage({ item, onSwipe }: { item: MediaItem; onSwipe: (dir: 1 | -1) => void }) {
  const { t: tr } = useT()
  const x0 = useRef<number | null>(null)
  return (
    <div className="absolute inset-0 flex items-center justify-center p-3 pt-16 pb-40 lg:pb-6"
      onPointerDown={e => { x0.current = e.clientX }}
      onPointerUp={e => { if (x0.current != null && Math.abs(e.clientX - x0.current) > 60) onSwipe(e.clientX > x0.current ? 1 : -1); x0.current = null }}>
      <iframe src={item.src} title={item.name || tr('cmMediaViewer.media')} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
        className="aspect-video max-h-full w-full max-w-5xl rounded-xl bg-black" />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 🎬 نمط الريلز
function ReelLayout({
  item, author, caption, actions, onComments, onPrevPost, onNextPost, onPrevItem, onNextItem, onClose, topBar, itemArrows, sidePanel,
}: {
  item: MediaItem
  author?: ViewerAuthor
  caption?: string
  actions?: ViewerActions
  onComments: () => void
  onPrevPost?: () => void
  onNextPost?: () => void
  onPrevItem?: () => void
  onNextItem?: () => void
  onClose: () => void
  topBar: ReactNode
  itemArrows: ReactNode
  sidePanel: ReactNode
}) {
  const { t: tr } = useT()
  const touch = useRef<{ x: number; y: number } | null>(null)
  return (
    <div className="relative flex flex-1 items-center justify-center gap-4 overflow-hidden"
      onPointerDown={e => { if (e.pointerType !== 'mouse') touch.current = { x: e.clientX, y: e.clientY } }}
      onPointerUp={e => {
        const t = touch.current; touch.current = null
        if (!t) return
        const dx = e.clientX - t.x, dy = e.clientY - t.y
        // ↕️ كالريلز: سحب لأعلى = المنشور التالي، لأسفل = السابق (أو إغلاق)
        if (Math.abs(dy) > 80 && Math.abs(dy) > Math.abs(dx)) {
          if (dy < 0) onNextPost?.()
          else if (onPrevPost) onPrevPost()
          else onClose()
        } else if (Math.abs(dx) > 60) {
          if (dx > 0) onNextItem?.(); else onPrevItem?.()
        }
      }}>
      {topBar}
      {itemArrows}

      {/* البطاقة العمودية + عمود الأفعال بجانبها (لابتوب) أو فوقها (جوال) */}
      <div className="relative flex h-full w-full items-end justify-center gap-3 sm:h-auto sm:w-auto">
        <ReelCard key={item.src} item={item} author={author} caption={caption} />
        {actions && (
          <div className="absolute bottom-28 end-3 z-20 flex flex-col items-center gap-5 sm:static sm:mb-2 sm:gap-6">
            <ReelAction onClick={actions.onLike} label={actions.reactionCount > 0 ? String(actions.reactionCount) : tr('cmMediaViewer.like')}
              icon={actions.myReaction ? <span className="text-[1.625rem] leading-none">{actions.myReaction}</span> : <Heart className="h-7 w-7" />} />
            <ReelAction onClick={onComments} label={actions.commentCount > 0 ? String(actions.commentCount) : tr('cmMediaViewer.comment')} icon={<MessageCircle className="h-7 w-7" />} />
            {actions.onShare && <ReelAction onClick={actions.onShare} label={tr('cmMediaViewer.share')} icon={<Share2 className="h-7 w-7" />} />}
          </div>
        )}
      </div>

      {/* 💻 التعليقات بجانب البطاقة على اللابتوب — كريلز إنستغرام على الويب */}
      {sidePanel && (
        <aside className="hidden h-[min(88vh,860px)] w-[360px] shrink-0 flex-col overflow-y-auto rounded-2xl bg-white text-slate-900 lg:flex">
          {sidePanel}
        </aside>
      )}

      {/* ↑↓ منشور الفيديو السابق/التالي — لابتوب */}
      {(onPrevPost || onNextPost) && (
        <div className="absolute end-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-3 sm:flex">
          <button onClick={onPrevPost} disabled={!onPrevPost} aria-label={tr('cmMediaViewer.previousVideo')}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-25"><ChevronUp className="h-6 w-6" /></button>
          <button onClick={onNextPost} disabled={!onNextPost} aria-label={tr('cmMediaViewer.nextVideo')}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-25"><ChevronDown className="h-6 w-6" /></button>
        </div>
      )}
    </div>
  )
}

function ReelAction({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={e => { e.stopPropagation(); onClick() }} className="flex flex-col items-center gap-1 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,.6)]">
      <span className="grid h-11 w-11 place-items-center rounded-full transition-transform active:scale-90 sm:bg-white/10 sm:hover:bg-white/20">{icon}</span>
      <span className="text-[0.75rem] font-bold">{label}</span>
    </button>
  )
}

/** بطاقة الفيديو: ضغطة = تشغيل/إيقاف، كتم، شريط تقدّم رفيع، والناشر والنص أسفلها */
function ReelCard({ item, author, caption }: { item: MediaItem; author?: ViewerAuthor; caption?: string }) {
  const { t: tr } = useT()
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [progress, setProgress] = useState(0)
  const [flash, setFlash] = useState(false)

  // ▶️ تشغيلٌ بالصوت (فتحه كان بضغطة منك)؛ إن رفض المتصفح يُعاد مكتوماً
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.muted = false
    v.play().catch(() => { v.muted = true; setMuted(true); void v.play().catch(() => {}) })
  }, [])

  // شريط التقدّم بإطارات الشاشة لا بـtimeupdate (الذي يقفز كل ربع ثانية)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const v = ref.current
      if (v && v.duration) setProgress(v.currentTime / v.duration)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const toggle = () => {
    const v = ref.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {}); else v.pause()
    setFlash(true); setTimeout(() => setFlash(false), 450)
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black sm:h-[min(88vh,860px)] sm:w-auto sm:aspect-[9/16] sm:rounded-2xl sm:shadow-2xl sm:ring-1 sm:ring-white/10">
      <video ref={ref} src={item.src} playsInline loop preload="auto"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onClick={toggle}
        className="h-full w-full cursor-pointer object-contain" />

      {/* ⏯️ أيقونة تظهر لحظة الإيقاف، وتبقى ما دام الفيديو متوقّفاً */}
      {(!playing || flash) && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white">
          <Play className="h-8 w-8 translate-x-0.5" fill="currentColor" />
        </span>
      )}

      <button onClick={e => { e.stopPropagation(); const v = ref.current; if (v) { v.muted = !v.muted; setMuted(v.muted) } }}
        aria-label={muted ? tr('cmMediaViewer.unmute') : tr('cmMediaViewer.mute')}
        className="absolute end-3 top-16 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm sm:top-3">
        {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
      </button>

      {/* الناشر والنص — أسفل البطاقة فوق تظليل خفيف؛ هامشٌ يسار لعمود الأفعال على الجوال */}
      {(author || caption) && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent pb-5 pe-16 ps-4 pt-16 sm:pe-4"
          style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
          {author && <AuthorLine author={author} />}
          {caption && <ExpandableCaption text={caption} className="mt-1.5" />}
        </div>
      )}

      {/* شريط تقدّم رفيع — يُضغط للقفز */}
      <div className="absolute inset-x-0 bottom-0 z-10 h-1 cursor-pointer bg-white/25" dir="ltr"
        onClick={e => {
          e.stopPropagation()
          const v = ref.current; if (!v || !v.duration) return
          const r = e.currentTarget.getBoundingClientRect()
          v.currentTime = ((e.clientX - r.left) / r.width) * v.duration
        }}>
        <div className="h-full bg-white" style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
function AuthorLine({ author }: { author: ViewerAuthor }) {
  const inner = (
    <>
      {author.avatar}
      <span className="min-w-0">
        <span className="block truncate text-[0.875rem] font-black leading-snug">{showPersonNow(author)}</span>
        {author.time && <span className="block text-[0.6875rem] text-white/70">{author.time}</span>}
      </span>
    </>
  )
  return author.href
    ? <a href={author.href} className="flex items-center gap-2 text-white hover:underline" onClick={e => e.stopPropagation()}>{inner}</a>
    : <div className="flex items-center gap-2 text-white">{inner}</div>
}

/** نصٌّ بسطرين و«عرض المزيد» — كتعليق الريلز */
function ExpandableCaption({ text, className }: { text: string; className?: string }) {
  const { t: tr } = useT()
  const [open, setOpen] = useState(false)
  const long = text.length > 110 || text.split('\n').length > 2
  return (
    <div className={cn('text-[0.875rem] leading-[20px] text-white', className)} onClick={e => e.stopPropagation()}>
      <p className={cn('whitespace-pre-wrap break-words', !open && 'line-clamp-2', open && 'max-h-[40vh] overflow-y-auto')} dir="auto">{text}</p>
      {long && (
        <button onClick={() => setOpen(v => !v)} className="mt-0.5 text-[0.8125rem] font-bold text-white/75 hover:text-white">
          {open ? tr('cmMediaViewer.showLess') : tr('cmMediaViewer.showMore')}
        </button>
      )}
    </div>
  )
}

/**
 * 📱 ورقة سفلية تُسحب باليد: من المقبض لأعلى = تتمدّد، لأسفل = تنكمش أو تُغلق.
 * ثلاث وقفات: ٦٥٪ (افتراضي)، ٩٢٪ (ممدّدة)، وإغلاق تحت ٣٥٪.
 */
export function BottomSheet({ open, onClose, title, children, className }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string
}) {
  const { t: tr } = useT()
  const [h, setH] = useState(65)
  const [dragging, setDragging] = useState(false)
  const startRef = useRef<{ y: number; h: number } | null>(null)
  useEffect(() => { if (open) setH(65) }, [open])
  if (!open) return null
  return (
    <div className={cn('absolute inset-0 z-40', className)}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 flex flex-col rounded-t-3xl bg-white text-slate-900 shadow-2xl"
        style={{ height: `${h}dvh`, transition: dragging ? 'none' : 'height 200ms ease-out' }}>
        <div className="shrink-0 cursor-grab touch-none select-none border-b border-slate-100 pb-2 pt-2.5 text-center"
          onPointerDown={e => { (e.target as Element).setPointerCapture?.(e.pointerId); startRef.current = { y: e.clientY, h }; setDragging(true) }}
          onPointerMove={e => {
            const s = startRef.current; if (!s) return
            setH(clamp(s.h - ((e.clientY - s.y) / window.innerHeight) * 100, 10, 95))
          }}
          onPointerUp={() => {
            startRef.current = null; setDragging(false)
            if (h < 35) onClose()
            else setH(h > 78 ? 92 : 65)
          }}
          onPointerCancel={() => { startRef.current = null; setDragging(false); setH(65) }}>
          <span className="mx-auto block h-1.5 w-10 rounded-full bg-slate-300" />
          <p className="mt-2 text-[0.9375rem] font-black">{title}</p>
          <button onClick={onClose} onPointerDown={e => e.stopPropagation()} aria-label={tr('cmMediaViewer.close')}
            className="absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  )
}
