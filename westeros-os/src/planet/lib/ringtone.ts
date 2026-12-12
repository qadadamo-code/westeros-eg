'use client'
// 🔔 نغمة رنين المكالمة الواردة.
//
// لماذا مُركَّبة لا ملفاً صوتياً؟ لثلاثة أسباب عملية:
//   • **الترخيص**: نغمة ماسنجر أو إنستغرام مملوكة لأصحابها، ونسخُها في منتجنا
//     تعدٍّ. والمركَّبة نغمتُنا نحن.
//   • **الوزن**: لا ملف يُنزَّل، ولا انتظار شبكة بين وصول الدعوة وسماع الرنين
//     — والرنين المتأخّر ثانيتين يعني مكالمة فائتة.
//   • **الثبات**: تعمل بلا اتصال ولا تعتمد على تخزين قد يُفرَّغ.
//
// النمط: لكل نوعٍ نغمته (`lib/ringPatterns`) — صوتية/فيديو/نداء/عاجل/طلب —
// فيُعرف النوع بالأذن قبل الشاشة.
//
// ⚠️ المتصفحات تمنع الصوت قبل أي تفاعل من المستخدم. لا نستطيع تجاوز ذلك ولا
// ينبغي: فنُحاول، وإن رُفض نصمت بلا ضجيج في الطرفية — البوب-آب المرئي يبقى
// وسيلةَ التنبيه الأكيدة، والرنين تحسينٌ فوقه.

import { BROADCAST_CHIME, RING_PATTERNS, type RingNote, type RingProfile } from './ringPatterns'
import { isDndOn } from './ringDnd'
import { RING_SOUND_MAX_SEC } from './ringSounds'
import { broadcastChimeAllowed, loadNotifPrefs } from './userPrefs'
export type { RingProfile } from './ringPatterns'

let ctx: AudioContext | null = null
let timer: ReturnType<typeof setInterval> | null = null
let master: GainNode | null = null

function ensureCtx(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext
    if (!AC) return null
    if (!ctx || ctx.state === 'closed') ctx = new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch { return null }
}

/** نبرة واحدة — بمنحنى دخول وخروج ناعم فلا تُسمع طقطقة */
function tone(at: number, note: RingNote): void {
  if (!ctx || !master) return
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = note.wave
  osc.frequency.value = note.freq
  const { dur, peak } = note
  g.gain.setValueAtTime(0, at)
  if (note.env === 'pluck') {
    // ماريمبا/جرس: هجومٌ في ١٠ مللي ثانية ثم تلاشٍ أُسّي — لا يصل الصفر فيُقطع خطّياً في آخره
    g.gain.linearRampToValueAtTime(peak, at + 0.012)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0008, peak * 0.04), at + dur - 0.02)
    g.gain.linearRampToValueAtTime(0, at + dur)
  } else {
    g.gain.linearRampToValueAtTime(peak, at + 0.03)
    g.gain.setValueAtTime(peak, at + Math.max(0.04, dur - 0.05))
    g.gain.linearRampToValueAtTime(0, at + dur)
  }
  osc.connect(g); g.connect(master)
  osc.start(at); osc.stop(at + dur + 0.02)
}

let currentProfile: RingProfile = 'audio'

function ringOnce(): void {
  if (!ctx) return
  const t = ctx.currentTime + 0.02
  for (const note of RING_PATTERNS[currentProfile].notes) tone(t + note.at, note)
}

// ── 🎵 «رنّتي» — صوتٌ مخصّص بدل النغمة المركّبة ────────────────────────────
// يُفكّ الملف إلى `AudioBuffer` ويُشغَّل **عبر السياق نفسه** الذي فتحناه بأول لمسة
// (`unlockAudioOnGesture`) — فيرنّ على الآيفون كما ترنّ النغمة المركّبة، لا
// كعنصر `<audio>` يمنعه المتصفّح لأنه لم يبدأ بلمسة. وحلقةٌ مقصوصة عند
// `RING_SOUND_MAX_SEC` مهما طال الملف، وضاغطٌ يروّض تسجيلاً عالياً، ومستوى ثابت.
// أي عطل (شبكة · صيغة · CORS) ⇒ تبقى نغمة النظام ترنّ — لا يضيع نداء.
const MAX_LOOP_SEC = RING_SOUND_MAX_SEC
const CUSTOM_GAIN = 0.75
const bufferCache = new Map<string, Promise<AudioBuffer | null>>()
let customSrc: AudioBufferSourceNode | null = null
let ringGen = 0

/** يجلب الملف ويفكّه مرّةً لكل رابط — `null` عند أي عطل */
export function loadRingBuffer(url: string): Promise<AudioBuffer | null> {
  const hit = bufferCache.get(url)
  if (hit) return hit
  const p = (async () => {
    const c = ensureCtx()
    if (!c) return null
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
      if (!res.ok) return null
      const ab = await res.arrayBuffer()
      return await new Promise<AudioBuffer | null>(resolve => {
        // الصيغة القديمة (callbacks) — سفاري القديم لا يعيد وعداً
        try { void c.decodeAudioData(ab, b => resolve(b), () => resolve(null)) } catch { resolve(null) }
      })
    } catch { return null }
  })()
  bufferCache.set(url, p)
  // فشلٌ لا يُخبَّأ للأبد — محاولةٌ لاحقة قد تنجح
  void p.then(b => { if (!b) bufferCache.delete(url) })
  return p
}

function playBuffer(buf: AudioBuffer): boolean {
  const c = ensureCtx()
  if (!c) return false
  try {
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -18; comp.ratio.value = 6
    const g = c.createGain()
    g.gain.value = CUSTOM_GAIN
    comp.connect(g); g.connect(c.destination)
    const src = c.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.loopStart = 0
    src.loopEnd = Math.min(buf.duration, MAX_LOOP_SEC)
    src.connect(comp)
    src.start()
    customSrc = src
    master = g
    return true
  } catch { return false }
}

/**
 * يبدأ الرنين بنغمة النوع (`audio` افتراضياً — توافقاً مع كل مستدعٍ قديم)
 * ويكرّره حتى `stopRinging`. **«لا تزعجني» يُسكته** — الشاشة تبقى، الصوت لا.
 * `soundUrl` (اختياري): «رنّة» زميلٍ وافقتُ عليها — النغمة المركّبة ترنّ حتى
 * يجهز الملف ثم تُستبدل به، وتبقى إن تعذّر.
 */
export function startRinging(profile: RingProfile = 'audio', soundUrl?: string): void {
  stopRinging()
  if (isDndOn()) return
  const c = ensureCtx()
  if (!c) return
  const gen = ++ringGen
  currentProfile = RING_PATTERNS[profile] ? profile : 'audio'
  const synth = () => {
    master = c.createGain()
    master.gain.value = 0.9
    master.connect(c.destination)
    try { ringOnce() } catch { /* مرفوض قبل أي تفاعل */ }
    timer = setInterval(() => { try { ringOnce() } catch { /* تجاهل */ } }, RING_PATTERNS[currentProfile].periodMs)
  }
  synth()
  if (!soundUrl) return
  void loadRingBuffer(soundUrl).then(buf => {
    // أُوقف الرنين أو بدأ غيره أثناء التحميل ⇒ لا شيء
    if (!buf || gen !== ringGen || !timer || isDndOn()) return
    clearInterval(timer)
    try { master?.disconnect() } catch { /* */ }
    master = null
    if (playBuffer(buf)) timer = setInterval(() => { /* علامة «يرنّ» — الحلقة في المصدر نفسه */ }, 60_000)
    else synth()
  })
}

/** هل يرنّ هذا التبويب الآن فعلاً؟ */
export const isRinging = (): boolean => !!timer

export function stopRinging(): void {
  ringGen++
  if (customSrc) { try { customSrc.stop() } catch { /* متوقّف */ } try { customSrc.disconnect() } catch { /* */ } customSrc = null }
  if (timer) { clearInterval(timer); timer = null }
  // الاهتزاز نمطٌ طويل — يُلغى مع الرنين لا يكمل بعد الردّ
  try { navigator.vibrate?.(0) } catch { /* غير مدعوم */ }
  try { master?.disconnect() } catch { /* مفصول */ }
  master = null
}

/**
 * اهتزاز مرافق على الجوال — الرنين وحده لا يكفي حين يكون الجهاز صامتاً،
 * وهي أكثر حالات الهاتف شيوعاً في المكتب. النمط يتبع النوع.
 */
export function buzz(profile: RingProfile = 'audio'): void {
  if (isDndOn()) return
  try { navigator.vibrate?.(RING_PATTERNS[profile]?.vibrate || RING_PATTERNS.audio.vibrate) } catch { /* غير مدعوم */ }
}

/** 🎧 معاينة نغمةٍ مرّةً واحدة (من الإعدادات/صفحة النداء) — لا تتكرّر ولا تمسّ الرنين الجاري */
export function previewRing(profile: RingProfile): void {
  if (timer) return
  // ⏹️ معاينةٌ جديدة تُسكت السابقة (نغمة أو مقطع) — لا تتراكب نغمتان في بطاقات «نادِ موظفاً»
  stopSoundPreview()
  const c = ensureCtx()
  if (!c) return
  const prev = currentProfile
  currentProfile = profile
  master = c.createGain()
  master.gain.value = 0.9
  master.connect(c.destination)
  try { ringOnce() } catch { /* معلّق */ }
  const m = master
  currentProfile = prev
  master = null
  const end = () => { try { m.disconnect() } catch { /* */ } if (previewStop === end) previewStop = null }
  previewStop = end
  setTimeout(end, 2600)
}

// ── 🔓 فتح الصوت مسبقاً ────────────────────────────────────────────────────
// iOS وكروم يولدان `AudioContext` **معلَّقاً** ما لم يُنشأ داخل لمسة. والرنين
// يأتي من بثٍّ لا من لمسة — فكان يُطلب على سياقٍ معلّق ويصمت، خصوصاً على
// الآيفون. نُنشئ السياق ونستأنفه عند **أوّل لمسة** في التطبيق، فيجده الرنين
// جاهزاً حين تصل المكالمة بعد ساعة.
let unlockBound = false
export function unlockAudioOnGesture(): void {
  if (unlockBound || typeof window === 'undefined') return
  unlockBound = true
  const go = () => {
    const c = ensureCtx()
    if (c && c.state === 'running') {
      window.removeEventListener('pointerdown', go, true)
      window.removeEventListener('keydown', go, true)
    }
  }
  window.addEventListener('pointerdown', go, true)
  window.addEventListener('keydown', go, true)
}

// ── 📤 نغمة الانتظار عند الداعي ────────────────────────────────────────────
// كان الداعي يدخل غرفةً صامتة لا يعرف أترنّ عندهم أم لا. النغمة المألوفة
// (٤٢٥ هرتز، ثانية كل أربع) تقول «يرنّ الآن» بلا نظر إلى الشاشة.
let backTimer: ReturnType<typeof setInterval> | null = null
let backGain: GainNode | null = null

export function startRingback(): void {
  stopRingback()
  const c = ensureCtx()
  if (!c) return
  backGain = c.createGain()
  backGain.gain.value = 0.35
  backGain.connect(c.destination)
  const beep = () => {
    if (!ctx || !backGain) return
    const at = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.frequency.value = 425
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(0.25, at + 0.03)
    g.gain.setValueAtTime(0.25, at + 0.95)
    g.gain.linearRampToValueAtTime(0, at + 1)
    osc.connect(g); g.connect(backGain)
    osc.start(at); osc.stop(at + 1.02)
  }
  try { beep() } catch { /* معلّق */ }
  backTimer = setInterval(() => { try { beep() } catch { /* تجاهل */ } }, 4000)
}

export function stopRingback(): void {
  if (backTimer) { clearInterval(backTimer); backTimer = null }
  try { backGain?.disconnect() } catch { /* مفصول */ }
  backGain = null
}

/** نغمة قصيرة لنهاية المكالمة أو «مشغول» — ثلاث نقرات هابطة */
export function playEndTone(): void {
  const c = ensureCtx()
  if (!c) return
  try {
    const g = c.createGain()
    g.gain.value = 0.5
    g.connect(c.destination)
    const t = c.currentTime
    ;[480, 420, 360].forEach((f, i) => {
      const osc = c.createOscillator()
      const e = c.createGain()
      osc.frequency.value = f
      const at = t + i * 0.28
      e.gain.setValueAtTime(0, at)
      e.gain.linearRampToValueAtTime(0.2, at + 0.02)
      e.gain.linearRampToValueAtTime(0, at + 0.22)
      osc.connect(e); e.connect(g)
      osc.start(at); osc.stop(at + 0.24)
    })
    setTimeout(() => { try { g.disconnect() } catch { /* مفصول */ } }, 1200)
  } catch { /* معلّق */ }
}

// ── 🎧 معاينة «رنّة» مرّةً واحدة (مكتبتي · طلب موافقة) ──────────────────────
// بضغطةٍ من صاحبها فلا قيد تشغيلٍ تلقائي. مقصوصةٌ عند الحدّ، وبنفس الضاغط والمستوى
// اللذين ترنّ بهما فعلاً — فما يُسمع في المعاينة هو ما سيُسمع عند الرنين.
let previewStop: (() => void) | null = null

export function stopSoundPreview(): void { previewStop?.(); previewStop = null }

/** يعيد `false` إن تعذّر التشغيل — و`onEnd` عند انتهائه أو إيقافه */
export async function previewSoundUrl(url: string, onEnd?: () => void): Promise<boolean> {
  stopSoundPreview()
  const c = ensureCtx()
  if (!c) return false
  const buf = await loadRingBuffer(url)
  if (!buf) return false
  try {
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -18; comp.ratio.value = 6
    const g = c.createGain()
    g.gain.value = CUSTOM_GAIN
    comp.connect(g); g.connect(c.destination)
    const src = c.createBufferSource()
    src.buffer = buf
    src.connect(comp)
    let done = false
    const end = () => {
      if (done) return
      done = true
      try { src.stop() } catch { /* */ }
      try { g.disconnect() } catch { /* */ }
      if (previewStop === end) previewStop = null
      onEnd?.()
    }
    src.onended = end
    src.start(0, 0, Math.min(buf.duration, MAX_LOOP_SEC))
    previewStop = end
    return true
  } catch { return false }
}

// ── 📡 نغمة البثّ المباشر ─────────────────────────────────────────────────
const CHIME_LAST_KEY = 'bcast_chime_last'

/**
 * تُعزف **مرّةً** حين يأخذ بثٌّ الشاشة — `key` (بثّ#رقم#ظهور) يمنع تكرارها
 * من تبويبٍ ثانٍ مفتوح أو من إعادة رسم. تحترم «لا تزعجني» وتفضيلات الإشعارات
 * على الجهاز (`broadcastChimeAllowed`)، وتصمت بلا ضجيج إن منع المتصفّح الصوت.
 */
export function playBroadcastChime(key: string): void {
  try {
    if (localStorage.getItem(CHIME_LAST_KEY) === key) return
    localStorage.setItem(CHIME_LAST_KEY, key)
  } catch { /* تخزينٌ محجوب — نعزف مرّة على الأقل */ }
  if (!broadcastChimeAllowed(loadNotifPrefs(), isDndOn())) return
  try { navigator.vibrate?.(BROADCAST_CHIME.vibrate) } catch { /* غير مدعوم */ }
  const c = ensureCtx()
  if (!c) return
  try {
    const g = c.createGain()
    g.gain.value = 0.9
    g.connect(c.destination)
    const prev = master
    master = g
    const t = c.currentTime + 0.02
    for (const note of BROADCAST_CHIME.notes) tone(t + note.at, note)
    master = prev
    setTimeout(() => { try { g.disconnect() } catch { /* مفصول */ } }, 1800)
  } catch { /* معلّق قبل أي تفاعل */ }
}
