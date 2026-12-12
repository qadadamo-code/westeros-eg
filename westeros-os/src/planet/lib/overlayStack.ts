// 🪟⌨️ **مكدّس النوافذ ولوحة المفاتيح** — سلوكٌ واحد لكل نافذة في النظام.
//
// بنصّ المستخدم: «في الموافقات لما أضغط esc بيغلقهاش، بيفتح تصميم أو صورة أو
// فيديو تاني… بكل اشي بالسستم لما أضغط esc يغلق النافذة اللي انا فاتحها، ولما
// أضغط بالأسهم يتحرك بناءً على السهم».
//
// 🔴 السبب الجذري: مستمعُ Esc العامّ في `layout.tsx` كان يأخذ **آخر** عنصر
// `.fixed.inset-0` في الشجرة ويضغط زرّ «إغلاق» فيه — وإن لم يجد زرّاً موسوماً
// (`aria-label="إغلاق"`) ضغط **أوّل زرّ** في النافذة. وفي نافذة الموافقات أوّلُ
// زرّ هو «السابق» في شريط التنقّل ⇒ Esc يفتح التصميم السابق بدل الإغلاق. وفوقه
// عشرات المستمعين المستقلّين (كلٌّ على `window`) يتسابقون على الضغطة نفسها،
// فتُغلق نافذتان معاً أو يتحرّك ما تحت النافذة بالأسهم.
//
// ✅ القاعدة الآن:
//  • كل نافذة/درج/عارض/قائمة منبثقة **تُسجَّل** هنا عند فتحها (`useOverlayKeys`).
//  • Esc يُغلق **العليا وحدها** ويوقف الانتشار — لا يصل أيَّ مستمعٍ آخر.
//  • الأسهم ← → تتنقّل داخل العليا إن كانت تدعم التنقّل. و**بالاتجاه البصري
//    للواجهة العربية (RTL)**: → (يمين) = السابق، ← (شمال) = التالي — نفس
//    اتجاه أسهم `ItemNav` والكاروسيل. وفي صفحةٍ `dir="ltr"` ينعكس تلقائياً.
//  • ↑ ↓ للقوائم العمودية حين تطلبها النافذة.
//  • الأسهم لا تُعترَض أثناء الكتابة في حقل/مربّع نصّ/`contenteditable`، ولا
//    داخل عناصر تستعمل الأسهم بنفسها (منزلق، قائمة اختيار، فيديو…).
//  • اختصارات الصفحة تسأل `pageKeysBlocked(e)` فتسكت ما دامت نافذةٌ مفتوحة.
//  • المستمع العامّ على `document` في طور الفقاعة: معالجاتُ العناصر الداخلية
//    (React `onKeyDown`) تسبقه، فإن استهلكت Esc (مثلاً لإغلاق قائمة اقتراحات
//    داخل النافذة) تستدعي `preventDefault()` فلا تُغلق النافذة معها. ومستمعو
//    `window` القدامى يأتون بعده، فإيقاف الانتشار هنا يُسكتهم.
//  • نافذةٌ قديمة لم تُسجَّل بعد: Esc يبحث عن **العليا فعلاً** (بالطبقة z ثم
//    ترتيب الشجرة) ويضغط زرّ إغلاقٍ صريحاً فقط، وإلا يضغط الخلفية نفسها —
//    **لا يضغط زرّاً عشوائياً أبداً**.

export type OverlayAction = 'close' | 'prev' | 'next' | 'up' | 'down' | null

export interface OverlayHandlers {
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  onUp?: () => void
  onDown?: () => void
  /** عنصر النافذة — لترتيب النوافذ المتداخلة ولمعرفة أين تقع الضغطة */
  el?: () => HTMLElement | null
}

export interface OverlayEntry extends OverlayHandlers { id: number; seq: number }

export interface KeyLike {
  key: string
  ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean
  isComposing?: boolean
  defaultPrevented?: boolean
}

/**
 * ماذا تعني الضغطة للنافذة العليا؟ — دالة نقية (تُختبر بلا متصفّح).
 * `rtl` = اتجاه الواجهة؛ `typing` = الهدف حقلُ كتابة أو عنصرٌ يستعمل الأسهم.
 */
export function resolveOverlayKey(
  e: KeyLike, top: OverlayHandlers | null | undefined,
  ctx: { rtl: boolean; typing: boolean },
): OverlayAction {
  if (!top || e.isComposing || e.defaultPrevented) return null
  if (e.key === 'Escape' || e.key === 'Esc') return 'close'
  // الأسهم مع أي معدِّل لها معانٍ أخرى (Alt+← رجوع المتصفّح، Shift تحديد…)
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null
  if (ctx.typing) return null
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const forward = (e.key === 'ArrowLeft') === ctx.rtl // RTL: ← = التالي
    if (forward) return top.onNext ? 'next' : null
    return top.onPrev ? 'prev' : null
  }
  if (e.key === 'ArrowUp') return top.onUp ? 'up' : null
  if (e.key === 'ArrowDown') return top.onDown ? 'down' : null
  return null
}

/** مكدّسٌ مستقلّ (للاختبار) — التطبيق يستعمل النسخة المشتركة أسفله */
export function createOverlayStack(contains: (outer: HTMLElement, inner: HTMLElement) => boolean =
  (a, b) => a !== b && a.contains(b)) {
  let seq = 0
  const entries: OverlayEntry[] = []
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach(f => { try { f() } catch { /* */ } })

  function push(h: OverlayHandlers): OverlayEntry {
    const e: OverlayEntry = { ...h, id: ++seq, seq }
    entries.push(e)
    emit()
    return e
  }
  function remove(entry: OverlayEntry) {
    const i = entries.indexOf(entry)
    if (i >= 0) { entries.splice(i, 1); emit() }
  }
  /**
   * العليا = آخر ما فُتح، **إلا** أن تكون نافذةٌ داخل أخرى في الشجرة فالداخلية
   * أعلى دائماً (تأثيرات React تعمل من الابن إلى الأب، فقد يُسجَّل الأب بعد ابنه
   * إن فُتحا معاً).
   */
  function top(): OverlayEntry | null {
    let best: OverlayEntry | null = null
    for (const e of entries) {
      if (!best) { best = e; continue }
      const a = best.el?.() || null, b = e.el?.() || null
      if (a && b && contains(b, a)) continue // best داخل e ⇒ best أعلى
      if (a && b && contains(a, b)) { best = e; continue }
      if (e.seq > best.seq) best = e
    }
    return best
  }
  return {
    push, remove, top,
    size: () => entries.length,
    all: () => entries.slice(),
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  }
}

export const overlayStack = createOverlayStack()

// ───────────────────────── DOM ─────────────────────────

const ARROW_WIDGETS = '[role="slider"],[role="listbox"],[role="menu"],[role="menubar"],[role="tablist"],[role="combobox"],[role="grid"],[role="spinbutton"],[role="radiogroup"],[role="tree"],[data-own-arrows]'

/** هدفٌ يكتب فيه المستخدم — لا تُعترض أسهمه ولا اختصارات الصفحة */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  const tag = el.tagName
  // 🀄 لاقطُ كتابة الجداول (`useSheetTypeCatcher`) خانةٌ مخفيّة تحمل التركيز فوق خليّةٍ
  // **محدَّدة** — المستخدم لا يكتب فيها، فاختصارات الصفحة تبقى تعمل معه
  if (typeof el.getAttribute === 'function' && el.getAttribute('data-sheet-catcher') !== null) return false
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase()
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'color', 'file', 'image'].includes(type)
  }
  return !!el.isContentEditable
}

/** هدفٌ يستعمل الأسهم بنفسه (حقل · منزلق · قائمة · فيديو) */
function usesArrows(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  if (isTypingTarget(el)) return true
  if (el.tagName === 'VIDEO' || el.tagName === 'AUDIO') return true
  if (el.tagName === 'INPUT') return true // range/radio…
  return !!el.closest?.(ARROW_WIDGETS)
}

function docRtl(): boolean {
  if (typeof document === 'undefined') return true
  const d = (document.documentElement.getAttribute('dir') || document.body?.getAttribute('dir') || 'rtl').toLowerCase()
  return d !== 'ltr'
}

/**
 * نافذةٌ **غير مسجَّلة** (قديمة) ظاهرة الآن؟ — عنصر `fixed` يغطّي ≥٨٠٪ من الشاشة
 * بطبقةٍ ≥45. نفحص عناصر `.fixed` وحدها لا كل `div`، فالكلفة ضئيلة لكل ضغطة.
 */
export function domOverlays(): HTMLElement[] {
  if (typeof document === 'undefined') return []
  const vw = window.innerWidth, vh = window.innerHeight
  const out: { el: HTMLElement; z: number; i: number }[] = []
  const all = Array.from(document.querySelectorAll<HTMLElement>('.fixed,[role="dialog"],dialog[open]'))
  all.forEach((el, i) => {
    const cs = getComputedStyle(el)
    if (cs.position !== 'fixed') return
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0' || cs.pointerEvents === 'none') return
    if (el.closest('[data-overlay-ignore]')) return
    const r = el.getBoundingClientRect()
    if (r.width < vw * 0.8 || r.height < vh * 0.8) return
    const z = Number(cs.zIndex)
    // الهيكل نفسه `fixed` يغطّي الشاشة (لوحة المفاتيح على iOS) لكن بلا طبقة عالية
    if (!Number.isFinite(z) || z < 45) return
    out.push({ el, z, i })
  })
  // الأعلى أخيراً: بالطبقة ثم بترتيب الشجرة
  out.sort((a, b) => a.z - b.z || a.i - b.i)
  return out.map(o => o.el)
}

/**
 * لنافذةٍ سُجِّلت بلا `ref`: عنصرها = أعلى طبقةٍ ظاهرة لم تنسبها نافذةٌ أخرى
 * لنفسها (تأثير التسجيل يعمل بعد إضافة العنصر للشجرة). بهذا تُعرف نافذةٌ قديمة
 * فُتحت فوقها، ويصحّ ترتيب المتداخلة.
 */
export function claimTopOverlay(): HTMLElement | null {
  const claimed = new Set(overlayStack.all().map(x => x.el?.()).filter(Boolean))
  const dom = domOverlays()
  for (let i = dom.length - 1; i >= 0; i--) if (!claimed.has(dom[i])) return dom[i]
  return null
}

/** نافذةٌ مفتوحة الآن (مسجَّلة أو قديمة)؟ */
export function anyOverlayOpen(): boolean {
  return overlayStack.size() > 0 || domOverlays().length > 0
}

/**
 * لاختصارات **مستوى الصفحة** (أسهم الصفحة · حرف يفتح شيئاً…): تسكت أثناء
 * الكتابة وما دامت نافذةٌ مفتوحة — إلا إن كان المستمع نفسه داخل تلك النافذة
 * (`inside`).
 */
export function pageKeysBlocked(e: { target: EventTarget | null }, inside?: HTMLElement | null): boolean {
  if (isTypingTarget(e.target)) return true
  if (overlayStack.size() > 0) {
    const t = overlayStack.top()?.el?.()
    if (inside && t && (t === inside || t.contains(inside))) return false
    return true
  }
  const dom = domOverlays()
  if (!dom.length) return false
  const t = dom[dom.length - 1]
  return !(inside && (t === inside || t.contains(inside)))
}

const CLOSE_SEL = '[data-modal-close="true"],button[aria-label="إغلاق"],button[title="إغلاق"],button[aria-label="close" i],button[aria-label="Close"]'

/**
 * Esc لنافذةٍ قديمة غير مسجَّلة: زرّ إغلاقٍ **صريح** فقط (بوسمه أو بنصّه
 * «إغلاق»/«إلغاء» أو زرّ ✕ وحده في رأس النافذة)، وإلا ضغطةٌ على الخلفية نفسها
 * (أغلب النوافذ تُغلق بها، ومن لا تُغلق بها لا يحدث لها شيء). **أبداً** أوّلُ زرّ.
 */
export function closeLegacyOverlay(top: HTMLElement): boolean {
  const explicit = top.querySelector<HTMLElement>(CLOSE_SEL)
  if (explicit) { explicit.click(); return true }
  const buttons = Array.from(top.querySelectorAll<HTMLButtonElement>('button'))
  const byText = buttons.find(b => /^(✕|×|إغلاق|اغلاق|إلغاء)$/.test((b.textContent || '').trim()))
  if (byText) { byText.click(); return true }
  const tr = top.getBoundingClientRect()
  const xBtn = buttons.find(b => {
    if ((b.textContent || '').trim()) return false
    if (!b.querySelector('svg.lucide-x, svg.lucide-x-circle, svg.lucide-circle-x')) return false
    const r = b.getBoundingClientRect()
    return r.width > 0 && r.top - tr.top < 160
  })
  if (xBtn) { xBtn.click(); return true }
  // خلفيةٌ داخلية (`absolute inset-0`) هي ما يُغلق بالضغط في نوافذ كثيرة
  const backdrop = Array.from(top.children).find(c =>
    c instanceof HTMLElement && c.classList.contains('absolute') && c.classList.contains('inset-0')) as HTMLElement | undefined
  if (backdrop) { backdrop.click(); return true }
  top.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  top.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
  top.click()
  return true
}

/**
 * نافذةٌ قديمة (غير مسجَّلة) فُتحت **فوق** نافذةٍ مسجَّلة؟ — مثلاً تأكيدٌ قديم
 * داخل عارضٍ مسجَّل. حينها Esc لها هي لا للعارض تحتها.
 */
function legacyAbove(top: OverlayEntry): HTMLElement | null {
  const el = top.el?.()
  if (!el) return null
  const dom = domOverlays()
  const i = dom.findIndex(d => d === el || d.contains(el))
  if (i < 0) return null
  const L = dom[dom.length - 1]
  if (dom.length - 1 <= i || L === el || L.contains(el)) return null
  // نافذةٌ مسجَّلة أخرى ليست «قديمة»
  if (overlayStack.all().some(x => x.el?.() === L)) return null
  return L
}

function onKeyDown(e: KeyboardEvent) {
  const top = overlayStack.top()
  if (top && (e.key === 'Escape' || e.key === 'Esc') && !e.defaultPrevented && !e.isComposing) {
    const L = legacyAbove(top)
    if (L) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation()
      closeLegacyOverlay(L)
      return
    }
  }
  if (top) {
    const action = resolveOverlayKey(e, top, { rtl: docRtl(), typing: usesArrows(e.target) })
    if (!action) return
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
    const fn = action === 'close' ? top.onClose : action === 'prev' ? top.onPrev
      : action === 'next' ? top.onNext : action === 'up' ? top.onUp : top.onDown
    try { fn?.() } catch (err) { console.error('[overlay]', err) }
    return
  }
  // لا نافذة مسجَّلة ⇒ نافذةٌ قديمة؟
  if ((e.key !== 'Escape' && e.key !== 'Esc') || e.defaultPrevented || e.isComposing) return
  const dom = domOverlays()
  const legacy = dom[dom.length - 1]
  if (!legacy) return
  e.preventDefault()
  e.stopPropagation()
  e.stopImmediatePropagation()
  closeLegacyOverlay(legacy)
}

let installed = false
/** يُركَّب مرّةً واحدة لكل الصفحة (يُستدعى من `useOverlayKeys` ومن الهيكل) */
export function installOverlayKeys() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('keydown', onKeyDown)
}

/**
 * الجار في قائمةٍ مرتّبة (لعارض صورٍ يتنقّل بالأسهم) — بلا التفاف عند الحافّتين،
 * كـ`useItemNav`: القفز من الأخير إلى الأول يوهم أن القائمة لم تنتهِ.
 */
export function stepIn<T>(list: readonly T[], current: T | null | undefined, dir: 1 | -1): T | null {
  if (current == null) return null
  const i = list.indexOf(current)
  if (i < 0) return null
  const n = i + dir
  return n >= 0 && n < list.length ? list[n] : null
}

/** صورةٌ في رسالة دردشة؟ — نفس قاعدة فقاعة الدردشة (النوع أو الامتداد) */
export function isChatImage(m: { fileUrl?: string | null; fileName?: string | null; fileKind?: string | null; deletedAt?: unknown }): boolean {
  if (!m.fileUrl || m.deletedAt) return false
  if (m.fileKind) return m.fileKind === 'image'
  return /^data:image|(\.(png|jpe?g|gif|webp|avif)(\?|$))/i.test(m.fileName || m.fileUrl)
}
