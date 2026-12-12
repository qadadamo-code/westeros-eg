// 🎙️ **اختيار المايك** — لشريط التسجيل الموحّد (`components/ui/voice-controls`).
//
// • التفضيل **على هذا الجهاز** (`localStorage` · `mic_device_id`) — معرّفات الأجهزة تخصّ المتصفّح نفسه، فلا معنى
//   لمزامنتها بين الأجهزة. فارغ = «افتراضي النظام» = السلوك القديم حرفياً (`{ audio: true }`).
// • `micAudio()` يضيف `deviceId: { ideal }` لا `exact`: المايك المختار غير موصول ⇒ المتصفّح يرجع للافتراضي بصمت
//   بدل أن يفشل التسجيل. لا يغيّر شيئاً آخر في القيود التي يمرّرها المسجِّل.
// • لا تعداد عند التحميل ولا استطلاع: `listMics()` تُستدعى فقط حين يفتح المستخدم قائمة الأجهزة.
// • منطقٌ خالص أعلى الملف (يُختبر في `scratchpad/comp-voice-test.ts`) والمتصفّح أسفله.

export const MIC_KEY = 'mic_device_id'

export interface MicDevice {
  id: string
  label: string
  /** افتراضي النظام (كروم يسمّيه `default`) */
  isDefault?: boolean
}

/** أجهزة الإدخال من `enumerateDevices()` — بلا المكرّر وبلا الوهميَّين في كروم (`default` · `communications`):
 *  «افتراضي النظام» تضيفه القائمة بنفسها أولاً (معرّفٌ فارغ) فيظهر في كل متصفّح */
export function pureMicList(devs: ReadonlyArray<{ kind: string; deviceId: string; label: string }>, fallbackLabel = (n: number) => `Mic ${n}`): MicDevice[] {
  const out: MicDevice[] = []
  const seen = new Set<string>()
  for (const d of devs || []) {
    if (!d || d.kind !== 'audioinput') continue
    const id = String(d.deviceId || '')
    if (!id || id === 'default' || id === 'communications' || seen.has(id)) continue
    seen.add(id)
    out.push({ id, label: String(d.label || '').trim() || fallbackLabel(out.length + 1) })
  }
  return out
}

/** قيود الصوت مع المايك المفضّل — بلا تفضيل ⇒ ما مرّره المسجِّل كما هو (`true` افتراضاً) */
export function micAudioFor(id: string, base?: MediaTrackConstraints): MediaTrackConstraints | true {
  const v = String(id || '').trim()
  if (!v || v === 'default') return base ?? true
  return { ...(base || {}), deviceId: { ideal: v } }
}

/** «٣:٠٧» — دقائق:ثوانٍ (وساعات حين تلزم) */
export function fmtRecClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`
}

// ── المتصفّح ──────────────────────────────────────────────────────────────────
export function readMicId(): string {
  try { return localStorage.getItem(MIC_KEY) || '' } catch { return '' }
}
export function saveMicId(id: string): void {
  try { if (id) localStorage.setItem(MIC_KEY, id); else localStorage.removeItem(MIC_KEY) } catch { /* تفضيلٌ لا أكثر */ }
}
/** `getUserMedia({ audio: micAudio() })` — المايك الذي اختاره المستخدم من الشريط، أو الافتراضي */
export function micAudio(base?: MediaTrackConstraints): MediaTrackConstraints | true {
  return micAudioFor(readMicId(), base)
}
export async function listMics(fallbackLabel?: (n: number) => string): Promise<MicDevice[]> {
  try {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return []
    return pureMicList(await navigator.mediaDevices.enumerateDevices(), fallbackLabel)
  } catch { return [] }
}
