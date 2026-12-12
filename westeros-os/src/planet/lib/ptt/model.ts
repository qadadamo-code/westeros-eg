// i18n-keep-file: CSV export headers (document), shoot messages posted to the channel and the default team channel record stay Arabic; UI labels use the assist part
import { aT } from '@planet/lib/assistI18n'
import '@planet/i18n/parts/assist.ar.common'
import '@planet/i18n/parts/assist.ar.ptt'
// 📻 «الووكي توكي» — اللاسلكي (اضغط وتكلّم). **منطقٌ خالص** يُختبر بلا شبكة
// (`scratchpad/ptt-test.ts`): من يدخل أي قناة، وماذا يرى، ومتى تُمسح المقاطع،
// وكيف تُشتقّ أسماء القنوات المختومة — ومن يتكلّم الآن (الدور)، ومن يحادث من
// مباشرةً، والأدوار والكتم والحظر، والتفاعلات، وقنوات التصوير، وطابور الإرسال.
//
// المبدأ: **العضوية تُقرَّر على الخادم وحده**. الحسابات الخارجية (ضيوف · عملاء
// محتملون · متقدّمون) لا ترى إلا قنواتٍ من نوع `external` شاركتها الإدارة معهم
// صراحةً — وقنوات الفريق غير موجودة بالنسبة لهم أصلاً. وفي القنوات الخارجية
// يظهر الموظف باسمه الأول وحده، ولا يصل أحداً معرّفُ أحد.
//
// 🧱 **التوافق**: كل حقلٍ جديد اختياري — القنوات والمقاطع المحفوظة قبل هذه
// الترقية تُقرأ كما هي (مقطعٌ بلا `type` = صوت، وقناةٌ بلا أدوار = أعضاء عاديون).

export const PTT_MAX_CLIP_MS = 60_000
export const PTT_MIN_CLIP_MS = 400
export const PTT_MAX_BYTES = 1_500_000
export const PTT_MIN_BYTES = 600
export const PTT_DEFAULT_RETENTION = 30
export const PTT_MIN_RETENTION = 1
export const PTT_MAX_RETENTION = 365
/** آخر ما يُعرض من سجلّ القناة */
export const PTT_HISTORY = 120
/** سقف شبكة البثّ الحيّ — ما فوقه يصله المقطع المسجَّل فوراً بدل الصوت الحيّ */
export const PTT_MESH_MAX = 8
export const PTT_MAX_CHANNELS = 60
export const PTT_AUDIT_CAP = 1000
/** التنبيه الطارئ يرنّ لمن لم يسمعه خلال هذه المدّة */
export const PTT_ALERT_WINDOW_MS = 30 * 60_000
export const PTT_MAX_IMAGE = 2_500_000
export const PTT_MAX_TEXT = 1000

export type ExtKind = 'guest' | 'prospect' | 'applicant'
export const EXT_KINDS: ExtKind[] = ['guest', 'prospect', 'applicant']
export const EXT_LABEL: Record<ExtKind, string> = { get guest() { return aT('assistPtt.k0') }, get prospect() { return aT('assistPtt.k1') }, get applicant() { return aT('assistPtt.k2') } }

export type PttActor =
  | { kind: 'emp'; id: string; name: string; dept?: string; mgmt: boolean; restricted: boolean }
  | { kind: ExtKind; id: string; name: string }

export const actorKey = (a: { kind: string; id: string }) => `${a.kind}:${a.id}`
export const isExternalActor = (a: PttActor) => a.kind !== 'emp'
export const canManage = (a: PttActor) => a.kind === 'emp' && a.mgmt
export const canEmergency = canManage

/** `direct` = محادثةٌ مباشرة (١:١ أو مجموعة سريعة) — لا تُنشأ من لوحة الإدارة، تُشتقّ من `data/direct.json` */
export type ChannelKind = 'team' | 'dept' | 'custom' | 'external' | 'direct'
export const CHANNEL_KIND_LABEL: Record<ChannelKind, string> = {
  get team() { return aT('assistPtt.k3') }, get dept() { return aT('assistPtt.k4') }, get custom() { return aT('assistPtt.k5') }, get external() { return aT('assistPtt.k6') }, get direct() { return aT('assistPtt.k7') },
}

/** 🎭 أدوار القناة: المالك والمشرف يديران، والمستمع لا يتكلّم. العضو العادي بلا سطر */
export type ChannelRole = 'owner' | 'mod' | 'member' | 'listen'
export const ROLE_LABEL: Record<ChannelRole, string> = { get owner() { return aT('assistPtt.k8') }, get mod() { return aT('assistPtt.k9') }, get member() { return aT('assistPtt.k10') }, get listen() { return aT('assistPtt.k11') } }
/** 🎨 ألوان القنوات (أسماءٌ ثابتة تُترجم لأصناف في الواجهة — لا CSS حرّ من المستخدم) */
export const CHANNEL_COLORS = ['violet', 'indigo', 'sky', 'teal', 'emerald', 'amber', 'orange', 'rose', 'fuchsia', 'slate'] as const
export type ChannelColor = (typeof CHANNEL_COLORS)[number]

/** 🎬 قناةٌ مربوطة بجلسة تصوير */
export interface ShootLink {
  id: string
  client: string
  type?: string
  date?: string
  time?: string
  endTime?: string
  location?: string
  lat?: number
  lng?: number
  /** لحظة انتهاء التصوير كما رآها الخادم — منها تُحسب الأرشفة التلقائية */
  closedAt?: string
  auto?: boolean
}

export interface PttChannel {
  id: string
  name: string
  emoji: string
  kind: ChannelKind
  /** لقناة القسم */
  dept?: string
  /** موظفون بأسمائهم (المخصّصة والخارجية، وإضافاتٌ على القسم) */
  members: string[]
  /** للقناة الخارجية وحدها: أنواعٌ كاملة (`all`) أو حساباتٌ بأعيانها (`guest:g-…`) */
  ext: { all: ExtKind[]; ids: string[] }
  retentionDays: number
  archived?: boolean
  createdAt: string
  createdBy: string
  updatedAt: string
  // ── إضافاتٌ اختيارية (القنوات القديمة بلا أيٍّ منها تعمل كما هي) ──
  color?: ChannelColor
  /** وصفٌ وقواعد تظهر للأعضاء */
  desc?: string
  rules?: string
  /** 🔑 قناةٌ بكلمة سر: يراها كل موظف (غير مقيَّد) مقفلةً، ويدخلها من يعرف الكلمة (`s` ملح · `h` scrypt) */
  pwd?: { s: string; h: string }
  /** 🙋 يقبل طلبات الانضمام (للمخصّصة) */
  joinable?: boolean
  /** أدوارٌ بمفتاح الفاعل (`emp:…` · `guest:…`) */
  roles?: Record<string, ChannelRole>
  /** ⛔ محظورون: مفتاح ⇒ حتى (ISO) أو '' للأبد. الطرد = حظرٌ مؤقّت */
  bans?: Record<string, string>
  /** ✍️ التفريغ النصّي بالذكاء الاصطناعي مسموحٌ في هذه القناة (الإدارة تفعّله) */
  transcribe?: boolean
  shoot?: ShootLink
  /** 🗄️ تُؤرشف تلقائياً بعد هذه اللحظة (قنوات التصوير) — أرشفةٌ لا حذف */
  autoArchiveAt?: string
  /** للمحادثات المباشرة وحدها (مشتقّة، لا تُحفظ في ملف القنوات) */
  keys?: string[]
}

/** 💬 محادثةٌ مباشرة — مفاتيح أطرافها لا تغادر الخادم */
export interface PttDirect {
  id: string
  keys: string[]
  /** أسماء الأطراف كما سُجّلت عند الإنشاء (للعرض وحده) */
  names: Record<string, string>
  emp: Record<string, boolean>
  /** اسم المجموعة السريعة (اختياري) */
  title?: string
  createdAt: string
  createdBy: string
}

export type MsgType = 'audio' | 'text' | 'image' | 'loc'

export interface PttClipMeta {
  id: string
  ch: string
  /** مفتاح الفاعل — لا يغادر الخادم */
  by: string
  name: string
  /** موظفٌ؟ (لاختصار اسمه لمشاهدٍ خارجي) */
  emp: boolean
  at: string
  ms: number
  bytes: number
  mime: string
  ext: string
  prio?: boolean
  // ── إضافاتٌ اختيارية: المقاطع القديمة بلا أيٍّ منها تبقى صوتاً عادياً ──
  type?: MsgType
  /** نصّ الرسالة النصّية · أو التفريغ/الترجمة الحيّة لمقطعٍ صوتي */
  text?: string
  /** مصدر النصّ مع المقطع: ترجمةٌ حيّة من المتصفّح أو تفريغٌ بالذكاء الاصطناعي */
  cap?: 'live' | 'ai'
  /** 〰️ قمم الموجة (٠–٢٥٥) — سلسلة hex بطول زوجي */
  peaks?: string
  /** ✂️ صمتُ البداية والنهاية بالمللي ثانية — يُتخطّى عند التشغيل (لا قصّ للملف) */
  trim?: [number, number]
  /** 🔊 تكبيرٌ للتطبيع عند التشغيل (٠٫٥–٤) */
  gain?: number
  /** ↩️ ردٌّ على رسالة */
  reply?: string
  loc?: { lat: number; lng: number; acc?: number }
  img?: { w: number; h: number }
}

/** `star` مفضّلتي · `un` علّمتُها «غير مسموعة» صراحةً (تغلب الأرضية) */
export interface PttReadState { floor?: string; heard: string[]; star?: string[]; un?: string[] }
export type PttReads = Record<string, PttReadState>

export interface PttAudit { at: string; by: string; action: string; target: string; detail?: string }

// ── 🧹 تطبيع ─────────────────────────────────────────────────────────────────
const CTRL = new RegExp('[\\u0000-\\u001F\\u007F]', 'g')
export const cleanText = (s: unknown, max: number) => String(s ?? '').replace(CTRL, '').trim().slice(0, max)
export const isSafeId = (s: unknown) => /^[a-z0-9][a-z0-9-]{1,40}$/.test(String(s || ''))
export const isDirectId = (s: unknown) => /^d[a-f0-9]{20}$/.test(String(s || ''))
const EXT_KEY = /^(guest|prospect|applicant):[A-Za-z0-9_-]{2,64}$/
const EMP_ID = /^[A-Za-z0-9_-]{1,64}$/
export const ANY_KEY = /^(emp:[A-Za-z0-9_-]{1,64}|(guest|prospect|applicant):[A-Za-z0-9_-]{2,64})$/
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/
const HM_RE = /^\d{1,2}:\d{2}$/

export const clampRetention = (v: unknown) => {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return PTT_DEFAULT_RETENTION
  return Math.min(PTT_MAX_RETENTION, Math.max(PTT_MIN_RETENTION, n))
}

export function normalizeChannel(raw: any, fallback: { id: string; by: string; now: string }): PttChannel | null {
  if (!raw || typeof raw !== 'object') return null
  const id = isSafeId(raw.id) ? String(raw.id) : fallback.id
  const kind: ChannelKind = ['team', 'dept', 'custom', 'external'].includes(raw.kind) ? raw.kind : 'custom'
  const name = cleanText(raw.name, 40)
  if (!name) return null
  const dept = kind === 'dept' ? cleanText(raw.dept, 60) : undefined
  if (kind === 'dept' && !dept) return null
  const members = Array.isArray(raw.members)
    ? [...new Set(raw.members.map((x: unknown) => String(x || '')).filter((x: string) => EMP_ID.test(x)))].slice(0, 500) as string[]
    : []
  const extAll = kind === 'external' && Array.isArray(raw.ext?.all) ? EXT_KINDS.filter(k => raw.ext.all.includes(k)) : []
  const extIds = kind === 'external' && Array.isArray(raw.ext?.ids)
    ? [...new Set(raw.ext.ids.map((x: unknown) => String(x || '').trim()).filter((x: string) => EXT_KEY.test(x)))].slice(0, 2000) as string[]
    : []
  return {
    id, name, kind,
    emoji: cleanText(raw.emoji, 4) || (kind === 'external' ? '🌍' : kind === 'dept' ? '🏢' : kind === 'team' ? '📣' : '📻'),
    ...(dept ? { dept } : {}),
    members,
    ext: { all: extAll, ids: extIds },
    retentionDays: clampRetention(raw.retentionDays),
    ...(raw.archived === true ? { archived: true } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fallback.now,
    createdBy: cleanText(raw.createdBy, 80) || fallback.by,
    updatedAt: fallback.now,
    ...normalizeExtras(raw, kind),
  }
}

function normalizeExtras(raw: any, kind: ChannelKind): Partial<PttChannel> {
  const out: Partial<PttChannel> = {}
  if ((CHANNEL_COLORS as readonly string[]).includes(raw.color)) out.color = raw.color
  const desc = cleanText(raw.desc, 300); if (desc) out.desc = desc
  const rules = cleanText(raw.rules, 600); if (rules) out.rules = rules
  if (kind === 'custom' && raw.pwd && /^[a-f0-9]{16,64}$/.test(String(raw.pwd.s)) && /^[a-f0-9]{32,128}$/.test(String(raw.pwd.h))) out.pwd = { s: raw.pwd.s, h: raw.pwd.h }
  if (kind === 'custom' && raw.joinable === true) out.joinable = true
  if (raw.roles && typeof raw.roles === 'object') {
    const roles = Object.fromEntries(Object.entries(raw.roles).filter(([k, v]) => ANY_KEY.test(k) && ['owner', 'mod', 'listen'].includes(String(v))).slice(0, 500)) as Record<string, ChannelRole>
    if (Object.keys(roles).length) out.roles = roles
  }
  if (raw.bans && typeof raw.bans === 'object') {
    const bans = Object.fromEntries(Object.entries(raw.bans).filter(([k, v]) => ANY_KEY.test(k) && typeof v === 'string' && (v === '' || !Number.isNaN(Date.parse(v as string)))).slice(0, 1000)) as Record<string, string>
    if (Object.keys(bans).length) out.bans = bans
  }
  if (raw.transcribe === true) out.transcribe = true
  if (raw.shoot && typeof raw.shoot === 'object' && /^[A-Za-z0-9_-]{1,64}$/.test(String(raw.shoot.id))) {
    const sh = raw.shoot
    const num = (v: unknown, lim: number) => { const n = Number(v); return v !== undefined && v !== null && v !== '' && Number.isFinite(n) && Math.abs(n) <= lim ? Math.round(n * 1e5) / 1e5 : undefined }
    const lat = num(sh.lat, 90), lng = num(sh.lng, 180)
    out.shoot = {
      id: String(sh.id), client: cleanText(sh.client, 80) || 'تصوير',
      ...(cleanText(sh.type, 60) ? { type: cleanText(sh.type, 60) } : {}),
      ...(YMD_RE.test(String(sh.date || '')) ? { date: String(sh.date) } : {}),
      ...(HM_RE.test(String(sh.time || '')) ? { time: String(sh.time) } : {}),
      ...(HM_RE.test(String(sh.endTime || '')) ? { endTime: String(sh.endTime) } : {}),
      ...(cleanText(sh.location, 160) ? { location: cleanText(sh.location, 160) } : {}),
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
      ...(typeof sh.closedAt === 'string' && !Number.isNaN(Date.parse(sh.closedAt)) ? { closedAt: sh.closedAt } : {}),
      ...(sh.auto === true ? { auto: true } : {}),
    }
  }
  if (typeof raw.autoArchiveAt === 'string' && !Number.isNaN(Date.parse(raw.autoArchiveAt))) out.autoArchiveAt = raw.autoArchiveAt
  return out
}

/** القناة الافتراضية حين لا يوجد شيءٌ محفوظ — قناة الفريق كلّه (حقيقية، تُحفظ عند أوّل تعديل) */
export const DEFAULT_CHANNELS = (now: string): PttChannel[] => [{
  id: 'team', name: 'الفريق كلّه', emoji: '📣', kind: 'team', members: [], ext: { all: [], ids: [] },
  retentionDays: PTT_DEFAULT_RETENTION, createdAt: now, createdBy: 'system', updatedAt: now,
}]

export function readChannels(raw: unknown, now: string): PttChannel[] {
  if (!Array.isArray(raw)) return DEFAULT_CHANNELS(now)
  const out: PttChannel[] = []
  for (const r of raw) {
    const c = normalizeChannel(r, { id: '', by: '', now })
    if (c && c.id && !out.some(x => x.id === c.id)) out.push({ ...c, updatedAt: typeof (r as any)?.updatedAt === 'string' ? (r as any).updatedAt : now })
  }
  return out
}

// ── 🔐 العضوية ───────────────────────────────────────────────────────────────
const untilActive = (until: string | undefined, nowIso: string) => until !== undefined && (until === '' || until > nowIso)
export const isBanned = (ch: Pick<PttChannel, 'bans'>, a: { kind: string; id: string }, nowIso: string) => untilActive(ch.bans?.[actorKey(a)], nowIso)

export function canAccess(ch: PttChannel | null | undefined, a: PttActor, nowIso?: string): boolean {
  if (!ch || ch.archived) return false
  // 💬 المباشرة: أطرافها وحدهم — ولا حتى الإدارة تتنصّت
  if (ch.kind === 'direct') return !!ch.keys?.includes(actorKey(a))
  if (a.kind === 'emp' && a.mgmt) return true
  if (isBanned(ch, a, nowIso || new Date().toISOString())) return false
  if (a.kind === 'emp') {
    if (ch.members.includes(a.id)) return true
    // 🧰 الفريلانسر والمورّد: بأسمائهم وحدها — لا قناة الفريق ولا القسم تلقائياً
    if (a.restricted) return false
    if (ch.kind === 'team') return true
    if (ch.kind === 'dept') return !!a.dept && a.dept === ch.dept
    return false
  }
  // 🌍 الخارجي: القناة الخارجية المشتركة معه صراحةً **وحدها**
  if (ch.kind !== 'external') return false
  return ch.ext.all.includes(a.kind) || ch.ext.ids.includes(actorKey(a))
}

export const visibleChannels = (list: PttChannel[], a: PttActor, nowIso?: string) => list.filter(c => canAccess(c, a, nowIso))

/** 🔑 قنواتٌ يراها الموظف «مقفلة» ليطلب دخولها: بكلمة سر أو تقبل الطلبات — لا الخارجي ولا المقيَّد */
export function lockedChannels(list: PttChannel[], a: PttActor, nowIso?: string): PttChannel[] {
  if (a.kind !== 'emp' || a.restricted) return []
  const now = nowIso || new Date().toISOString()
  return list.filter(c => !c.archived && c.kind === 'custom' && (c.pwd || c.joinable) && !canAccess(c, a, now) && !isBanned(c, a, now))
}

// ── 🎭 الأدوار والإشراف ──────────────────────────────────────────────────────
export function roleOf(ch: PttChannel, a: PttActor, nowIso?: string): ChannelRole | null {
  if (!canAccess(ch, a, nowIso)) return null
  if (ch.kind === 'direct') return 'member'
  if (a.kind === 'emp' && a.mgmt) return 'owner'
  const r = ch.roles?.[actorKey(a)]
  // الخارجي لا يكون مالكاً ولا مشرفاً مهما كُتب
  if (a.kind !== 'emp' && (r === 'owner' || r === 'mod')) return 'member'
  return r || 'member'
}
export const canModerate = (ch: PttChannel, a: PttActor, nowIso?: string) => {
  const r = roleOf(ch, a, nowIso)
  return ch.kind !== 'direct' && (r === 'owner' || r === 'mod')
}
/** أولوية الكلام: المالك/الإدارة ٢ · المشرف ١ · العضو ٠ (والطارئ ٣ يضيفه المُرسِل) */
export function talkPriority(ch: PttChannel, a: PttActor, nowIso?: string): number {
  const r = roleOf(ch, a, nowIso)
  return r === 'owner' ? 2 : r === 'mod' ? 1 : 0
}
export const isMutedIn = (st: Pick<ChannelState, 'mutes'> | null | undefined, key: string, nowIso: string) => untilActive(st?.mutes?.[key], nowIso)

/** 🎙️ هل يتكلّم/يكتب؟ عضوٌ غير مكتوم وليس «استماعاً فقط» */
export function canTalk(ch: PttChannel, a: PttActor, st: Pick<ChannelState, 'mutes'> | null | undefined, nowIso: string): boolean {
  const r = roleOf(ch, a, nowIso)
  if (!r || r === 'listen') return false
  if (r === 'owner') return true
  return !isMutedIn(st, actorKey(a), nowIso)
}

/** مدّة كتمٍ/طرد مقصوصة: دقائق ١..٤٣٢٠٠ (٣٠ يوماً)، أو ٠ = للأبد */
export function untilFrom(minutes: unknown, nowMs: number): string {
  const n = Math.round(Number(minutes))
  if (!Number.isFinite(n) || n <= 0) return ''
  return new Date(nowMs + Math.min(43_200, Math.max(1, n)) * 60_000).toISOString()
}

/** اسم المتكلّم كما يراه هذا المشاهد: الموظف باسمه الأول وحده لمشاهدٍ خارجي أو في قناةٍ خارجية */
export const firstName = (s: unknown) => String(s || '').trim().split(/\s+/)[0]?.slice(0, 30) || ''
export function speakerNameFor(clip: Pick<PttClipMeta, 'name' | 'emp'>, viewer: PttActor, ch: Pick<PttChannel, 'kind'>): string {
  if (clip.emp && (viewer.kind !== 'emp' || ch.kind === 'external')) return firstName(clip.name) || aT('assistPtt.k12')
  return String(clip.name || '').slice(0, 60)
}
/** اسمي داخل القناة (الشبكة الحيّة والمقاطع) */
export function myNameIn(ch: Pick<PttChannel, 'kind'>, a: PttActor): string {
  if (a.kind === 'emp' && ch.kind === 'external') return firstName(a.name) || aT('assistPtt.k13')
  return String(a.name || '').slice(0, 60) || aT('assistPtt.k14')
}

// ── 🗂️ حالة القناة المتغيّرة (ملفٌّ لكل قناة) ────────────────────────────────
export const REACTIONS = ['👍', '✅', '❤️', '😂', '👀', '🙏', '🔥', '❌'] as const
export interface ChannelState {
  /** مكتومون: مفتاح ⇒ حتى ('' للأبد) */
  mutes: Record<string, string>
  pinned?: { text: string; at: string; by: string; clip?: string }
  /** طلبات انضمام معلّقة */
  requests: { key: string; name: string; at: string }[]
  /** تفاعلات: مقطع ⇒ رمز ⇒ بصمات المتفاعلين (معتمة) */
  reactions: Record<string, Record<string, string[]>>
  /** إقرار التنبيه الطارئ: مقطع ⇒ بصمة ⇒ اسم ولحظة */
  acks: Record<string, Record<string, { n: string; at: string }>>
  /** مشتركو «كل الرسائل» للإشعار (مفاتيح موظفين) */
  subs: string[]
}
export const emptyState = (): ChannelState => ({ mutes: {}, requests: [], reactions: {}, acks: {}, subs: [] })
export function readState(raw: unknown): ChannelState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as any
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {})
  return {
    mutes: Object.fromEntries(Object.entries(obj(r.mutes)).filter(([k, v]) => ANY_KEY.test(k) && typeof v === 'string')) as Record<string, string>,
    ...(r.pinned && typeof r.pinned.text === 'string' && r.pinned.text.trim() ? { pinned: { text: cleanMessage(r.pinned.text, 600), at: String(r.pinned.at || ''), by: cleanText(r.pinned.by, 60), ...(isClipId(r.pinned.clip) ? { clip: r.pinned.clip } : {}) } } : {}),
    requests: Array.isArray(r.requests) ? r.requests.filter((x: any) => x && ANY_KEY.test(String(x.key))).map((x: any) => ({ key: String(x.key), name: cleanText(x.name, 60), at: String(x.at || '') })).slice(-100) : [],
    reactions: obj(r.reactions),
    acks: obj(r.acks),
    subs: Array.isArray(r.subs) ? r.subs.filter((x: unknown) => ANY_KEY.test(String(x))).slice(0, 2000) : [],
  }
}

/** تفاعلٌ واحد لكل شخص لكل رمز — تبديل */
export function toggleReaction(st: ChannelState, clip: string, emoji: string, tag: string): ChannelState {
  if (!isClipId(clip) || !(REACTIONS as readonly string[]).includes(emoji)) return st
  const per = { ...(st.reactions[clip] || {}) }
  const list = new Set(per[emoji] || [])
  if (list.has(tag)) list.delete(tag); else list.add(tag)
  if (list.size) per[emoji] = [...list].slice(0, 500); else delete per[emoji]
  const reactions = { ...st.reactions }
  if (Object.keys(per).length) reactions[clip] = per; else delete reactions[clip]
  return { ...st, reactions }
}
export function reactionsView(st: ChannelState | null | undefined, clip: string, myTag: string): { e: string; n: number; me: boolean }[] {
  const per = st?.reactions?.[clip]
  if (!per) return []
  return REACTIONS.filter(e => Array.isArray(per[e]) && per[e].length).map(e => ({ e, n: per[e].length, me: per[e].includes(myTag) }))
}
/** تنظيف حالةٍ من مقاطع حُذفت (احتفاظ/حذف) — لا يكبر الملف للأبد */
export function pruneState(st: ChannelState, liveIds: Set<string>): ChannelState {
  const keep = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([k]) => liveIds.has(k)))
  const pinned = st.pinned ? (st.pinned.clip && !liveIds.has(st.pinned.clip) ? { text: st.pinned.text, at: st.pinned.at, by: st.pinned.by } : st.pinned) : undefined
  return { ...st, reactions: keep(st.reactions), acks: keep(st.acks), ...(pinned ? { pinned } : {}) }
}

// ── 🧾 العرض ──────────────────────────────────────────────────────────────────
export interface ClipView {
  id: string; name: string; at: string; ms: number; prio: boolean; mine: boolean; heard: boolean
  /** 👤 مفتاح المتكلّم الموظف فقط (`emp:<id>`) — لصورته؛ الخارجي لا يُكشف مفتاحه */
  u?: string
  type: MsgType
  text?: string; cap?: 'live' | 'ai'; peaks?: string; trim?: [number, number]; gain?: number; reply?: string
  loc?: { lat: number; lng: number; acc?: number }; img?: { w: number; h: number }
  rx?: { e: string; n: number; me: boolean }[]
  star?: boolean
  /** الطارئ: عدد من أقرّ · وهل أقررتُ · وأسماؤهم (للمشرفين) */
  acks?: number; acked?: boolean; ackBy?: { n: string; at: string }[]
}
export function projectClip(c: PttClipMeta, viewer: PttActor, ch: PttChannel, reads: PttReadState | undefined, extra?: { st?: ChannelState | null; myTag?: string; mod?: boolean }): ClipView {
  const mine = c.by === actorKey(viewer)
  const type: MsgType = c.type === 'text' || c.type === 'image' || c.type === 'loc' ? c.type : 'audio'
  const v: ClipView = {
    id: c.id, name: speakerNameFor(c, viewer, ch), at: c.at, ms: c.ms, prio: !!c.prio, mine,
    heard: mine || isHeard(c, reads), type,
  }
  // 🔒 للموظف المشاهِد وحده — الضيف/الخارجي لا يرى معرّف متكلّمٍ أبداً
  if (viewer.kind === 'emp' && typeof c.by === 'string' && c.by.startsWith('emp:')) v.u = c.by
  if (c.text) v.text = c.text
  if (c.cap) v.cap = c.cap
  if (c.peaks && isPeaks(c.peaks)) v.peaks = c.peaks
  if (Array.isArray(c.trim) && c.trim.length === 2) v.trim = c.trim
  if (typeof c.gain === 'number') v.gain = c.gain
  if (c.reply && isClipId(c.reply)) v.reply = c.reply
  if (c.loc) v.loc = c.loc
  if (c.img) v.img = c.img
  if (reads?.star?.includes(c.id)) v.star = true
  if (extra?.st && extra.myTag) {
    const rx = reactionsView(extra.st, c.id, extra.myTag)
    if (rx.length) v.rx = rx
    if (c.prio) {
      const acks = extra.st.acks?.[c.id] || {}
      v.acks = Object.keys(acks).length
      v.acked = !!acks[extra.myTag]
      if (extra.mod) v.ackBy = Object.values(acks).slice(0, 200)
    }
  }
  return v
}

/** 〰️ قمم الموجة: hex زوجيّ ٨..١٩٢ حرفاً */
export const isPeaks = (s: unknown) => typeof s === 'string' && s.length >= 8 && s.length <= 192 && s.length % 2 === 0 && /^[0-9a-f]+$/.test(s)
export function peaksToArray(s: string | undefined): number[] {
  if (!s || !isPeaks(s)) return []
  const out: number[] = []
  for (let i = 0; i < s.length; i += 2) out.push(parseInt(s.slice(i, i + 2), 16) / 255)
  return out
}
export function arrayToPeaks(v: number[]): string {
  return v.slice(0, 96).map(x => Math.round(Math.max(0, Math.min(1, Number(x) || 0)) * 255).toString(16).padStart(2, '0')).join('')
}
/** يضغط مستوياتٍ كثيرة إلى `n` قمّة (الأعلى في كل خانة) */
export function downsample(levels: number[], n = 64): number[] {
  if (!levels.length) return []
  if (levels.length <= n) return levels.slice()
  const out: number[] = []
  const step = levels.length / n
  for (let i = 0; i < n; i++) {
    let m = 0
    for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) m = Math.max(m, levels[j] || 0)
    out.push(m)
  }
  return out
}
/** ✂️ قصّ الصمت مقصوص: بدايةٌ ≥٠ ونهايةٌ ≤ المدّة، وبينهما ٣٠٠ms على الأقل — وإلا لا قصّ */
export function clampTrim(start: unknown, end: unknown, ms: number): [number, number] | undefined {
  const s = Math.round(Number(start)), e = Math.round(Number(end))
  if (!Number.isFinite(s) || !Number.isFinite(e) || ms <= 0) return undefined
  const a = Math.max(0, Math.min(s, ms)), b = Math.max(0, Math.min(e, ms))
  if (b - a < 300 || (a === 0 && b === ms)) return undefined
  return [a, b]
}
export function clampGain(v: unknown): number | undefined {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return undefined
  return Math.round(Math.max(0.5, Math.min(4, n)) * 100) / 100
}

/** 🔊 تحليل المستويات: صمتُ البداية والنهاية وتكبير التطبيع — يشترك فيه المتصفّح والاختبار */
export function analyzeLevels(levels: number[], ms: number, opts: { floor?: number; target?: number } = {}): { trim?: [number, number]; gain?: number } {
  if (!levels.length || ms <= 0) return {}
  const floor = opts.floor ?? 0.06
  const first = levels.findIndex(v => v > floor)
  if (first < 0) return {}
  let last = levels.length - 1
  while (last > first && levels[last] <= floor) last--
  const per = ms / levels.length
  // هامشٌ خانةٌ قبل الكلام وبعده: لا يُبتر أوّل حرفٍ ولا آخره
  const trim = clampTrim(Math.max(0, (first - 1) * per), Math.min(ms, (last + 2) * per), ms)
  const peak = Math.max(...levels)
  const gain = peak > 0 ? clampGain((opts.target ?? 0.85) / peak) : undefined
  return { ...(trim ? { trim } : {}), ...(gain && Math.abs(gain - 1) > 0.05 ? { gain } : {}) }
}

/** ⏩ تخطّي الصمت: مقاطع صامتة أطول من `minMs` [بداية، نهاية] بالمللي ثانية */
export function silentSpans(levels: number[], ms: number, minMs = 700, floor = 0.06): [number, number][] {
  const out: [number, number][] = []
  if (!levels.length || ms <= 0) return out
  const per = ms / levels.length
  let start = -1
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && levels[i] <= floor
    if (quiet && start < 0) start = i
    if (!quiet && start >= 0) {
      const a = start * per + per / 2, b = i * per - per / 2
      if (b - a >= minMs) out.push([Math.round(a), Math.round(b)])
      start = -1
    }
  }
  return out
}

export interface ChannelView {
  id: string; name: string; emoji: string; kind: ChannelKind; dept?: string; retentionDays: number
  external: boolean; unread: number
  color?: ChannelColor; desc?: string; rules?: string
  /** آخر نشاط (لحظة آخر رسالة) */
  last?: string
  /** مقفلةٌ عليّ: بكلمة سر · أو بطلب انضمام */
  locked?: 'pwd' | 'request'
  shoot?: ShootLink
  ai?: boolean
}
export function projectChannel(c: PttChannel, unread: number, extra: { last?: string; locked?: 'pwd' | 'request'; viewerExternal?: boolean } = {}): ChannelView {
  return {
    id: c.id, name: c.name, emoji: c.emoji, kind: c.kind, ...(c.dept ? { dept: c.dept } : {}), retentionDays: c.retentionDays, external: c.kind === 'external', unread,
    ...(c.color ? { color: c.color } : {}), ...(c.desc ? { desc: c.desc } : {}), ...(c.rules ? { rules: c.rules } : {}),
    ...(extra.last ? { last: extra.last } : {}), ...(extra.locked ? { locked: extra.locked } : {}),
    // تفاصيل التصوير للموظفين وحدهم
    ...(c.shoot && !extra.viewerExternal ? { shoot: c.shoot } : {}),
    ...(c.transcribe ? { ai: true } : {}),
  }
}

// ── 🔔 غير المسموع ───────────────────────────────────────────────────────────
export const isHeard = (c: Pick<PttClipMeta, 'id' | 'at'>, r: PttReadState | undefined) =>
  !!r && !r.un?.includes(c.id) && ((!!r.floor && c.at <= r.floor) || r.heard.includes(c.id))

export function unreadCount(clips: Pick<PttClipMeta, 'id' | 'at' | 'by'>[], r: PttReadState | undefined, me: string): number {
  let n = 0
  for (const c of clips) if (c.by !== me && !isHeard(c, r)) n++
  return n
}

export function markHeard(r: PttReadState | undefined, ids: string[]): PttReadState {
  const ok = ids.filter(isClipId)
  const heard = [...new Set([...(r?.heard || []), ...ok])].slice(-400)
  const un = (r?.un || []).filter(x => !ok.includes(x))
  return { ...(r?.floor ? { floor: r.floor } : {}), heard, ...(r?.star?.length ? { star: r.star } : {}), ...(un.length ? { un } : {}) }
}
export const markAllHeard = (at: string, r?: PttReadState): PttReadState => ({ floor: at, heard: [], ...(r?.star?.length ? { star: r.star } : {}) })
/** 🔵 «علّمها غير مسموعة» — تغلب الأرضية و«سمعت الكل» السابق */
export function markUnheard(r: PttReadState | undefined, ids: string[]): PttReadState {
  const ok = ids.filter(isClipId)
  return { ...(r?.floor ? { floor: r.floor } : {}), heard: (r?.heard || []).filter(x => !ok.includes(x)), ...(r?.star?.length ? { star: r.star } : {}), un: [...new Set([...(r?.un || []), ...ok])].slice(-200) }
}
/** ⭐ تبديل المفضّلة */
export function toggleStar(r: PttReadState | undefined, id: string): PttReadState {
  const base: PttReadState = r ? { ...r } : { heard: [] }
  if (!isClipId(id)) return base
  const set = new Set(base.star || [])
  if (set.has(id)) set.delete(id); else set.add(id)
  base.star = [...set].slice(-300)
  if (!base.star.length) delete base.star
  return base
}

// ── 🗑️ الاحتفاظ ──────────────────────────────────────────────────────────────
export function retentionCutoff(days: number, now: number): string {
  return new Date(now - clampRetention(days) * 86_400_000).toISOString()
}
export function splitByRetention<T extends { at: string }>(clips: T[], days: number, now: number): { keep: T[]; drop: T[] } {
  const cut = retentionCutoff(days, now)
  const keep: T[] = [], drop: T[] = []
  for (const c of clips) (c.at < cut ? drop : keep).push(c)
  return { keep, drop }
}

// ── 🏷️ أسماء الملفات (المقطع يُعرف من اسمه: بلا قراءة لكل ملف) ─────────────────
export const isClipId = (s: unknown) => /^k[a-f0-9]{12,24}$/.test(String(s || ''))
const AUDIO_EXT = ['webm', 'ogg', 'm4a'] as const
export type AudioExt = (typeof AUDIO_EXT)[number]
/** امتدادات اسم الملف: صوت · صورة · نصّ · موقع (القديمة صوتٌ كلّها) */
export type MsgExt = AudioExt | 'jpg' | 'png' | 'webp' | 'txt' | 'loc'
export const extType = (e: string): MsgType => e === 'txt' ? 'text' : e === 'loc' ? 'loc' : ['jpg', 'png', 'webp'].includes(e) ? 'image' : 'audio'
/** هل لهذا الامتداد ملفٌّ مرفق (صوت/صورة)؟ النصّ والموقع بياناتٌ وحدها */
export const hasBlob = (ext: string) => ext !== 'txt' && ext !== 'loc'

/** `<وقت base36 مبطَّن>-<معرّف>-<بصمة المتكلّم>-<امتداد>[-p].json` — الترتيب الأبجدي = الزمني */
export function clipFileName(c: { at: string; id: string; byTag: string; ext: string; prio?: boolean }): string {
  const t = Date.parse(c.at).toString(36).padStart(10, '0')
  return `${t}-${c.id}-${c.byTag}-${c.ext}${c.prio ? '-p' : ''}.json`
}
export function parseClipFileName(name: string): { at: string; id: string; byTag: string; ext: MsgExt; prio: boolean } | null {
  const m = /^([0-9a-z]{10})-(k[a-f0-9]{12,24})-([a-f0-9]{8,16})-(webm|ogg|m4a|jpg|png|webp|txt|loc)(-p)?\.json$/.exec(String(name || ''))
  if (!m) return null
  const ms = parseInt(m[1], 36)
  if (!Number.isFinite(ms)) return null
  return { at: new Date(ms).toISOString(), id: m[2], byTag: m[3], ext: m[4] as MsgExt, prio: !!m[5] }
}

/** 🔎 نوع الصوت من بايتاته الأولى — لا نثق بترويسة المتصفّح */
export function sniffAudio(head: Uint8Array): { mime: string; ext: AudioExt } | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { mime: 'audio/webm', ext: 'webm' }
  if (head.length >= 4 && head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) return { mime: 'audio/ogg', ext: 'ogg' }
  if (head.length >= 8 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return { mime: 'audio/mp4', ext: 'm4a' }
  return null
}
/** 🖼️ نوع الصورة من بايتاتها — JPEG/PNG/WebP وحدها (لا SVG ولا HTML) */
export function sniffImage(head: Uint8Array): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a) return { mime: 'image/png', ext: 'png' }
  if (head.length >= 12 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) return { mime: 'image/webp', ext: 'webp' }
  return null
}

export const clampClipMs = (v: unknown) => {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return 0
  return Math.min(PTT_MAX_CLIP_MS, Math.max(0, n))
}

/** ✍️ نصّ رسالة: بلا محارف تحكّم (عدا السطر الجديد)، بلا اتجاهٍ مزوَّر، مقصوص */
const TEXT_BAD = new RegExp('[\\u0000-\\u0009\\u000B-\\u001F\\u007F\\u202A-\\u202E\\u2066-\\u2069]', 'g')
export function cleanMessage(s: unknown, max = PTT_MAX_TEXT): string {
  return String(s ?? '').replace(/\r\n?/g, '\n').replace(TEXT_BAD, '').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, max)
}
/** 📍 موقعٌ صالح، مقرَّب لخمس منازل (~١م) */
export function cleanLoc(v: any): { lat: number; lng: number; acc?: number } | null {
  if (!v || typeof v !== 'object') return null
  const lat = Number(v.lat), lng = Number(v.lng)
  if (v.lat === '' || v.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
  const acc = Number(v.acc)
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, ...(Number.isFinite(acc) && acc > 0 ? { acc: Math.min(100_000, Math.round(acc)) } : {}) }
}
export const mapLink = (l: { lat: number; lng: number }) => `https://www.google.com/maps?q=${l.lat},${l.lng}`

// ── 🔒 أسماء القنوات المختومة ────────────────────────────────────────────────
export type Mac = (msg: string) => string
export const pttSignalChannel = (chId: string, mac: Mac) => `ptt-${chId}-${mac(`ptt|${chId}`).slice(0, 40)}`
export const pttPeerId = (chId: string, key: string, mac: Mac) => `p${mac(`ptt-peer|${chId}|${key}`).slice(0, 18)}`
/** بصمة المتكلّم في اسم الملف — تميّز «مقاطعي» بلا كشف المعرّف */
export const pttByTag = (key: string, mac: Mac) => mac(`ptt-by|${key}`).slice(0, 12)
/** ملف حالة السماع لكل فاعل — اسمٌ مشتقّ لا يكشف المعرّف */
export const pttReadsKey = (key: string, mac: Mac) => mac(`ptt-reads|${key}`).slice(0, 32)

/** 🗂️ بادئة التخزين — الخارجي معزولٌ في مجلّده عن الفريق، والمباشرة في مجلّدها */
export const clipPrefix = (ch: Pick<PttChannel, 'kind' | 'id'>) => `${ch.kind === 'external' ? 'ext' : ch.kind === 'direct' ? 'dm' : 'team'}/${ch.id}`

export function pushAudit(list: PttAudit[] | null | undefined, row: PttAudit): PttAudit[] {
  return [row, ...(Array.isArray(list) ? list : [])].slice(0, PTT_AUDIT_CAP)
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎙️ التحكّم بالدور (Floor control) — شخصٌ واحد يتكلّم في القناة
// ═══════════════════════════════════════════════════════════════════════════
// كل متصفّحٍ يحكم بالقاعدة نفسها على الإعلانات نفسها، فيتّفقون بلا خادم:
// الأعلى أولويةً يفوز (الطارئ ٣ · المالك ٢ · المشرف ١ · العضو ٠)، ثم الأسبق
// لحظةً، ثم المعرّف الأصغر — فلا يتكلّم اثنان معاً مهما تزامنا. والأولويات
// تأتي من الخادم (قائمة نظراء مختومة) لا من إعلان المتصفّح عن نفسه.
export interface FloorClaim { peer: string; at: number; prio: number }
export function floorHolder(claims: FloorClaim[]): FloorClaim | null {
  let best: FloorClaim | null = null
  for (const c of claims) {
    if (!c || !c.peer || !Number.isFinite(c.at)) continue
    if (!best || c.prio > best.prio || (c.prio === best.prio && (c.at < best.at || (c.at === best.at && c.peer < best.peer)))) best = c
  }
  return best
}
/** هل عليّ أن أتوقّف لأن غيري أحقّ بالدور؟ */
export function mustYield(mine: FloorClaim, others: FloorClaim[]): boolean {
  const h = floorHolder([mine, ...others])
  return !!h && h.peer !== mine.peer
}
/** هل يُسمح لي أن **أبدأ** والدور مع غيري؟ فقط بأولويةٍ أعلى (مقاطعة) */
export const canInterrupt = (myPrio: number, holderPrio: number) => myPrio > holderPrio
/** 🙋 طابور «دوري» — بالأسبقية، بلا تكرار، والمتكلّم الحالي ليس فيه */
export function queueOrder(reqs: { peer: string; at: number }[], talking?: string): string[] {
  const seen = new Set<string>()
  return [...reqs].filter(r => r?.peer && Number.isFinite(r.at)).sort((a, b) => a.at - b.at || (a.peer < b.peer ? -1 : 1))
    .filter(r => r.peer !== talking && !seen.has(r.peer) && !!seen.add(r.peer)).map(r => r.peer)
}

// ═══════════════════════════════════════════════════════════════════════════
// 💬 المحادثات المباشرة — مصفوفة السماح
// ═══════════════════════════════════════════════════════════════════════════
export interface PttSettings {
  /** الخارجي ⇄ موظف (افتراضياً لا) */
  extDm: boolean
  /** خارجي ⇄ خارجي (افتراضياً لا) */
  extToExt: boolean
  /** قناةٌ تلقائية لكل جلسة تصوير مجدولة (افتراضياً لا) */
  shootAuto: boolean
  /** ساعات بعد انتهاء التصوير ثم أرشفة قناته */
  shootArchiveHours: number
  /** احتفاظ المحادثات المباشرة */
  dmRetention: number
}
export const DEFAULT_SETTINGS: PttSettings = { extDm: false, extToExt: false, shootAuto: false, shootArchiveHours: 24, dmRetention: 30 }
export function readSettings(raw: any): PttSettings {
  const r = raw && typeof raw === 'object' ? raw : {}
  const h = Math.round(Number(r.shootArchiveHours))
  return {
    extDm: r.extDm === true, extToExt: r.extToExt === true, shootAuto: r.shootAuto === true,
    shootArchiveHours: r.shootArchiveHours !== undefined && Number.isFinite(h) ? Math.min(24 * 30, Math.max(1, h)) : 24,
    dmRetention: clampRetention(r.dmRetention ?? 30),
  }
}

export interface DmParty { key: string; kind: PttActor['kind']; restricted?: boolean; mgmt?: boolean }
export const partyOf = (a: PttActor): DmParty => a.kind === 'emp' ? { key: actorKey(a), kind: 'emp', restricted: a.restricted, mgmt: a.mgmt } : { key: actorKey(a), kind: a.kind }
/**
 * من يحادث من مباشرةً:
 *   • موظف ⇄ موظف: نعم — والمقيَّد (فريلانسر/مورّد) مع الإدارة وحدها
 *   • خارجي ⇄ موظف: فقط إن فعّلتها الإدارة، **و**الموظف معه في قناةٍ خارجية مشتركة
 *   • خارجي ⇄ خارجي: فقط إن فعّلتها الإدارة صراحةً، **و**بينهما قناةٌ مشتركة
 */
export function dmAllowed(a: DmParty, b: DmParty, s: PttSettings, shared: boolean): boolean {
  if (!a?.key || !b?.key || a.key === b.key) return false
  const aExt = a.kind !== 'emp', bExt = b.kind !== 'emp'
  if (!aExt && !bExt) {
    if (a.restricted && !b.mgmt) return false
    if (b.restricted && !a.mgmt) return false
    return true
  }
  if (aExt && bExt) return s.extToExt && shared
  return s.extDm && shared
}
/** مجموعةٌ سريعة: كل زوجٍ مسموح، و٨ أطرافٍ على الأكثر (سقف الصوت الحيّ) */
export function groupAllowed(parties: DmParty[], s: PttSettings, sharedPair: (a: DmParty, b: DmParty) => boolean): boolean {
  if (parties.length < 2 || parties.length > PTT_MESH_MAX) return false
  if (new Set(parties.map(p => p.key)).size !== parties.length) return false
  for (let i = 0; i < parties.length; i++) for (let j = i + 1; j < parties.length; j++) {
    if (!dmAllowed(parties[i], parties[j], s, sharedPair(parties[i], parties[j]))) return false
  }
  return true
}
/** معرّف المحادثة ثابتٌ لأطرافها (أيّاً كان من بدأ) — ومعتم */
export const directId = (keys: string[], mac: Mac) => `d${mac(`ptt-dm|${[...new Set(keys)].sort().join('|')}`).slice(0, 20)}`
/** 🪪 رمز جهة الاتصال — معتمٌ وثابت، لا يكشف المعرّف */
export const contactToken = (key: string, mac: Mac) => `u${mac(`ptt-ct|${key}`).slice(0, 20)}`
export function directAsChannel(d: PttDirect, viewer: PttActor, dmRetention: number): PttChannel {
  const me = actorKey(viewer)
  const others = d.keys.filter(k => k !== me)
  const nameOf = (k: string) => (d.emp[k] && viewer.kind !== 'emp') ? (firstName(d.names[k]) || aT('assistPtt.k15')) : (d.names[k] || aT('assistPtt.k16'))
  return {
    id: d.id, name: d.title || others.map(nameOf).join(aT('assistCommon.sep')) || aT('assistPtt.k18'), emoji: others.length > 1 ? '👥' : '💬', kind: 'direct',
    members: [], ext: { all: [], ids: [] }, retentionDays: dmRetention, createdAt: d.createdAt, createdBy: d.createdBy, updatedAt: d.createdAt,
    keys: d.keys,
  }
}
export function readDirects(raw: unknown): PttDirect[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((d: any) => d && isDirectId(d.id) && Array.isArray(d.keys) && d.keys.length >= 2 && d.keys.every((k: unknown) => ANY_KEY.test(String(k))))
    .map((d: any) => ({
      id: d.id, keys: d.keys.slice(0, PTT_MESH_MAX), names: d.names && typeof d.names === 'object' ? d.names : {}, emp: d.emp && typeof d.emp === 'object' ? d.emp : {},
      ...(cleanText(d.title, 40) ? { title: cleanText(d.title, 40) } : {}), createdAt: String(d.createdAt || ''), createdBy: String(d.createdBy || ''),
    }))
}

// ═══════════════════════════════════════════════════════════════════════════
// 🟢 الحضور والحالة
// ═══════════════════════════════════════════════════════════════════════════
export type PresenceStatus = 'available' | 'busy' | 'dnd' | 'listen' | 'offline'
export const STATUS_LABEL: Record<PresenceStatus, string> = { get available() { return aT('assistPtt.k19') }, get busy() { return aT('assistPtt.k20') }, get dnd() { return aT('assistPtt.k21') }, get listen() { return aT('assistPtt.k22') }, get offline() { return aT('assistPtt.k23') } }
export const PRESENCE_FRESH_MS = 2 * 60_000
export interface PttMe { s: PresenceStatus; t?: string; seen?: string; ch?: string }
export function readMe(raw: any): PttMe {
  const s: PresenceStatus = ['available', 'busy', 'dnd', 'listen', 'offline'].includes(raw?.s) ? raw.s : 'available'
  return {
    s, ...(cleanText(raw?.t, 60) ? { t: cleanText(raw.t, 60) } : {}), ...(typeof raw?.seen === 'string' ? { seen: raw.seen } : {}),
    ...(isSafeId(raw?.ch) || isDirectId(raw?.ch) ? { ch: String(raw.ch) } : {}),
  }
}
/** الحالة كما يراها غيره: من غاب عن النبض أكثر من دقيقتين «غير متصل» ومعه «آخر ظهور» */
export function presenceView(m: PttMe | null | undefined, now: number): { s: PresenceStatus; t?: string; seen?: string; ch?: string } {
  if (!m) return { s: 'offline' }
  const fresh = !!m.seen && now - Date.parse(m.seen) < PRESENCE_FRESH_MS
  if (!fresh || m.s === 'offline') return { s: 'offline', ...(m.seen ? { seen: m.seen } : {}) }
  return { s: m.s, ...(m.t ? { t: m.t } : {}), seen: m.seen, ...(m.ch ? { ch: m.ch } : {}) }
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔕 الإشعار ولا تزعج ووضع المسح
// ═══════════════════════════════════════════════════════════════════════════
export type NotifyLevel = 'all' | 'prio' | 'mute'
/** «لا تزعج» بجدولٍ يومي (يعبر منتصف الليل) — دقائق اليوم ٠..١٤٣٩ */
export function inDnd(sched: { on?: boolean; from?: string; to?: string } | undefined, minuteOfDay: number): boolean {
  if (!sched?.on) return false
  const p = (s?: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : NaN }
  const a = p(sched.from), b = p(sched.to)
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return false
  return a < b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b
}
/** هل يُنبَّه/يُشغَّل تلقائياً؟ الطارئ يعبر كل شيء إلا الكتم الصريح للقناة */
export function shouldAlert(o: { level: NotifyLevel; prio: boolean; direct?: boolean; dnd: boolean; solo?: string | null; ch: string }): boolean {
  if (o.prio) return o.level !== 'mute'
  if (o.level === 'mute' || o.dnd) return false
  if (o.solo && o.solo !== o.ch) return false
  return o.level === 'all' || !!o.direct
}
/** 📡 وضع المسح: من بين قنواتٍ فيها جديد، الأعلى ترتيباً — والطارئ قبل كل شيء */
export function scanPick<T extends { ch: string; at: string; prio: boolean }>(cands: T[], order: string[]): T | null {
  const rank = (c: string) => { const i = order.indexOf(c); return i < 0 ? 1e6 : i }
  return [...cands].filter(c => order.includes(c.ch)).sort((a, b) => Number(b.prio) - Number(a.prio) || rank(a.ch) - rank(b.ch) || (a.at < b.at ? -1 : 1))[0] || null
}

// ═══════════════════════════════════════════════════════════════════════════
// 📊 إحصاءات القناة (للإدارة)
// ═══════════════════════════════════════════════════════════════════════════
export function channelStats(metas: Pick<PttClipMeta, 'by' | 'name' | 'at' | 'ms' | 'bytes' | 'type'>[], days = 14, now = Date.now()) {
  const perDay: Record<string, number> = {}
  for (let i = days - 1; i >= 0; i--) perDay[new Date(now - i * 86_400_000).toISOString().slice(0, 10)] = 0
  const talkers = new Map<string, { name: string; n: number; ms: number }>()
  let bytes = 0, ms = 0
  const sorted = [...metas].sort((a, b) => (a.at < b.at ? -1 : 1))
  const gaps: number[] = []
  const types: Record<string, number> = {}
  for (let i = 0; i < sorted.length; i++) {
    const m = sorted[i]
    const d = m.at.slice(0, 10)
    if (d in perDay) perDay[d]++
    bytes += m.bytes || 0; ms += m.ms || 0
    types[m.type || 'audio'] = (types[m.type || 'audio'] || 0) + 1
    const t = talkers.get(m.by) || { name: m.name, n: 0, ms: 0 }
    t.n++; t.ms += m.ms || 0
    talkers.set(m.by, t)
    // ⏱️ زمن الاستجابة: أوّل ردٍّ من شخصٍ آخر خلال ٣٠ دقيقة
    const prev = sorted[i - 1]
    if (prev && prev.by !== m.by) {
      const gap = Date.parse(m.at) - Date.parse(prev.at)
      if (gap >= 0 && gap <= 30 * 60_000) gaps.push(gap)
    }
  }
  gaps.sort((a, b) => a - b)
  return {
    total: metas.length, bytes, ms, types,
    perDay: Object.entries(perDay).map(([day, n]) => ({ day, n })),
    top: [...talkers.values()].sort((a, b) => b.n - a.n).slice(0, 8).map(t => ({ name: t.name, n: t.n, ms: t.ms })),
    medianResponseMs: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null,
  }
}
/** 🧾 بيان التصدير — CSV بالعربية (UTF-8 BOM)، وخلايا الصيغ مُعطَّلة */
export function exportCsv(rows: { at: string; name: string; type: string; ms: number; text?: string; prio?: boolean; file?: string }[]): string {
  const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const safe = (s: string) => /^[=+\-@\t]/.test(s) ? `'${s}` : s
  const head = ['الوقت', 'المتكلّم', 'النوع', 'المدّة (ث)', 'طارئ', 'النصّ', 'الملف']
  return '﻿' + [head, ...rows.map(r => [r.at, safe(r.name), r.type, (r.ms / 1000).toFixed(1), r.prio ? 'نعم' : '', safe(r.text || ''), r.file || ''])].map(r => r.map(esc).join(',')).join('\n')
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎬 قنوات التصوير
// ═══════════════════════════════════════════════════════════════════════════
export interface ShootInfo {
  id: string; clientName?: string; sessionType?: string; date?: string; time?: string; endTime?: string; location?: string; status?: string
  teamIds?: string[]; taskAssigneeIds?: string[]; alertIds?: string[]; crewLeadId?: string; readinessOwnerIds?: string[]
  geo?: { lat?: number; lng?: number; label?: string } | null
  shootEndedAt?: string; statusChangedAt?: string; notes?: string
  checklist?: { text?: string; status?: string }[]
}
const SHOOT_OVER = ['shot', 'materials_delivered', 'editing', 'completed', 'delivered', 'cancelled']
export const shootIsOver = (s: Pick<ShootInfo, 'status'>) => SHOOT_OVER.includes(String(s.status || ''))
/** 👥 أعضاء قناة التصوير: فريق الجلسة + مستلمو المهمّة والتنبيه والجهوزية + القائد + فريق العميل (حساب · محتوى · إعلانات) + من يختاره الفاتح */
export function shootMembers(s: ShootInfo, clientTeam: string[], extra: string[] = []): string[] {
  return [...new Set([...(s.teamIds || []), ...(s.taskAssigneeIds || []), ...(s.alertIds || []), ...(s.readinessOwnerIds || []), ...(s.crewLeadId ? [s.crewLeadId] : []), ...clientTeam, ...extra]
    .map(String).filter(x => EMP_ID.test(x)))].slice(0, 200)
}
/**
 * 🔐 من يفتح قناة تصوير: الإدارة · قائد الجلسة · فريقها · مدير حساب العميل وفريق محتواه
 * وإعلاناته (أي من يصله شيءٌ من هذه الجلسة أصلاً) — لا غيرهم. والمقيَّد إن كان في الطاقم وحده.
 */
export function canOpenShootChannel(a: PttActor, s: ShootInfo, clientTeam: string[]): boolean {
  if (a.kind !== 'emp') return false
  if (a.mgmt) return true
  if (a.restricted) return (s.teamIds || []).includes(a.id) || s.crewLeadId === a.id
  return shootMembers(s, clientTeam).includes(a.id)
}
export const shootChannelId = (shootId: string) => `s-${String(shootId).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'x'}`
export function shootChannelName(s: ShootInfo): string {
  const d = String(s.date || '').slice(5, 10).split('-').reverse().join('/')
  return cleanText(`${s.clientName || 'تصوير'}${d && d !== '/' ? ` · ${d}` : ''}`, 40)
}
export function shootLinkOf(s: ShootInfo, auto = false): ShootLink {
  const lat = Number(s.geo?.lat), lng = Number(s.geo?.lng)
  return {
    id: String(s.id), client: cleanText(s.clientName, 80) || 'تصوير',
    ...(cleanText(s.sessionType, 60) ? { type: cleanText(s.sessionType, 60) } : {}),
    ...(YMD_RE.test(String(s.date || '').slice(0, 10)) ? { date: String(s.date).slice(0, 10) } : {}),
    ...(HM_RE.test(String(s.time || '')) ? { time: String(s.time) } : {}),
    ...(HM_RE.test(String(s.endTime || '')) ? { endTime: String(s.endTime) } : {}),
    ...(cleanText(s.location || s.geo?.label, 160) ? { location: cleanText(s.location || s.geo?.label, 160) } : {}),
    ...(s.geo && Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 } : {}),
    ...(auto ? { auto: true } : {}),
  }
}
/** 📌 إعلان القناة المثبّت — تفاصيل الجلسة كما هي */
export function shootAnnouncement(s: ShootInfo): string {
  const l = shootLinkOf(s)
  const lines = [
    `🎬 تصوير «${l.client}»${l.type ? ` — ${l.type}` : ''}`,
    l.date ? `📅 ${l.date}${l.time ? ` الساعة ${l.time}` : ''}${l.endTime ? ` حتى ${l.endTime}` : ''}` : '',
    l.location ? `📍 ${l.location}` : '',
    l.lat !== undefined && l.lng !== undefined ? `🗺️ ${mapLink({ lat: l.lat, lng: l.lng })}` : '',
  ]
  const shots = (Array.isArray(s.checklist) ? s.checklist : []).map(c => cleanText(c?.text, 80)).filter(Boolean).slice(0, 8)
  if (shots.length) lines.push(`📋 اللقطات: ${shots.join(' · ')}`)
  const notes = cleanText(String(s.notes || '').replace(/\s+/g, ' '), 200)
  if (notes) lines.push(`📝 ${notes}`)
  return cleanMessage(lines.filter(Boolean).join('\n'), 600) || `🎬 تصوير «${l.client}»`
}
/** لحظة انتهاء التصوير: ما سجّله الخادم · أو آخر تغيّر حالةٍ منتهية · أو نهاية الموعد */
export function shootClosedAt(s: ShootInfo): string | null {
  if (!shootIsOver(s)) return null
  for (const v of [s.shootEndedAt, s.statusChangedAt]) if (v && !Number.isNaN(Date.parse(v))) return new Date(Date.parse(v)).toISOString()
  if (s.date) {
    const t = Date.parse(`${String(s.date).slice(0, 10)}T${HM_RE.test(String(s.endTime || '')) ? String(s.endTime).padStart(5, '0') : '23:59'}:00Z`)
    if (Number.isFinite(t)) return new Date(t).toISOString()
  }
  return null
}
/**
 * 🔁 توفيق قنوات التصوير (خالص · idempotent): يُنشئ ما يلزم إن فُعّل الإنشاء التلقائي،
 * ويحدّد ما يُؤرشف بعد مهلته — **أرشفةٌ لا حذف**، والحذف يبقى خطوةً ثانية يدوية للإدارة.
 */
export function planShootChannels(o: {
  shoots: ShootInfo[]; channels: PttChannel[]; settings: PttSettings; now: number
  clientTeamOf: (s: ShootInfo) => string[]
}): { create: { shoot: ShootInfo; members: string[] }[]; archive: string[]; closeMark: { id: string; closedAt: string; autoArchiveAt: string }[] } {
  const byShoot = new Map(o.channels.filter(c => c.shoot).map(c => [c.shoot!.id, c]))
  const create: { shoot: ShootInfo; members: string[] }[] = []
  const archive: string[] = []
  const closeMark: { id: string; closedAt: string; autoArchiveAt: string }[] = []
  const today = new Date(o.now).toISOString().slice(0, 10)
  const horizon = new Date(o.now + 2 * 86_400_000).toISOString().slice(0, 10)
  const hours = o.settings.shootArchiveHours * 3_600_000
  for (const s of o.shoots) {
    if (!s?.id) continue
    const ch = byShoot.get(String(s.id))
    if (!ch) {
      const d = String(s.date || '').slice(0, 10)
      if (o.settings.shootAuto && !shootIsOver(s) && YMD_RE.test(d) && d >= today && d <= horizon && o.channels.length + create.length < PTT_MAX_CHANNELS) {
        create.push({ shoot: s, members: shootMembers(s, o.clientTeamOf(s)) })
      }
      continue
    }
    if (ch.archived) continue
    const closed = shootClosedAt(s)
    const due = ch.autoArchiveAt || (closed ? new Date(Date.parse(closed) + hours).toISOString() : null)
    if (closed && !ch.autoArchiveAt) closeMark.push({ id: ch.id, closedAt: closed, autoArchiveAt: due! })
    if (due && Date.parse(due) <= o.now) archive.push(ch.id)
  }
  // جلسةٌ حُذفت: قناتها تُؤرشف بعد المهلة من آخر تحديث
  const live = new Set(o.shoots.map(s => String(s?.id)))
  for (const c of o.channels) {
    if (!c.shoot || c.archived || live.has(c.shoot.id) || archive.includes(c.id)) continue
    if (Date.parse(c.updatedAt) + hours <= o.now) archive.push(c.id)
  }
  return { create, archive, closeMark }
}

// ═══════════════════════════════════════════════════════════════════════════
// 📤 طابور الإرسال دون اتصال (منطقٌ خالص — التخزين في IndexedDB على المتصفّح)
// ═══════════════════════════════════════════════════════════════════════════
export interface OutboxItem { id: string; ch: string; api: string; kind: 'audio' | 'text' | 'image' | 'loc'; at: number; tries: number; nextAt: number; error?: string }
/** تراجعٌ أُسّي مع سقف: ٤ث · ٨ · ١٦ … حتى ٥ دقائق */
export const backoffMs = (tries: number) => Math.min(5 * 60_000, 2000 * 2 ** Math.max(0, Math.min(20, tries)))
/** خطأٌ يستحقّ إعادة المحاولة (شبكة · ضغط · خادم) — لا الرفض النهائي (صلاحية · نوع · حجم) */
export const isRetryable = (status: number) => status === 0 || status === 408 || status === 425 || status === 429 || status >= 500
/** ما يُرسَل الآن من الطابور، بترتيبه (الأقدم أولاً) — ويُسقَط ما تجاوز ٢٤ ساعة أو ٢٠ محاولة */
export function outboxDue<T extends OutboxItem>(items: T[], now: number): { send: T[]; drop: T[] } {
  const drop = items.filter(i => now - i.at > 24 * 3_600_000 || i.tries >= 20)
  const send = items.filter(i => !drop.includes(i) && i.nextAt <= now).sort((a, b) => a.at - b.at)
  return { send, drop }
}
/** فشلٌ: يُعاد جدولته بتراجع — أو `null` إن كان رفضاً نهائياً (لا يُعاد) */
export function outboxFail<T extends OutboxItem>(i: T, status: number, now: number, error = ''): T | null {
  if (!isRetryable(status)) return null
  return { ...i, tries: i.tries + 1, nextAt: now + backoffMs(i.tries + 1), ...(error ? { error } : {}) }
}

// ═══════════════════════════════════════════════════════════════════════════
// 📞 النداء (Call alert) — لفت الانتباه بلا صوت
// ═══════════════════════════════════════════════════════════════════════════
export interface PttPing { id: string; at: string; from: string; ch?: string; chName?: string; kind: 'call' | 'shoot' }
export const PING_WINDOW_MS = 10 * 60_000
export function pushPing(list: unknown, p: PttPing): PttPing[] {
  const arr = Array.isArray(list) ? (list as PttPing[]).filter(x => x && typeof x.id === 'string') : []
  return [p, ...arr.filter(x => x.id !== p.id)].slice(0, 20)
}
export const freshPings = (list: PttPing[], now: number) => list.filter(p => now - Date.parse(p.at) < PING_WINDOW_MS)
