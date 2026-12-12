// 🔴 **«باجتماع» (وضع الاجتماع) — المنطق الخالص.** يُختبَر بلا شبكة (`scratchpad/meeting-mode-test.ts`).
//
// طلب المالك: «عندي اجتماع بالمكتب أو ضيف وما بدي حدا يدقّ الباب أو يفوت — كيف السيستم يعرف إني
// باجتماع؟ سهل الاستخدام وسريع الوصول… وخلال الاجتماع بدي أنادي حدا، أنادي بنت المكتب، أو أطلب
// يوطّوا الصوت». ثم: «للإدارة فقط ومن معه الصلاحية».
//
// • الحالة صفٌّ واحد لكل موظف في مفتاحٍ مشترك صغير (`meeting_mode`): `{ empId, on, type, until,
//   startedAt }`. يقرؤه كل موظف (حلقة الأفاتار · منع النداء · شاشة الباب)، ويكتبه **صاحبه وحده**
//   عبر بابٍ خادميّ (`/api/meeting-mode`) يختم المعرّف من الجلسة ويفحص الصلاحية — `/api/store`
//   العامّ يرفض المفتاح كتابةً (`lib/meetingModeServer.meetingModeStoreWriteDenied`).
// • الانتهاء تلقائيّ عند `until` بلا كتابة: «نشِط» يُحسب وقت القراءة (`isMeetingActive`)، و«لحد ما
//   أوقف» له سقف أمان (`OPEN_ENDED_MAX_MIN`) كي لا يبقى أحدٌ «باجتماع» للأبد إن نسي.
// • «وطّوا الصوت» مرّةً كل دقيقتين على الأكثر (`HUSH_COOLDOWN_MS`) — يُختم على الصفّ نفسه (`hushAt`).
import { permCanView, isFullAdmin } from '@planet/utils/permissions'

export const MEETING_MODE_KEY = 'meeting_mode'
/** بند الصلاحية في شاشة الصلاحيات — الإدارة تملكه بدورها (`MGMT_ALWAYS_IDS`) */
export const MEETING_MODE_PERM = 'meeting_mode'
export const MEETING_DOOR_PATH = '/meeting-door'

export type MeetingType = 'meeting' | 'guest' | 'client_call'
export const MEETING_TYPES: readonly MeetingType[] = ['meeting', 'guest', 'client_call']
export const MEETING_TYPE_EMOJI: Record<MeetingType, string> = { meeting: '🔴', guest: '🤝', client_call: '📞' }

/** المدد في النافذة الصغيرة بالدقائق — `0` = «لحد ما أوقف» */
export const MEETING_DURATIONS: readonly number[] = [30, 60, 120, 0]
export const EXTEND_STEPS: readonly number[] = [15, 30]
/** «لحد ما أوقف» ينتهي وحده بعد ٨ ساعات — لا أحد «باجتماع» للأبد */
export const OPEN_ENDED_MAX_MIN = 8 * 60
/** أطول مدّة صريحة (والتمديد لا يتجاوزها من الآن) */
export const MAX_MEETING_MIN = 8 * 60
export const HUSH_COOLDOWN_MS = 2 * 60_000

export interface MeetingDoc {
  /** = `empId` — صفٌّ واحد لكل موظف */
  id: string
  empId: string
  empName?: string
  on: boolean
  type: MeetingType
  /** ISO — نهاية الاجتماع · `null` = «لحد ما أوقف» (بسقف `OPEN_ENDED_MAX_MIN`) */
  until: string | null
  startedAt: string
  /** اسم الغرفة اختياريّ («غرفة الاجتماعات») — يُرسل مع طلب الضيافة */
  room?: string
  /** آخر «وطّوا الصوت» — حدّ الدقيقتين */
  hushAt?: string
}

// ── 🔑 مَن يستعمله؟ ─────────────────────────────────────────────────────────

export interface MeetingWho {
  empId?: string | null
  role?: string | null
  /** الصلاحيات المفصّلة المخزَّنة (`granular_perms_map[empId]`) — `null` = صلاحيات الوظيفة */
  granular?: readonly string[] | null
  fullAdmin?: boolean
  /** فريلانسر/مورّد (`lib/memberAccess`) — لا يستعمله أبداً */
  restricted?: boolean
}

/** الإدارة (boss · management · الإدارة الكاملة) دائماً، ومن مُنح البند `meeting_mode` */
export function canUseMeetingMode(w: MeetingWho | null | undefined): boolean {
  if (!w || w.restricted) return false
  if (w.fullAdmin || isFullAdmin(w.empId || undefined)) return true
  if (w.role === 'boss' || w.role === 'management') return true
  return permCanView(w.granular ? [...w.granular] : null, MEETING_MODE_PERM)
}

/** الإدارة وحدها تتجاوز «باجتماع» بنداءٍ عاجل (طبقة الإلحاح القائمة: هادئ · عادي · عاجل) */
export const canOverrideMeeting = (w: Pick<MeetingWho, 'empId' | 'role' | 'fullAdmin'> | null | undefined): boolean =>
  !!w && (!!w.fullAdmin || isFullAdmin(w.empId || undefined) || w.role === 'boss' || w.role === 'management')

// ── ⏱️ النشاط والانتهاء ──────────────────────────────────────────────────────

const ms = (iso: string | null | undefined): number => { const t = Date.parse(String(iso || '')); return Number.isFinite(t) ? t : NaN }

/** لحظة الانتهاء الفعلية (بسقف «لحد ما أوقف») — `NaN` لصفٍّ تالف */
export function meetingEndsAt(doc: Pick<MeetingDoc, 'until' | 'startedAt'>): number {
  if (doc.until) return ms(doc.until)
  const s = ms(doc.startedAt)
  return Number.isFinite(s) ? s + OPEN_ENDED_MAX_MIN * 60_000 : NaN
}

export function isMeetingActive(doc: MeetingDoc | null | undefined, now = Date.now()): boolean {
  if (!doc || !doc.on || !doc.empId) return false
  const end = meetingEndsAt(doc)
  return Number.isFinite(end) && end > now
}

/** الصفّ النشط لموظف — أو `null` (انتهى · أُوقف · لا صفّ) */
export function meetingOf(list: readonly unknown[] | null | undefined, empId: string | null | undefined, now = Date.now()): MeetingDoc | null {
  if (!empId || !Array.isArray(list)) return null
  for (const x of list) {
    const d = x as MeetingDoc
    if (d && typeof d === 'object' && d.empId === empId && isMeetingActive(d, now)) return d
  }
  return null
}

/** أقرب انتهاءٍ قادم بين النشِطين — لمؤقّتٍ واحد يعيد الرسم عنده (لا استطلاع) */
export function nextExpiryMs(list: readonly unknown[] | null | undefined, now = Date.now()): number | null {
  let best: number | null = null
  for (const x of Array.isArray(list) ? list : []) {
    const d = x as MeetingDoc
    if (!isMeetingActive(d, now)) continue
    const end = meetingEndsAt(d)
    if (best === null || end < best) best = end
  }
  return best
}

/** الدقائق المتبقّية (للعدّاد) — `null` = «لحد ما أوقف» */
export function remainingMs(doc: MeetingDoc, now = Date.now()): number | null {
  if (!doc.until) return null
  return Math.max(0, ms(doc.until) - now)
}

/** «٢٤:٠٥» / «1:04:12» — عدّاد الهيدر */
export function countdownLabel(leftMs: number): string {
  const s = Math.max(0, Math.round(leftMs / 1000))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
}

// ── ✍️ الأفعال (يحكم بها الخادم) ─────────────────────────────────────────────

export type MeetingAction =
  | { action: 'start'; type?: unknown; minutes?: unknown; room?: unknown }
  | { action: 'extend'; minutes?: unknown }
  | { action: 'end' }
  | { action: 'hush' }

export type MeetingVerdict =
  | { ok: true; doc: MeetingDoc; hush?: boolean }
  | { ok: false; error: 'not_allowed' | 'bad_action' | 'not_active' | 'hush_too_soon' | 'bad_minutes'; retryInMs?: number }

const clampMin = (n: unknown): number | null => {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v) || v < 0) return null
  return Math.min(v, MAX_MEETING_MIN)
}
const cleanRoom = (r: unknown): string | undefined => {
  const s = String(r ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40)
  return s || undefined
}

/**
 * يطبّق فعلاً واحداً على صفّ صاحب الجلسة (`self.empId` من الجلسة — لا من الطلب أبداً). خالص:
 * الخادم يقرأ القائمة، ويستدعي هذا، ويكتب الصفّ الناتج مكان صفّه وحده (`upsertMeetingDoc`).
 */
export function applyMeetingAction(
  prev: MeetingDoc | null | undefined, input: MeetingAction | null | undefined,
  self: { empId: string; empName?: string; allowed: boolean }, now = Date.now(),
): MeetingVerdict {
  if (!self.allowed || !self.empId) return { ok: false, error: 'not_allowed' }
  const act = String((input as any)?.action || '')
  const nowIso = new Date(now).toISOString()
  const active = prev && prev.empId === self.empId && isMeetingActive(prev, now) ? prev : null
  if (act === 'start') {
    const i = input as Extract<MeetingAction, { action: 'start' }>
    const minutes = clampMin(i.minutes ?? 60)
    if (minutes === null) return { ok: false, error: 'bad_minutes' }
    const type = MEETING_TYPES.includes(i.type as MeetingType) ? i.type as MeetingType : 'meeting'
    return { ok: true, doc: {
      id: self.empId, empId: self.empId, ...(self.empName ? { empName: String(self.empName).slice(0, 80) } : {}),
      on: true, type, until: minutes ? new Date(now + minutes * 60_000).toISOString() : null, startedAt: nowIso,
      ...(cleanRoom(i.room) ? { room: cleanRoom(i.room) } : {}),
      // حدّ «وطّوا الصوت» يعبر الاجتماعات المتتالية — لا تحايل بإيقافٍ وتشغيل
      ...(prev?.hushAt ? { hushAt: prev.hushAt } : {}),
    } }
  }
  if (act === 'extend') {
    if (!active) return { ok: false, error: 'not_active' }
    const add = clampMin((input as any).minutes ?? 15)
    if (!add) return { ok: false, error: 'bad_minutes' }
    // «لحد ما أوقف» يصير موعداً: الآن + التمديد. والسقف من الآن، لا تراكم بلا حدّ
    const base = active.until ? Math.max(ms(active.until), now) : now
    const until = Math.min(base + add * 60_000, now + MAX_MEETING_MIN * 60_000)
    return { ok: true, doc: { ...active, until: new Date(until).toISOString() } }
  }
  if (act === 'end') {
    // إنهاءٌ متكرّر/بعد الانتهاء = لا شيء يُكسر: الصفّ يُطفأ ويبقى `hushAt`
    const base: MeetingDoc = prev && prev.empId === self.empId ? prev : { id: self.empId, empId: self.empId, on: false, type: 'meeting', until: null, startedAt: nowIso }
    return { ok: true, doc: { ...base, on: false, until: nowIso } }
  }
  if (act === 'hush') {
    if (!active) return { ok: false, error: 'not_active' }
    const v = hushVerdict(active, now)
    if (!v.ok) return { ok: false, error: 'hush_too_soon', retryInMs: v.retryInMs }
    return { ok: true, doc: { ...active, hushAt: nowIso }, hush: true }
  }
  return { ok: false, error: 'bad_action' }
}

/** «وطّوا الصوت» مرّةً كل دقيقتين */
export function hushVerdict(doc: Pick<MeetingDoc, 'hushAt'> | null | undefined, now = Date.now()): { ok: true } | { ok: false; retryInMs: number } {
  const last = ms(doc?.hushAt)
  if (!Number.isFinite(last)) return { ok: true }
  const left = last + HUSH_COOLDOWN_MS - now
  return left > 0 ? { ok: false, retryInMs: left } : { ok: true }
}

/** يضع صفّ الموظف مكان صفّه القديم وحده — صفوف الزملاء كما هي حرفاً، والتالف يُسقط */
export function upsertMeetingDoc(list: unknown, doc: MeetingDoc): MeetingDoc[] {
  const rows = (Array.isArray(list) ? list : []).filter((x: any) => x && typeof x === 'object' && typeof x.empId === 'string' && x.empId) as MeetingDoc[]
  return [...rows.filter(r => r.empId !== doc.empId), doc]
}

// ── 📣 النداء أثناء الاجتماع ─────────────────────────────────────────────────

/**
 * إلحاح النداء الفعليّ لموظفٍ «باجتماع»: لا رنين — يصله رسالةً هادئة (`quiet` = إشعارٌ بلا رنين،
 * نفس طبقة «لا تزعجني» القائمة). **إلا** نداءً عاجلاً من الإدارة (`override`) — تجاوزٌ صريح.
 */
export function summonUrgencyDuringMeeting<U extends string>(inMeeting: boolean, requested: U | undefined, override = false): U | 'quiet' | undefined {
  if (!inMeeting) return requested
  if (requested === 'urgent' && override) return requested
  return 'quiet'
}

/** يرنّ عندي نداءٌ وأنا «باجتماع»؟ العاجل وحده (تجاوز الإدارة) — غيره إشعارٌ هادئ */
export const ringsDuringMeeting = (urgency: string | undefined): boolean => urgency === 'urgent'

// ── 🤫 «وطّوا الصوت» — مَن يسمعه؟ ───────────────────────────────────────────

interface PunchLite { empId?: string; date?: string; mode?: string; endedAt?: string }

/**
 * يسمعه **من في المكتب الآن**: ليس صاحب الاجتماع، وليست بصمته المفتوحة اليوم «من البيت/ميداني».
 * بلا بصمةٍ معروفة على هذا الجهاز ⇒ يسمعه (التنبيه لطيف، والخطأ بالإظهار أهون من الإخفاء).
 */
export function hearsHush(selfId: string | null | undefined, senderId: string, punches: readonly unknown[] | null | undefined, today: string): boolean {
  if (!selfId || selfId === senderId) return false
  const mine = (Array.isArray(punches) ? punches : []).filter((p: any) => p && p.empId === selfId && p.date === today) as PunchLite[]
  const open = mine.find(p => !p.endedAt) || null
  if (open && (open.mode === 'home' || open.mode === 'field')) return false
  // دوامٌ انتهى اليوم ⇒ غادر المكتب
  if (!open && mine.length && mine.every(p => !!p.endedAt)) return false
  return true
}

// ── ☕ «نادِ نادية» — طلب الدعم المكتبي ─────────────────────────────────────

export type SupportPick = 'coffee' | 'water' | 'hospitality' | 'come'
export const SUPPORT_PICKS: readonly SupportPick[] = ['coffee', 'water', 'hospitality', 'come']
export const SUPPORT_EMOJI: Record<SupportPick, string> = { coffee: '☕', water: '💧', hospitality: '🍪', come: '🙋' }
/** النصّ المخزَّن في الطلب (يقرؤه المستقبِل وتقارير المشروبات) — عربيٌّ ثابت كباقي طلبات المطبخ */
const SUPPORT_LABEL_AR: Record<SupportPick, string> = { // i18n-keep: نصٌّ يُخزَّن ويُرسل لجهاز الدعم المكتبي
  coffee: '☕ قهوة', water: '💧 مياه', hospitality: '🍪 ضيافة', come: '🙋 تعالي',
}

/**
 * حمولة `sendSummon` لطلب الدعم المكتبي من داخل الاجتماع — نفس نظام المطبخ القائم (`kind: 'kitchen'`
 * إلى مستقبِل الطلبات `kitchen_receiver`)، والغرفة في `place` و`note` فيصل «لغرفة الاجتماعات».
 */
export function officeSupportPayload(o: { pick: SupportPick; guests?: number; room?: string; fromId: string; fromName: string; toId: string; toName: string }) {
  const room = cleanRoom(o.room) || 'غرفة الاجتماعات' // i18n-keep: يُرسل لجهاز الدعم المكتبي
  const n = Math.max(0, Math.min(20, Math.round(Number(o.guests) || 0)))
  const label = SUPPORT_LABEL_AR[o.pick] + (n > 1 && o.pick !== 'come' ? ` ×${n}` : '')
  return {
    fromId: o.fromId, fromName: o.fromName, toId: o.toId, toName: o.toName,
    kind: 'kitchen' as const, label,
    note: `🔴 من الاجتماع — ${room}`, // i18n-keep: يُرسل لجهاز الدعم المكتبي
    place: room,
  }
}

/** رسالة «نادِ حدا» — «<الاسم> بدّه ياك بغرفة الاجتماع» */
export function callToMeetingLabel(fromName: string): string {
  return `${String(fromName || '').trim()} بدّه ياك بغرفة الاجتماع` // i18n-keep: نصّ النداء يُخزَّن ويُرسل للزميل
}
