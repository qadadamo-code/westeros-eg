// 🫧 **فقاعات الصفحات — المنطق الخالص** (بلا React ولا DOM: يختبره `scratchpad/page-bubbles-test.ts`).
//
// بطلب المالك: «بدي ميزة إنو المستخدم يحوّل الصفحة لبابل… يسحبها بإصبعه لأي مكان مثل بابل نجم…
// يقدر يسكّرها أو يصغّرها أو يكبّرها أو يفتحها كصفحة لحالها… مش بس ٤، ممكن ١٠ وأكثر».
//
// هنا كل ما يُحسب: الالتصاق بأقرب حافّة · لمسةٌ أم سحب · التكديس على الحافّة مع «+N» عند
// الامتلاء · أيّ البطاقات تبقى مركّبة (LRU) · قراءة التخزين المحلي بأمان وترحيله.
// المواضع هنا **فيزيائية** (left/top بالبكسل) لأنها تُحسب وقت التشغيل من حواف الشاشة الفعلية —
// لا علاقة لها باتجاه اللغة.

export type BubbleSide = 'left' | 'right'

/** فقاعةٌ واحدة كما تُحفظ */
export interface BubbleItem {
  /** معرّفها في السجلّ (`registry.ts`): صريحٌ (`tasks`) أو عامّ (`p:/finance`) — صفحةٌ واحدة = فقاعةٌ واحدة */
  id: string
  /** الحافّة التي التصقت بها */
  side: BubbleSide
  /** موضعها الرأسي المرغوب: نسبةٌ من ارتفاع الشاشة 0..1 (تنجو من تدوير الجوال وتغيّر المقاس) */
  yf: number
  /** البطاقة مكبّرة (~٩٠٪ من الشاشة) */
  expanded?: boolean
  /** آخر موضعٍ للبطاقة العائمة (نسبٌ 0..1 من الشاشة) — يُستعاد مع الفتح التالي */
  card?: { xf: number; yf: number }
  /** مقاس البطاقة العائمة بعد تغييره بالمقابض (نسبٌ 0..1 من الشاشة) — تُفتح عليه مجدّداً */
  size?: { wf: number; hf: number }
  /** ارتفاع اللوحة السفلية على الجوال (نسبةٌ من ارتفاع الشاشة) — يُغيَّر بسحب مقبضها العلوي */
  sheetHf?: number
  /** «رابط» الصفحة داخل الفقاعة (معاملاتها) — تفتح عليه، و«فتح كصفحة» ينتقل إليه */
  path?: string
  /** آخر فتح (ms) — لترتيب ما يبقى مركّباً */
  at?: number
  /** عنوانها كما التُقط لحظة الإنشاء (اسم بند القائمة الجانبية · عنوان الصفحة) — للفقاعات العامّة
   *  التي لا مفتاح قاموسٍ لها. اسم القائمة يُحفظ بالعربية ويُترجم عند الرسم (`navLabel`) */
  label?: string
  /** اسم أيقونة lucide من بند القائمة الجانبية (`[A-Za-z0-9]{1,40}`) */
  icon?: string
}

export interface BubblesState {
  v: 1
  items: BubbleItem[]
}

export const BUBBLES_VERSION = 1 as const
/** حدٌّ ليّن للأداء — لا سقف ثابت صغير: المالك يريد ١٠ وأكثر */
export const SOFT_CAP = 20
/**
 * 🪟 **عدّة بطاقات مفتوحة معاً** (طلب المالك: «بدي أقدر أفتح أكثر من بابل بنفس الوقت»).
 * حدٌّ ليّن للبطاقات الظاهرة معاً على الكمبيوتر — وما بعده يُصغَّر أقدمها استعمالاً (انظر `openCard`).
 */
export const OPEN_CAP = 6
/** …وعلى الأجهزة الضعيفة (≤٤ أنوية أو ≤٤GB): بطاقات الإطار ثقيلة (صفحةٌ كاملة لكلٍّ منها) */
export const OPEN_CAP_LOW = 3
/** حدّ بطاقات **الإطار** المفتوحة معاً (كلٌّ منها يُقلع نسخةً كاملة من التطبيق في `?embed=1`) */
export const FRAME_CAP = 3
export const FRAME_CAP_LOW = 2
/** بطاقاتٌ مصغّرة تبقى مركّبة بحالتها فوق المفتوحة — الأقدم بعدها تُفكّ لحماية الذاكرة */
export const MOUNTED_EXTRA = 2
/** أقصى المركّبة على جهازٍ عادي: كل المفتوحة + احتياطٌ مصغّر */
export const MAX_MOUNTED = OPEN_CAP + MOUNTED_EXTRA
/** إزاحة «التتالي» بين بطاقةٍ وأخرى تُفتح بعدها (px) */
export const CASCADE_STEP = 32
/** أصغر بطاقة عائمة يسمح بها تغيير المقاس (px) */
export const MIN_CARD_W = 320
export const MIN_CARD_H = 280
/** هامش البطاقة عن حوافّ الشاشة (px) */
export const CARD_MARGIN = 8
/** عتبة السحب (px) — نفس عتبة دائرة نجم: الإصبع يهتزّ دائماً */
export const DRAG_THRESHOLD = 6
/** قطر الفقاعة (px) */
export const BUBBLE_SIZE = 52
/** المسافة بين فقاعتين متتاليتين على الحافّة (px) */
export const BUBBLE_GAP = 10
/** بُعد الفقاعة عن حافّة الشاشة (px) */
export const EDGE_MARGIN = 8
/** تحت هذا العرض تُفتح البطاقة لوحةً سفلية بعرض الشاشة */
export const SHEET_BREAKPOINT = 768
/** عرض البطاقة العائمة (px) — يتّسع للعنوان وأسماء الأزرار الأربعة */
export const CARD_W = 520

export const emptyBubbles = (): BubblesState => ({ v: BUBBLES_VERSION, items: [] })

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const clamp01 = (v: unknown, dflt: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? clamp(n, 0, 1) : dflt
}

// ── السحب ─────────────────────────────────────────────────────────────────────

/** حركةٌ تتجاوز العتبة = سحب؛ دونها = لمسة تفتح البطاقة */
export function isDrag(dx: number, dy: number, threshold = DRAG_THRESHOLD): boolean {
  return Math.hypot(dx, dy) > threshold
}

/** الالتصاق بأقرب حافّة جانبية: مركز الفقاعة يقرّر — ويُرجع موضعها الأفقي النهائي */
export function snapToEdge(x: number, size: number, vw: number, margin = EDGE_MARGIN): { side: BubbleSide; x: number } {
  const center = x + size / 2
  return center < vw / 2
    ? { side: 'left', x: margin }
    : { side: 'right', x: Math.max(margin, vw - size - margin) }
}

/** الموضع الأفقي لفقاعةٍ ملتصقة بحافّتها */
export const edgeX = (side: BubbleSide, size: number, vw: number, margin = EDGE_MARGIN) =>
  side === 'left' ? margin : Math.max(margin, vw - size - margin)

// ── التكديس و«+N» ─────────────────────────────────────────────────────────────

export interface StackBounds {
  /** أعلى ما تصل إليه الفقاعة (تحت الشريط العلوي) */
  top: number
  /** أدنى ما يصل إليه **أسفل** الفقاعة (فوق الشريط السفلي ونجم والمشغّلات) */
  bottom: number
  size?: number
  gap?: number
}

export interface StackLayout {
  /** الفقاعات الظاهرة على هذه الحافّة ومواضعها الرأسية (px) */
  placed: { id: string; y: number }[]
  /** ما فاض عن الارتفاع — يُجمع في فقاعة «+N» */
  overflow: string[]
  /** موضع فقاعة «+N» إن وُجدت */
  moreY: number | null
}

/**
 * يرصّ فقاعات حافّةٍ واحدة: كلٌّ قرب موضعه المرغوب، ولا تتراكب اثنتان (مسافةٌ ثابتة بينها)،
 * وكلها داخل [top, bottom]. وإن زادت عن السعة تبقى الأولى في الترتيب (الأقدم إضافةً) وتُجمع
 * البقيّة في «+N» التي تأخذ آخر خانة.
 */
export function layoutSide(items: { id: string; yf: number }[], vh: number, b: StackBounds): StackLayout {
  const size = b.size ?? BUBBLE_SIZE
  const pitch = size + (b.gap ?? BUBBLE_GAP)
  const top = b.top
  const maxY = Math.max(top, b.bottom - size)
  const capacity = Math.max(1, Math.floor((maxY - top) / pitch) + 1)
  let kept = items
  let overflow: string[] = []
  if (items.length > capacity) {
    kept = items.slice(0, capacity - 1)
    overflow = items.slice(capacity - 1).map(i => i.id)
  }
  // مرتّبةً بالموضع المرغوب (والترتيب الأصلي يفكّ التعادل) — ثم دفعٌ للأمام وللخلف
  const want = kept
    .map((it, i) => ({ id: it.id, y: clamp(clamp01(it.yf, 0.4) * vh, top, maxY), i }))
    .sort((a, b2) => a.y - b2.y || a.i - b2.i)
  const slots = want.length + (overflow.length ? 1 : 0)
  // الكتلة كلها يجب أن تتّسع: لا تبدأ أدنى من (maxY - (slots-1)*pitch)
  const lastStart = maxY - (slots - 1) * pitch
  for (let i = 0; i < want.length; i++) {
    const minY = i === 0 ? top : want[i - 1].y + pitch
    want[i].y = Math.max(want[i].y, minY)
    want[i].y = Math.min(want[i].y, lastStart + i * pitch)
  }
  for (let i = want.length - 2; i >= 0; i--) want[i].y = Math.min(want[i].y, want[i + 1].y - pitch)
  for (let i = 0; i < want.length; i++) want[i].y = Math.max(want[i].y, i === 0 ? top : want[i - 1].y + pitch)
  const moreY = overflow.length ? (want.length ? want[want.length - 1].y + pitch : clamp(0.4 * vh, top, maxY)) : null
  return { placed: want.map(w => ({ id: w.id, y: Math.round(w.y) })), overflow, moreY: moreY == null ? null : Math.round(Math.min(moreY, maxY)) }
}

/** التكديس على الحافّتين معاً */
export function layoutStacks(items: BubbleItem[], vh: number, b: StackBounds): Record<BubbleSide, StackLayout> {
  return {
    left: layoutSide(items.filter(i => i.side === 'left'), vh, b),
    right: layoutSide(items.filter(i => i.side === 'right'), vh, b),
  }
}

// ── LRU البطاقات المركّبة ─────────────────────────────────────────────────────

/**
 * بعد فتح `opened`: هو أولاً ثم ما كان مركّباً بترتيب الاستعمال — وأقدمها يُفكّ إن زادت عن الحدّ.
 * المفتوحة الآن لا تُفكّ أبداً (هي الأولى دائماً).
 */
export function touchMounted(mounted: string[], opened: string, max = MAX_MOUNTED): { mounted: string[]; evicted: string[] } {
  const next = [opened, ...mounted.filter(id => id !== opened)]
  const lim = Math.max(1, max)
  return { mounted: next.slice(0, lim), evicted: next.slice(lim) }
}

/** فقاعةٌ أُغلقت (أو صارت صفحتها الحالية) ⇒ تخرج من المركّبة */
export const dropMounted = (mounted: string[], id: string) => mounted.filter(m => m !== id)

// ── عدّة بطاقات مفتوحة ───────────────────────────────────────────────────────
//
// `openIds` مرتّبةٌ بترتيب الطبقات: **الأحدث آخراً = الأعلى**. لا تُحفظ أبداً (الاستعادة لا تفتح شيئاً).

export interface DeviceHints { cores?: number | null; memoryGb?: number | null }
/** جهازٌ ضعيف: ≤٤ أنوية (`navigator.hardwareConcurrency`) أو ≤٤GB (`navigator.deviceMemory`) — غير المعروف = عادي */
export const isWeakDevice = (dev: DeviceHints = {}) =>
  (Number(dev.cores) > 0 && Number(dev.cores) <= 4) || (Number(dev.memoryGb) > 0 && Number(dev.memoryGb) <= 4)

/** الحدّ الليّن للبطاقات المفتوحة معاً حسب الجهاز */
export const openCapFor = (dev: DeviceHints = {}): number => (isWeakDevice(dev) ? OPEN_CAP_LOW : OPEN_CAP)
/** حدّ بطاقات **الإطار** المفتوحة معاً (كلٌّ منها نسخةٌ كاملة من التطبيق) — بطاقات المكوّن لا تُحسب */
export const frameCapFor = (dev: DeviceHints = {}): number => (isWeakDevice(dev) ? FRAME_CAP_LOW : FRAME_CAP)

export interface OpenOptions {
  cap?: number
  sheet?: boolean
  /** حدّ بطاقات الإطار، و`isFrame` يميّزها */
  frameCap?: number
  isFrame?: (id: string) => boolean
}

export interface OpenResult {
  openIds: string[]
  /** ما صُغِّر لإفساح المكان (يبقى مركّباً إن كان مكوّناً؛ الإطار يُفكّ ويُستعاد من آخر رابط) */
  minimized: string[]
  /** صُغِّر شيءٌ بسبب حدٍّ (لا بسبب الجوال) ⇒ توستٌ لطيف */
  capped: boolean
  /** أيّ حدٍّ: كل البطاقات (`cap`) أم بطاقات الإطار (`frames`) */
  reason?: 'cap' | 'frames'
}

/**
 * يفتح (أو يرفع) بطاقة: تصير الأعلى. على الكمبيوتر تبقى الأخرى مفتوحة، وإن زادت عن الحدّ يُصغَّر
 * **أقدمها استعمالاً** (أوّل القائمة) — اخترنا هذا على رفض الفتح: اللمسة تفعل دائماً ما طُلب، ولا يضيع
 * شيء (المصغّرة تبقى مركّبة بحالتها ضمن احتياط `MOUNTED_EXTRA`)، والتوست يشرح ما حدث.
 * على الجوال (`sheet`): لوحةٌ سفلية واحدة ظاهرة — الشاشة لا تتّسع لأكثر — والسابقة تُصغَّر وتبقى مركّبة.
 */
export function openCard(openIds: string[], id: string, opts: OpenOptions = {}): OpenResult {
  const rest = openIds.filter(o => o !== id)
  if (opts.sheet) return { openIds: [id], minimized: rest, capped: false }
  const cap = Math.max(1, opts.cap ?? OPEN_CAP)
  let next = [...rest, id]
  const minimized: string[] = []
  let reason: OpenResult['reason']
  while (next.length > cap) { minimized.push(next.shift()!); reason = 'cap' }
  // 🧊 بطاقات الإطار ثقيلة (تطبيقٌ كامل في كلٍّ منها): فوق حدّها يُصغَّر أقدم إطارٍ مفتوح
  if (opts.isFrame && opts.frameCap != null) {
    const fcap = Math.max(1, opts.frameCap)
    while (next.filter(opts.isFrame).length > fcap) {
      const old = next.find(o => o !== id && opts.isFrame!(o))
      if (!old) break
      next = next.filter(o => o !== old)
      minimized.push(old)
      reason = reason ?? 'frames'
    }
  }
  return { openIds: next, minimized, capped: minimized.length > 0, ...(reason ? { reason } : {}) }
}

/** نقرةٌ على بطاقةٍ مفتوحة ⇒ تتقدّم للأعلى (وإن كانت الأعلى أصلاً: نفس المصفوفة بلا إعادة رسم) */
export function raiseCard(openIds: string[], id: string): string[] {
  if (!openIds.includes(id) || openIds[openIds.length - 1] === id) return openIds
  return [...openIds.filter(o => o !== id), id]
}

/** تصغير بطاقةٍ واحدة — الباقية مفتوحة بترتيبها */
export const minimizeCard = (openIds: string[], id: string) => openIds.filter(o => o !== id)

/** البطاقة الأعلى (التي يصغّرها Esc وحدها) */
export const topCard = (openIds: string[]): string | null => openIds[openIds.length - 1] ?? null

/**
 * لمسة الفقاعة: مغلقة ⇒ تُفتح · مفتوحةٌ في الأعلى ⇒ تُصغَّر · مفتوحةٌ خلف غيرها ⇒ تتقدّم (لا نخفي
 * بطاقةً قد لا يراها المستخدم أصلاً) — والبقية لا تُمسّ.
 */
export function toggleCard(openIds: string[], id: string, opts: OpenOptions = {}): OpenResult & { action: 'open' | 'raise' | 'minimize' } {
  if (topCard(openIds) === id) return { openIds: minimizeCard(openIds, id), minimized: [id], capped: false, action: 'minimize' }
  if (openIds.includes(id) && !opts.sheet) return { openIds: raiseCard(openIds, id), minimized: [], capped: false, action: 'raise' }
  return { ...openCard(openIds, id, opts), action: 'open' }
}

/**
 * المركّبة بعد أي تغيير: **كل مفتوحةٍ مركّبة دائماً**، ومعها حتى `extra` من المصغّرة الأحدث استعمالاً،
 * والباقي يُفكّ. `mounted` بترتيب الاستعمال (الأحدث أوّلاً)؛ والناتج بنفس الترتيب.
 * وبطاقات **الإطار** المصغّرة (`isFrame`) تُفكّ فوراً: إطارٌ مخفيّ يبقى يستطلع ويحسب في الخلفية
 * (`document.hidden` لا يصير true داخل إطارٍ مخفيّ) — وهو سبب «النظام يعلّق» مع عدّة فقاعات.
 */
export function pruneMounted(mounted: string[], openIds: string[], extra = MOUNTED_EXTRA, isFrame?: (id: string) => boolean): { mounted: string[]; evicted: string[] } {
  const open = new Set(openIds)
  const all = [...openIds.filter(id => !mounted.includes(id)).reverse(), ...mounted]
  const keep: string[] = [], evicted: string[] = []
  let spare = Math.max(0, extra)
  for (const id of all) {
    if (keep.includes(id) || evicted.includes(id)) continue
    if (open.has(id)) keep.push(id)
    else if (isFrame?.(id)) evicted.push(id)   // إطارٌ مصغّر لا يبقى حيّاً مخفيّاً — يُستعاد من آخر رابطه
    else if (spare > 0) { keep.push(id); spare-- }
    else evicted.push(id)
  }
  return { mounted: keep, evicted }
}

// ── موضع البطاقة الجديدة: التتالي ────────────────────────────────────────────

export interface CardBox { left: number; top: number; width: number; height: number }

/**
 * بطاقةٌ تُفتح وتحتها بطاقاتٌ مفتوحة: تنزاح `CASCADE_STEP` أسفلَ من **آخر بطاقةٍ فُتحت** وأفقياً **بعيداً عن حافّة
 * الفقاعات** (`dirX`: +1 يميناً حين الفقاعات يساراً، −1 يساراً حين الفقاعات يميناً — فلا تغطّيها)، داخل
 * الشاشة دائماً، ولا تقع بالضبط فوق بطاقةٍ أخرى ما دام في الشاشة متّسع (تتقدّم خطوةً أخرى؛ وإن بلغت
 * الحافّة تعود للزاوية العليا بإزاحةٍ جديدة). بلا آخر ⇒ `fallback` (المحفوظ أو قرب الفقاعة) مع نفس
 * تفادي التطابق. المواضع فيزيائية بالبكسل (left/top) — تُحسب من حواف الشاشة لا من اتجاه اللغة.
 */
export function cascadePos(opts: {
  last: CardBox | null; others: CardBox[]; width: number; height: number; vw: number; vh: number
  fallback: { left: number; top: number }; topLimit?: number; step?: number; dirX?: 1 | -1
}): { left: number; top: number } {
  const { width, height, vw, vh } = opts
  const topLimit = opts.topLimit ?? CARD_MARGIN
  const step = opts.step ?? CASCADE_STEP
  const sx = (opts.dirX ?? 1) * step
  const fit = (l: number, t: number) => clampCard(l, t, width, height, vw, vh, topLimit)
  const taken = (p: { left: number; top: number }) => opts.others.some(o => Math.abs(o.left - p.left) < 4 && Math.abs(o.top - p.top) < 4)
  let p = opts.last ? fit(opts.last.left + sx, opts.last.top + step) : fit(opts.fallback.left, opts.fallback.top)
  const maxL = Math.max(CARD_MARGIN, vw - width - CARD_MARGIN), maxT = Math.max(topLimit, vh - height - CARD_MARGIN)
  let wrap = 0
  for (let i = 0; i < 60 && taken(p); i++) {
    const nl = p.left + sx, nt = p.top + step
    if (nl > maxL || nl < CARD_MARGIN || nt > maxT) {
      wrap++
      if (wrap * step > Math.max(maxL - CARD_MARGIN, maxT - topLimit)) break   // لا متّسع: نقبل التراكب
      p = fit(sx > 0 ? CARD_MARGIN + wrap * step : maxL - wrap * step, topLimit + wrap * step)
    } else p = fit(nl, nt)
  }
  return p
}

/** موضع البطاقة بالبكسل ⇄ النِّسَب المحفوظة (`card.xf` = مركزها الأفقي، `card.yf` = رأسها) */
export const posToFractions = (left: number, top: number, width: number, vw: number, vh: number) =>
  ({ xf: (left + width / 2) / Math.max(1, vw), yf: top / Math.max(1, vh) })

// ── تغيير مقاس البطاقة ───────────────────────────────────────────────────────

/** حدود المقاس: الأدنى ~٣٢٠×٢٨٠ (أو الشاشة إن كانت أصغر) · الأقصى الشاشة ناقص الهوامش */
export function clampSize(w: number, h: number, vw: number, vh: number, topLimit = CARD_MARGIN): { width: number; height: number } {
  const maxW = Math.max(1, vw - 2 * CARD_MARGIN), maxH = Math.max(1, vh - topLimit - CARD_MARGIN)
  return {
    width: Math.round(clamp(w, Math.min(MIN_CARD_W, maxW), maxW)),
    height: Math.round(clamp(h, Math.min(MIN_CARD_H, maxH), maxH)),
  }
}

/** مقبضٌ منطقي (يُرسم بـ start/end) */
export type ResizeHandle = 'start' | 'end' | 'top' | 'bottom' | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'
export const RESIZE_HANDLES: ResizeHandle[] = ['start', 'end', 'top', 'bottom', 'top-start', 'top-end', 'bottom-start', 'bottom-end']
/** اتجاه المقبض فيزيائياً: x = -1 الحافّة اليسرى · +1 اليمنى · 0 لا أفقي؛ y = -1 العليا · +1 السفلى */
export interface HandleDir { x: -1 | 0 | 1; y: -1 | 0 | 1 }

/** start/end منطقيّان: في العربية (rtl) «البداية» يمين الشاشة، وفي الإنجليزية يسارها */
export function handleDir(h: ResizeHandle, dir: 'rtl' | 'ltr'): HandleDir {
  const startX: -1 | 1 = dir === 'rtl' ? 1 : -1
  const x: -1 | 0 | 1 = /start/.test(h) ? startX : /end/.test(h) ? (-startX as -1 | 1) : 0
  const y: -1 | 0 | 1 = /^top/.test(h) ? -1 : /^bottom/.test(h) ? 1 : 0
  return { x, y }
}

/**
 * سحب مقبضٍ بمقدار (dx, dy) من مستطيل البداية: الحافّة المسحوبة وحدها تتحرّك، والمقابلة ثابتة.
 * المقاس محصور (`clampSize`) والبطاقة لا تخرج من الشاشة (ولا يصعد رأسها فوق `topLimit`).
 */
export function resizeRect(start: CardBox, d: HandleDir, dx: number, dy: number, vw: number, vh: number, topLimit = CARD_MARGIN): CardBox {
  const right0 = start.left + start.width, bottom0 = start.top + start.height
  let left = start.left, top = start.top, width = start.width, height = start.height
  if (d.x === 1) width = Math.min(start.width + dx, vw - CARD_MARGIN - start.left)
  if (d.x === -1) width = Math.min(start.width - dx, right0 - CARD_MARGIN)
  if (d.y === 1) height = Math.min(start.height + dy, vh - CARD_MARGIN - start.top)
  if (d.y === -1) height = Math.min(start.height - dy, bottom0 - topLimit)
  const sz = clampSize(width, height, vw, vh, topLimit)
  width = sz.width; height = sz.height
  if (d.x === -1) left = right0 - width
  if (d.y === -1) top = bottom0 - height
  const pos = clampCard(left, top, width, height, vw, vh, topLimit)
  return { left: pos.left, top: pos.top, width, height }
}

/** لوحة المفاتيح على مقبضٍ مركّز: الأسهم تحرّك حافّته (١٦px، ومع Shift ٤٨px) — وغيرها لا شيء */
export function keyResize(start: CardBox, d: HandleDir, key: string, vw: number, vh: number, big = false, topLimit = CARD_MARGIN): CardBox | null {
  const s = big ? 48 : 16
  const dx = key === 'ArrowLeft' ? -s : key === 'ArrowRight' ? s : 0
  const dy = key === 'ArrowUp' ? -s : key === 'ArrowDown' ? s : 0
  if ((!dx || !d.x) && (!dy || !d.y)) return null
  return resizeRect(start, d, d.x ? dx : 0, d.y ? dy : 0, vw, vh, topLimit)
}

/** المقاس المحفوظ كنِسَب (تنجو من تغيّر الشاشة) — أربع خانات عشرية تكفي وتُبقي التخزين صغيراً */
export const sizeToFractions = (w: number, h: number, vw: number, vh: number) =>
  ({ wf: Math.round((w / Math.max(1, vw)) * 10000) / 10000, hf: Math.round((h / Math.max(1, vh)) * 10000) / 10000 })

/** ارتفاع اللوحة السفلية: المحفوظ أو ٩٢٪، بين ~٢٨٠px (أو ٤٠٪ من الشاشة) و`vh - 24` */
export function sheetHeight(vh: number, hf?: number): number {
  const max = Math.max(1, vh - 24)
  const min = Math.min(max, Math.max(MIN_CARD_H, Math.round(vh * 0.4)))
  const want = typeof hf === 'number' && Number.isFinite(hf) && hf > 0 ? hf * vh : vh * 0.92
  return Math.round(clamp(want, min, max))
}

// ── التعديلات ─────────────────────────────────────────────────────────────────

export type AddResult = { ok: true; state: BubblesState } | { ok: false; reason: 'exists' | 'cap' | 'unknown'; state: BubblesState }

/** فقاعةٌ جديدة على الحافّة المطلوبة، تحت آخر فقاعةٍ عليها */
export function addBubble(s: BubblesState, id: string, opts: { known: (id: string) => boolean; side?: BubbleSide; path?: string; label?: string; icon?: string; now?: number; cap?: number }): AddResult {
  if (!opts.known(id)) return { ok: false, reason: 'unknown', state: s }
  if (s.items.some(i => i.id === id)) return { ok: false, reason: 'exists', state: s }
  if (s.items.length >= (opts.cap ?? SOFT_CAP)) return { ok: false, reason: 'cap', state: s }
  const side = opts.side ?? (s.items[s.items.length - 1]?.side || 'right')
  const same = s.items.filter(i => i.side === side)
  const yf = same.length ? clamp(Math.max(...same.map(i => i.yf)) + 0.09, 0, 1) : 0.3
  const label = safeLabel(opts.label), icon = safeIcon(opts.icon)
  const item: BubbleItem = { id, side, yf, ...(opts.path ? { path: opts.path } : {}), ...(label ? { label } : {}), ...(icon ? { icon } : {}), at: opts.now ?? Date.now() }
  return { ok: true, state: { ...s, items: [...s.items, item] } }
}

export const removeBubble = (s: BubblesState, id: string): BubblesState => ({ ...s, items: s.items.filter(i => i.id !== id) })

export const patchBubble = (s: BubblesState, id: string, patch: Partial<Omit<BubbleItem, 'id'>>): BubblesState =>
  ({ ...s, items: s.items.map(i => (i.id === id ? { ...i, ...patch } : i)) })

/** فقاعةٌ اختيرت من قائمة «+N» ⇒ تتقدّم أول الترتيب فتعود ظاهرةً على حافّتها (والأحدث يفيض بدلها) */
export function promoteBubble(s: BubblesState, id: string, side?: BubbleSide): BubblesState {
  const it = s.items.find(i => i.id === id)
  if (!it) return s
  return { ...s, items: [{ ...it, ...(side ? { side } : {}) }, ...s.items.filter(i => i.id !== id)] }
}

// ── التخزين ───────────────────────────────────────────────────────────────────

export const bubblesKey = (uid: string) => `planet.pageBubbles.${uid}`

/** عنوانٌ محفوظ: نصٌّ مقصوص الأطراف، بلا محارف تحكّم، يُقصّ عند ٨٠ حرفاً */
export const safeLabel = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  return s ? s.slice(0, 80).trim() : undefined
}
/** اسم أيقونة lucide: حروفٌ لاتينية وأرقام فقط، ١–٤٠ */
export const safeIcon = (v: unknown): string | undefined =>
  typeof v === 'string' && /^[A-Za-z0-9]{1,40}$/.test(v.trim()) ? v.trim() : undefined

/** عنوان المستند لحظة الإنشاء بلا لاحقة « — Planet CRM»؛ العنوان العامّ للتطبيق = لا شيء */
export function titleFromDocument(title: string | null | undefined): string | undefined {
  const s = String(title || '').replace(/\s*[—–|-]\s*Planet CRM\s*$/i, '').trim()
  if (!s || /^Planet CRM\b/i.test(s)) return undefined
  return safeLabel(s)
}

/** نسبةٌ موجبة ≤ ١ (المقاس) — ما عداها يُسقط فتعود البطاقة لمقاسها الافتراضي */
const safeFrac = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return undefined
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.min(1, n) : undefined
}
const safeSize = (v: unknown): { wf: number; hf: number } | undefined => {
  if (!v || typeof v !== 'object') return undefined
  const wf = safeFrac((v as any).wf), hf = safeFrac((v as any).hf)
  return wf && hf ? { wf, hf } : undefined
}

const safePath = (p: unknown): string | undefined => {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//') || p.includes('\\') || p.length > 600) return undefined
  return p
}

/**
 * قراءةٌ متسامحة: JSON تالف · نوعٌ غريب · نسخةٌ قديمة (مصفوفة معرّفات) · صفوفٌ ناقصة — كلّها
 * تُصلح أو تُسقط بلا رمي. وتُسقط المعرّفات المجهولة أو الممنوعة (`allowed`) والمكرّرة، وتُقصّ
 * عند الحدّ الليّن.
 */
export function parseBubbles(raw: string | null | undefined, allowed: (id: string) => boolean): BubblesState {
  let data: unknown
  try { data = raw ? JSON.parse(raw) : null } catch { return emptyBubbles() }
  // ترحيل: الشكل الأوّل كان مصفوفة معرّفات فقط
  const rows: unknown[] = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray((data as any).items)) ? (data as any).items : []
  const seen = new Set<string>()
  const items: BubbleItem[] = []
  rows.forEach((r, idx) => {
    const row = typeof r === 'string' ? { id: r } : (r && typeof r === 'object' ? r as Record<string, unknown> : null)
    const id = row && typeof row.id === 'string' ? row.id : ''
    if (!id || seen.has(id) || !allowed(id)) return
    seen.add(id)
    const card = row!.card && typeof row!.card === 'object' ? row!.card as Record<string, unknown> : null
    items.push({
      id,
      side: row!.side === 'left' ? 'left' : 'right',
      yf: clamp01(row!.yf, clamp(0.3 + idx * 0.09, 0, 1)),
      ...(row!.expanded === true ? { expanded: true } : {}),
      ...(card ? { card: { xf: clamp01(card.xf, 0.5), yf: clamp01(card.yf, 0.2) } } : {}),
      ...(safeSize(row!.size) ? { size: safeSize(row!.size) } : {}),
      ...(safeFrac(row!.sheetHf) ? { sheetHf: safeFrac(row!.sheetHf) } : {}),
      ...(safePath(row!.path) ? { path: safePath(row!.path) } : {}),
      ...(Number.isFinite(Number(row!.at)) && Number(row!.at) > 0 ? { at: Number(row!.at) } : {}),
      ...(safeLabel(row!.label) ? { label: safeLabel(row!.label) } : {}),
      ...(safeIcon(row!.icon) ? { icon: safeIcon(row!.icon) } : {}),
    })
  })
  return { v: BUBBLES_VERSION, items: items.slice(0, SOFT_CAP) }
}

export const serializeBubbles = (s: BubblesState) => JSON.stringify({ v: BUBBLES_VERSION, items: s.items })

// ── البطاقة ───────────────────────────────────────────────────────────────────

export interface CardRect { left: number; top: number; width: number; height: number }

/** مقاس البطاقة: عائمة (≤٥٢٠×٦٦٠ محصورة) · مكبّرة (~٩٠٪) · لوحة سفلية على الجوال (عرضٌ كامل × ٩٢dvh) */
export function cardRect(opts: { vw: number; vh: number; expanded?: boolean; pos?: { xf: number; yf: number }; top?: number; size?: { wf: number; hf: number }; sheetHf?: number }): CardRect & { sheet: boolean } {
  const { vw, vh } = opts
  const topLimit = opts.top ?? 8
  if (vw < SHEET_BREAKPOINT) {
    const height = opts.sheetHf ? sheetHeight(vh, opts.sheetHf) : Math.round(vh * 0.92)
    return { left: 0, top: vh - height, width: vw, height, sheet: true }
  }
  if (opts.expanded) {
    const width = Math.round(vw * 0.9), height = Math.round(vh * 0.9)
    return { left: Math.round((vw - width) / 2), top: Math.round((vh - height) / 2), width, height, sheet: false }
  }
  const { width, height } = cardSize(vw, vh, opts.size, topLimit)
  const pos = opts.pos ?? { xf: 0.5, yf: 0.15 }
  return { ...clampCard(pos.xf * vw - width / 2, pos.yf * vh, width, height, vw, vh, topLimit), width, height, sheet: false }
}

/** مقاس البطاقة العائمة: المحفوظ (نِسَبٌ محصورة) أو الافتراضي ≤٥٢٠×٦٦٠ */
export function cardSize(vw: number, vh: number, size?: { wf: number; hf: number }, topLimit = 8): { width: number; height: number } {
  if (size) return clampSize(size.wf * vw, size.hf * vh, vw, vh, topLimit)
  return { width: Math.min(CARD_W, vw - 32), height: Math.min(660, vh - topLimit - 16) }
}

/** الموضع الافتراضي لأوّل بطاقة: بجانب حافّة فقاعتها، تحت الهيدر (نِسَبٌ كـ`BubbleItem.card`) */
export function defaultCardPos(side: BubbleSide, vw: number, vh: number, width: number, topClear: number): { xf: number; yf: number } {
  const xf = side === 'right' ? (vw - width / 2 - BUBBLE_SIZE - 28) / vw : (width / 2 + BUBBLE_SIZE + 28) / vw
  return { xf, yf: topClear / Math.max(1, vh) }
}

/** البطاقة تبقى داخل الشاشة — رأسها (مقبض السحب) لا يخرج أبداً */
export function clampCard(left: number, top: number, width: number, height: number, vw: number, vh: number, topLimit = 8): { left: number; top: number } {
  return {
    left: Math.round(clamp(left, 8, Math.max(8, vw - width - 8))),
    top: Math.round(clamp(top, topLimit, Math.max(topLimit, vh - height - 8))),
  }
}
