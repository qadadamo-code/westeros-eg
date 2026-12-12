'use client'
// 🔊 صوتيّات «الووكي توكي» على المتصفّح — بلا ملفّاتٍ خارجية ولا مكتبات:
//   • نغمات الإرسال (إذن الكلام · روجر · مشغول · دورك · نداء · وصول) مُركَّبة بـWebAudio
//   • اهتزاز الهاتف
//   • اختيار الترميز: Opus (webm/ogg) حيث يُدعم، وAAC/MP4 لسفاري — بمعدّل بتٍّ للصوت البشري
//   • تحليل المقطع بعد تسجيله: قمم الموجة، صمت البداية/النهاية، وتكبير التطبيع
//     (الملف نفسه لا يُعاد ترميزه — يُحفظ كما سُجّل، والتخطّي والتكبير عند التشغيل)
import { analyzeLevels, arrayToPeaks, downsample } from './model'

let ctx: AudioContext | null = null
export function audioCtx(): AudioContext | null {
  if (ctx) return ctx
  try {
    const C = (window as any).AudioContext || (window as any).webkitAudioContext
    ctx = C ? new C({ latencyHint: 'interactive' }) : null
  } catch { ctx = null }
  return ctx
}
/** يُستدعى من نقرة: المتصفّح لا يسمح بالصوت قبل تفاعل */
export function unlockAudio() { const c = audioCtx(); if (c && c.state === 'suspended') void c.resume().catch(() => {}) }

export type Tone = 'permit' | 'roger' | 'busy' | 'turn' | 'ping' | 'incoming' | 'error'
const TONES: Record<Tone, [number, number, number][]> = {
  // [تردّد، بداية (ث)، مدّة (ث)]
  permit: [[1046, 0, 0.06], [1568, 0.07, 0.07]],
  roger: [[1318, 0, 0.05], [988, 0.06, 0.09]],
  busy: [[330, 0, 0.12], [330, 0.18, 0.12]],
  turn: [[784, 0, 0.07], [988, 0.08, 0.07], [1318, 0.16, 0.1]],
  ping: [[1175, 0, 0.09], [880, 0.12, 0.09], [1175, 0.24, 0.12]],
  incoming: [[660, 0, 0.05]],
  error: [[220, 0, 0.18]],
}
export function playTone(kind: Tone, volume = 0.18) {
  const c = audioCtx()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  const t0 = c.currentTime + 0.01
  for (const [f, at, dur] of TONES[kind]) {
    try {
      const o = c.createOscillator(), g = c.createGain()
      o.type = kind === 'busy' || kind === 'error' ? 'square' : 'sine'
      o.frequency.value = f
      g.gain.setValueAtTime(0, t0 + at)
      g.gain.linearRampToValueAtTime(volume, t0 + at + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur)
      o.connect(g).connect(c.destination)
      o.start(t0 + at); o.stop(t0 + at + dur + 0.02)
    } catch { /* */ }
  }
}
export function vibrate(p: number | number[]) { try { (navigator as any).vibrate?.(p) } catch { /* */ } }

/** 🎙️ أفضل ترميزٍ للصوت البشري يدعمه المتصفّح — Opus أولاً، وMP4/AAC لسفاري */
export function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const m of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm']) {
    try { if (MediaRecorder.isTypeSupported(m)) return m } catch { /* */ }
  }
  return ''
}
/** معدّل البتّ: Opus واضحٌ جداً للكلام عند ٢٤kbps، و١٤ في «بيانات أقلّ». AAC يحتاج أكثر قليلاً */
export const recordBitrate = (mime: string, low: boolean) => mime.includes('mp4') ? (low ? 32_000 : 48_000) : (low ? 14_000 : 24_000)

/**
 * 〰️ تحليل المقطع بعد تسجيله: يفكّ ترميزه (نفس المتصفّح الذي سجّله يفكّه)، ويحسب
 * مستوى كل نافذة ⇒ قمم الموجة + القصّ + التكبير. يفشل بهدوء ⇒ يُستعمل `fallback`
 * (المستويات المقيسة أثناء التسجيل).
 */
export async function analyzeClip(blob: Blob, ms: number, fallback: number[] = []): Promise<{ peaks?: string; trim?: [number, number]; gain?: number }> {
  let levels: number[] = []
  try {
    const c = audioCtx()
    if (c && blob.size < 3_000_000) {
      const buf = await c.decodeAudioData(await blob.arrayBuffer())
      const data = buf.getChannelData(0)
      const n = Math.max(16, Math.min(160, Math.round(buf.duration * 10)))
      const win = Math.floor(data.length / n)
      for (let i = 0; i < n; i++) {
        let sum = 0
        for (let j = i * win; j < (i + 1) * win; j += 4) sum += data[j] * data[j]
        levels.push(Math.min(1, Math.sqrt(sum / Math.max(1, win / 4)) * 3.2))
      }
    }
  } catch { levels = [] }
  if (!levels.length) levels = fallback
  if (!levels.length) return {}
  const { trim, gain } = analyzeLevels(levels, ms)
  return { peaks: arrayToPeaks(downsample(levels, 64)), ...(trim ? { trim } : {}), ...(gain ? { gain } : {}) }
}

/** نصٌّ إلى ترويسة: base64url لـUTF-8 (العربي لا يمرّ في الترويسات خاماً) */
export function headerText(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 🖼️ ضغط صورة قبل رفعها (≤١٦٠٠px · JPEG ٠٫٨٢) — وإزالة بيانات EXIF (الموقع) ضمناً */
export async function compressImage(file: File, max = 1600): Promise<{ blob: Blob; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale))
    const cv = document.createElement('canvas')
    cv.width = w; cv.height = h
    cv.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob: Blob | null = await new Promise(res => cv.toBlob(b => res(b), 'image/jpeg', 0.82))
    return blob ? { blob, w, h } : null
  } catch { return null }
}

/** 💬 ترجمةٌ حيّة للكلام (Chrome/Safari) — بموافقة المتكلّم وحده، وتتوقّف مع الإرسال */
export function startCaptions(onText: (t: string) => void): (() => string) | null {
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  if (!SR) return null
  try {
    const r = new SR()
    r.lang = 'ar'
    r.continuous = true
    r.interimResults = true
    let finalText = ''
    let interim = ''
    r.onresult = (e: any) => {
      interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0]?.transcript || ''
        if (e.results[i].isFinal) finalText += `${t} `; else interim += t
      }
      onText((finalText + interim).trim())
    }
    r.onerror = () => { /* بلا ترجمة — المقطع يكفي */ }
    r.start()
    return () => { try { r.stop() } catch { /* */ } return (finalText + interim).trim() }
  } catch { return null }
}
export const captionsSupported = () => typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
