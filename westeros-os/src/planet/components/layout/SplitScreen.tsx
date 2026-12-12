'use client'
import { useT } from '@planet/i18n/client'
import type { TKey } from '@planet/i18n/core'
// 🪟 **الشاشة المقسومة لكل الصفحات** — انظر `lib/splitScreen.ts` للقرار.
//
// • الصفحة الأساسية تُرسم كما هي تماماً (`children` = `<main>` من `layout`)،
//   والثانية إطارٌ لنفس الموقع بـ`?embed=1` — فيه الصفحة وحدها بلا قائمة ولا
//   هيدر ولا محرّكات (يحرسها `layout`).
// • البنية ثابتة في الحالين والتبديل بـ`order` في CSS لا بنقل العناصر — فلا
//   تُعاد الصفحة الأساسية ولا يُعاد تحميل الإطار عند التبديل أو تغيير الاتجاه.
// • «يمين/يسار» بصريّان: يُقرأ اتجاه الحاوية الفعلي (RTL) ويُحسب الترتيب منه.
// • على الشاشات الضيّقة (< lg) لا تقسيم — الحالة تبقى محفوظة وتعود بالاتّساع.
import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
  type ReactNode, type PointerEvent as RPointerEvent,
} from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowLeftRight, ArrowUpDown, Columns2, ExternalLink, GripVertical, RefreshCw,
  Repeat2, Rows2, Search, X, CornerDownLeft,
} from 'lucide-react'
import { useStore } from '@planet/store/useStore'
import { useShallow } from 'zustand/react/shallow'
import { useHostNav } from '@planet/lib/hostNav'
import { cn } from '@planet/utils/cn'
import {
  subscribeSplit, getSplit, getSplitPicker, getSplitRev, setSplit, setSplitPicker, loadSplitFor,
  openSplitAt, safeSplitPath, embedSrc, clampRatio, isRow, oppositeSide, rotateSide,
  SPLIT_MSG, type SplitSide, herePath, stripBase,
} from '@planet/lib/splitScreen'
import { visibleInterval } from '@planet/lib/visibleInterval'

const WIDE_QUERY = '(min-width: 1024px)'

/** Westeros: the shell gives the split area a fixed height while a second page is open */
export function useSplitActive(): boolean {
  const { s } = useSplit()
  const wide = useWide()
  return s.open && wide
}

function useSplit() {
  const s = useSyncExternalStore(subscribeSplit, getSplit, getSplit)
  const picker = useSyncExternalStore(subscribeSplit, getSplitPicker, getSplitPicker)
  const rev = useSyncExternalStore(subscribeSplit, getSplitRev, getSplitRev)
  return { s, picker, rev }
}

function useWide() {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY)
    const sync = () => setWide(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])
  return wide
}

// Westeros: the picker lists the same pages the side menu shows this person (role + screen permissions)
function usePickableItems() { return useHostNav() }

/** اسم الصفحة من القائمة — أطول بادئةٍ مطابقة، وإلا المسار نفسه */
function labelFor(url: string, items: { href: string; label: string }[]): string {
  const path = url.split(/[?#]/)[0]
  let best: { href: string; label: string } | null = null
  for (const it of items) {
    if (path === it.href || path.startsWith(it.href + '/')) {
      if (!best || it.href.length > best.href.length) best = it
    }
  }
  return best?.label || path
}

// ───────────────────────────── زرّ الهيدر ─────────────────────────────

export function SplitScreenButton() {
  const { s } = useSplit()
  const { t } = useT()
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  useEffect(() => { if (currentUser?.id) loadSplitFor(currentUser.id) }, [currentUser?.id])
  return (
    <button
      onClick={() => (s.open ? setSplit({ open: false }) : setSplitPicker(true))}
      title={s.open ? t('split.close') : t('split.openHint')}
      aria-label={s.open ? t('split.close') : t('header.split')}
      // 🪟 أيقونةٌ وحدها كبقيّة أيقونات الهيدر — الاسم يظهر بالمرور (ExpandItem)
      className={cn('hidden lg:flex items-center rounded-lg p-2 transition-colors',
        s.open ? 'bg-blue-600 text-white hover:bg-blue-700'
               : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700')}>
      <Columns2 className="h-5 w-5" />
    </button>
  )
}

// ───────────────────────────── منتقي الصفحة ─────────────────────────────

function SplitPicker() {
  const items = usePickableItems()
  const { t, dir } = useT()
  const pathname = usePathname()
  const [q, setQ] = useState('')
  const [free, setFree] = useState('')
  const [err, setErr] = useState('')
  const close = () => setSplitPicker(false)
  const here = typeof window !== 'undefined' ? herePath() : pathname
  const hereOk = !!safeSplitPath(here)
  const norm = (t: string) => t.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim() // i18n-keep
  const nq = norm(q)
  const list = nq ? items.filter(it => norm(it.label).includes(nq) || it.href.includes(nq)) : items
  const pick = (href: string) => { if (!openSplitAt(href)) setErr(t('split.cantOpen')) }
  const submitFree = () => {
    if (!free.trim()) return
    if (!openSplitAt(free)) setErr(t('split.badPath'))
  }

  return (
    <div className="fixed inset-0 z-[100001] flex items-start justify-center bg-slate-900/40 p-4 pt-20" onClick={close} dir={dir}>
      <div className="flex max-h-[75vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700">
          <Columns2 className="h-4 w-4 text-blue-600" />
          <span className="text-sm font-black text-slate-800 dark:text-slate-100">{t('split.pickTitle')}</span>
          <button onClick={close} aria-label={t('common.close')} className="ms-auto rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="border-b border-slate-100 p-3 dark:border-slate-700">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-600 dark:bg-slate-900">
            <Search className="h-4 w-4 text-slate-400" />
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setErr('') }}
              onKeyDown={e => { if (e.key === 'Enter' && list[0]) pick(list[0].href) }}
              placeholder={t('split.find')} className="min-w-0 flex-1 bg-transparent text-sm outline-none dark:text-slate-100" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!nq && hereOk && (
            <button onClick={() => pick(here)}
              className="mb-1 flex w-full items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-start text-sm font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-200">
              <Repeat2 className="h-4 w-4" /> {t('split.current')}
              <span className="ms-auto truncate text-[0.625rem] font-normal text-blue-500" dir="ltr">{here}</span>
            </button>
          )}
          {list.map(({ href, label, Icon }) => (
            <button key={href} onClick={() => pick(href)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700">
              <Icon className="h-4 w-4 text-slate-400" /> {label}
              <span className="ms-auto text-[0.625rem] font-normal text-slate-400" dir="ltr">{href}</span>
            </button>
          ))}
          {list.length === 0 && <p className="py-6 text-center text-xs text-slate-400">{t('split.none')}</p>}
        </div>
        <div className="border-t border-slate-100 p-3 dark:border-slate-700">
          <p className="mb-1.5 text-[0.6875rem] font-bold text-slate-500">{t('split.direct')}</p>
          <div className="flex gap-2">
            <input value={free} onChange={e => { setFree(e.target.value); setErr('') }}
              onKeyDown={e => { if (e.key === 'Enter') submitFree() }}
              dir="ltr" placeholder="/clients?client=…"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
            <button onClick={submitFree} className="flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-black text-white hover:bg-blue-700">
              <CornerDownLeft className="h-3.5 w-3.5" /> {t('common.open')}
            </button>
          </div>
          {err && <p className="mt-1.5 text-[0.6875rem] font-bold text-red-600">{err}</p>}
        </div>
      </div>
    </div>
  )
}

// ───────────────────────────── الإطار المقسوم ─────────────────────────────

type Zone = SplitSide
const ZONE_LABEL: Record<Zone, TKey> = { right: 'split.zone.right', left: 'split.zone.left', top: 'split.zone.top', bottom: 'split.zone.bottom' }

export function SplitScreenFrame({ children }: { children: ReactNode }) {
  const { s, picker, rev } = useSplit()
  const { t } = useT()
  const wide = useWide()
  const router = useRouter()
  const items = usePickableItems()
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  useEffect(() => { if (currentUser?.id) loadSplitFor(currentUser.id) }, [currentUser?.id])
  const boxRef = useRef<HTMLDivElement | null>(null)
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [rtl, setRtl] = useState(true)
  const [ratio, setRatio] = useState(s.ratio)
  const [busy, setBusy] = useState(false)          // سحبٌ جارٍ — الإطار لا يبتلع المؤشّر
  // 👻 معاينة الفاصل أثناء السحب — الحصّة الحقيقية تُطبَّق عند الإفلات وحده
  const [ghost, setGhost] = useState<number | null>(null)
  const [zone, setZone] = useState<Zone | null>(null)
  const [loading, setLoading] = useState(true)
  // 🧷 `src` يتغيّر **باختيار صريح** وحده (`rev`)؛ التنقّل داخل الإطار يحدّث
  // `s.url` للحفظ فقط — فلا يُعاد تحميله مع كل نقرة فيه
  const [src, setSrc] = useState('')
  useEffect(() => { setRatio(s.ratio) }, [s.ratio])
  useEffect(() => {
    if (s.open) { setSrc(embedSrc(getSplit().url)); setLoading(true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev])
  useEffect(() => { if (s.open && !src) { setSrc(embedSrc(s.url)); setLoading(true) } }, [s.open, s.url, src])

  const active = s.open && wide && !!src

  useEffect(() => {
    if (boxRef.current) setRtl(getComputedStyle(boxRef.current).direction === 'rtl')
  }, [active])

  // 🔁 تتبّع رابط الصفحة الثانية: رسالةٌ من الإطار عند كل تنقّل + قراءةٌ مباشرة
  // (نفس الأصل) عند التحميل وكل ثانيتين لتغيّرات الكويري داخل الصفحة
  const track = useCallback((raw?: string) => {
    let href = raw
    if (!href) {
      try {
        const loc = frameRef.current?.contentWindow?.location
        if (loc && loc.origin === window.location.origin) href = stripBase(loc.pathname) + loc.search + loc.hash
      } catch { return }
    }
    const safe = href ? safeSplitPath(href) : null
    if (safe && safe !== getSplit().url) setSplit({ url: safe })
  }, [])
  useEffect(() => {
    if (!active) return
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frameRef.current?.contentWindow) return
      if (e.data?.type === SPLIT_MSG && typeof e.data.url === 'string') track(e.data.url)
    }
    window.addEventListener('message', onMsg)
    const stopPoll = visibleInterval(() => track(), 2000)
    return () => { window.removeEventListener('message', onMsg); stopPoll() }
  }, [active, track])

  // 📐 الترتيب البصري: الحاوية RTL ⇒ أوّل عنصرٍ في الصفّ هو **اليمين**
  const row = isRow(s.side)
  const secondFirst = s.side === 'top' || (row && ((s.side === 'right') === rtl))
  const mainOrder = secondFirst ? 3 : 1
  const paneOrder = secondFirst ? 1 : 3

  // ↔️ الفاصل: حصّة الصفحة الثانية = المسافة من حافّتها حتى المؤشّر
  const dragging = useRef(false)
  const ghostRef = useRef<number | null>(null)
  const ratioFromPoint = (x: number, y: number, side: SplitSide) => {
    const r = boxRef.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return null
    const v = side === 'right' ? (r.right - x) / r.width
      : side === 'left' ? (x - r.left) / r.width
      : side === 'top' ? (y - r.top) / r.height
      : (r.bottom - y) / r.height
    return clampRatio(v)
  }
  /**
   * 🧊 **الصفحتان لا تُعاد تهيئتهما مع كل حركة.** كان كل `pointermove` يغيّر
   * `flexBasis` ⇒ الصفحتان الثقيلتان (الاستوديو + جدولة الصفحات) تُعيدان الحساب
   * عشرات المرّات في الثانية فتتجمّد الواجهة. الآن خطُّ معاينة يتحرّك وحده،
   * والحصّة الحقيقية تُطبَّق **مرّةً واحدة** عند الإفلات.
   */
  const onDivDown = (e: RPointerEvent<HTMLDivElement>) => {
    dragging.current = true; setBusy(true)
    ghostRef.current = ratio; setGhost(ratio)
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* لا شيء */ }
    e.preventDefault()
  }
  const onDivMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    const v = ratioFromPoint(e.clientX, e.clientY, s.side)
    if (v != null && v !== ghostRef.current) { ghostRef.current = v; setGhost(v) }
  }
  const onDivUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    const v = ratioFromPoint(e.clientX, e.clientY, s.side) ?? ghostRef.current
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* لا شيء */ }
    endDrag(v)
  }

  // ✋ سحب رأس الصفحة الثانية إلى أيّ جهة: يمين/يسار/فوق/تحت — أقرب حافّة
  const headDrag = useRef<{ x: number; y: number; on: boolean } | null>(null)
  const zoneAt = (x: number, y: number): Zone | null => {
    const r = boxRef.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return null
    const fx = (x - r.left) / r.width, fy = (y - r.top) / r.height
    const d: [Zone, number][] = [['left', fx], ['right', 1 - fx], ['top', fy], ['bottom', 1 - fy]]
    return d.sort((a, b) => a[1] - b[1])[0][0]
  }
  const onHeadDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    headDrag.current = { x: e.clientX, y: e.clientY, on: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onHeadMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = headDrag.current
    if (!d) return
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return
    if (!d.on) { d.on = true; setBusy(true) }
    setZone(zoneAt(e.clientX, e.clientY))
  }
  const onHeadUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = headDrag.current
    headDrag.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* لا شيء */ }
    if (d?.on) {
      const z = zoneAt(e.clientX, e.clientY)
      if (z && z !== s.side) { setSplit({ side: z }); window.setTimeout(() => window.dispatchEvent(new Event('resize')), 50) }
    }
    setZone(null); setBusy(false)
  }

  /**
   * 🔓 **إنهاء السحب من أي طريق.** كان الإطار يبقى `pointer-events-none` إلى
   * الأبد إن ضاع حدث الإفلات (أُفلِت الزرّ خارج النافذة، أو فُقد الالتقاط، أو
   * تبدّلت النافذة) ⇒ «الصفحة التانية بتعلق وما بينكبس عليها». الآن كل مخرجٍ
   * — الإفلات، فقدان الالتقاط، `blur`، Esc، أو إفلاتٌ على النافذة — يعيدها.
   */
  const endDrag = useCallback((apply?: number | null) => {
    const was = dragging.current
    dragging.current = false
    headDrag.current = null
    const v = apply ?? null
    ghostRef.current = null
    setGhost(null); setZone(null); setBusy(false)
    if (was && v != null) {
      setRatio(v); setSplit({ ratio: v })
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 30)
    }
  }, [])
  useEffect(() => {
    if (!busy) return
    // الإفلات خارج الفاصل أو خارج النافذة: نطبّق آخر معاينة بدل تجميد الصفحة
    const finish = () => endDrag(ghostRef.current)
    const cancel = () => endDrag(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
    window.addEventListener('keydown', onKey)
    // 🛟 صمّام أخير: لا سحبَ يطول ٣٠ ثانية — إن بقي `busy` فهو عالقٌ لا سحب
    const t = window.setTimeout(finish, 30_000)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(t)
    }
  }, [busy, endDrag])

  const setSide = (side: SplitSide) => { setSplit({ side }); window.setTimeout(() => window.dispatchEvent(new Event('resize')), 50) }
  const reload = () => {
    setLoading(true)
    try { frameRef.current?.contentWindow?.location.reload() } catch { setSrc(embedSrc(getSplit().url)) }
  }
  const openHere = () => {
    const url = getSplit().url
    setSplit({ open: false })
    router.push(url)
  }

  // 🔁 أعلِم الصفحات التي تقيس نفسها بـ`resize` (قشرة الاستوديو…) بتغيّر مساحتها
  useEffect(() => {
    const t = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
    return () => window.clearTimeout(t)
  }, [active])

  const title = labelFor(s.url, items)
  const pct = `${ratio * 100}%`

  return (
    <>
      {picker && <SplitPicker />}
      {/* البنية نفسها في الحالين — `<main>` لا يُعاد تركيبه بفتح التقسيم أو إغلاقه */}
      <div ref={boxRef} className={cn('relative flex min-h-0 min-w-0 flex-1', active && 'overflow-hidden', active && !row && 'flex-col')}>
        {/* Westeros scrolls the document: clip (and scroll the page inside) only while split, so sticky bars keep working */}
        <div style={{ order: mainOrder }} className={cn('flex min-h-0 min-w-0 flex-1 flex-col', active && 'overflow-y-auto overflow-x-hidden')}>
          {children}
        </div>

        {active && (
          <div role="separator" aria-orientation={row ? 'vertical' : 'horizontal'}
            title={t('split.resize')}
            onPointerDown={onDivDown} onPointerMove={onDivMove} onPointerUp={onDivUp} onPointerCancel={onDivUp}
            onLostPointerCapture={() => { if (dragging.current) endDrag(ghostRef.current) }}
            onDoubleClick={() => { setRatio(0.5); setSplit({ ratio: 0.5 }); window.dispatchEvent(new Event('resize')) }}
            style={{ order: 2 }}
            className={cn('group flex shrink-0 touch-none items-center justify-center bg-slate-100 dark:bg-slate-800',
              row ? 'w-2.5 cursor-col-resize' : 'h-2.5 cursor-row-resize')}>
            <span className={cn('rounded-full bg-slate-300 transition-colors group-hover:bg-blue-500', row ? 'h-16 w-1' : 'h-1 w-16', busy && 'bg-blue-500')} />
          </div>
        )}

        {active && (
          <section style={{ order: paneOrder, flexBasis: pct }}
            className="flex min-h-0 min-w-0 shrink-0 grow-0 flex-col overflow-hidden border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div onPointerDown={onHeadDown} onPointerMove={onHeadMove} onPointerUp={onHeadUp} onPointerCancel={onHeadUp}
              onLostPointerCapture={() => { if (headDrag.current) { headDrag.current = null; setZone(null); setBusy(false) } }}
              title={t('split.dragBar')}
              className="flex shrink-0 cursor-grab touch-none select-none items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1.5 active:cursor-grabbing dark:border-slate-700 dark:bg-slate-800">
              <GripVertical className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 truncate text-xs font-black text-slate-700 dark:text-slate-200">{title}</span>
              {loading && <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-slate-400" />}
              <div className="ms-auto flex shrink-0 items-center gap-0.5">
                <BarBtn onClick={() => setSide(oppositeSide(s.side))} title={row ? t('split.swapLR') : t('split.swapTB')}>
                  {row ? <ArrowLeftRight className="h-3.5 w-3.5" /> : <ArrowUpDown className="h-3.5 w-3.5" />}
                </BarBtn>
                <BarBtn onClick={() => setSide(rotateSide(s.side))} title={row ? t('split.toRows') : t('split.toCols')}>
                  {row ? <Rows2 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
                </BarBtn>
                <BarBtn onClick={() => setSplitPicker(true)} title={t('split.change')}>
                  <Repeat2 className="h-3.5 w-3.5" /><span className="text-[0.65625rem] font-bold">{t('split.change')}</span>
                </BarBtn>
                <BarBtn onClick={openHere} title={t('split.openHereHint')}>
                  <ExternalLink className="h-3.5 w-3.5" /><span className="text-[0.65625rem] font-bold">{t('split.openHere')}</span>
                </BarBtn>
                <BarBtn onClick={reload} title={t('split.reload')}><RefreshCw className="h-3.5 w-3.5" /></BarBtn>
                <BarBtn onClick={() => setSplit({ open: false })} title={t('split.close')}><X className="h-3.5 w-3.5" /></BarBtn>
              </div>
            </div>
            <iframe ref={frameRef} src={src} title={title}
              onLoad={() => { setLoading(false); track() }}
              className={cn('min-h-0 w-full flex-1 border-0 bg-slate-50 dark:bg-slate-900', busy && 'pointer-events-none')} />
          </section>
        )}

        {/* 👻 خطّ معاينة الفاصل — يتحرّك وحده، والصفحتان تتغيّران عند الإفلات */}
        {active && ghost != null && (
          <div aria-hidden className="pointer-events-none absolute inset-0 z-50">
            <div className="absolute bg-blue-500/80 shadow-[0_0_0_3px_rgba(59,130,246,0.25)]"
              style={s.side === 'right' ? { top: 0, bottom: 0, width: 3, right: `calc(${(ghost * 100).toFixed(2)}% - 1px)` }
                : s.side === 'left' ? { top: 0, bottom: 0, width: 3, left: `calc(${(ghost * 100).toFixed(2)}% - 1px)` }
                : s.side === 'top' ? { left: 0, right: 0, height: 3, top: `calc(${(ghost * 100).toFixed(2)}% - 1px)` }
                : { left: 0, right: 0, height: 3, bottom: `calc(${(ghost * 100).toFixed(2)}% - 1px)` }} />
          </div>
        )}

        {/* 🎯 معاينة الجهة أثناء سحب الرأس */}
        {active && zone && (
          <div className="pointer-events-none absolute inset-0 z-50 bg-slate-900/10">
            <div className={cn('absolute flex items-center justify-center rounded-2xl border-2 border-dashed border-blue-500 bg-blue-500/15 text-sm font-black text-blue-700',
              zone === 'right' && 'inset-y-2 right-2 w-[calc(50%-1rem)]',
              zone === 'left' && 'inset-y-2 left-2 w-[calc(50%-1rem)]',
              zone === 'top' && 'inset-x-2 top-2 h-[calc(50%-1rem)]',
              zone === 'bottom' && 'inset-x-2 bottom-2 h-[calc(50%-1rem)]')}>
              {t('split.dropHere')} — {t(ZONE_LABEL[zone])}
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function BarBtn({ onClick, title, children }: { onClick: () => void; title: string; children: ReactNode }) {
  return (
    <button onClick={onClick} title={title}
      className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100">
      {children}
    </button>
  )
}
