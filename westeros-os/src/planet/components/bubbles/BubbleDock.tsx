'use client'
// 🫧 **الفقاعات والبطاقة** — تُحمَّل كسولاً من `PageBubbles` عند أوّل فقاعة فقط.
//
// • الفقاعة: دائرةٌ بأيقونة الصفحة ورقم غير المقروء تحتها (نفس مصدر شارات القائمة: `unreadUnder`).
//   تُسحب بالفأرة واللمس (Pointer Events + `setPointerCapture` — نفس طريقة دائرة نجم): حركةٌ دون
//   ٦px لمسةٌ تفتح البطاقة، وأكثر سحبٌ — وعند الإفلات تلتصق بأقرب حافّة جانبية.
// • الكثرة بلا سقفٍ صغير: تُرصّ على حافّتها بمسافةٍ ثابتة، وما يفيض عن الارتفاع يُجمع في «+N»
//   تفتح شبكةً صغيرة للاختيار (`lib/bubbles/model.layoutSide`). والحدّ الليّن ٢٠ عند الإضافة.
// • البطاقة: **نفس الصفحة الحيّة** — مكوّنها نفسه (`inline`) أو إطار `?embed=1` (`frame`).
//   🪟 **عدّة بطاقات مفتوحة معاً** (`openIds`، الأعلى آخراً): لمسة الفقاعة تفتح/ترفع/تصغّر بطاقتها وحدها،
//   والنقر على بطاقةٍ يقدّمها، والجديدة تتتالى ٣٢px عن آخر بطاقة. حدٌّ ليّن ٦ (٣ على الأجهزة الضعيفة)
//   وبطاقات الإطار ٣ (٢) — فوقه يُصغَّر أقدمها مع توستٍ لطيف. المكوّنات المصغّرة تبقى مركّبة (المفتوحة
//   + ٢)، أمّا **الإطار فلا يُنشأ إلا والبطاقة ظاهرة ويُفكّ مع التصغير** (لا تطبيقٌ ثانٍ مخفيّ يستطلع).
//   رأسها مقبض سحب، ومقابض الحوافّ والزوايا تغيّر مقاسها (يُحفظ لكل بطاقة)، ونقرتان على الرأس تكبّر.
//   وتحت ٧٦٨px لوحةٌ سفلية **واحدة** ظاهرة، ارتفاعها بسحب مقبضها العلوي.
// • الطبقات: الفقاعات والبطاقات (سياقٌ واحد) عند `z-[49]` والفقاعات بعدها فتبقى فوقها على الكمبيوتر — فوق الصفحة والهيدر (`z-40`) والشريط السفلي
//   (`z-[45]`) وزرّ «لأعلى» (`z-[46]`)، وتحت النوافذ (`z-50`…) والتوستات ونجم والمرسى. والفقاعات لا
//   تنزل تحت `--crm-fab-bottom` (الشريط السفلي · المشغّلات · نجم) ولا تصعد فوق الهيدر.
// • بلا ضبابية، والحركة انتقالٌ قصير يُلغيه «تقليل الحركة» والوضع الخفيف.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import {
  AlertTriangle, BadgeCheck, Bell, CalendarClock, CalendarDays, CalendarRange, ExternalLink, Globe, HardDrive, Inbox,
  ListChecks, Maximize2, Megaphone, MessageSquare, Mic, Minimize2, Minus, Music, Palette, PenLine, Radio, Smartphone,
  Shapes, Sun, Timer, Trophy, X, type LucideIcon,
  // أيقونات بنود القائمة الجانبية — للفقاعات العامّة (`p:/…`)؛ كلّها في حزمة الهيكل أصلاً عبر القائمة
  Activity, AppWindow, Armchair, BarChart, BarChart2, BookOpen, BrainCircuit, Briefcase, Building2, Calculator, Camera,
  CheckCircle, CheckSquare, Clapperboard, ClipboardList, Clock, Coffee, CreditCard, DollarSign, Factory, FileText,
  Gamepad2, Gift, GraduationCap, Handshake, KeyRound, Landmark, LayoutDashboard, LayoutGrid, Lock, Mail, Map as MapIcon,
  MessagesSquare, Music2, Network, PiggyBank, RefreshCw, Repeat, Send, Settings, ShoppingBasket, Sparkles, Star, Target, Telescope,
  TrendingDown, Umbrella, User, UserCog, UserPlus, Users, Video, Wallet, Wand2, Zap, Eye,
} from 'lucide-react'
import { useT } from '@planet/i18n/client'
import { navLabel } from '@planet/i18n/nav'
import type { Locale } from '@planet/i18n/config'
import { useNotifications } from '@planet/hooks/useNotifications'
import { bubbleDef, bubbleForPath, type BubbleDef } from '@planet/lib/bubbles/registry'
import {
  BUBBLE_SIZE, EDGE_MARGIN, SHEET_BREAKPOINT, cardRect, cardSize, cascadePos, clampCard, defaultCardPos, edgeX, frameCapFor, handleDir,
  isDrag, keyResize, layoutStacks, openCapFor, posToFractions, resizeRect, sheetHeight, sizeToFractions, snapToEdge,
  type BubbleItem, type BubbleSide, type CardBox, type DeviceHints, type HandleDir, type OpenResult, type ResizeHandle,
} from '@planet/lib/bubbles/model'
import {
  closeBubble, minimizeBubble, minimizeTopBubble, promoteAndOpen, raiseBubble, toggleBubble, unmountBubble, updateBubble, useBubbles,
  visibleBubbles,
} from '@planet/lib/bubbles/store'
import { embedSrc, SPLIT_MSG } from '@planet/lib/splitScreen'
import { INLINE_PAGES } from './inlinePages'
import { FRAME_BUSY_MSG, busyFramesSnapshot, frameIsBusy, onFrameBusyChange, setFrameBusy } from '@planet/lib/bubbles/frameBusy'

const ICONS: Record<string, LucideIcon> = {
  Eye, AlertTriangle, BadgeCheck, Bell, CalendarClock, CalendarDays, CalendarRange, Globe, HardDrive, Inbox, ListChecks,
  Megaphone, MessageSquare, Mic, Music, Palette, PenLine, Radio, Shapes, Smartphone, Sun, Timer, Trophy,
  Activity, AppWindow, Armchair, BarChart, BarChart2, BookOpen, BrainCircuit, Briefcase, Building2, Calculator, Camera,
  CheckCircle, CheckSquare, Clapperboard, ClipboardList, Clock, Coffee, CreditCard, DollarSign, Factory, FileText,
  Gamepad2, Gift, GraduationCap, Handshake, KeyRound, Landmark, LayoutDashboard, LayoutGrid, Lock, Mail, Map: MapIcon,
  MessagesSquare, Music2, Network, PiggyBank, RefreshCw, Repeat, Send, Settings, ShoppingBasket, Sparkles, Star, Target, Telescope,
  TrendingDown, Umbrella, User, UserCog, UserPlus, Users, Video, Wallet, Wand2, Zap,
}
/** الأيقونة: ما التُقط من القائمة (`item.icon`) ثم أيقونة التعريف، وإلا نافذةٌ عامّة */
const iconOf = (d: BubbleDef, it?: BubbleItem) => ICONS[it?.icon || d.icon] || ICONS[d.icon] || AppWindow
/**
 * العنوان: الصريحة من القاموس · العامّة بما التُقط لحظة إنشائها (`item.label` — اسم القائمة العربي يُترجم
 * هنا بـ`navLabel`، أي `def.titleKey ? t(def.titleKey) : item.label || def.route`)، وإلا المسار نفسه.
 */
const titleOf = (t: (k: any) => string, locale: Locale, d: BubbleDef, it?: BubbleItem) =>
  d.titleKey ? t(d.titleKey) : navLabel(locale, d.route, it?.label || '') || it?.label || d.route
const badgeText = (n: number) => (n > 99 ? '99+' : String(n))
/** ارتفاع الهيدر (h-16) + هامش */
const TOP_CLEAR = 72

function useViewport() {
  const read = () => (typeof window === 'undefined'
    ? { vw: 1280, vh: 800 }
    : { vw: document.documentElement.clientWidth || window.innerWidth, vh: window.visualViewport?.height || window.innerHeight })
  const [vp, setVp] = useState(read)
  useEffect(() => {
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setVp(read())) }
    window.addEventListener('resize', on)
    window.visualViewport?.addEventListener('resize', on)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', on); window.visualViewport?.removeEventListener('resize', on) }
  }, [])
  return vp
}

/** ما يحجزه أسفل الشاشة: الشريط السفلي · المشغّلات · مساحة الأمان — يُقاس من `--crm-fab-bottom` نفسه */
function useBottomClear(probe: React.RefObject<HTMLDivElement | null>, vh: number) {
  const [h, setH] = useState(12)
  useEffect(() => {
    const measure = () => setH(probe.current?.offsetHeight || 12)
    measure()
    const mo = new MutationObserver(measure)
    mo.observe(document.body, { childList: true })
    const t = window.setInterval(measure, 4000)
    return () => { mo.disconnect(); window.clearInterval(t) }
  }, [probe, vh])
  return h
}

interface DragState { id: string; x0: number; y0: number; dx: number; dy: number; moved: boolean; x: number; y: number }

/** موضع/مقاس بطاقةٍ كما تُرسم الآن (بلا سحبٍ جارٍ) — نفس الحساب للبطاقة وللتتالي */
function rectFor(it: BubbleItem, vw: number, vh: number) {
  const sheet = vw < SHEET_BREAKPOINT
  const expanded = !!it.expanded && !sheet
  const { width } = cardSize(vw, vh, it.size)
  return cardRect({ vw, vh, expanded, pos: it.card ?? defaultCardPos(it.side, vw, vh, width, TOP_CLEAR), size: it.size, sheetHf: it.sheetHf, top: 8 })
}

/** حدود الجهاز (تُقرأ مرّة): ≤٤ أنوية أو ≤٤GB ⇒ حدودٌ أقلّ للبطاقات المفتوحة ولبطاقات الإطار */
function readDevice(): DeviceHints {
  if (typeof navigator === 'undefined') return {}
  return { cores: navigator.hardwareConcurrency, memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory }
}

export default function BubbleDock() {
  const s = useBubbles()
  const items = useMemo(() => visibleBubbles(s), [s])
  const pathname = usePathname()
  const here = bubbleForPath(pathname)?.id || null
  const { vw, vh } = useViewport()
  const probe = useRef<HTMLDivElement>(null)
  const bottomClear = useBottomClear(probe, vh)
  const { t, locale } = useT()
  const { unreadUnder } = useNotifications()
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const [moreSide, setMoreSide] = useState<BubbleSide | null>(null)
  const [device] = useState(readDevice)
  const caps = useMemo(() => ({ cap: openCapFor(device), frameCap: frameCapFor(device) }), [device])
  const sheet = vw < SHEET_BREAKPOINT
  const byId = useMemo(() => new Map(items.map(i => [i.id, i])), [items])

  // البطاقات الظاهرة بترتيب الطبقات (الأعلى آخراً). 📱 على الجوال لوحةٌ سفلية **واحدة** ظاهرة — الشاشة
  // لا تتّسع لأكثر؛ فتح أخرى يصغّر السابقة (`openCard({ sheet })`) ويُبقيها مركّبة إن كانت مكوّناً.
  // وإن ضاقت الشاشة وعدّة بطاقاتٍ مفتوحة (تدوير/تصغير النافذة): تظهر الأعلى وحدها.
  const shown = useMemo(() => {
    const open = s.openIds.filter(id => id !== here && byId.has(id))
    return sheet ? open.slice(-1) : open
  }, [s.openIds, here, byId, sheet])

  // 📍 صفحة الفقاعة صارت الصفحة الحالية: لا نسختان حيّتان — المكوّن داخل النافذة يُفكّ، والإطار يُخفى
  useEffect(() => {
    if (!here) return
    if (bubbleDef(here)?.mode === 'inline') unmountBubble(here)
    else minimizeBubble(here)
  }, [here])

  // ⎋ Esc يصغّر **البطاقة العليا وحدها** — نفس عُرف `useOverlayKeys` («نافذة واحدة في كل ضغطة»): المستمع
  // على `window` يأتي بعد مكدّس النوافذ على `document`، فنافذةٌ مسجَّلة (أو قائمةٌ داخل الصفحة تستدعي
  // `preventDefault`) تُغلق أوّلاً، ولا نسرق Esc من نافذةٍ مشروطة مفتوحة.
  const anyShown = shown.length > 0
  useEffect(() => {
    if (!anyShown) return
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return   // نافذةٌ فوقها تُغلق أوّلاً
      if (minimizeTopBubble()) e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [anyShown])

  const bounds = useMemo(() => ({ top: TOP_CLEAR, bottom: vh - bottomClear - 60 }), [vh, bottomClear])
  const stacks = useMemo(() => layoutStacks(items, vh, bounds), [items, vh, bounds])

  /**
   * 🪟 موضع بطاقةٍ تُفتح فوق غيرها: تتالٍ ٣٢px من آخر بطاقةٍ فُتحت، أو موضعها المحفوظ — داخل الشاشة
   * ولا تطابق بطاقةً أخرى. بلا بطاقاتٍ مفتوحة (أو على الجوال) ⇒ لا تغيير (المحفوظ أو قرب الفقاعة).
   */
  const placeFor = useCallback((id: string) => {
    const it = byId.get(id)
    if (!it || sheet) return undefined
    const others = shown.filter(o => o !== id).map(o => byId.get(o)!).filter(o => o && !o.expanded)
    if (!others.length) return undefined
    const own = rectFor(it, vw, vh)
    const boxes = others.map(o => rectFor(o, vw, vh))
    const p = cascadePos({ last: it.card ? null : boxes[boxes.length - 1], others: boxes, width: own.width, height: own.height, vw, vh, fallback: own, topLimit: 8, dirX: it.side === 'right' ? -1 : 1 })
    if (p.left === own.left && p.top === own.top) return undefined
    return posToFractions(p.left, p.top, own.width, vw, vh)
  }, [byId, sheet, shown, vw, vh])

  const announce = useCallback((r: OpenResult | null) => {
    if (!r?.capped) return
    if (r.reason === 'frames') toast(t('bubbles.frameCap', { n: caps.frameCap }), { icon: '🫧', id: 'bubble-cap' })
    else toast(t('bubbles.openCap', { n: caps.cap }), { icon: '🫧', id: 'bubble-cap' })
  }, [caps, t])

  const tap = useCallback((id: string) => {
    setMoreSide(null)
    if (id === here) { toast(t('bubbles.onPage'), { icon: '🫧', id: 'bubble-on-page' }); return }
    announce(toggleBubble(id, { ...caps, sheet, card: s.openIds.includes(id) ? undefined : placeFor(id) }))
  }, [here, t, announce, caps, sheet, s.openIds, placeFor])

  const onDown = (id: string, x: number, y: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const d: DragState = { id, x0: e.clientX, y0: e.clientY, dx: e.clientX - x, dy: e.clientY - y, moved: false, x, y }
    dragRef.current = d
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* */ }
  }
  const onMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (!d) return
    if (!d.moved && isDrag(e.clientX - d.x0, e.clientY - d.y0)) d.moved = true
    if (!d.moved) return
    d.x = Math.min(vw - BUBBLE_SIZE, Math.max(0, e.clientX - d.dx))
    d.y = Math.min(vh - BUBBLE_SIZE, Math.max(0, e.clientY - d.dy))
    setDrag({ ...d })
  }
  /** الفتح هنا لا في `onClick`: مع `setPointerCapture` قد لا يصل `click` على اللمس (درس دائرة نجم) */
  const onUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    dragRef.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* */ }
    setDrag(null)
    if (!d) return
    if (!d.moved) { tap(d.id); return }
    const snap = snapToEdge(d.x, BUBBLE_SIZE, vw)
    updateBubble(d.id, { side: snap.side, yf: Math.min(1, Math.max(0, d.y / Math.max(1, vh))) })
  }
  const onCancel = () => { dragRef.current = null; setDrag(null) }

  const shownSet = useMemo(() => new Set(shown), [shown])
  // 🫧⬆️ بطاقات الإطار التي يجري داخلها رفع — تبقى حيّةً مخفيّةً حين تُصغَّر (`lib/bubbles/frameBusy`)
  const busyFrames = useSyncExternalStore(onFrameBusyChange, busyFramesSnapshot, busyFramesSnapshot)
  const topId = shown[shown.length - 1] ?? null

  const renderBubble = (it: BubbleItem, y: number) => {
    const def = bubbleDef(it.id)
    if (!def) return null
    const Icon = iconOf(def, it)
    const title = titleOf(t, locale, def, it)
    const unread = unreadUnder(def.route)
    const dragging = drag?.id === it.id
    const x = dragging ? drag!.x : edgeX(it.side, BUBBLE_SIZE, vw)
    const top = dragging ? drag!.y : y
    const open = shownSet.has(it.id)
    const current = here === it.id
    return (
      <button key={it.id} type="button" data-page-bubble={it.id} data-open={open ? (topId === it.id ? 'top' : 'yes') : undefined}
        aria-label={`${t('bubbles.bubbleHint', { title })}${unread ? ` · ${t('bubbles.unread', { n: unread })}` : ''}`}
        title={title} aria-expanded={open}
        onPointerDown={onDown(it.id, x, top)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(it.id) } }}
        style={{ left: x, top, width: BUBBLE_SIZE, height: BUBBLE_SIZE, touchAction: 'none' }}
        className={`fixed z-[49] flex select-none items-center justify-center rounded-full text-white shadow-lg shadow-slate-900/25 outline-none ring-[3px] focus-visible:ring-blue-400 ${def.tone} ${
          open ? 'ring-sky-400 dark:ring-sky-300' : current ? 'ring-amber-300 dark:ring-amber-300' : 'ring-white/90 dark:ring-slate-900'
        } ${dragging ? 'scale-110 cursor-grabbing shadow-2xl' : 'cursor-grab transition-[left,top,transform] duration-200 ease-out motion-reduce:transition-none'}`}>
        <Icon className="h-6 w-6" aria-hidden />
        {unread > 0 && (
          <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[0.625rem] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-900">
            <bdi dir="ltr">{badgeText(unread)}</bdi>
          </span>
        )}
        {/* 🪟 مؤشّر «بطاقتها مفتوحة»: حلقةٌ سماوية + نقطة أسفلها (أعرض للبطاقة العليا) — واضحة على الفاتح والليلي */}
        {/* ⬆️ رفعٌ جارٍ داخلها والبطاقة مصغّرة — يكتمل في الخلفية */}
        {!open && busyFrames.has(it.id) && (
          <span title={t('bubbles.uploadingInBackground')} className="absolute -bottom-1 -start-1 flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-[0.625rem] font-bold text-white ring-2 ring-white motion-safe:animate-pulse dark:ring-slate-900">⬆</span>
        )}
        {open && <span aria-hidden className={`absolute -bottom-1.5 inset-x-0 mx-auto h-2 rounded-full bg-sky-500 ring-2 ring-white dark:bg-sky-300 dark:ring-slate-900 ${topId === it.id ? 'w-5' : 'w-2'}`} />}
      </button>
    )
  }

  const sides: BubbleSide[] = ['left', 'right']

  // 🪟 طبقة البطاقات: سياق تكديسٍ واحد عند `z-[49]` (تحت النوافذ `z-50`…)، وداخله ترتيب البطاقات بـ`zIndex` = موضعها
  // في `openIds` — لا يُعاد ترتيب العقد (نقل إطارٍ في الشجرة يعيد تحميله). والحاوية لا تلتقط المؤشّر؛ البطاقات وحدها.
  // والفقاعات بنفس الطبقة **بعدها** على الكمبيوتر — فتبقى ظاهرةً قابلةً للّمس فوق بطاقةٍ كُبّرت أو سُحبت نحوها؛
  // وعلى الجوال قبلها: اللوحة السفلية وخلفيّتها تغطّيانها.
  const cardLayer = (
    <div key="cards" data-bubble-cards className="pointer-events-none fixed inset-0 isolate z-[49]">
      {s.mounted.map(id => {
        const it = byId.get(id)
        const def = bubbleDef(id)
        if (!it || !def) return null
        if (here === id && def.mode === 'inline') return null
        const visible = shownSet.has(id)
        // 🧊 بطاقة الإطار لا تُرسم مصغّرة إطلاقاً: لا إطار مخفيّ يستطلع في الخلفية — تُستعاد من آخر رابطها
        // ⬆️ إلا إطاراً يجري داخله رفع: يبقى مخفيّاً حتى ينتهي (ثم يُفكّ بنفسه — `frameBusy`)
        const keep = def.mode === 'frame' && !visible && busyFrames.has(id)
        if (def.mode === 'frame' && !visible && !keep) return null
        return <BubbleCard key={id} item={it} def={def} visible={visible} keep={keep} z={visible ? shown.indexOf(id) + 1 : 0} top={topId === id} vw={vw} vh={vh} />
      })}
    </div>
  )
  const bubbleNodes = sides.map(side => {
    const st = stacks[side]
    return (
      <div key={side}>
        {st.placed.map(p => { const it = byId.get(p.id); return it ? renderBubble(it, p.y) : null })}
        {st.moreY != null && (
          <button type="button" data-page-bubble-more={side}
            aria-label={t('bubbles.more', { n: st.overflow.length })} title={t('bubbles.more', { n: st.overflow.length })}
            aria-expanded={moreSide === side}
            onClick={() => setMoreSide(v => (v === side ? null : side))}
            style={{ left: edgeX(side, BUBBLE_SIZE, vw), top: st.moreY, width: BUBBLE_SIZE, height: BUBBLE_SIZE }}
            className="fixed z-[49] flex items-center justify-center rounded-full bg-slate-800 text-sm font-extrabold text-white shadow-lg shadow-slate-900/25 ring-[3px] ring-white/90 transition-[top] duration-200 motion-reduce:transition-none dark:bg-slate-100 dark:text-slate-900 dark:ring-slate-900">
            <bdi dir="ltr">+{st.overflow.length}</bdi>
            {st.overflow.some(id => { const d = bubbleDef(id); return !!d && unreadUnder(d.route) > 0 }) && (
              <span aria-hidden className="absolute -top-0.5 -end-0.5 h-3 w-3 rounded-full bg-red-600 ring-2 ring-white dark:ring-slate-900" />
            )}
            {st.overflow.some(id => shownSet.has(id)) && (
              <span aria-hidden className="absolute -bottom-1.5 inset-x-0 mx-auto h-2 w-2 rounded-full bg-sky-500 ring-2 ring-white dark:bg-sky-300 dark:ring-slate-900" />
            )}
          </button>
        )}
        {moreSide === side && st.moreY != null && (
          <MoreGrid side={side} y={st.moreY} vw={vw} vh={vh} ids={st.overflow} byId={byId} unreadUnder={unreadUnder}
            onPick={id => { setMoreSide(null); announce(promoteAndOpen(id, undefined, { ...caps, sheet, card: placeFor(id) })) }} onClose={() => setMoreSide(null)} />
        )}
      </div>
    )
  })

  return (
    <div data-page-bubbles aria-label={t('bubbles.layer')}>
      {/* مسبارٌ غير مرئي يقيس `--crm-fab-bottom` (calc لا يُقرأ رقماً من CSS مباشرة) */}
      <div ref={probe} aria-hidden style={{ position: 'fixed', bottom: 0, width: 0, height: 'var(--crm-fab-bottom, 12px)', visibility: 'hidden', pointerEvents: 'none' }} />

      {sheet ? [...bubbleNodes, cardLayer] : [cardLayer, ...bubbleNodes]}
    </div>
  )
}

// ── «+N»: شبكة صغيرة لما فاض ──────────────────────────────────────────────────

function MoreGrid({ side, y, vw, vh, ids, byId, unreadUnder, onPick, onClose }: {
  side: BubbleSide; y: number; vw: number; vh: number; ids: string[]; byId: ReadonlyMap<string, BubbleItem>
  unreadUnder: (href: string) => number; onPick: (id: string) => void; onClose: () => void
}) {
  const { t, locale } = useT()
  const ref = useRef<HTMLDivElement>(null)
  const W = Math.min(300, vw - 2 * EDGE_MARGIN - BUBBLE_SIZE - 16)
  const rows = Math.ceil(ids.length / 3)
  const H = Math.min(vh - 24, 52 + rows * 84)
  const left = side === 'left' ? EDGE_MARGIN + BUBBLE_SIZE + 10 : vw - EDGE_MARGIN - BUBBLE_SIZE - 10 - W
  const top = Math.max(12, Math.min(vh - H - 12, y + BUBBLE_SIZE - H))
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const el = e.target as Element | null
      if (ref.current?.contains(el as Node) || el?.closest?.('[data-page-bubble-more]')) return
      onClose()
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc) }
  }, [onClose])
  return (
    <div ref={ref} role="menu" aria-label={t('bubbles.moreTitle')} style={{ left, top, width: W, maxHeight: H }}
      className="fixed z-[49] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl dark:border-slate-600 dark:bg-slate-800">
      <p className="px-1.5 pb-1.5 pt-0.5 text-xs font-bold text-slate-600 dark:text-slate-300">{t('bubbles.moreTitle')}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {ids.map(id => {
          const d = bubbleDef(id)
          if (!d) return null
          const it = byId.get(id)
          const Icon = iconOf(d, it)
          const n = unreadUnder(d.route)
          return (
            <button key={id} type="button" role="menuitem" onClick={() => onPick(id)}
              className="flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center hover:bg-slate-100 focus-visible:bg-slate-100 dark:hover:bg-slate-700 dark:focus-visible:bg-slate-700">
              <span className={`relative flex h-10 w-10 items-center justify-center rounded-full text-white shadow ${d.tone}`}>
                <Icon className="h-5 w-5" aria-hidden />
                {n > 0 && <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-0.5 text-[0.5625rem] font-bold text-white ring-2 ring-white dark:ring-slate-800"><bdi dir="ltr">{badgeText(n)}</bdi></span>}
              </span>
              <span className="line-clamp-2 text-[0.6875rem] font-semibold leading-tight text-slate-700 dark:text-slate-100">{titleOf(t, locale, d, it)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── البطاقة ───────────────────────────────────────────────────────────────────
//
// السحب وتغيير المقاس **بلا حالة React لكل حركة**: المستطيل الحيّ يُكتب في متغيّرات CSS على البطاقة
// (`--card-l/t/w/h`) مرّةً لكل إطار (`requestAnimationFrame`)، ويُحفظ في المخزن عند الإفلات وحده.
// وأثناء الإيماءة غطاءٌ شفّاف فوق جسم البطاقة كي لا يبتلع الإطار (`iframe`) أحداث المؤشّر.

type Gesture =
  | { kind: 'move'; x0: number; y0: number; start: CardBox; cur: CardBox; moved: boolean }
  | { kind: 'resize'; x0: number; y0: number; start: CardBox; cur: CardBox; moved: boolean; dir: HandleDir }
  | { kind: 'sheet'; x0: number; y0: number; start: CardBox; cur: CardBox; moved: boolean }

/** المقابض: الحوافّ الأربع والزوايا الأربع — بخصائص منطقية (start/end تنعكس مع اللغة) */
const HANDLE_CLS: Record<ResizeHandle, string> = {
  'start': 'inset-y-4 start-0 w-2',
  'end': 'inset-y-4 end-0 w-2',
  'top': 'inset-x-4 top-0 h-1.5',
  'bottom': 'inset-x-4 bottom-0 h-2',
  'top-start': 'top-0 start-0 h-3 w-3',
  'top-end': 'top-0 end-0 h-3 w-3',
  'bottom-start': 'bottom-0 start-0 h-4 w-4',
  'bottom-end': 'bottom-0 end-0 h-4 w-4',
}
const cursorFor = (d: HandleDir) => (!d.y ? 'ew-resize' : !d.x ? 'ns-resize' : d.x === d.y ? 'nwse-resize' : 'nesw-resize')

function BubbleCard({ item, def, visible, keep = false, z, top: isTop, vw, vh }: { item: BubbleItem; def: BubbleDef; visible: boolean; keep?: boolean; z: number; top: boolean; vw: number; vh: number }) {
  const { t, locale } = useT()
  const router = useRouter()
  const { unreadUnder } = useNotifications()
  const title = titleOf(t, locale, def, item)
  const Icon = iconOf(def, item)
  const unread = unreadUnder(def.route)
  const sheet = vw < SHEET_BREAKPOINT
  const expanded = !!item.expanded && !sheet
  const rect = rectFor(item, vw, vh)
  const box = useRef<HTMLElement>(null)
  const g = useRef<Gesture | null>(null)
  const raf = useRef(0)
  /** إيماءةٌ جارية — يتبدّل مرّتين فقط (البداية والإفلات): يُظهر الغطاء فوق الإطار */
  const [busy, setBusy] = useState(false)
  const rtl = locale === 'ar'

  // 🎯 عند الإظهار: التركيز داخل البطاقة (لوحة المفاتيح وقارئ الشاشة يبدآن منها)
  useEffect(() => { if (visible) box.current?.focus({ preventScroll: true }) }, [visible])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const paint = (r: CardBox) => {
    const el = box.current
    if (!el) return
    el.style.setProperty('--card-l', `${r.left}px`)
    el.style.setProperty('--card-t', `${r.top}px`)
    el.style.setProperty('--card-w', `${r.width}px`)
    el.style.setProperty('--card-h', `${r.height}px`)
  }
  const schedule = () => {
    if (raf.current) return
    raf.current = requestAnimationFrame(() => { raf.current = 0; if (g.current) paint(g.current.cur) })
  }
  const begin = (e: React.PointerEvent<HTMLElement>, ge: Gesture) => {
    g.current = ge
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* */ }
  }
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const d = g.current
    if (!d) return
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0
    if (!d.moved) { if (!isDrag(dx, dy)) return; d.moved = true; setBusy(true) }
    if (d.kind === 'move') {
      const p = clampCard(d.start.left + dx, d.start.top + dy, d.start.width, d.start.height, vw, vh)
      d.cur = { ...d.start, ...p }
    } else if (d.kind === 'resize') {
      d.cur = resizeRect(d.start, d.dir, dx, dy, vw, vh)
    } else {
      // اللوحة السفلية: الارتفاع وحده — بين أدنى لوحة و`vh - 24`؛ ويُسمح بالنزول تحت الأدنى (للتصغير)
      const maxH = sheetHeight(vh, 1)
      const h = Math.min(maxH, Math.max(0, d.start.height - dy))
      d.cur = { left: 0, top: vh - h, width: vw, height: h }
    }
    schedule()
  }
  const end = (e: React.PointerEvent<HTMLElement>, cancelled = false) => {
    const d = g.current
    g.current = null
    cancelAnimationFrame(raf.current); raf.current = 0
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* */ }
    if (!d?.moved) return
    setBusy(false)
    if (cancelled) { paint(d.start); return }
    const r = d.cur
    if (d.kind === 'sheet') {
      // سُحبت تحت أدنى لوحة بوضوح ⇒ تصغير (نفس إيماءة «اسحب للأسفل لتغلق»)؛ وإلا يُحفظ ارتفاعها
      const min = sheetHeight(vh, 0.01)
      paint(d.start)
      if (r.height < min - 48) minimizeBubble(item.id)
      else updateBubble(item.id, { sheetHf: sheetHeight(vh, r.height / Math.max(1, vh)) / Math.max(1, vh) })
      return
    }
    paint(r)
    updateBubble(item.id, {
      card: posToFractions(r.left, r.top, r.width, vw, vh),
      ...(d.kind === 'resize' ? { size: sizeToFractions(r.width, r.height, vw, vh) } : {}),
    })
  }

  const startHeader = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button, a, input')) return
    if (expanded) return
    begin(e, { kind: sheet ? 'sheet' : 'move', x0: e.clientX, y0: e.clientY, start: rect, cur: rect, moved: false })
  }
  const startResize = (h: ResizeHandle) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    raiseBubble(item.id)
    begin(e, { kind: 'resize', x0: e.clientX, y0: e.clientY, start: rect, cur: rect, moved: false, dir: handleDir(h, rtl ? 'rtl' : 'ltr') })
  }
  const keyHandle = (h: ResizeHandle) => (e: React.KeyboardEvent<HTMLElement>) => {
    const r = keyResize(rect, handleDir(h, rtl ? 'rtl' : 'ltr'), e.key, vw, vh, e.shiftKey)
    if (!r) return
    e.preventDefault()
    updateBubble(item.id, { card: posToFractions(r.left, r.top, r.width, vw, vh), size: sizeToFractions(r.width, r.height, vw, vh) })
  }
  const toggleExpand = () => { raiseBubble(item.id); updateBubble(item.id, { expanded: !expanded }) }

  const btn = 'inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 focus-visible:bg-slate-200 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:bg-slate-700'
  // الأسماء بجانب الأيقونات حين يتّسع العرض فعلاً (البطاقة نفسها قد تُضيَّق إلى ٣٢٠px)
  const labelCls = rect.width >= 500 ? 'inline' : 'hidden'
  const vars = { '--card-l': `${rect.left}px`, '--card-t': `${rect.top}px`, '--card-w': `${rect.width}px`, '--card-h': `${rect.height}px` } as React.CSSProperties
  const resizable = visible && !sheet && !expanded

  return (
    <>
      {sheet && visible && (
        <div aria-hidden onClick={() => minimizeBubble(item.id)} style={{ zIndex: z }} className="pointer-events-auto fixed inset-0 bg-slate-950/45" />
      )}
      <section ref={box} tabIndex={-1} role="dialog" aria-label={title} data-bubble-card={item.id} data-top={isTop ? '' : undefined} hidden={!visible}
        onPointerDownCapture={() => raiseBubble(item.id)} onFocusCapture={() => raiseBubble(item.id)}
        style={{ ...vars, left: 'var(--card-l)', top: 'var(--card-t)', width: 'var(--card-w)', height: 'var(--card-h)', zIndex: z }}
        className={`pointer-events-auto fixed ${visible ? 'flex' : 'hidden'} flex-col overflow-hidden border bg-white outline-none dark:bg-slate-900 ${
          isTop ? 'border-slate-300 shadow-2xl shadow-slate-900/35 dark:border-slate-500' : 'border-slate-200 shadow-xl shadow-slate-900/20 dark:border-slate-700'} ${
          sheet ? 'rounded-t-3xl pb-[env(safe-area-inset-bottom)]' : 'rounded-2xl'}`}>
        <header onPointerDown={startHeader} onPointerMove={move} onPointerUp={e => end(e)} onPointerCancel={e => end(e, true)}
          onDoubleClick={e => { if (!sheet && !(e.target as Element).closest('button, a, input')) toggleExpand() }}
          title={sheet ? t('bubbles.sheetResize') : expanded ? undefined : t('bubbles.dragCard')}
          style={{ touchAction: 'none' }}
          className={`relative flex shrink-0 select-none items-center gap-2 border-b px-2.5 py-1.5 ${
            isTop ? 'border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800' : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70'} ${
            sheet ? 'cursor-ns-resize pt-4' : expanded ? '' : 'cursor-grab active:cursor-grabbing'}`}>
          {sheet && <span aria-hidden className="absolute inset-x-0 top-1.5 mx-auto h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-500" />}
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white ${def.tone}`}><Icon className="h-4 w-4" aria-hidden /></span>
          <h2 title={title} className="min-w-0 truncate text-sm font-bold text-slate-800 dark:text-slate-50">{title}</h2>
          {unread > 0 && (
            <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[0.625rem] font-bold text-white" title={t('bubbles.unread', { n: unread })}><bdi dir="ltr">{badgeText(unread)}</bdi></span>
          )}
          <div className="ms-auto flex shrink-0 items-center gap-0.5">
            <button type="button" className={btn} onClick={() => minimizeBubble(item.id)} aria-label={t('bubbles.minimize')} title={t('bubbles.minimize')}>
              <Minus className="h-4 w-4" aria-hidden /><span className={labelCls}>{t('bubbles.minimize')}</span>
            </button>
            {!sheet && (
              <button type="button" className={btn} onClick={toggleExpand}
                aria-pressed={expanded} aria-label={expanded ? t('bubbles.restore') : t('bubbles.expand')} title={expanded ? t('bubbles.restore') : t('bubbles.expand')}>
                {expanded ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
                <span className={labelCls}>{expanded ? t('bubbles.restore') : t('bubbles.expand')}</span>
              </button>
            )}
            <button type="button" className={btn} aria-label={t('bubbles.openPage')} title={t('bubbles.openPage')}
              onClick={() => { if (frameIsBusy(item.id) && !window.confirm(t('bubbles.closeWhileBusy'))) return; const to = item.path || def.route; closeBubble(item.id); router.push(to) }}>
              <ExternalLink className="h-4 w-4" aria-hidden /><span className={sheet ? 'inline' : labelCls}>{t('bubbles.openPage')}</span>
            </button>
            <button type="button" className={`${btn} hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-900/50 dark:hover:text-red-200`} onClick={() => { if (frameIsBusy(item.id) && !window.confirm(t('bubbles.closeWhileBusy'))) return; closeBubble(item.id) }}
              aria-label={t('bubbles.close')} title={t('bubbles.close')}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </header>
        <div className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-50 dark:bg-slate-900">
          {def.mode === 'inline' ? <InlineBody id={def.id} /> : visible || keep ? <FrameBody item={item} def={def} title={title} onActivate={() => raiseBubble(item.id)} /> : null}
          {/* غطاءٌ أثناء السحب/تغيير المقاس: الإطار لا يبتلع المؤشّر، ولا يُحدَّد نصٌّ تحت الإصبع */}
          {busy && <div aria-hidden className="absolute inset-0 z-10 cursor-[inherit]" />}
        </div>
        {resizable && (Object.keys(HANDLE_CLS) as ResizeHandle[]).map(h => {
          const dir = handleDir(h, rtl ? 'rtl' : 'ltr')
          return (
            <button key={h} type="button" data-resize={h} aria-label={t(`bubbles.resize.${h}` as any)} title={t('bubbles.resizeHint')}
              onPointerDown={startResize(h)} onPointerMove={move} onPointerUp={e => end(e)} onPointerCancel={e => end(e, true)} onKeyDown={keyHandle(h)}
              style={{ cursor: cursorFor(dir), touchAction: 'none' }}
              className={`absolute z-20 rounded-sm outline-none focus-visible:bg-sky-400/60 ${HANDLE_CLS[h]}`} />
          )
        })}
        {/* لمحةٌ بصرية لمقبض الزاوية (الزاوية السفلى جهة النهاية) */}
        {resizable && <span aria-hidden className="pointer-events-none absolute bottom-1 end-1 z-10 h-2.5 w-2.5 rounded-ee-md border-b-2 border-e-2 border-slate-400 dark:border-slate-400" />}
      </section>
    </>
  )
}

function InlineBody({ id }: { id: string }) {
  const Page = INLINE_PAGES[id]
  if (!Page) return null
  return <div className="p-3 sm:p-4"><Page /></div>
}

/** هيكلٌ خفيف ريثما يُقلع الإطار — بلا شيءٍ يتحرّك مع «تقليل الحركة» */
function FrameSkeleton({ label }: { label: string }) {
  return (
    <div className="absolute inset-0 space-y-3 p-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="h-8 w-1/2 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
      <div className="h-24 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
      <div className="h-24 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
      <p className="pt-1 text-center text-xs font-medium text-slate-600 dark:text-slate-300">{label}</p>
    </div>
  )
}

/**
 * الصفحة كاملةً في إطار — **يُنشأ فقط والبطاقة ظاهرة** ويُفكّ مع التصغير (لا إطار مخفيّ يستطلع ويحسب
 * في الخلفية)، ويعود عند الفتح على **آخر رابطٍ** حفظناه من تنقّله. رابطه الأول ثابت طوال حياته.
 */
function FrameBody({ item, def, title, onActivate }: { item: BubbleItem; def: BubbleDef; title: string; onActivate: () => void }) {
  const { t } = useT()
  const frame = useRef<HTMLIFrameElement>(null)
  const [src] = useState(() => embedSrc(item.path || def.route))
  const [ready, setReady] = useState(false)
  // الإطار بعد أن تُرسم البطاقة وهيكلها (إطارٌ ثم مهمّة): اللمسة تستجيب فوراً، وإقلاع التطبيق الثاني بعدها
  const [boot, setBoot] = useState(false)
  useEffect(() => {
    let t = 0
    const r = requestAnimationFrame(() => { t = window.setTimeout(() => setBoot(true), 0) })
    return () => { cancelAnimationFrame(r); window.clearTimeout(t) }
  }, [])
  const activate = useRef(onActivate)
  activate.current = onActivate
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return
      if (e.data?.type === FRAME_BUSY_MSG) { setFrameBusy(item.id, !!e.data.busy); return }
      if (e.data?.type === SPLIT_MSG && typeof e.data.url === 'string' && e.data.url.startsWith('/')) {
        const u = new URL(e.data.url, 'http://x')
        u.searchParams.delete('embed')
        const q = u.searchParams.toString()
        updateBubble(item.id, { path: u.pathname + (q ? `?${q}` : '') + u.hash })
      }
    }
    // نقرةٌ داخل الإطار لا تصل الصفحة الأصل — لكنّ نافذتها تفقد التركيز لصالحه: فتتقدّم بطاقته للأعلى
    const blur = () => window.setTimeout(() => { if (document.activeElement === frame.current) activate.current() }, 0)
    window.addEventListener('message', on)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('message', on); window.removeEventListener('blur', blur); setFrameBusy(item.id, false) }
  }, [item.id])
  return (
    <>
      {!ready && <FrameSkeleton label={t('bubbles.loading')} />}
      {boot && <iframe ref={frame} src={src} title={title} onLoad={() => setReady(true)}
        className={`absolute inset-0 h-full w-full border-0 bg-slate-50 dark:bg-slate-900 ${ready ? '' : 'opacity-0'}`} />}
    </>
  )
}
