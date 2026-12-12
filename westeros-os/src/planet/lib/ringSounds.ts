import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// i18n-keep-file: default clip names stored with the user's sound; UI labels/errors use the assist part
// 🎵 «رنّتي» — صوتٌ يسجّله الموظف أو مقطعٌ يرفعه، يرنّ عند زميله حين يناديه.
// منطقٌ خالص (بلا Supabase ولا متصفّح) فيُختبر مباشرة (`scratchpad/ring-sounds-test.ts`).
// التخزين والجلسة في `lib/ringSoundsServer` و`/api/summon/ring`، والتشغيل في `lib/ringtone`.
//
// القاعدة التي يقوم عليها كل ما هنا: **لا يسمع أحدٌ صوتاً لم يوافق عليه.**
//   • المنادي يختار من مكتبته (تسجيلاته · مقاطعه · نغمات النظام) ويرسل «طلب تغيير
//     الرنّة» لمن يختار. المستلَم يسمعه أولاً ثم يقرّر:
//       – «موافقة دائمة» ⇒ أي صوتٍ من هذا الزميل يمرّ بعدها بلا سؤال.
//       – «موافقة كل مرة» ⇒ هذا الصوت وحده؛ صوتٌ جديد يحتاج طلباً جديداً.
//       – «رفض» ⇒ يبقى على رنّة النظام، ولا يُعاد سؤاله قبل مهلة.
//   • حتى يوافق: رنّة النظام العادية. والخادم وحده يسلّم رابط الصوت — للمالك أو
//     لمستلَمٍ وافق (أو يعاين طلباً موجَّهاً إليه) — فالمتصفّح لا يقرّر.
//   • والموافقة تُسحب متى شاء من «رنّات زملائي».
//
// نغمات النظام (`sys:<نوع>`) مُركَّبة لا ملفات، فلا تحتاج موافقة.
import { aT } from '@planet/lib/assistI18n'
import type { RingProfile } from './ringPatterns'

// ── 📏 الحدود ────────────────────────────────────────────────────────────────

/** أطول رنّة مسموحة — والتشغيل نفسه يقصّ الدورة عندها مهما ادّعى الملف */
export const RING_SOUND_MAX_SEC = 30
/** ٣ ميجا تكفي ٣٠ ثانية MP3 بأعلى جودة — وتمرّ بمسار الرفع العادي (`/api/upload`) */
export const RING_SOUND_MAX_BYTES = 3 * 1024 * 1024
export const RING_SOUND_MAX_MB = 3
export const RING_SOUND_MAX_PER_OWNER = 20
export const RING_SOUND_NAME_MAX = 40
/** رُفض طلبٌ ⇒ لا يُعاد سؤال نفس الزميل عن نفس الصوت قبل يوم */
export const RING_REREQUEST_COOLDOWN_MS = 24 * 60 * 60 * 1000
/** سقف سجلّ الطلبات — الأقدم المحسوم يسقط أولاً */
export const RING_CONSENTS_CAP = 3000

// ── 🔔 نغمات النظام ─────────────────────────────────────────────────────────

export const SYS_PREFIX = 'sys:'
export interface SystemRingSound { id: string; profile: RingProfile; name: string; emoji: string }

export const SYSTEM_RING_SOUNDS: SystemRingSound[] = [
  { id: 'sys:summon', profile: 'summon', get name() { return aT('assistRing.k0') }, emoji: '🔔' },
  { id: 'sys:summon-urgent', profile: 'summon-urgent', get name() { return aT('assistRing.k1') }, emoji: '🚨' },
  { id: 'sys:directive', profile: 'directive', get name() { return aT('assistRing.k2') }, emoji: '🎐' },
  { id: 'sys:audio', profile: 'audio', get name() { return aT('assistRing.k3') }, emoji: '🎶' },
  { id: 'sys:video', profile: 'video', get name() { return aT('assistRing.k4') }, emoji: '✨' },
]

export const isSystemSoundId = (id: unknown): boolean =>
  typeof id === 'string' && SYSTEM_RING_SOUNDS.some(s => s.id === id)

export function systemProfileOf(id: unknown): RingProfile | null {
  return SYSTEM_RING_SOUNDS.find(s => s.id === id)?.profile || null
}

// ── 🧩 الأنواع ───────────────────────────────────────────────────────────────

export type RingSoundKind = 'recording' | 'upload'

export interface RingSound {
  id: string
  ownerId: string
  name: string
  url: string
  kind: RingSoundKind
  durationSec: number
  size: number
  mime: string
  at: string
}

export type ConsentStatus = 'pending' | 'approved' | 'refused' | 'revoked'
/** `always` = موافقة دائمة على كل أصوات المرسِل · `each` = هذا الصوت وحده */
export type ConsentMode = 'always' | 'each'

export interface RingConsent {
  id: string
  fromId: string
  fromName: string
  toId: string
  soundId: string
  status: ConsentStatus
  mode?: ConsentMode
  at: string
  decidedAt?: string
}

/** «موافقة دائمة»: المستلَم يقبل أي صوتٍ من هذا المرسِل */
export interface RingTrust { fromId: string; fromName: string; toId: string; at: string }

export interface RingSoundState {
  sounds: RingSound[]
  consents: RingConsent[]
  trust: RingTrust[]
  /** رنّتي الافتراضية لكل موظف — معرّف صوتٍ يملكه أو نغمة نظام */
  defaults: Record<string, string>
}

export const emptyRingState = (): RingSoundState => ({ sounds: [], consents: [], trust: [], defaults: {} })

const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v : '').slice(0, max)
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)

/** قراءةٌ دفاعية — ملفٌّ تالف أو قديم لا يُسقط المسار، والعناصر المعطوبة تُسقط وحدها */
export function sanitizeRingState(raw: unknown): RingSoundState {
  if (!isObj(raw)) return emptyRingState()
  const sounds = (Array.isArray(raw.sounds) ? raw.sounds : []).filter((s: any) =>
    isObj(s) && s.id && s.ownerId && typeof s.url === 'string') as RingSound[]
  const consents = (Array.isArray(raw.consents) ? raw.consents : []).filter((c: any) =>
    isObj(c) && c.id && c.fromId && c.toId && c.soundId
    && ['pending', 'approved', 'refused', 'revoked'].includes(c.status)) as RingConsent[]
  const trust = (Array.isArray(raw.trust) ? raw.trust : []).filter((t: any) =>
    isObj(t) && t.fromId && t.toId) as RingTrust[]
  const defaults: Record<string, string> = {}
  if (isObj(raw.defaults)) for (const [k, v] of Object.entries(raw.defaults)) if (typeof v === 'string' && v) defaults[k] = v
  return { sounds, consents, trust, defaults }
}

// ── ✅ التحقّق من صوتٍ جديد ─────────────────────────────────────────────────

/** نوع الملف الأساسي بلا معاملات (`audio/webm;codecs=opus` ⇒ `audio/webm`) */
export const baseMime = (m: unknown): string => str(m, 100).split(';')[0].trim().toLowerCase()

/** **صوتٌ فقط** — `audio/*`. (تسجيل المتصفّح يخرج `audio/webm` أو `audio/mp4`) */
export const isAudioMime = (m: unknown): boolean => /^audio\/[a-z0-9.+-]+$/.test(baseMime(m))

/**
 * الرابط من باكت الرفع العامّ عندنا وحده — لا رابطاً خارجياً يُرنّ عند زميل
 * (تتبّع · محتوى لم يمرّ بنا). `supabaseUrl` من البيئة على الخادم.
 */
export function isOwnUploadUrl(url: unknown, supabaseUrl: string, bucket = 'uploads'): boolean {
  const u = str(url, 2000)
  const base = String(supabaseUrl || '').replace(/\/+$/, '')
  if (!u || !base || !/^https:\/\//.test(base)) return false
  const prefix = `${base}/storage/v1/object/public/${bucket}/`
  if (!u.startsWith(prefix)) return false
  const rest = u.slice(prefix.length)
  return !!rest && !rest.includes('..') && !/[\s"'<>\\]/.test(rest)
}

export interface NewSoundInput { name?: unknown; url?: unknown; kind?: unknown; durationSec?: unknown; size?: unknown; mime?: unknown }

export function validateNewSound(
  input: NewSoundInput,
  ctx: { ownerId: string; ownedCount: number; supabaseUrl: string; id: string; now: string },
): { ok: true; sound: RingSound } | { ok: false; error: string } {
  if (!ctx.ownerId) return { ok: false, error: 'unauthorized' }
  if (ctx.ownedCount >= RING_SOUND_MAX_PER_OWNER) return { ok: false, error: 'library_full' }
  const url = str(input.url, 2000)
  if (!isOwnUploadUrl(url, ctx.supabaseUrl)) return { ok: false, error: 'bad_url' }
  const mime = baseMime(input.mime)
  if (!isAudioMime(mime)) return { ok: false, error: 'audio_only' }
  const size = Number(input.size)
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'bad_size' }
  if (size > RING_SOUND_MAX_BYTES) return { ok: false, error: 'too_big' }
  const dur = Number(input.durationSec)
  if (!Number.isFinite(dur) || dur <= 0) return { ok: false, error: 'bad_duration' }
  // هامشُ ثانية لتقريب المتصفّح — والتشغيل يقصّ عند ٣٠ على أي حال
  if (dur > RING_SOUND_MAX_SEC + 1) return { ok: false, error: 'too_long' }
  const kind: RingSoundKind = input.kind === 'recording' ? 'recording' : 'upload'
  const name = str(input.name, 200).replace(/\s+/g, ' ').trim().slice(0, RING_SOUND_NAME_MAX)
    || (kind === 'recording' ? 'تسجيلي' : 'مقطعي')
  return {
    ok: true,
    sound: {
      id: ctx.id, ownerId: ctx.ownerId, name, url, kind,
      durationSec: Math.min(RING_SOUND_MAX_SEC, Math.round(dur * 10) / 10),
      size: Math.round(size), mime, at: ctx.now,
    },
  }
}

// ── 🔐 من يسمع ماذا ──────────────────────────────────────────────────────────

export const soundOf = (st: RingSoundState, id: string): RingSound | null =>
  st.sounds.find(s => s.id === id) || null

export const hasTrust = (st: RingSoundState, fromId: string, toId: string): boolean =>
  st.trust.some(t => t.fromId === fromId && t.toId === toId)

/** آخر طلبٍ لهذا الصوت من هذا المرسِل لهذا المستلَم */
export function latestConsent(st: RingSoundState, fromId: string, toId: string, soundId: string): RingConsent | null {
  let best: RingConsent | null = null
  for (const c of st.consents) {
    if (c.fromId !== fromId || c.toId !== toId || c.soundId !== soundId) continue
    if (!best || String(c.at) >= String(best.at)) best = c
  }
  return best
}

/**
 * **الحارس الوحيد**: هل يُسلَّم هذا الصوت لهذا المستلَم؟ الصوت موجودٌ ويملكه
 * المرسِل نفسه، والمستلَم وثق به دائماً أو وافق على هذا الصوت بعينه.
 */
export function canDeliver(st: RingSoundState, fromId: string, toId: string, soundId: string): boolean {
  if (!fromId || !toId || fromId === toId) return false
  const s = soundOf(st, soundId)
  if (!s || s.ownerId !== fromId) return false
  const c = latestConsent(st, fromId, toId, soundId)
  // رفضُ صوتٍ بعينه (أو سحبُه) يغلبُ الثقة الدائمة — لهذا الصوت وحده
  if (c && (c.status === 'refused' || c.status === 'revoked')) return false
  if (hasTrust(st, fromId, toId)) return true
  return !!c && c.status === 'approved'
}

export type RingResolution =
  | { kind: 'system'; profile: RingProfile }
  | { kind: 'custom'; url: string; name: string; durationSec: number }
  | { kind: 'default'; reason: 'missing' | 'pending' | 'refused' | 'not_requested' }

/** ماذا يسمع المستلَم لنداءٍ يحمل `soundId`؟ — رابطٌ فقط حين `canDeliver` */
export function resolveRing(st: RingSoundState, fromId: string, toId: string, soundId: string): RingResolution {
  const sys = systemProfileOf(soundId)
  if (sys) return { kind: 'system', profile: sys }
  const s = soundOf(st, soundId)
  if (!s || s.ownerId !== fromId) return { kind: 'default', reason: 'missing' }
  if (canDeliver(st, fromId, toId, soundId)) return { kind: 'custom', url: s.url, name: s.name, durationSec: s.durationSec }
  const c = latestConsent(st, fromId, toId, soundId)
  if (c?.status === 'pending') return { kind: 'default', reason: 'pending' }
  if (c?.status === 'refused') return { kind: 'default', reason: 'refused' }
  return { kind: 'default', reason: 'not_requested' }
}

// ── 📨 طلب تغيير الرنّة ─────────────────────────────────────────────────────

export type RequestOutcome = 'sent' | 'already_approved' | 'already_pending' | 'cooldown' | 'self' | 'missing'

/**
 * طلبٌ لكل مستلَم. من وثق بالمرسِل دائماً أو وافق على الصوت لا يُسأل مجدداً،
 * والمعلَّق لا يتكرّر، والمرفوض ينتظر المهلة — فلا يصير الطلب إزعاجاً.
 */
export function requestConsent(
  st: RingSoundState,
  opts: { fromId: string; fromName: string; toIds: string[]; soundId: string; now: number; newId: () => string },
): { state: RingSoundState; outcomes: Record<string, RequestOutcome>; created: RingConsent[] } {
  const outcomes: Record<string, RequestOutcome> = {}
  const created: RingConsent[] = []
  const s = soundOf(st, opts.soundId)
  const consents = [...st.consents]
  for (const toId of [...new Set(opts.toIds.filter(Boolean))]) {
    if (toId === opts.fromId) { outcomes[toId] = 'self'; continue }
    if (!s || s.ownerId !== opts.fromId) { outcomes[toId] = 'missing'; continue }
    const cur = { ...st, consents }
    if (canDeliver(cur, opts.fromId, toId, opts.soundId)) { outcomes[toId] = 'already_approved'; continue }
    const last = latestConsent(cur, opts.fromId, toId, opts.soundId)
    if (last?.status === 'pending') { outcomes[toId] = 'already_pending'; continue }
    if (last?.status === 'refused') {
      const t = Date.parse(last.decidedAt || last.at)
      if (Number.isFinite(t) && opts.now - t < RING_REREQUEST_COOLDOWN_MS) { outcomes[toId] = 'cooldown'; continue }
    }
    const c: RingConsent = {
      id: opts.newId(), fromId: opts.fromId, fromName: str(opts.fromName, 80), toId,
      soundId: opts.soundId, status: 'pending', at: new Date(opts.now).toISOString(),
    }
    consents.push(c)
    created.push(c)
    outcomes[toId] = 'sent'
  }
  return { state: capConsents({ ...st, consents }), outcomes, created }
}

export type ConsentDecision = 'always' | 'each' | 'refuse'

/** المستلَم وحده يقرّر طلباً موجَّهاً إليه */
export function decideConsent(
  st: RingSoundState,
  opts: { consentId: string; toId: string; decision: ConsentDecision; now: number },
): { state: RingSoundState; ok: boolean; error?: string } {
  const c = st.consents.find(x => x.id === opts.consentId)
  if (!c) return { state: st, ok: false, error: 'not_found' }
  if (c.toId !== opts.toId) return { state: st, ok: false, error: 'not_yours' }
  if (!['always', 'each', 'refuse'].includes(opts.decision)) return { state: st, ok: false, error: 'bad_decision' }
  const at = new Date(opts.now).toISOString()
  const status: ConsentStatus = opts.decision === 'refuse' ? 'refused' : 'approved'
  const consents = st.consents.map(x => x.id === c.id
    ? { ...x, status, decidedAt: at, ...(opts.decision === 'refuse' ? { mode: undefined } : { mode: opts.decision as ConsentMode }) }
    : x)
  let trust = st.trust
  if (opts.decision === 'always' && !hasTrust(st, c.fromId, c.toId)) {
    trust = [...trust, { fromId: c.fromId, fromName: c.fromName, toId: c.toId, at }]
  }
  // رفضُ صوتٍ بعينه لا يمسّ ثقةً دائمة سابقة بباقي أصواته — `canDeliver` يحجبه وحده
  return { state: { ...st, consents, trust }, ok: true }
}

/**
 * سحب الموافقة — من «رنّات زملائي». بلا `consentId` ⇒ كل ما وافق عليه من هذا
 * الزميل (الدائمة وكل صوتٍ بعينه). بمعرّفٍ ⇒ ذاك الصوت وحده.
 */
export function revokeConsent(
  st: RingSoundState, opts: { toId: string; fromId: string; consentId?: string; now: number },
): RingSoundState {
  const at = new Date(opts.now).toISOString()
  const hit = (c: RingConsent) => c.toId === opts.toId && c.fromId === opts.fromId
    && (!opts.consentId || c.id === opts.consentId) && (c.status === 'approved' || (!!opts.consentId && c.status === 'pending'))
  return {
    ...st,
    consents: st.consents.map(c => hit(c) ? { ...c, status: 'revoked' as const, decidedAt: at } : c),
    trust: opts.consentId ? st.trust : st.trust.filter(t => !(t.toId === opts.toId && t.fromId === opts.fromId)),
  }
}

// ── 📚 المكتبة ───────────────────────────────────────────────────────────────

export function addSound(st: RingSoundState, s: RingSound): RingSoundState {
  return { ...st, sounds: [...st.sounds, s] }
}

export function renameSound(st: RingSoundState, ownerId: string, soundId: string, name: string): { state: RingSoundState; ok: boolean } {
  const s = soundOf(st, soundId)
  const clean = str(name, 200).replace(/\s+/g, ' ').trim().slice(0, RING_SOUND_NAME_MAX)
  if (!s || s.ownerId !== ownerId || !clean) return { state: st, ok: false }
  return { state: { ...st, sounds: st.sounds.map(x => x.id === soundId ? { ...x, name: clean } : x) }, ok: true }
}

/** حذف صوتٍ يملكه — وطلباته تسقط معه، والافتراضي يعود لنغمة النظام */
export function removeSound(st: RingSoundState, ownerId: string, soundId: string): { state: RingSoundState; ok: boolean } {
  const s = soundOf(st, soundId)
  if (!s || s.ownerId !== ownerId) return { state: st, ok: false }
  const defaults = { ...st.defaults }
  if (defaults[ownerId] === soundId) delete defaults[ownerId]
  return {
    state: {
      ...st,
      sounds: st.sounds.filter(x => x.id !== soundId),
      consents: st.consents.filter(c => c.soundId !== soundId),
      defaults,
    },
    ok: true,
  }
}

/** الرنّة الافتراضية: صوتٌ يملكه أو نغمة نظام — `null` يعيدها لافتراض النظام */
export function setDefaultSound(st: RingSoundState, ownerId: string, soundId: string | null): { state: RingSoundState; ok: boolean } {
  const defaults = { ...st.defaults }
  if (!soundId) { delete defaults[ownerId]; return { state: { ...st, defaults }, ok: true } }
  const own = soundOf(st, soundId)
  if (!isSystemSoundId(soundId) && (!own || own.ownerId !== ownerId)) return { state: st, ok: false }
  defaults[ownerId] = soundId
  return { state: { ...st, defaults }, ok: true }
}

/** المحسوم الأقدم يسقط أولاً — المعلَّق والموافَق عليه لا يُمسّان قبل غيرهما */
export function capConsents(st: RingSoundState, cap = RING_CONSENTS_CAP): RingSoundState {
  if (st.consents.length <= cap) return st
  const rank = (c: RingConsent) => (c.status === 'pending' || c.status === 'approved' ? 1 : 0)
  const sorted = [...st.consents].sort((a, b) => rank(b) - rank(a) || String(b.at).localeCompare(String(a.at)))
  const keep = new Set(sorted.slice(0, cap).map(c => c.id))
  return { ...st, consents: st.consents.filter(c => keep.has(c.id)) }
}

// ── 👁️ ما يراه كلّ واحد ─────────────────────────────────────────────────────

export interface OutgoingView {
  /** من وافق على كل أصواتي دائماً */
  trustedBy: string[]
  consents: { id: string; toId: string; soundId: string; status: ConsentStatus; mode?: ConsentMode; at: string }[]
}

/** مكتبتي وحالة طلباتي — للمالك وحده (بالروابط: هي أصواته) */
export function libraryFor(st: RingSoundState, ownerId: string): { sounds: RingSound[]; defaultId: string | null; outgoing: OutgoingView } {
  return {
    sounds: st.sounds.filter(s => s.ownerId === ownerId).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    defaultId: st.defaults[ownerId] || null,
    outgoing: {
      trustedBy: st.trust.filter(t => t.fromId === ownerId).map(t => t.toId),
      consents: st.consents.filter(c => c.fromId === ownerId)
        .map(c => ({ id: c.id, toId: c.toId, soundId: c.soundId, status: c.status, mode: c.mode, at: c.at })),
    },
  }
}

export type RecipientStatus = 'system' | 'approved' | 'pending' | 'refused' | 'none'

/** حالة صوتٍ عند زميلٍ بعينه — كما يراها المنادي قبل الإرسال */
export function recipientStatus(out: OutgoingView, toId: string, soundId: string): RecipientStatus {
  if (isSystemSoundId(soundId)) return 'system'
  let last: OutgoingView['consents'][number] | null = null
  for (const c of out.consents) if (c.toId === toId && c.soundId === soundId && (!last || c.at >= last.at)) last = c
  if (last?.status === 'refused') return 'refused'
  if (last?.status === 'revoked') return 'none'
  if (out.trustedBy.includes(toId)) return 'approved'
  if (!last) return 'none'
  return last.status
}

export interface InboxItem {
  id: string; fromId: string; fromName: string; soundId: string; soundName: string
  durationSec: number; kind: RingSoundKind; status: ConsentStatus; mode?: ConsentMode; at: string
}
export interface InboxView {
  pending: InboxItem[]
  approved: InboxItem[]
  trust: { fromId: string; fromName: string; at: string }[]
}

/** ما وصلني — **بلا روابط**: المعاينة تمرّ بالخادم لطلبٍ بعينه */
export function inboxFor(st: RingSoundState, toId: string): InboxView {
  const items: InboxItem[] = []
  for (const c of st.consents) {
    if (c.toId !== toId) continue
    const s = soundOf(st, c.soundId)
    if (!s) continue
    items.push({
      id: c.id, fromId: c.fromId, fromName: c.fromName, soundId: c.soundId, soundName: s.name,
      durationSec: s.durationSec, kind: s.kind, status: c.status, mode: c.mode, at: c.at,
    })
  }
  const byNew = (a: InboxItem, b: InboxItem) => String(b.at).localeCompare(String(a.at))
  // الطلب الأحدث لكل (مرسِل، صوت) وحده — طلبٌ أُعيد بعد رفضٍ لا يظهر مرّتين
  const latest = new Map<string, InboxItem>()
  for (const it of items.sort(byNew)) { const k = `${it.fromId}|${it.soundId}`; if (!latest.has(k)) latest.set(k, it) }
  const uniq = [...latest.values()]
  return {
    pending: uniq.filter(i => i.status === 'pending'),
    approved: uniq.filter(i => i.status === 'approved'),
    trust: st.trust.filter(t => t.toId === toId).map(t => ({ fromId: t.fromId, fromName: t.fromName, at: t.at })),
  }
}

/** كل ما يحقّ لي سماعه الآن — يُخبّأ في المتصفّح فيرنّ الصوت فوراً بلا انتظار شبكة */
export function deliverableFor(st: RingSoundState, toId: string): { fromId: string; soundId: string; url: string; durationSec: number }[] {
  return st.sounds
    .filter(s => canDeliver(st, s.ownerId, toId, s.id))
    .map(s => ({ fromId: s.ownerId, soundId: s.id, url: s.url, durationSec: s.durationSec }))
}

/** رابط المعاينة لطلبٍ موجَّهٍ إليّ (أيّاً كانت حالته) — أو لصوتي أنا */
export function previewUrlFor(st: RingSoundState, viewerId: string, consentId: string): string | null {
  const c = st.consents.find(x => x.id === consentId)
  if (!c || c.toId !== viewerId) return null
  return soundOf(st, c.soundId)?.url || null
}

/** المعرّف الذي يُرسَل مع النداء — الافتراضي إن لم يُختر، ولا شيء = رنّة النظام حسب الإلحاح */
export function ringSoundForSend(picked: string | null | undefined, defaultId: string | null | undefined): string | undefined {
  const v = picked || defaultId || ''
  return v ? v : undefined
}

export const RING_ERROR_AR: Record<string, string> = {
  get library_full() { return aT('assistRing.k5', { v1: RING_SOUND_MAX_PER_OWNER }) },
  get bad_url() { return aT('assistRing.k6') },
  get audio_only() { return aT('assistRing.k7') },
  get too_big() { return aT('assistRing.k8', { v1: RING_SOUND_MAX_MB }) },
  get too_long() { return aT('assistRing.k9', { v1: RING_SOUND_MAX_SEC }) },
  get bad_duration() { return aT('assistRing.k10') },
  get bad_size() { return aT('assistRing.k11') },
  get unreachable() { return aT('assistRing.k12') },
  get unauthorized() { return aT('assistRing.k13') },
  get not_found() { return aT('assistRing.k14') },
  get not_yours() { return aT('assistRing.k15') },
  get read_failed() { return aT('assistRing.k16') },
  get write_failed() { return aT('assistRing.k17') },
  get not_configured() { return aT('assistRing.k18') },
}
export const ringErrorAr = (code: string | undefined): string => RING_ERROR_AR[String(code || '')] || aT('assistRing.k19')

// ── 🎚️ تجهيز المقطع: WAV أحادي موحَّد ───────────────────────────────────────
// كل تسجيلٍ أو مقطعٍ مرفوع يُقصّ عند ٣٠ ثانية ويُحوَّل في المتصفّح إلى WAV أحادي
// ٢٢٫٠٥ كيلوهرتز قبل الرفع. لماذا؟ تسجيل كروم `webm/opus` وتسجيل سفاري `mp4/aac`
// لا يُفكّ كلٌّ منهما على كل جهاز — والـWAV يُفكّ في كل متصفّح. و٣٠ ثانية منه
// ≈ ١٫٣ ميجا: تحت سقف الملف ومسار الرفع العادي معاً، فالحدّ حقيقيٌّ لا ادّعاء.

export const RING_WAV_RATE = 22050
/** أكبر ملفٍّ يُقبل **قبل** التجهيز (أغنية كاملة مثلاً) — يُقصّ بعدها */
export const RING_INPUT_MAX_BYTES = 20 * 1024 * 1024

/** PCM ١٦-بت أحادي ⇒ ملف WAV كامل (ترويسة ٤٤ بايت) */
export function encodeWavMono(samples: Float32Array, sampleRate = RING_WAV_RATE): Uint8Array {
  const n = samples.length
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE')
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const x = Math.max(-1, Math.min(1, samples[i] || 0))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return new Uint8Array(buf)
}

/** تلاشٍ خطّي في آخر المقطع المقصوص — لا طقطقة عند الحلقة */
export function fadeOutTail(samples: Float32Array, sampleRate: number, sec = 0.25): Float32Array {
  const len = Math.min(samples.length, Math.floor(sampleRate * sec))
  const out = samples.slice()
  for (let i = 0; i < len; i++) out[out.length - len + i] *= 1 - (i + 1) / len
  return out
}
