'use client'
// 🫧 حالة الفقاعات — مخزنٌ صغير خارج Zustand (مثل `lib/splitScreen`) كي لا يُكتب في مخزن الجلسة
// المشترك، ويُحفظ **لكل مستخدم ولكل جهاز** في `localStorage` (كل قراءةٍ وكتابة داخل try/catch).
// المحفوظ: القائمة · مواضع الفقاعات والبطاقات ومقاساتها · المكبَّرة. وغير المحفوظ عمداً: أيّ البطاقات
// مفتوحة (`openIds` في الذاكرة فقط) — الاستعادة تُرجع الفقاعات وحدها، والبطاقة لا تُفتح إلا بلمسة.
//
// 🪟 عدّة بطاقات مفتوحة معاً: `openIds` بترتيب الطبقات (الأحدث آخراً = الأعلى). المنطق كلّه خالصٌ في
// `model.ts` (`openCard` · `toggleCard` · `raiseCard` · `pruneMounted`) وهنا تطبيقه فقط.
import { useSyncExternalStore } from 'react'
import {
  addBubble, dropMounted, emptyBubbles, minimizeCard, openCard, parseBubbles, patchBubble, promoteBubble, pruneMounted, raiseCard,
  removeBubble, serializeBubbles, toggleCard, topCard, touchMounted,
  bubblesKey, type AddResult, type BubbleItem, type BubblesState, type BubbleSide, type OpenOptions, type OpenResult,
} from './model'
import { bubbleDef, isKnownBubble } from './registry'
import { frameIsBusy, onFrameBusyChange } from './frameBusy'

interface Snapshot extends BubblesState {
  /** البطاقات الظاهرة الآن بترتيب الطبقات — الأحدث آخراً (الأعلى). في الذاكرة فقط */
  openIds: string[]
  /** البطاقات المركّبة (ظاهرةً أو مخفيّة) بترتيب آخر استعمال — كل المفتوحة + `MOUNTED_EXTRA` مصغّرة */
  mounted: string[]
  /** يزيد مع كل تغيّرٍ في الصلاحية — كي يُعاد الرسم */
  allowedRev: number
}

let snap: Snapshot = { ...emptyBubbles(), openIds: [], mounted: [], allowedRev: 0 }
let userKey = ''
let allowed: (id: string) => boolean = isKnownBubble
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

function persist() {
  if (!userKey) return
  try { localStorage.setItem(bubblesKey(userKey), serializeBubbles(snap)) } catch { /* بلا تخزين: تعمل ولا تُتذكَّر */ }
}
function set(next: Partial<Snapshot>, save = true) {
  snap = { ...snap, ...next }
  if (save) persist()
  emit()
}

export const subscribeBubbles = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const getBubbles = () => snap
const serverSnap = () => snap

export function useBubbles(): Snapshot {
  return useSyncExternalStore(subscribeBubbles, getBubbles, serverSnap)
}

/** يُحمَّل لكل مستخدم — الجهاز الواحد قد يدخله أكثر من موظف */
export function loadBubblesFor(uid: string) {
  if (!uid || uid === userKey) return
  let raw: string | null = null
  try { raw = localStorage.getItem(bubblesKey(uid)) } catch { /* محجوب */ }
  userKey = uid
  set({ ...parseBubbles(raw, isKnownBubble), openIds: [], mounted: [] }, false)
}

/**
 * 🔐 الصلاحية الحالية (نفس فحص المسار في التخطيط). ما لم يعد مسموحاً **لا يُعرض ولا يُفتح** —
 * ويبقى في التخزين: الصلاحيات تصل بعد أول رسم أحياناً، ومحوُها حينها يُضيّع فقاعاتٍ مسموحة.
 */
export function setBubblesAllowed(canUse: (id: string) => boolean) {
  allowed = (id: string) => isKnownBubble(id) && canUse(id)
  const vis = new Set(snap.items.filter(i => allowed(i.id)).map(i => i.id))
  set({ openIds: snap.openIds.filter(o => vis.has(o)), mounted: snap.mounted.filter(m => vis.has(m)), allowedRev: snap.allowedRev + 1 }, false)
}

/** الفقاعات الظاهرة — المسموحة وحدها */
export const visibleBubbles = (s: Snapshot): BubbleItem[] => s.items.filter(i => allowed(i.id))
export const bubbleIsAllowed = (id: string) => allowed(id)

export function createBubble(id: string, opts: { side?: BubbleSide; path?: string; label?: string; icon?: string } = {}): AddResult {
  const r = addBubble(snap, id, { known: allowed, ...opts })
  if (r.ok) set({ items: r.state.items })
  return r
}

export function closeBubble(id: string) {
  set({ items: removeBubble(snap, id).items, openIds: minimizeCard(snap.openIds, id), mounted: dropMounted(snap.mounted, id) })
}

export function updateBubble(id: string, patch: Partial<Omit<BubbleItem, 'id'>>) {
  set({ items: patchBubble(snap, id, patch).items })
}

/** سياق الفتح من الطبقة: الحدّ الليّن لهذا الجهاز · الجوال (لوحة واحدة) · موضع التتالي المحسوب */
export interface OpenOpts extends Omit<OpenOptions, 'isFrame'> { card?: { xf: number; yf: number } }

/** بطاقة إطار (`?embed=1`) — ثقيلة: تُحسب في حدّ الإطارات، وتُفكّ فور تصغيرها */
export const isFrameBubble = (id: string) => bubbleDef(id)?.mode === 'frame'
// 🫧⬆️ إطارٌ مصغّر **مشغول** (رفعٌ جارٍ داخله) لا يُطرد — يبقى مركّباً مخفيّاً حتى ينتهي، ثم يُفكّ (`frameBusy`)
const evictableFrame = (id: string) => isFrameBubble(id) && !frameIsBusy(id)
const prune = (mounted: string[], openIds: string[]) => pruneMounted(mounted, openIds, undefined, evictableFrame).mounted
// انتهى عمل إطارٍ مصغّر ⇒ يُفكّ الآن كما كان سيُفكّ عند تصغيره
onFrameBusyChange(() => {
  const next = prune(snap.mounted, snap.openIds)
  if (next.length !== snap.mounted.length || next.some((id, i) => id !== snap.mounted[i])) set({ mounted: next }, false)
})

function applyOpen(id: string, r: OpenResult, card?: { xf: number; yf: number }) {
  // المفتوحة الآن أوّل المركّبة، ثم: كل مفتوحةٍ تبقى + احتياطٌ مصغّر، والأقدم يُفكّ
  const mounted = prune(touchMounted(snap.mounted, id, Number.MAX_SAFE_INTEGER).mounted, r.openIds)
  set({ openIds: r.openIds, mounted, items: patchBubble(snap, id, { at: Date.now(), ...(card ? { card } : {}) }).items })
}

/** يفتح بطاقة فقاعة فوق المفتوحة (أو يرفعها) — والأخرى تبقى مفتوحة، إلا على الجوال أو بعد الحدّ الليّن */
export function openBubble(id: string, opts: OpenOpts = {}): OpenResult | null {
  if (!snap.items.some(i => i.id === id) || !allowed(id)) return null
  const r = openCard(snap.openIds, id, { ...opts, isFrame: isFrameBubble })
  applyOpen(id, r, opts.card)
  return r
}

/** لمسة الفقاعة: تفتح · ترفع (إن كانت خلف غيرها) · تصغّر (إن كانت الأعلى) — بلا مسّ البقيّة */
export function toggleBubble(id: string, opts: OpenOpts = {}) {
  if (!snap.items.some(i => i.id === id) || !allowed(id)) return null
  const r = toggleCard(snap.openIds, id, { ...opts, isFrame: isFrameBubble })
  if (r.action === 'open') applyOpen(id, r, opts.card)
  else set({ openIds: r.openIds, mounted: prune(snap.mounted, r.openIds) }, false)
  return r
}

/** نقرةٌ على بطاقة ⇒ تتقدّم للأعلى (بلا إعادة رسمٍ إن كانت الأعلى) */
export function raiseBubble(id: string) {
  const next = raiseCard(snap.openIds, id)
  if (next !== snap.openIds) set({ openIds: next }, false)
}

/** اختيارٌ من قائمة «+N»: تتقدّم الفقاعة فتعود ظاهرة، ثم تُفتح */
export function promoteAndOpen(id: string, side?: BubbleSide, opts: OpenOpts = {}) {
  set({ items: promoteBubble(snap, id, side).items })
  return openBubble(id, opts)
}

/** «تصغير» بطاقةٍ واحدة — تختفي وحالتها تبقى مركّبة، والبقيّة مفتوحة كما هي */
export function minimizeBubble(id: string) {
  if (!snap.openIds.includes(id)) return
  const openIds = minimizeCard(snap.openIds, id)
  set({ openIds, mounted: prune(snap.mounted, openIds) }, false)
}

/** ⎋ Esc: يصغّر البطاقة **الأعلى وحدها** ويُرجع معرّفها (أو null إن لم تكن مفتوحة) */
export function minimizeTopBubble(): string | null {
  const top = topCard(snap.openIds)
  if (top) minimizeBubble(top)
  return top
}

/** صفحة الفقاعة صارت الصفحة الحالية ⇒ تُفكّ بطاقتها (لا نسختين حيّتين من نفس الصفحة) */
export function unmountBubble(id: string) {
  if (!snap.mounted.includes(id) && !snap.openIds.includes(id)) return
  set({ mounted: dropMounted(snap.mounted, id), openIds: minimizeCard(snap.openIds, id) }, false)
}

/** للاختبار: تصفيرٌ كامل */
export function __resetBubbles() { snap = { ...emptyBubbles(), openIds: [], mounted: [], allowedRev: 0 }; userKey = ''; allowed = isKnownBubble; emit() }
