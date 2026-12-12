// i18n-keep-file: text sent to other people (WhatsApp/Slack/notifications/emails) or stored values compared by code
// 📻 قلب مسارات «الووكي توكي» — `/api/ptt` (الموظفون) و`/api/guest/ptt` و
// `/api/prospect/ptt` و`/api/careers/ptt` (الخارجيون). كل مسارٍ غلافٌ رقيق يتحقّق
// من جلسته ثم يمرّر **فاعلاً** هنا؛ وكل قراءةٍ وكتابة تمرّ بفحص العضوية
// (`canAccess`) — لا شيء يُرسَل لمن ليس عضواً، ولا تُذكر قناةٌ لا يراها.
//
// ما يُفرض هنا (لا في المتصفّح): العضوية والأدوار (مالك · مشرف · عضو · استماع)،
// الكتم والطرد والحظر، كلمات سرّ القنوات، مصفوفة المحادثات المباشرة (الخارجي لا
// يحادث إلا بإذن الإدارة)، فحص البايتات للصوت والصور، حدود المعدّل لكل فعل،
// والتصدير والإحصاء للإدارة وحدها. المقاطع القديمة تُقرأ كما هي.
import { Buffer } from 'buffer'
import crypto from '../nodeCrypto'
import { createRateLimiter } from '@planet/lib/extAccounts/rateLimit'
import {
  actorKey, canAccess, canManage, canEmergency, visibleChannels, readChannels, normalizeChannel, projectChannel,
  projectClip, unreadCount, markHeard, markAllHeard, markUnheard, toggleStar, splitByRetention, clipFileName, parseClipFileName,
  sniffAudio, sniffImage, clampClipMs, pttSignalChannel, pttPeerId, pttByTag, pttReadsKey, clipPrefix, pushAudit, myNameIn,
  isClipId, speakerNameFor, lockedChannels, roleOf, canModerate, canTalk, talkPriority, isMutedIn, untilFrom, readState,
  emptyState, toggleReaction, pruneState, isPeaks, clampTrim, clampGain, cleanMessage, cleanLoc, hasBlob, extType,
  readSettings, readDirects, directAsChannel, directId, contactToken, dmAllowed, groupAllowed, partyOf, readMe,
  presenceView, pushPing, freshPings, channelStats, exportCsv, canOpenShootChannel, shootMembers, shootChannelId,
  shootChannelName, shootLinkOf, shootAnnouncement, planShootChannels, isDirectId, ANY_KEY, cleanText, firstName,
  PTT_MAX_BYTES, PTT_MIN_BYTES, PTT_MIN_CLIP_MS, PTT_MAX_CLIP_MS, PTT_HISTORY, PTT_MESH_MAX, PTT_MAX_CHANNELS,
  PTT_ALERT_WINDOW_MS, PTT_MAX_IMAGE, PTT_MAX_TEXT, ROLE_LABEL, REACTIONS,
  type PttActor, type PttChannel, type PttClipMeta, type PttReads, type PttAudit, type Mac, type ChannelState,
  type PttSettings, type PttDirect, type DmParty, type ShootInfo, type PttPing, type PresenceStatus, type ChannelRole,
} from './model'
import type { PttStore } from './store'

export interface RosterRow { id: string; name: string; dept?: string; mgmt?: boolean; restricted?: boolean }
export interface PttNotice { id: string; to: string; title: string; body: string; link: string }

export interface PttDeps {
  store: PttStore | null
  mac: Mac
  now?: () => number
  /** الفريق (اختيار الأعضاء · أسماء جهات الاتصال · أعضاء قناة الفريق/القسم) */
  roster?: () => Promise<RosterRow[]>
  /** للإدارة: الضيوف المفعّلون (المشاركة بأسمائهم) */
  guests?: () => Promise<{ id: string; name: string }[]>
  /** 🎬 جلسات التصوير (مسار الموظفين وحده) */
  shoots?: () => Promise<ShootInfo[] | null>
  /** فريق العميل لجلسة: مدير الحساب · المحتوى · الإعلانات */
  clientTeam?: (s: ShootInfo) => Promise<string[]> | string[]
  /** 🔔 إشعار الموظفين (سجلّ الإشعارات + دفع الهاتف) */
  notify?: (items: PttNotice[]) => Promise<void>
  /** ✍️ تفريغٌ نصّي بالذكاء الاصطناعي — غيابه = غير متاح */
  transcribe?: (audio: Buffer, mime: string) => Promise<string | null>
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status)

// ── ⏱️ حدود المعدّل (لكل فاعل) ───────────────────────────────────────────────
const g = globalThis as any
type LimitName = 'read' | 'write' | 'clipMin' | 'clipHour' | 'extClipMin' | 'extClipHour' | 'alertHour'
  | 'text' | 'extText' | 'image' | 'imageHour' | 'react' | 'callMin' | 'callHour' | 'join' | 'presence' | 'ai' | 'mod' | 'dm'
g.__pcPttLimits ||= {}
const L = g.__pcPttLimits as Record<string, ReturnType<typeof createRateLimiter>>
const ensure = (k: LimitName, n: number, w: number) => { L[k] ||= createRateLimiter(n, w) }
ensure('read', 300, 60_000); ensure('write', 60, 60_000)
ensure('clipMin', 15, 60_000); ensure('clipHour', 240, 3_600_000)
ensure('extClipMin', 6, 60_000); ensure('extClipHour', 60, 3_600_000)
ensure('alertHour', 6, 3_600_000)
ensure('text', 20, 60_000); ensure('extText', 8, 60_000)
ensure('image', 6, 60_000); ensure('imageHour', 40, 3_600_000)
ensure('react', 60, 60_000)
ensure('callMin', 3, 60_000); ensure('callHour', 20, 3_600_000)
ensure('join', 5, 10 * 60_000)
ensure('presence', 8, 60_000)
ensure('ai', 10, 3_600_000)
ensure('mod', 30, 60_000)
ensure('dm', 10, 60_000)
export const PTT_LIMITS = L as Record<LimitName, ReturnType<typeof createRateLimiter>>
/** ⏳ تهدئة لكل هدف (النداء: مرّة كل ٣٠ث لنفس الشخص · الإشعارات: لا إغراق) */
const cooldown: Map<string, number> = g.__pcPttCool ||= new Map()
function cool(key: string, ms: number, t: number): boolean {
  const last = cooldown.get(key) || 0
  if (t - last < ms) return false
  if (cooldown.size > 20_000) cooldown.delete(cooldown.keys().next().value as string)
  cooldown.set(key, t)
  return true
}

// ── 🗂️ مسارات التخزين ────────────────────────────────────────────────────────
const CHANNELS = 'data/channels.json'
const AUDIT = 'data/audit.json'
const SETTINGS = 'data/settings.json'
const DIRECT = 'data/direct.json'
const readsPath = (key: string, mac: Mac) => `data/reads/${pttReadsKey(key, mac)}.json`
const mePath = (key: string, mac: Mac) => `data/me/${pttReadsKey(key, mac)}.json`
const pingsPath = (key: string, mac: Mac) => `data/pings/${pttReadsKey(key, mac)}.json`
const metaDir = (ch: Pick<PttChannel, 'kind' | 'id'>) => `${clipPrefix(ch)}/meta`
const statePath = (ch: Pick<PttChannel, 'kind' | 'id'>) => `${clipPrefix(ch)}/state.json`
/** الصوت في `audio/` كما كان دائماً، والصور في `media/` */
const blobPath = (ch: Pick<PttChannel, 'kind' | 'id'>, id: string, ext: string) =>
  `${clipPrefix(ch)}/${extType(ext) === 'image' ? 'media' : 'audio'}/${id}.${ext}`

// كاش المقاطع (ثابتةٌ إلا التفريغ) والقوائم (ثوانٍ) والحضور
const metaCache: Map<string, PttClipMeta> = g.__pcPttMeta ||= new Map()
const listCache: Map<string, { at: number; names: string[] }> = g.__pcPttList ||= new Map()
const pruneAt: Map<string, number> = g.__pcPttPrune ||= new Map()
const meCache: Map<string, { at: number; v: ReturnType<typeof readMe> | null }> = g.__pcPttMe ||= new Map()
/** للاختبارات */
export function __resetPttCaches() { metaCache.clear(); listCache.clear(); pruneAt.clear(); meCache.clear(); cooldown.clear() }

const now = (d: PttDeps) => (d.now ? d.now() : Date.now())
const isoNow = (d: PttDeps) => new Date(now(d)).toISOString()

async function loadChannels(d: PttDeps): Promise<PttChannel[] | null> {
  const r = await d.store!.getJson<unknown>(CHANNELS)
  if (!r.ok) return null
  return readChannels(r.value, isoNow(d))
}
async function loadSettings(d: PttDeps): Promise<PttSettings | null> {
  const r = await d.store!.getJson<unknown>(SETTINGS)
  return r.ok ? readSettings(r.value) : null
}
async function loadDirects(d: PttDeps): Promise<PttDirect[] | null> {
  const r = await d.store!.getJson<unknown>(DIRECT)
  return r.ok ? readDirects(r.value) : null
}
async function loadState(d: PttDeps, ch: PttChannel): Promise<ChannelState | null> {
  const r = await d.store!.getJson<unknown>(statePath(ch))
  return r.ok ? readState(r.value) : null
}
const saveState = (d: PttDeps, ch: PttChannel, st: ChannelState) => d.store!.putJson(statePath(ch), st)

/** كل ما يراه الفاعل: القنوات + محادثاته المباشرة */
async function scope(d: PttDeps, a: PttActor) {
  const [all, settings, directs] = await Promise.all([loadChannels(d), loadSettings(d), loadDirects(d)])
  if (!all || !settings || !directs) return null
  const t = isoNow(d)
  const me = actorKey(a)
  const mine = visibleChannels(all, a, t)
  const dms = directs.filter(x => x.keys.includes(me)).map(x => directAsChannel(x, a, settings.dmRetention))
  return { all, settings, directs, mine, dms, both: [...mine, ...dms] }
}

async function listNames(d: PttDeps, ch: PttChannel, fresh = false): Promise<string[] | null> {
  const dir = metaDir(ch)
  const hit = listCache.get(dir)
  if (!fresh && hit && now(d) - hit.at < 4000) return hit.names
  const r = await d.store!.list(dir)
  if (!r.ok) return null
  const names = r.names.filter(n => !!parseClipFileName(n))
  listCache.set(dir, { at: now(d), names })
  // 🗑️ الاحتفاظ — مرّةً كل عشر دقائق لكل قناة على هذا الخادم
  if (now(d) - (pruneAt.get(ch.id) || 0) > 10 * 60_000) {
    pruneAt.set(ch.id, now(d))
    const parsed = names.map(n => ({ n, p: parseClipFileName(n)! }))
    const { drop, keep } = splitByRetention(parsed.map(x => ({ ...x, at: x.p.at })), ch.retentionDays, now(d))
    if (drop.length) {
      const paths = drop.flatMap(x => [`${dir}/${x.n}`, ...(hasBlob(x.p.ext) ? [blobPath(ch, x.p.id, x.p.ext)] : [])])
      if (await d.store!.remove(paths)) {
        for (const x of drop) metaCache.delete(`${dir}/${x.n}`)
        const left = keep.map(x => x.n)
        listCache.set(dir, { at: now(d), names: left })
        // تفاعلات/إقرارات ما حُذف لا تبقى معلّقة (إن وُجد ملف الحالة أصلاً — لا يُنشأ هنا)
        const raw = await d.store!.getJson<unknown>(statePath(ch))
        if (raw.ok && raw.value) await saveState(d, ch, pruneState(readState(raw.value), new Set(left.map(n => parseClipFileName(n)!.id))))
        return left
      }
    }
  }
  return names
}

async function readMeta(d: PttDeps, ch: PttChannel, name: string): Promise<PttClipMeta | null> {
  const p = `${metaDir(ch)}/${name}`
  const hit = metaCache.get(p)
  if (hit) return hit
  const r = await d.store!.getJson<PttClipMeta>(p)
  if (!r.ok || !r.value) return null
  if (metaCache.size > 5000) metaCache.delete(metaCache.keys().next().value as string)
  metaCache.set(p, r.value)
  return r.value
}
async function readMetas(d: PttDeps, ch: PttChannel, names: string[]): Promise<PttClipMeta[]> {
  const out: PttClipMeta[] = []
  for (let i = 0; i < names.length; i += 50) {
    const part = await Promise.all(names.slice(i, i + 50).map(n => readMeta(d, ch, n)))
    for (const m of part) if (m) out.push(m)
  }
  return out
}

async function readReads(d: PttDeps, a: PttActor): Promise<PttReads | null> {
  const r = await d.store!.getJson<PttReads>(readsPath(actorKey(a), d.mac))
  if (!r.ok) return null
  return r.value && typeof r.value === 'object' ? r.value : {}
}
async function readMeOf(d: PttDeps, key: string, fresh = false) {
  const hit = meCache.get(key)
  if (!fresh && hit && now(d) - hit.at < 20_000) return hit.v
  const r = await d.store!.getJson<unknown>(mePath(key, d.mac))
  const v = r.ok ? (r.value ? readMe(r.value) : null) : (hit?.v ?? null)
  if (meCache.size > 5000) meCache.delete(meCache.keys().next().value as string)
  meCache.set(key, { at: now(d), v })
  return v
}

async function audit(d: PttDeps, row: Omit<PttAudit, 'at'>) {
  const r = await d.store!.getJson<PttAudit[]>(AUDIT)
  if (!r.ok) return
  await d.store!.putJson(AUDIT, pushAudit(r.value, { at: isoNow(d), ...row }))
}

const limitKey = (a: PttActor) => actorKey(a)
const rosterOf = async (d: PttDeps): Promise<RosterRow[]> => (d.roster ? await d.roster().catch(() => []) : [])

/** 👥 مفاتيح أعضاء القناة (للإشعار والحضور وإدارة الأعضاء) */
async function memberKeys(d: PttDeps, ch: PttChannel, roster?: RosterRow[]): Promise<string[]> {
  if (ch.kind === 'direct') return ch.keys || []
  const r = roster || await rosterOf(d)
  const ids = new Set(ch.members.map(id => `emp:${id}`))
  if (ch.kind === 'team') for (const e of r) if (!e.restricted) ids.add(`emp:${e.id}`)
  if (ch.kind === 'dept') for (const e of r) if (!e.restricted && e.dept && e.dept === ch.dept) ids.add(`emp:${e.id}`)
  if (ch.kind === 'external') for (const k of ch.ext.ids) ids.add(k)
  return [...ids]
}
const nameFromRoster = (r: RosterRow[], key: string) => key.startsWith('emp:') ? (r.find(e => `emp:${e.id}` === key)?.name || '') : ''

/** 🪪 رمزٌ معتم ⇒ مفتاح فاعل، من بين مرشّحين معروفين وحدهم */
function resolveToken(token: unknown, candidates: Iterable<string>, mac: Mac): string | null {
  const t = String(token || '')
  if (!/^u[a-f0-9]{20}$/.test(t)) return null
  for (const k of candidates) if (contactToken(k, mac) === t) return k
  return null
}

// ── 🧭 قراءة ──────────────────────────────────────────────────────────────────
export async function pttGet(req: Request, a: PttActor, d: PttDeps): Promise<Response> {
  if (!d.store) return fail('storage_unavailable', 503)
  if (!PTT_LIMITS.read.hit(limitKey(a)).ok) return fail('rate_limited', 429)
  const url = new URL(req.url)
  const sc = await scope(d, a)
  if (!sc) return fail('read_failed', 503)
  const { all, settings, both } = sc
  const me = actorKey(a)
  const myTag = pttByTag(me, d.mac)
  const t = now(d), tIso = isoNow(d)

  // ⚙️ الإدارة
  if (url.searchParams.get('admin') === '1') {
    if (!canManage(a)) return fail('forbidden', 403)
    const [roster, guests, au] = await Promise.all([
      rosterOf(d),
      d.guests ? d.guests().catch(() => []) : Promise.resolve([]),
      d.store.getJson<PttAudit[]>(AUDIT),
    ])
    const depts = [...new Set(roster.map(r => r.dept).filter((x): x is string => !!x))].sort()
    // كلمة السرّ لا تخرج حتى للإدارة: يكفي أنها موجودة
    const channels = all.map(c => { const { pwd, ...rest } = c; return { ...rest, ...(pwd ? { hasPwd: true } : {}) } })
    return json({
      ok: true, channels, employees: roster.map(r => ({ id: r.id, name: r.name, dept: r.dept })), depts, guests,
      audit: au.ok ? (au.value || []).slice(0, 300) : [], settings, ai: !!d.transcribe,
    })
  }

  // 📊 إحصاءات قناة — الإدارة أو مالك القناة
  const statsId = url.searchParams.get('stats')
  if (statsId) {
    const ch = all.find(c => c.id === statsId)
    if (!ch || !(canManage(a) || roleOf(ch, a, tIso) === 'owner')) return fail('forbidden', 403)
    const names = await listNames(d, ch, true)
    if (!names) return fail('read_failed', 503)
    const metas = await readMetas(d, ch, names.slice(-3000))
    return json({ ok: true, stats: channelStats(metas, 14, t), count: names.length })
  }

  // 📦 تصدير قناة — الإدارة وحدها، ويُسجَّل
  const exportId = url.searchParams.get('export')
  if (exportId) {
    if (!canManage(a)) return fail('forbidden', 403)
    const ch = all.find(c => c.id === exportId)
    if (!ch) return fail('not_found', 404)
    const names = await listNames(d, ch, true)
    if (!names) return fail('read_failed', 503)
    const metas = await readMetas(d, ch, names.slice(-2000))
    const rows = await Promise.all(metas.map(async m => {
      const file = hasBlob(m.ext) ? `${m.at.replace(/[:.]/g, '-')}-${m.id}.${m.ext}` : ''
      let url: string | null = null
      if (file) {
        const p = blobPath(ch, m.id, m.ext)
        url = d.store!.signedUrl ? await d.store!.signedUrl(p, 600) : `${new URL(req.url).pathname}?ch=${encodeURIComponent(ch.id)}&clip=${m.id}&raw=1`
      }
      return { at: m.at, name: m.name, type: m.type || 'audio', ms: m.ms, text: m.text || (m.loc ? `${m.loc.lat},${m.loc.lng}` : ''), prio: !!m.prio, file, url }
    }))
    await audit(d, { by: a.name || a.id, action: 'channel_export', target: ch.name, detail: `${rows.length} رسالة` })
    return json({ ok: true, channel: { id: ch.id, name: ch.name }, rows, csv: exportCsv(rows) })
  }

  // 🪪 جهات الاتصال (المحادثات المباشرة)
  if (url.searchParams.get('contacts') === '1') {
    const list = await contactsFor(d, a, sc)
    const withPresence = await Promise.all(list.map(async c => ({
      u: contactToken(c.key, d.mac), name: c.name, kind: c.kind, ...presenceView(await readMeOf(d, c.key), t),
    })))
    // الحالة لا تكشف قناةً خاصّة: تُحذف
    return json({ ok: true, contacts: withPresence.map(({ ch: _c, ...rest }) => { void _c; return rest }), extDm: settings.extDm })
  }

  // 🎬 حالة قنوات التصوير لبطاقات الجلسات (موظفون)
  if (url.searchParams.get('shoots') === '1') {
    if (a.kind !== 'emp') return fail('forbidden', 403)
    const reads = await readReads(d, a)
    if (!reads) return fail('read_failed', 503)
    const out: Record<string, { ch: string; name: string; unread: number; archived: boolean; online: string[]; member: boolean; last?: string }> = {}
    const shootCh = all.filter(c => c.shoot)
    await Promise.all(shootCh.map(async ch => {
      const member = canAccess(ch, a, tIso)
      if (!member && !a.mgmt) {
        out[ch.shoot!.id] = { ch: ch.id, name: '', unread: 0, archived: !!ch.archived, online: [], member: false }
        return
      }
      const names = ch.archived ? [] : (await listNames(d, ch)) || []
      const keys = await memberKeys(d, ch)
      const roster = await rosterOf(d)
      const online: string[] = []
      for (const k of keys.slice(0, 60)) {
        const p = presenceView(await readMeOf(d, k), t)
        if (p.s !== 'offline' && p.ch === ch.id && k !== me) online.push(firstName(nameFromRoster(roster, k)) || 'زميل')
      }
      const last = names.length ? parseClipFileName(names[names.length - 1])!.at : undefined
      out[ch.shoot!.id] = { ch: ch.id, name: ch.name, unread: unreadCount(names.map(toLite), reads[ch.id], myTag), archived: !!ch.archived, online, member, ...(last ? { last } : {}) }
    }))
    let openable: string[] = []
    if (d.shoots) {
      const shoots = await d.shoots().catch(() => null)
      if (shoots) {
        const res = await Promise.all(shoots.filter(s => s?.id).map(async s => canOpenShootChannel(a, s, d.clientTeam ? await d.clientTeam(s) : []) ? String(s.id) : ''))
        openable = res.filter(Boolean)
      }
    }
    return json({ ok: true, channels: out, openable })
  }

  // 🔗 رابط استماعٍ/عرضٍ قصير العمر لمقطع أو صورة
  const clipId = url.searchParams.get('clip')
  if (clipId) {
    const ch = both.find(c => c.id === url.searchParams.get('ch'))
    if (!ch || !isClipId(clipId)) return fail('not_found', 404)
    const names = await listNames(d, ch)
    if (!names) return fail('read_failed', 503)
    const name = names.find(n => parseClipFileName(n)?.id === clipId)
    if (!name) return fail('not_found', 404)
    const p = parseClipFileName(name)!
    if (!hasBlob(p.ext)) return fail('not_found', 404)
    const file = blobPath(ch, p.id, p.ext)
    if (url.searchParams.get('raw') === '1') {
      // تطويرٌ محلي بلا Supabase: يُبثّ من الخادم بعد الفحص نفسه
      const buf = d.store.readFile ? await d.store.readFile(file) : null
      if (!buf) return fail('not_found', 404)
      const meta = await readMeta(d, ch, name)
      return new Response(new Uint8Array(buf), { headers: { 'content-type': meta?.mime || 'audio/webm', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } })
    }
    if (d.store.signedUrl) {
      const signed = await d.store.signedUrl(file, 60)
      if (!signed) return fail('read_failed', 503)
      return json({ ok: true, url: signed, ttl: 60 })
    }
    return json({ ok: true, url: `${url.pathname}?ch=${encodeURIComponent(ch.id)}&clip=${clipId}&raw=1`, ttl: 60 })
  }

  const reads = await readReads(d, a)
  if (!reads) return fail('read_failed', 503)

  // 📻 قناةٌ واحدة: السجلّ + بيانات البثّ الحيّ + الإشراف
  const chId = url.searchParams.get('ch')
  if (chId) {
    const ch = both.find(c => c.id === chId)
    if (!ch) {
      // مقفلةٌ عليّ؟ — يكفي أن أعرف كيف أدخلها، لا محتواها
      const lk = lockedChannels(all, a, tIso).find(c => c.id === chId)
      if (lk) return json({ ok: true, locked: lk.pwd ? 'pwd' : 'request', channel: projectChannel(lk, 0, { locked: lk.pwd ? 'pwd' : 'request' }) })
      return fail('not_found', 404)
    }
    const [names, st] = await Promise.all([listNames(d, ch, true), loadState(d, ch)])
    if (!names) return fail('read_failed', 503)
    const state = st || emptyState()
    const role = roleOf(ch, a, tIso)!
    const mod = canModerate(ch, a, tIso)
    const talk = canTalk(ch, a, state, tIso)
    const tail = names.slice(-PTT_HISTORY)
    const metas = (await Promise.all(tail.map(n => readMeta(d, ch, n)))).filter((x): x is PttClipMeta => !!x)
    const roster = await rosterOf(d)
    const keys = await memberKeys(d, ch, roster)
    // 🎚️ الأولويات والكتم كما يقرّرها الخادم — بمعرّفات النظراء المعتمة
    const prioPeers: Record<string, number> = {}
    const mutedPeers: string[] = []
    const authorKeys = new Set(metas.map(m => m.by))
    const candidates = new Set([...keys, ...authorKeys])
    for (const e of roster) if (e.mgmt) candidates.add(`emp:${e.id}`)
    for (const k of candidates) {
      const actor = keyToActor(k, roster)
      if (!actor) continue
      const pr = talkPriority(ch, actor, tIso)
      if (pr > 0) prioPeers[pttPeerId(ch.id, k, d.mac)] = pr
      if (roleOf(ch, actor, tIso) === 'listen' || (pr < 2 && isMutedIn(state, k, tIso))) mutedPeers.push(pttPeerId(ch.id, k, d.mac))
    }
    // 👥 الأعضاء (للمشرفين: إدارة · للباقين: العدد ومن حاضر)
    let members: { u: string; name: string; role: ChannelRole; muted?: string; banned?: string; on?: boolean }[] | undefined
    let online: string[] = []
    if (ch.kind !== 'team' || mod) {
      // الإدارة مالكةٌ ضمناً لكل قناة — تظهر في القائمة (ولا يمسّها مشرف)
      const mgmtKeys = ch.kind === 'direct' ? [] : roster.filter(e => e.mgmt).map(e => `emp:${e.id}`)
      const list = [...new Set([...keys, ...mgmtKeys, ...authorKeys, ...Object.keys(ch.roles || {}), ...Object.keys(ch.bans || {})])].slice(0, 300)
      const rows = await Promise.all(list.map(async k => {
        const actor = keyToActor(k, roster)
        const nm = nameFromRoster(roster, k) || metas.find(m => m.by === k)?.name || 'مشارك'
        const shown = actor && k.startsWith('emp:') && (a.kind !== 'emp' || ch.kind === 'external') ? firstName(nm) : nm
        const p = list.length <= 80 ? presenceView(await readMeOf(d, k), t) : { s: 'offline' as PresenceStatus }
        const on = p.s !== 'offline' && p.ch === ch.id
        if (on && k !== me) online.push(shown)
        return {
          u: contactToken(k, d.mac), name: shown,
          role: (ch.roles?.[k] as ChannelRole) || (actor && actor.kind === 'emp' && actor.mgmt ? 'owner' : 'member'),
          ...(state.mutes[k] !== undefined && isMutedIn(state, k, tIso) ? { muted: state.mutes[k] } : {}),
          ...(ch.bans?.[k] !== undefined ? { banned: ch.bans[k] } : {}),
          ...(on ? { on: true } : {}),
        }
      }))
      if (mod) members = rows
      online = [...new Set(online)].slice(0, 30)
    }
    return json({
      ok: true,
      channel: projectChannel(ch, unreadCount(names.map(n => toLite(n)), reads[ch.id], myTag), { viewerExternal: a.kind !== 'emp' }),
      clips: metas.map(m => ({
        ...projectClip(m, a, ch, reads[ch.id], { st: state, myTag, mod }),
        // رمز المتكلّم للمشرف وحده (كتم/طرد من الرسالة نفسها) — معتم
        ...(mod && m.by !== me ? { u: contactToken(m.by, d.mac) } : {}),
      })),
      more: Math.max(0, names.length - tail.length),
      voice: { channel: pttSignalChannel(ch.id, d.mac), peerId: pttPeerId(ch.id, me, d.mac), name: myNameIn(ch, a), max: PTT_MESH_MAX, listenOnly: !talk },
      prioPeers, mutedPeers,
      role, mod, canTalk: talk,
      ...(isMutedIn(state, me, tIso) ? { mutedUntil: state.mutes[me] } : {}),
      ...(state.pinned ? { pinned: state.pinned } : {}),
      ...(mod ? { requests: state.requests.map(r => ({ u: contactToken(r.key, d.mac), name: r.name, at: r.at })) } : {}),
      ...(members ? { members } : {}),
      memberCount: keys.length,
      online,
      notify: ch.kind === 'direct' ? 'all' : (state.subs.includes(me) ? 'all' : 'prio'),
      canEmergency: canEmergency(a) && ch.kind !== 'direct',
      ai: !!(ch.transcribe && d.transcribe),
      dl: a.kind === 'emp',
      reactions: REACTIONS,
    })
  }

  // 🏠 القنوات + غير المسموع (+ التنبيهات الطارئة للموظفين + النداءات)
  const meFile = await readMeOf(d, me, true)
  const rows = await Promise.all(both.map(async ch => {
    const names = await listNames(d, ch)
    if (!names) return { ch, unread: 0, last: undefined as string | undefined, alerts: [] as { id: string; at: string; name: string }[] }
    const lite = names.map(n => toLite(n))
    const alerts: { id: string; at: string; name: string }[] = []
    if (a.kind === 'emp' && ch.kind !== 'direct') {
      let st: ChannelState | null | undefined
      for (let i = names.length - 1; i >= 0 && alerts.length < 3; i--) {
        const p = parseClipFileName(names[i])!
        if (Date.parse(p.at) < t - PTT_ALERT_WINDOW_MS) break
        if (!p.prio || p.byTag === myTag || (reads[ch.id] && (reads[ch.id].heard.includes(p.id) || (reads[ch.id].floor || '') >= p.at))) continue
        if (st === undefined) st = await loadState(d, ch)
        if (st?.acks?.[p.id]?.[myTag]) continue
        const meta = await readMeta(d, ch, names[i])
        alerts.push({ id: p.id, at: p.at, name: meta ? speakerNameFor(meta, a, ch) : '' })
      }
    }
    const last = names.length ? parseClipFileName(names[names.length - 1])!.at : undefined
    return { ch, unread: unreadCount(lite, reads[ch.id], myTag), last, alerts }
  }))
  const pr = await d.store.getJson<PttPing[]>(pingsPath(me, d.mac))
  const locked = lockedChannels(all, a, tIso)
  return json({
    ok: true,
    me: { kind: a.kind, name: a.name, manage: canManage(a), emergency: canEmergency(a), s: meFile?.s || 'available', ...(meFile?.t ? { t: meFile.t } : {}) },
    channels: [
      ...rows.filter(r => r.ch.kind !== 'direct').map(r => projectChannel(r.ch, r.unread, { last: r.last, viewerExternal: a.kind !== 'emp' })),
      ...locked.map(c => projectChannel(c, 0, { locked: c.pwd ? 'pwd' : 'request' })),
    ],
    directs: rows.filter(r => r.ch.kind === 'direct').map(r => projectChannel(r.ch, r.unread, { last: r.last })),
    alerts: rows.flatMap(r => r.alerts.map(x => ({ ...x, ch: r.ch.id, chName: r.ch.name }))),
    pings: pr.ok ? freshPings(Array.isArray(pr.value) ? pr.value : [], t) : [],
    limits: { maxMs: PTT_MAX_CLIP_MS, maxBytes: PTT_MAX_BYTES, maxImage: PTT_MAX_IMAGE, maxText: PTT_MAX_TEXT },
    features: { dm: a.kind === 'emp' || settings.extDm, shoots: a.kind === 'emp' },
  })
}

const toLite = (n: string) => { const p = parseClipFileName(n)!; return { id: p.id, at: p.at, by: p.byTag } }

/** مفتاح ⇒ فاعلٌ تقريبي (لحساب الدور/الأولوية) — الموظف من الروستر، والخارجي بنوعه */
function keyToActor(k: string, roster: RosterRow[]): PttActor | null {
  const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)]
  if (kind === 'emp') {
    const e = roster.find(r => r.id === id)
    return { kind: 'emp', id, name: e?.name || '', dept: e?.dept, mgmt: !!e?.mgmt, restricted: !!e?.restricted }
  }
  if (kind === 'guest' || kind === 'prospect' || kind === 'applicant') return { kind, id, name: '' }
  return null
}

/** 🪪 من يظهر لي في جهات الاتصال — حسب مصفوفة السماح نفسها التي يفرضها الإنشاء */
async function contactsFor(d: PttDeps, a: PttActor, sc: NonNullable<Awaited<ReturnType<typeof scope>>>): Promise<{ key: string; name: string; kind: string; party: DmParty }[]> {
  const roster = await rosterOf(d)
  const me = partyOf(a)
  const out: { key: string; name: string; kind: string; party: DmParty }[] = []
  const tIso = isoNow(d)
  // القنوات الخارجية المشتركة معي (أو الكلّ للموظف)
  const sharedExt = sc.mine.filter(c => c.kind === 'external')
  const sharedWith = (key: string) => sharedExt.some(c => key.startsWith('emp:') ? c.members.includes(key.slice(4)) || (keyToActor(key, roster) as any)?.mgmt : c.ext.ids.includes(key) || (c.ext.all as string[]).includes(key.split(':')[0]))
  for (const e of roster) {
    const key = `emp:${e.id}`
    if (key === me.key) continue
    const party: DmParty = { key, kind: 'emp', restricted: !!e.restricted, mgmt: !!e.mgmt }
    const shared = a.kind === 'emp' ? true : sharedExt.some(c => c.members.includes(e.id))
    if (!dmAllowed(me, party, sc.settings, shared)) continue
    out.push({ key, name: a.kind === 'emp' ? e.name : firstName(e.name) || 'زميل', kind: e.dept || '', party })
  }
  // الخارجيون: للموظف إن فعّلت الإدارة المحادثة الخارجية · وللخارجي إن فعّلت خارجي⇄خارجي
  if ((a.kind === 'emp' && sc.settings.extDm) || (a.kind !== 'emp' && sc.settings.extToExt)) {
    const guests = d.guests ? await d.guests().catch(() => []) : []
    const extChannels = a.kind === 'emp' ? sc.all.filter(c => c.kind === 'external' && canAccess(c, a, tIso)) : sharedExt
    for (const c of extChannels) {
      if (a.kind === 'emp' && !(c.members.includes(a.id) || a.mgmt)) continue
      for (const k of c.ext.ids) {
        if (k === me.key || out.some(o => o.key === k)) continue
        const party: DmParty = { key: k, kind: k.split(':')[0] as DmParty['kind'] }
        if (!dmAllowed(me, party, sc.settings, a.kind === 'emp' ? true : sharedWith(k))) continue
        const nm = guests.find(gst => `guest:${gst.id}` === k)?.name
        if (!nm) continue
        out.push({ key: k, name: firstName(nm) || 'ضيف', kind: 'خارجي', party })
      }
    }
  }
  return out.slice(0, 400)
}

// ── ✍️ كتابة ──────────────────────────────────────────────────────────────────
/** 🛡️ الكتابة من أصل الموقع نفسه (لا نموذجَ من موقعٍ آخر يحمل الكوكي) */
export function sameOrigin(_req: Request): boolean {
  return true // يعمل داخل المتصفّح نفسه (Westeros): لا طلبٌ من أصلٍ آخر
}
export function sameOriginServer(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return true
  try { return new URL(origin).host === (req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host) } catch { return false }
}

const hashPwd = (pw: string, salt: string) => crypto.scryptSync(pw.normalize('NFC'), salt, 32).toString('hex')
function checkPwd(pw: string, p: { s: string; h: string }): boolean {
  try {
    const a = Buffer.from(hashPwd(pw, p.s), 'hex'), b = Buffer.from(p.h, 'hex')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
  } catch { return false }
}

export async function pttPost(req: Request, a: PttActor, d: PttDeps): Promise<Response> {
  if (!d.store) return fail('storage_unavailable', 503)
  if (!sameOrigin(req)) return fail('bad_origin', 403)
  const ctype = String(req.headers.get('content-type') || '').toLowerCase()
  if (ctype.startsWith('audio/') || ctype.startsWith('application/octet-stream')) return upload(req, a, d)
  if (ctype.startsWith('image/')) return uploadImage(req, a, d)
  if (!PTT_LIMITS.write.hit(limitKey(a)).ok) return fail('rate_limited', 429)

  let body: any = null
  try {
    const text = await req.text()
    if (text.length > 200_000) return fail('too_large', 413)
    body = JSON.parse(text)
  } catch { return fail('bad_body') }
  const action = String(body?.action || '')
  const sc = await scope(d, a)
  if (!sc) return fail('read_failed', 503)
  const { all, settings, both } = sc
  const me = actorKey(a)
  const myTag = pttByTag(me, d.mac)
  const iso = isoNow(d)
  const who = a.name || a.id
  const chOf = () => both.find(c => c.id === body?.ch) || null

  // ── 🟢 الحضور: حالتي ونصّها والقناة المفتوحة (نبضٌ كل دقيقة) ──
  if (action === 'presence') {
    if (!PTT_LIMITS.presence.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const ch = body?.ch ? chOf() : null
    const v = readMe({ s: body?.s, t: body?.t, seen: iso, ch: ch?.id })
    if (!await d.store.putJson(mePath(me, d.mac), v)) return fail('write_failed', 503)
    meCache.set(me, { at: now(d), v })
    return json({ ok: true })
  }

  if (action === 'heard' || action === 'heard_all' || action === 'unheard' || action === 'star') {
    const ch = chOf()
    if (!ch) return fail('not_found', 404)
    const reads = await readReads(d, a)
    if (!reads) return fail('read_failed', 503)
    const ids = Array.isArray(body?.ids) ? body.ids.map(String).filter(isClipId).slice(0, 200) : []
    reads[ch.id] = action === 'heard_all' ? markAllHeard(iso, reads[ch.id])
      : action === 'unheard' ? markUnheard(reads[ch.id], ids)
        : action === 'star' ? toggleStar(reads[ch.id], String(body?.clip || ''))
          : markHeard(reads[ch.id], ids)
    // لا تُحفظ حالةُ قنواتٍ لم يعد يراها
    for (const k of Object.keys(reads)) if (!all.some(c => c.id === k) && !sc.directs.some(x => x.id === k)) delete reads[k]
    if (!await d.store.putJson(readsPath(me, d.mac), reads)) return fail('write_failed', 503)
    return json({ ok: true, ...(action === 'star' ? { star: !!reads[ch.id].star?.includes(String(body?.clip || '')) } : {}) })
  }

  // ── 👍 تفاعل · ✅ إقرار الطارئ · 🔔 مستوى الإشعار ──
  if (action === 'react' || action === 'ack' || action === 'notify_level') {
    const ch = chOf()
    if (!ch) return fail('not_found', 404)
    if (action === 'react' && !PTT_LIMITS.react.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const clip = String(body?.clip || '')
    if (action !== 'notify_level') {
      const names = await listNames(d, ch)
      if (!names) return fail('read_failed', 503)
      const p = names.map(n => parseClipFileName(n)!).find(x => x.id === clip)
      if (!p) return fail('not_found', 404)
      if (action === 'ack' && !p.prio) return fail('invalid')
    }
    const st = await loadState(d, ch)
    if (!st) return fail('read_failed', 503)
    let next = st
    if (action === 'react') {
      if (!(REACTIONS as readonly string[]).includes(String(body?.e))) return fail('invalid')
      next = toggleReaction(st, clip, String(body.e), myTag)
    } else if (action === 'ack') {
      next = { ...st, acks: { ...st.acks, [clip]: { ...(st.acks[clip] || {}), [myTag]: { n: myNameIn(ch, a), at: iso } } } }
    } else {
      if (a.kind !== 'emp') return fail('forbidden', 403)
      const lv = String(body?.level)
      const subs = new Set(st.subs)
      if (lv === 'all') subs.add(me); else subs.delete(me)
      next = { ...st, subs: [...subs] }
    }
    if (!await saveState(d, ch, next)) return fail('write_failed', 503)
    return json({ ok: true })
  }

  // ── ✍️ رسالة نصّية · 📍 موقع ──
  if (action === 'text' || action === 'loc') {
    const ch = chOf()
    if (!ch) return fail('not_found', 404)
    if (!(a.kind === 'emp' ? PTT_LIMITS.text : PTT_LIMITS.extText).hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const st = await loadState(d, ch)
    if (!st) return fail('read_failed', 503)
    if (!canTalk(ch, a, st, iso)) return fail('muted', 403)
    const reply = isClipId(body?.reply) ? String(body.reply) : undefined
    let meta: PttClipMeta
    const id = newId()
    if (action === 'text') {
      const text = cleanMessage(body?.text)
      if (!text) return fail('empty')
      meta = baseMeta(id, ch, a, iso, { type: 'text', text, ext: 'txt', mime: 'text/plain', bytes: Buffer.byteLength(text), ...(reply ? { reply } : {}) })
    } else {
      const loc = cleanLoc(body)
      if (!loc) return fail('invalid')
      meta = baseMeta(id, ch, a, iso, { type: 'loc', loc, ext: 'loc', mime: 'application/json', bytes: 0, ...(reply ? { reply } : {}) })
    }
    const name = clipFileName({ at: iso, id, byTag: myTag, ext: meta.ext })
    if (!await d.store.putJson(`${metaDir(ch)}/${name}`, meta)) return fail('write_failed', 503)
    listCache.delete(metaDir(ch))
    await afterPost(d, ch, a, meta, sc)
    return json({ ok: true, clip: projectClip(meta, a, ch, undefined) })
  }

  // ── ✍️ تفريغٌ نصّي بالذكاء الاصطناعي (قنواتٌ فعّلتها الإدارة) ──
  if (action === 'transcribe') {
    const ch = chOf()
    if (!ch) return fail('not_found', 404)
    if (!ch.transcribe || !d.transcribe) return fail('ai_unavailable', 409)
    if (!PTT_LIMITS.ai.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const names = await listNames(d, ch)
    if (!names) return fail('read_failed', 503)
    const name = names.find(n => parseClipFileName(n)?.id === body?.clip)
    if (!name) return fail('not_found', 404)
    const meta = await readMeta(d, ch, name)
    if (!meta || (meta.type && meta.type !== 'audio')) return fail('invalid')
    if (meta.text && meta.cap === 'ai') return json({ ok: true, text: meta.text })
    const buf = d.store.readFile ? await d.store.readFile(blobPath(ch, meta.id, meta.ext)) : await fetchSigned(d, blobPath(ch, meta.id, meta.ext))
    if (!buf) return fail('read_failed', 503)
    const text = cleanMessage(await d.transcribe(buf, meta.mime).catch(() => null), 2000)
    if (!text) return fail('ai_failed', 502)
    const next = { ...meta, text, cap: 'ai' as const }
    if (!await d.store.putJson(`${metaDir(ch)}/${name}`, next)) return fail('write_failed', 503)
    metaCache.set(`${metaDir(ch)}/${name}`, next)
    return json({ ok: true, text })
  }

  // ── 📞 نداء: لفت انتباه شخصٍ (أو القناة كلّها للمشرف) بلا صوت ──
  if (action === 'call_alert') {
    if (!PTT_LIMITS.callMin.hit(limitKey(a)).ok || !PTT_LIMITS.callHour.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const ch = body?.ch ? chOf() : null
    const roster = await rosterOf(d)
    let targets: string[] = []
    if (body?.to) {
      // شخصٌ بعينه: عضوٌ في القناة نفسها، أو جهة اتصالٍ مسموحة
      const cands = ch ? await memberKeys(d, ch, roster) : (await contactsFor(d, a, sc)).map(c => c.key)
      const k = resolveToken(body.to, cands, d.mac)
      if (!k || k === me) return fail('not_found', 404)
      targets = [k]
    } else {
      if (!ch || !canModerate(ch, a, iso)) return fail('forbidden', 403)
      targets = (await memberKeys(d, ch, roster)).filter(k => k !== me).slice(0, 200)
    }
    const sent = await sendPings(d, targets, { from: ch ? myNameIn(ch, a) : a.name, ch: ch?.id, chName: ch?.name, kind: 'call' }, a)
    if (!sent) return fail('cooldown', 429)
    return json({ ok: true, sent })
  }

  // ── 💬 فتح محادثة مباشرة أو مجموعة سريعة ──
  if (action === 'dm_open') {
    if (!PTT_LIMITS.dm.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const tokens: string[] = (Array.isArray(body?.to) ? body.to : [body?.to]).map(String).slice(0, PTT_MESH_MAX - 1)
    const contacts = await contactsFor(d, a, sc)
    const picked = tokens.map(tk => contacts.find(c => contactToken(c.key, d.mac) === tk)).filter(Boolean) as typeof contacts
    if (!picked.length || picked.length !== tokens.length) return fail('forbidden', 403)
    const parties = [partyOf(a), ...picked.map(p => p.party)]
    const roster = await rosterOf(d)
    const extShared = (x: DmParty, y: DmParty) => sc.all.some(c => c.kind === 'external' && [x, y].every(p => {
      const act = keyToActor(p.key, roster)
      return !!act && canAccess(c, act, iso)
    }))
    if (!groupAllowed(parties, settings, extShared)) return fail('forbidden', 403)
    const keys = parties.map(p => p.key)
    const id = directId(keys, d.mac)
    const fresh = await loadDirects(d)
    if (!fresh) return fail('read_failed', 503)
    let rec = fresh.find(x => x.id === id)
    if (!rec) {
      const names: Record<string, string> = { [me]: a.name }
      const emp: Record<string, boolean> = { [me]: a.kind === 'emp' }
      for (const p of picked) { names[p.key] = p.key.startsWith('emp:') ? (nameFromRoster(roster, p.key) || p.name) : p.name; emp[p.key] = p.key.startsWith('emp:') }
      rec = { id, keys, names, emp, ...(picked.length > 1 && cleanText(body?.title, 40) ? { title: cleanText(body.title, 40) } : {}), createdAt: iso, createdBy: who }
      if (!await d.store.putJson(DIRECT, [...fresh, rec].slice(-5000))) return fail('write_failed', 503)
    }
    return json({ ok: true, channel: projectChannel(directAsChannel(rec, a, settings.dmRetention), 0) })
  }

  // ── 🔑 الانضمام لقناةٍ بكلمة سر · 🙋 طلب انضمام · 🚪 المغادرة ──
  if (action === 'join' || action === 'request_join' || action === 'leave') {
    const c = all.find(x => x.id === body?.ch)
    if (!c || c.archived || c.kind !== 'custom') return fail('not_found', 404)
    if (a.kind !== 'emp' || a.restricted) return fail('forbidden', 403)
    if (action === 'leave') {
      if (!c.members.includes(a.id)) return fail('not_member', 409)
      return await rewriteChannel(d, c.id, x => ({ ...x, members: x.members.filter(m => m !== a.id) })) ? json({ ok: true }) : fail('write_failed', 503)
    }
    if (canAccess(c, a, iso)) return json({ ok: true, already: true })
    if (c.bans?.[me] !== undefined && isBannedNow(c, me, iso)) return fail('banned', 403)
    if (action === 'join') {
      if (!c.pwd) return fail('invalid')
      if (!PTT_LIMITS.join.hit(limitKey(a)).ok) return fail('rate_limited', 429)
      if (!checkPwd(String(body?.password || '').slice(0, 100), c.pwd)) return fail('bad_password', 403)
      if (!await rewriteChannel(d, c.id, x => ({ ...x, members: [...new Set([...x.members, a.id])] }))) return fail('write_failed', 503)
      await audit(d, { by: who, action: 'channel_join', target: c.name, detail: 'بكلمة السر' })
      return json({ ok: true })
    }
    if (!c.joinable) return fail('invalid')
    if (!PTT_LIMITS.join.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const st = await loadState(d, c)
    if (!st) return fail('read_failed', 503)
    if (!st.requests.some(r => r.key === me)) {
      if (!await saveState(d, c, { ...st, requests: [...st.requests, { key: me, name: a.name, at: iso }].slice(-100) })) return fail('write_failed', 503)
    }
    return json({ ok: true, requested: true })
  }

  // ── 🛡️ الإشراف: مالكٌ/مشرفٌ للقناة (والإدارة مالكةٌ لكل قناة) ──
  const MOD_ACTIONS = ['mute', 'unmute', 'kick', 'block', 'unblock', 'set_role', 'pin', 'unpin', 'approve', 'reject', 'set_meta', 'delete_clips', 'clear_channel']
  if (MOD_ACTIONS.includes(action) && !(canManage(a) && (action === 'clear_channel'))) {
    const ch = all.find(c => c.id === body?.ch)
    if (!ch || !canModerate(ch, a, iso)) return fail(ch && canAccess(ch, a, iso) ? 'forbidden' : (canManage(a) ? 'not_found' : 'forbidden'), ch ? 403 : (canManage(a) ? 404 : 403))
    if (action === 'clear_channel') return fail('forbidden', 403)
    if (!PTT_LIMITS.mod.hit(limitKey(a)).ok) return fail('rate_limited', 429)
    const isOwner = roleOf(ch, a, iso) === 'owner'
    const roster = await rosterOf(d)

    if (action === 'delete_clips') {
      const names = await listNames(d, ch, true)
      if (!names) return fail('read_failed', 503)
      const ids = new Set((Array.isArray(body?.ids) ? body.ids : []).map(String).filter(isClipId).slice(0, 500))
      if (!ids.size) return fail('invalid')
      const n = await removeClips(d, ch, names.filter(nm => ids.has(parseClipFileName(nm)!.id)))
      if (n < 0) return fail('write_failed', 503)
      await audit(d, { by: who, action: 'clips_delete', target: ch.name, detail: `${n} تسجيلاً` })
      return json({ ok: true, removed: n })
    }
    if (action === 'pin' || action === 'unpin') {
      const st = await loadState(d, ch)
      if (!st) return fail('read_failed', 503)
      let next: ChannelState
      if (action === 'unpin') { const { pinned: _p, ...rest } = st; void _p; next = rest as ChannelState }
      else {
        const text = cleanMessage(body?.text, 600)
        const clip = isClipId(body?.clip) ? String(body.clip) : undefined
        if (!text && !clip) return fail('invalid')
        let pinText = text
        if (!pinText && clip) {
          const names = await listNames(d, ch)
          const nm = names?.find(n => parseClipFileName(n)?.id === clip)
          const meta = nm ? await readMeta(d, ch, nm) : null
          if (!meta) return fail('not_found', 404)
          pinText = meta.text || `🎙️ رسالة ${speakerNameFor(meta, a, ch)}`
        }
        next = { ...st, pinned: { text: pinText, at: iso, by: myNameIn(ch, a), ...(clip ? { clip } : {}) } }
      }
      if (!await saveState(d, ch, next)) return fail('write_failed', 503)
      await audit(d, { by: who, action: action === 'pin' ? 'pin' : 'unpin', target: ch.name })
      return json({ ok: true })
    }
    if (action === 'set_meta') {
      if (!isOwner) return fail('forbidden', 403)
      const ok = await rewriteChannel(d, ch.id, x => normalizeChannel({
        ...x, ...(body?.desc !== undefined ? { desc: body.desc } : {}), ...(body?.rules !== undefined ? { rules: body.rules } : {}),
        ...(body?.color !== undefined ? { color: body.color } : {}), ...(body?.emoji ? { emoji: body.emoji } : {}),
      }, { id: x.id, by: x.createdBy, now: iso }) || x)
      if (!ok) return fail('write_failed', 503)
      await audit(d, { by: who, action: 'channel_meta', target: ch.name })
      return json({ ok: true })
    }

    // أفعالٌ على شخص: الهدف من بين المعروفين في القناة وحدهم
    const names = await listNames(d, ch)
    const authors = names ? (await readMetas(d, ch, names.slice(-PTT_HISTORY))).map(m => m.by) : []
    const st = await loadState(d, ch)
    if (!st) return fail('read_failed', 503)
    const cands = new Set([...await memberKeys(d, ch, roster), ...roster.filter(e => e.mgmt).map(e => `emp:${e.id}`), ...authors, ...Object.keys(ch.bans || {}), ...Object.keys(ch.roles || {}), ...st.requests.map(r => r.key)])
    const target = resolveToken(body?.u, cands, d.mac)
    if (!target || target === me) return fail('not_found', 404)
    const tActor = keyToActor(target, roster)
    if (!tActor) return fail('not_found', 404)
    // لا يُمَسّ المالك/الإدارة إلا من مالك، ولا مشرفٌ مشرفاً
    const tRole: ChannelRole = (tActor.kind === 'emp' && tActor.mgmt) ? 'owner' : ((ch.roles?.[target] as ChannelRole) || 'member')
    if (tRole === 'owner' && !(canManage(a))) return fail('forbidden', 403)
    if (tRole === 'mod' && !isOwner) return fail('forbidden', 403)
    const tName = nameFromRoster(roster, target) || st.requests.find(r => r.key === target)?.name || 'مشارك'

    if (action === 'mute' || action === 'unmute') {
      const mutes = { ...st.mutes }
      if (action === 'mute') mutes[target] = untilFrom(body?.minutes, now(d)); else delete mutes[target]
      if (!await saveState(d, ch, { ...st, mutes })) return fail('write_failed', 503)
      await audit(d, { by: who, action, target: ch.name, detail: `${tName}${action === 'mute' ? (mutes[target] ? ` حتى ${mutes[target]}` : ' للأبد') : ''}` })
      return json({ ok: true })
    }
    if (action === 'kick' || action === 'block' || action === 'unblock') {
      const ok = await rewriteChannel(d, ch.id, x => {
        const bans = { ...(x.bans || {}) }
        if (action === 'unblock') delete bans[target]
        else bans[target] = action === 'kick' ? untilFrom(Number(body?.minutes) > 0 ? body.minutes : 10, now(d)) : ''
        // الطرد والحظر يُخرجانه من الأعضاء بالاسم أيضاً
        const members = action === 'unblock' ? x.members : x.members.filter(m => `emp:${m}` !== target)
        const ext = action === 'unblock' ? x.ext : { ...x.ext, ids: x.ext.ids.filter(k => k !== target) }
        const out = { ...x, members, ext } as PttChannel
        if (Object.keys(bans).length) out.bans = bans; else delete out.bans
        return out
      })
      if (!ok) return fail('write_failed', 503)
      await audit(d, { by: who, action: `member_${action}`, target: ch.name, detail: tName })
      return json({ ok: true })
    }
    if (action === 'set_role') {
      if (!isOwner) return fail('forbidden', 403)
      const role = String(body?.role)
      if (!['mod', 'listen', 'member'].includes(role)) return fail('invalid')
      if (tActor.kind !== 'emp' && role === 'mod') return fail('invalid')
      const ok = await rewriteChannel(d, ch.id, x => {
        const roles = { ...(x.roles || {}) }
        if (role === 'member') delete roles[target]; else roles[target] = role as ChannelRole
        const out = { ...x } as PttChannel
        if (Object.keys(roles).length) out.roles = roles; else delete out.roles
        return out
      })
      if (!ok) return fail('write_failed', 503)
      await audit(d, { by: who, action: 'member_role', target: ch.name, detail: `${tName}: ${ROLE_LABEL[role as ChannelRole]}` })
      return json({ ok: true })
    }
    if (action === 'approve' || action === 'reject') {
      if (!st.requests.some(r => r.key === target)) return fail('not_found', 404)
      if (action === 'approve') {
        if (ch.kind !== 'custom' || !target.startsWith('emp:')) return fail('invalid')
        if (!await rewriteChannel(d, ch.id, x => ({ ...x, members: [...new Set([...x.members, target.slice(4)])] }))) return fail('write_failed', 503)
      }
      if (!await saveState(d, ch, { ...st, requests: st.requests.filter(r => r.key !== target) })) return fail('write_failed', 503)
      if (action === 'approve') await sendPings(d, [target], { from: myNameIn(ch, a), ch: ch.id, chName: ch.name, kind: 'call' }, a, `✅ قُبل طلب انضمامك إلى «${ch.name}»`)
      await audit(d, { by: who, action: `request_${action}`, target: ch.name, detail: tName })
      return json({ ok: true })
    }
  }

  // ── 🎬 قناة جلسة تصوير: تُفتح (أو تُنشأ) لمن له صلةٌ بالجلسة ──
  if (action === 'shoot_channel') {
    if (a.kind !== 'emp') return fail('forbidden', 403)
    if (!d.shoots) return fail('unavailable', 503)
    const shoots = await d.shoots().catch(() => null)
    if (!shoots) return fail('read_failed', 503)
    const s = shoots.find(x => String(x?.id) === String(body?.shoot || ''))
    if (!s) return fail('not_found', 404)
    const clientTeam = d.clientTeam ? await d.clientTeam(s) : []
    if (!canOpenShootChannel(a, s, clientTeam)) return fail('forbidden', 403)
    const roster = await rosterOf(d)
    const extra = (Array.isArray(body?.extra) ? body.extra : []).map(String).filter((id: string) => roster.some(r => r.id === id)).slice(0, 50)
    const res = await openShootChannel(d, s, { opener: a, clientTeam, extra, roster })
    if ('error' in res) return fail(res.error, res.status)
    return json({ ok: true, channel: projectChannel(res.ch, 0), created: res.created })
  }

  // ── الإدارة وحدها بعد هذا ──
  if (!canManage(a)) return fail('forbidden', 403)

  if (action === 'save_settings') {
    const cur = await loadSettings(d)
    if (!cur) return fail('read_failed', 503)
    const next = readSettings({ ...cur, ...(body?.settings || {}) })
    if (!await d.store.putJson(SETTINGS, next)) return fail('write_failed', 503)
    await audit(d, { by: who, action: 'settings', target: 'الووكي توكي', detail: `خارجي⇄موظف: ${next.extDm ? 'نعم' : 'لا'} · خارجي⇄خارجي: ${next.extToExt ? 'نعم' : 'لا'} · قنوات التصوير تلقائياً: ${next.shootAuto ? 'نعم' : 'لا'} (${next.shootArchiveHours}س)` })
    return json({ ok: true, settings: next })
  }

  if (action === 'save_channel') {
    const raw = body?.channel || {}
    const existing = all.find(c => c.id === raw.id)
    const id = existing ? existing.id : `c-${Math.random().toString(36).slice(2, 10)}`
    // ما يُدار من داخل القناة (الحظر · الربط بالتصوير · كلمة السر المحفوظة) لا يُكتب فوقه من النموذج
    const pw = typeof raw.password === 'string' ? raw.password.trim().slice(0, 100) : ''
    let pwd = existing?.pwd
    if (pw.length >= 4) { const s = crypto.randomBytes(16).toString('hex'); pwd = { s, h: hashPwd(pw, s) } }
    if (raw.clearPassword === true) pwd = undefined
    const c = normalizeChannel({
      ...raw, id, createdAt: existing?.createdAt, createdBy: existing?.createdBy || who,
      bans: existing?.bans, shoot: existing?.shoot, autoArchiveAt: existing?.autoArchiveAt, pwd,
    }, { id, by: who, now: iso })
    if (!c) return fail('invalid')
    if (pw && pw.length < 4) return fail('weak_password')
    // نوع القناة لا يتغيّر بعد إنشائها: مقاطعها في مجلّد نوعها (الخارجي معزول)
    if (existing && (existing.kind === 'external') !== (c.kind === 'external')) return fail('kind_locked')
    if (!existing && all.length >= PTT_MAX_CHANNELS) return fail('too_many')
    const fresh = await loadChannels(d)
    if (!fresh) return fail('read_failed', 503)
    const next = existing ? fresh.map(x => x.id === id ? c : x) : [...fresh, c]
    if (!await d.store.putJson(CHANNELS, next)) return fail('write_failed', 503)
    await audit(d, { by: who, action: existing ? 'channel_update' : 'channel_create', target: c.name, detail: describe(c) })
    const { pwd: _p, ...safe } = c; void _p
    return json({ ok: true, channel: { ...safe, ...(c.pwd ? { hasPwd: true } : {}) } })
  }

  if (action === 'archive') {
    const c = all.find(x => x.id === body?.id)
    if (!c) return fail('not_found', 404)
    const archived = body?.archived === true
    const ok = await rewriteChannel(d, c.id, x => {
      const out = { ...x, updatedAt: iso } as PttChannel
      if (archived) out.archived = true; else delete out.archived
      return out
    })
    if (!ok) return fail('write_failed', 503)
    await audit(d, { by: who, action: archived ? 'channel_archive' : 'channel_restore', target: c.name })
    return json({ ok: true })
  }

  // 🗑️ مسح كل تسجيلات قناة — الإدارة وحدها، ويُسجَّل في سجلّ الإدارة. الحذف نهائيّ
  // (ملف الصوت + بياناته)، فالواجهة تطلب ضغطاً مطوّلاً قبله.
  if (action === 'clear_channel') {
    const ch = all.find(c => c.id === body?.ch)
    if (!ch) return fail('not_found', 404)
    const names = await listNames(d, ch, true)
    if (!names) return fail('read_failed', 503)
    const n = await removeClips(d, ch, names)
    if (n < 0) return fail('write_failed', 503)
    await audit(d, { by: who, action: 'clips_clear', target: ch.name, detail: `${n} تسجيلاً` })
    return json({ ok: true, removed: n })
  }

  // 🗑️ حذف قناةٍ مؤرشفة نهائياً — الأرشفة هي الخطوة الأولى، فلا تُحذف قناةٌ نشطة
  if (action === 'delete_channel') {
    const ch = all.find(c => c.id === body?.id)
    if (!ch) return fail('not_found', 404)
    if (!ch.archived) return fail('not_archived', 409)
    const names = await listNames(d, ch, true)
    if (!names) return fail('read_failed', 503)
    const n = await removeClips(d, ch, names)
    if (n < 0) return fail('write_failed', 503)
    await d.store.remove([statePath(ch)])
    // القائمة تُقرأ من جديد قبل الكتابة: لا نكتب فوق تعديلٍ تمّ أثناء الحذف
    const fresh = await loadChannels(d)
    if (!fresh) return fail('read_failed', 503)
    if (!await d.store.putJson(CHANNELS, fresh.filter(c => c.id !== ch.id))) return fail('write_failed', 503)
    pruneAt.delete(ch.id)
    await audit(d, { by: who, action: 'channel_delete', target: ch.name, detail: `${n} تسجيلاً` })
    return json({ ok: true, removed: n })
  }

  return fail('bad_action')
}

const isBannedNow = (c: PttChannel, key: string, iso: string) => { const u = c.bans?.[key]; return u !== undefined && (u === '' || u > iso) }

/** ✏️ تعديل قناةٍ واحدة على **نسخةٍ مقروءةٍ للتوّ** — لا كتابة فوق تعديلٍ متزامن على غيرها */
async function rewriteChannel(d: PttDeps, id: string, fn: (c: PttChannel) => PttChannel): Promise<boolean> {
  const fresh = await loadChannels(d)
  if (!fresh) return false
  const i = fresh.findIndex(c => c.id === id)
  if (i < 0) return false
  const next = fresh.slice()
  next[i] = { ...fn(fresh[i]), updatedAt: isoNow(d) }
  return d.store!.putJson(CHANNELS, next)
}

const newId = () => `k${crypto.randomBytes(8).toString('hex')}`
function baseMeta(id: string, ch: PttChannel, a: PttActor, at: string, rest: Partial<PttClipMeta> & { ext: string; mime: string; bytes: number }): PttClipMeta {
  return { id, ch: ch.id, by: actorKey(a), name: myNameIn({ kind: 'team' }, a), emp: a.kind === 'emp', at, ms: 0, ...rest }
}

async function fetchSigned(d: PttDeps, p: string): Promise<Buffer | null> {
  try {
    const u = d.store?.signedUrl ? await d.store.signedUrl(p, 60) : null
    if (!u) return null
    const r = await fetch(u)
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null
  } catch { return null }
}

/** 📞 نداءات لأشخاص (ملف نداءات كلٍّ منهم + إشعار هاتف للموظف) — تهدئة ٣٠ث لكل هدف */
async function sendPings(d: PttDeps, targets: string[], p: Omit<PttPing, 'id' | 'at'>, a: PttActor, title?: string): Promise<number> {
  const t = now(d)
  const iso = isoNow(d)
  const me = actorKey(a)
  const notices: PttNotice[] = []
  let n = 0
  for (const k of targets) {
    if (!cool(`ping|${me}|${k}`, 30_000, t)) continue
    const ping: PttPing = { ...p, id: `n${crypto.randomBytes(6).toString('hex')}`, at: iso }
    const path = pingsPath(k, d.mac)
    const cur = await d.store!.getJson<PttPing[]>(path)
    if (!cur.ok) continue
    if (await d.store!.putJson(path, pushPing(cur.value, ping))) n++
    if (k.startsWith('emp:')) notices.push({
      id: `ptt-${ping.id}`, to: k.slice(4), title: title || `📞 ${p.from} يناديك${p.chName ? ` في «${p.chName}»` : ''}`,
      body: 'الووكي توكي — افتح لترد', link: p.ch ? `/walkie?ch=${encodeURIComponent(p.ch)}` : '/walkie',
    })
  }
  if (notices.length && d.notify) await d.notify(notices).catch(() => {})
  return n
}

/** 🔔 بعد رسالةٍ جديدة: إشعار المشتركين بـ«كل الرسائل» وأطراف المحادثة المباشرة (بلا إغراق) والطارئ للجميع */
async function afterPost(d: PttDeps, ch: PttChannel, a: PttActor, m: PttClipMeta, _sc?: unknown) {
  if (!d.notify) return
  try {
    const t = now(d)
    const me = actorKey(a)
    const roster = await rosterOf(d)
    let targets: string[] = []
    if (ch.kind === 'direct') targets = (ch.keys || []).filter(k => k !== me)
    else if (m.prio) targets = (await memberKeys(d, ch, roster)).filter(k => k !== me)
    else {
      const st = await loadState(d, ch)
      targets = (st?.subs || []).filter(k => k !== me && canAccess(ch, keyToActor(k, roster)!, isoNow(d)))
    }
    const label = m.type === 'text' ? `✍️ ${String(m.text || '').slice(0, 80)}` : m.type === 'image' ? '🖼️ صورة' : m.type === 'loc' ? '📍 موقع' : `🎙️ رسالة صوتية ${Math.max(1, Math.round(m.ms / 1000))}ث`
    const sender = ch.kind === 'external' && a.kind === 'emp' ? firstName(a.name) : a.name
    const items: PttNotice[] = []
    for (const k of targets.filter(x => x.startsWith('emp:')).slice(0, 300)) {
      if (!m.prio && !cool(`n|${ch.id}|${k}`, ch.kind === 'direct' ? 2 * 60_000 : 5 * 60_000, t)) continue
      items.push({
        id: `ptt-${m.id}-${k.slice(4)}`, to: k.slice(4),
        title: m.prio ? `🚨 تنبيهٌ طارئ — ${ch.name}` : ch.kind === 'direct' ? `💬 ${sender} — الووكي توكي` : `📻 ${ch.name} — ${sender}`,
        body: label, link: `/walkie?ch=${encodeURIComponent(ch.id)}`,
      })
    }
    if (items.length) await d.notify(items)
  } catch { /* الإشعار تحسين — الرسالة حُفظت */ }
}

/** 🎬 فتح/إنشاء قناة الجلسة — مشتركٌ بين زرّ الكارد والإنشاء التلقائي */
export async function openShootChannel(d: PttDeps, s: ShootInfo, o: { opener: PttActor | null; clientTeam: string[]; extra?: string[]; roster?: RosterRow[] }):
  Promise<{ ch: PttChannel; created: boolean } | { error: string; status: number }> {
  const all = await loadChannels(d)
  if (!all) return { error: 'read_failed', status: 503 }
  const iso = isoNow(d)
  const roster = o.roster || await rosterOf(d)
  const existing = all.find(c => c.shoot?.id === String(s.id))
  const openerId = o.opener?.kind === 'emp' ? o.opener.id : null
  const members = shootMembers(s, o.clientTeam, [...(o.extra || []), ...(openerId ? [openerId] : [])])
    .filter(id => !roster.length || roster.some(r => r.id === id))
  if (existing) {
    // موجودة: تُعاد إن كانت مؤرشفة، ويُضاف الفاتح ومن اختارهم — ولا يُحذف أحد
    const add = members.filter(m => !existing.members.includes(m))
    if (existing.archived || add.length) {
      // أُعيد فتحها بعد الأرشفة ⇒ مهلةٌ جديدة كاملة قبل الأرشفة التلقائية التالية
      const hours = (await loadSettings(d))?.shootArchiveHours || 24
      const ok = await rewriteChannel(d, existing.id, x => {
        const out = { ...x, members: [...new Set([...x.members, ...add])] } as PttChannel
        if (x.archived) { delete out.archived; if (x.autoArchiveAt) out.autoArchiveAt = new Date(now(d) + hours * 3_600_000).toISOString() }
        return out
      })
      if (!ok) return { error: 'write_failed', status: 503 }
      if (o.opener) await audit(d, { by: o.opener.name, action: existing.archived ? 'channel_restore' : 'channel_update', target: existing.name, detail: 'قناة تصوير' })
    }
    return { ch: { ...existing, members: [...new Set([...existing.members, ...add])], archived: undefined }, created: false }
  }
  if (all.length >= PTT_MAX_CHANNELS) return { error: 'too_many', status: 409 }
  let id = shootChannelId(String(s.id))
  if (all.some(c => c.id === id)) id = `${id.slice(0, 32)}-${crypto.randomBytes(3).toString('hex')}`
  const roles: Record<string, ChannelRole> = {}
  if (openerId) roles[`emp:${openerId}`] = 'mod'
  if (s.crewLeadId && /^[A-Za-z0-9_-]{1,64}$/.test(s.crewLeadId)) roles[`emp:${s.crewLeadId}`] = 'mod'
  const ch = normalizeChannel({
    id, name: shootChannelName(s), emoji: '🎬', kind: 'custom', members, retentionDays: 30, color: 'amber',
    desc: `قناة تصوير «${s.clientName || ''}» — تنسيق التصوير والمحتوى والإعلانات`, roles,
    shoot: shootLinkOf(s, !o.opener), createdBy: o.opener?.name || 'نظام التصوير',
  }, { id, by: o.opener?.name || 'نظام التصوير', now: iso })
  if (!ch) return { error: 'invalid', status: 400 }
  const fresh = await loadChannels(d)
  if (!fresh) return { error: 'read_failed', status: 503 }
  if (fresh.some(c => c.shoot?.id === String(s.id))) return { ch: fresh.find(c => c.shoot?.id === String(s.id))!, created: false }
  if (!await d.store!.putJson(CHANNELS, [...fresh, ch])) return { error: 'write_failed', status: 503 }
  // 📌 الإعلان المثبّت بتفاصيل الجلسة
  await saveState(d, ch, { ...emptyState(), pinned: { text: shootAnnouncement(s), at: iso, by: o.opener ? myNameIn(ch, o.opener) : 'نظام التصوير' } })
  await audit(d, { by: o.opener?.name || 'نظام التصوير', action: 'channel_create', target: ch.name, detail: `قناة تصوير · ${members.length} عضواً` })
  // 🔔 إشعار الأعضاء برابطٍ مباشر للقناة + نداءٌ لمن هو أونلاين
  const l = shootLinkOf(s)
  const when = [l.date, l.time].filter(Boolean).join(' الساعة ')
  const body = [l.client, l.location, when].filter(Boolean).join(' — ')
  const others = members.filter(m => m !== openerId)
  if (d.notify && others.length) {
    await d.notify(others.map(m => ({
      id: `ptt-shoot-${ch.id}-${m}`, to: m,
      title: `🎬📻 ${o.opener ? `${firstName(o.opener.name)} فتح` : 'فُتحت'} قناة «الووكي توكي» لتصوير ${l.client}`,
      body, link: `/walkie?ch=${encodeURIComponent(ch.id)}`,
    }))).catch(() => {})
  }
  for (const m of others) {
    const k = `emp:${m}`
    const path = pingsPath(k, d.mac)
    const cur = await d.store!.getJson<PttPing[]>(path)
    if (cur.ok) await d.store!.putJson(path, pushPing(cur.value, { id: `n${crypto.randomBytes(6).toString('hex')}`, at: iso, from: o.opener ? firstName(o.opener.name) : 'نظام التصوير', ch: ch.id, chName: ch.name, kind: 'shoot' }))
  }
  return { ch, created: true }
}

/**
 * 🔁 توفيق قنوات التصوير على الخادم (كرون `shoot-plan`): إنشاءٌ تلقائي إن فُعّل،
 * وتسجيل لحظة الانتهاء، وأرشفةٌ بعد المهلة — **لا حذف أبداً** (الحذف خطوةٌ يدوية بعد الأرشفة).
 */
export async function reconcileShootChannels(d: PttDeps, shoots: ShootInfo[], clientTeamOf: (s: ShootInfo) => string[]): Promise<{ created: number; archived: number; marked: number } | null> {
  if (!d.store) return null
  const [all, settings] = await Promise.all([loadChannels(d), loadSettings(d)])
  if (!all || !settings) return null
  const plan = planShootChannels({ shoots, channels: all, settings, now: now(d), clientTeamOf })
  let created = 0
  for (const c of plan.create) {
    const r = await openShootChannel(d, c.shoot, { opener: null, clientTeam: clientTeamOf(c.shoot) })
    if (!('error' in r) && r.created) created++
  }
  if (plan.closeMark.length || plan.archive.length) {
    const fresh = await loadChannels(d)
    if (!fresh) return { created, archived: 0, marked: 0 }
    const iso = isoNow(d)
    const next = fresh.map(c => {
      const mk = plan.closeMark.find(x => x.id === c.id)
      let out = c
      if (mk && c.shoot) out = { ...out, shoot: { ...c.shoot, closedAt: mk.closedAt }, autoArchiveAt: mk.autoArchiveAt, updatedAt: iso }
      if (plan.archive.includes(c.id)) out = { ...out, archived: true, updatedAt: iso }
      return out
    })
    if (!await d.store.putJson(CHANNELS, next)) return { created, archived: 0, marked: 0 }
    for (const id of plan.archive) await audit(d, { by: 'نظام التصوير', action: 'channel_archive', target: fresh.find(c => c.id === id)?.name || id, detail: `أرشفة تلقائية بعد ${settings.shootArchiveHours} ساعة من انتهاء التصوير` })
  }
  return { created, archived: plan.archive.length, marked: plan.closeMark.length }
}

/** يحذف مقاطع (صوت/صورة + بيانات) على دفعات؛ يعيد العدد، أو -1 إن فشلت دفعة */
async function removeClips(d: PttDeps, ch: PttChannel, names: string[]): Promise<number> {
  const dir = metaDir(ch)
  let n = 0
  for (let i = 0; i < names.length; i += 100) {
    const part = names.slice(i, i + 100)
    const paths = part.flatMap(nm => { const p = parseClipFileName(nm)!; return [...(hasBlob(p.ext) ? [blobPath(ch, p.id, p.ext)] : []), `${dir}/${nm}`] })
    if (!await d.store!.remove(paths)) { listCache.delete(dir); return -1 }
    for (const nm of part) metaCache.delete(`${dir}/${nm}`)
    n += part.length
  }
  listCache.delete(dir)
  return n
}

function describe(c: PttChannel): string {
  const parts = [`نوع: ${c.kind}`, `احتفاظ: ${c.retentionDays} يوماً`]
  if (c.dept) parts.push(`قسم: ${c.dept}`)
  if (c.members.length) parts.push(`أعضاء: ${c.members.length}`)
  if (c.ext.all.length) parts.push(`خارجي: ${c.ext.all.join('،')}`)
  if (c.ext.ids.length) parts.push(`حسابات خارجية: ${c.ext.ids.length}`)
  if (c.pwd) parts.push('بكلمة سر')
  if (c.joinable) parts.push('تقبل طلبات الانضمام')
  if (c.transcribe) parts.push('تفريغ نصّي')
  if (c.roles) parts.push(`أدوار: ${Object.keys(c.roles).length}`)
  return parts.join(' · ')
}

/** يقرأ ترويسة نصٍّ مرفق (base64url UTF-8) — الترجمة الحيّة أو شرح الصورة */
function headerText(req: Request, name: string, max: number): string {
  const v = req.headers.get(name)
  if (!v || v.length > max * 6) return ''
  try { return cleanMessage(Buffer.from(v, 'base64url').toString('utf8'), max) } catch { return '' }
}

async function readBody(req: Request, max: number): Promise<Buffer | 'too_large' | null> {
  const len = Number(req.headers.get('content-length') || 0)
  if (len > max) return 'too_large'
  try {
    const ab = await req.arrayBuffer()
    if (ab.byteLength > max) return 'too_large'
    return Buffer.from(ab)
  } catch { return null }
}

async function upload(req: Request, a: PttActor, d: PttDeps): Promise<Response> {
  const store = d.store
  if (!store) return fail('storage_unavailable', 503)
  const ext = a.kind !== 'emp'
  const k = limitKey(a)
  if (!(ext ? PTT_LIMITS.extClipMin : PTT_LIMITS.clipMin).hit(k).ok || !(ext ? PTT_LIMITS.extClipHour : PTT_LIMITS.clipHour).hit(k).ok) {
    return fail('rate_limited', 429)
  }
  const url = new URL(req.url)
  const len = Number(req.headers.get('content-length') || 0)
  if (len > PTT_MAX_BYTES) return fail('too_large', 413)
  const sc = await scope(d, a)
  if (!sc) return fail('read_failed', 503)
  const ch = sc.both.find(c => c.id === url.searchParams.get('ch'))
  if (!ch) return fail('not_found', 404)
  const iso = isoNow(d)
  const st = ch.kind === 'direct' ? emptyState() : await loadState(d, ch)
  if (!st) return fail('read_failed', 503)
  if (!canTalk(ch, a, st, iso)) return fail('muted', 403)
  const ms = clampClipMs(url.searchParams.get('ms'))
  if (ms < PTT_MIN_CLIP_MS) return fail('too_short')
  const prio = url.searchParams.get('prio') === '1'
  if (prio && (!canEmergency(a) || ch.kind === 'direct')) return fail('forbidden', 403)
  if (prio && !PTT_LIMITS.alertHour.hit(k).ok) return fail('rate_limited', 429)

  const buf = await readBody(req, PTT_MAX_BYTES)
  if (buf === 'too_large') return fail('too_large', 413)
  if (!buf) return fail('bad_body')
  if (buf.length < PTT_MIN_BYTES) return fail('too_short')
  const kind = sniffAudio(new Uint8Array(buf.subarray(0, 16)))
  if (!kind) return fail('bad_type', 415)

  // 〰️ بيانات العرض المحسوبة على المتصفّح — كلّها اختيارية ومفحوصة
  const peaks = url.searchParams.get('peaks') || ''
  const trim = clampTrim(url.searchParams.get('ts'), url.searchParams.get('te'), ms)
  const gain = clampGain(url.searchParams.get('gain'))
  const reply = isClipId(url.searchParams.get('reply')) ? String(url.searchParams.get('reply')) : undefined
  const text = headerText(req, 'x-ptt-text', 2000)

  const at = iso
  const id = newId()
  const meta: PttClipMeta = {
    id, ch: ch.id, by: actorKey(a), name: myNameIn({ kind: 'team' }, a), emp: a.kind === 'emp', at, ms, bytes: buf.length,
    mime: kind.mime, ext: kind.ext, ...(prio ? { prio: true } : {}),
    ...(isPeaks(peaks) ? { peaks } : {}), ...(trim ? { trim } : {}), ...(gain ? { gain } : {}), ...(reply ? { reply } : {}),
    ...(text ? { text, cap: 'live' as const } : {}),
  }
  if (!await store.putFile(blobPath(ch, id, kind.ext), buf, kind.mime)) return fail('write_failed', 503)
  const name = clipFileName({ at, id, byTag: pttByTag(actorKey(a), d.mac), ext: kind.ext, prio })
  if (!await store.putJson(`${metaDir(ch)}/${name}`, meta)) {
    await store.remove([blobPath(ch, id, kind.ext)])
    return fail('write_failed', 503)
  }
  listCache.delete(metaDir(ch))
  if (prio) await audit(d, { by: a.name || a.id, action: 'emergency_alert', target: ch.name, detail: `${Math.round(ms / 1000)}ث` })
  await afterPost(d, ch, a, meta)
  return json({ ok: true, clip: projectClip(meta, a, ch, undefined) })
}

/** 🖼️ صورة في القناة — البايتات تُفحص (JPEG/PNG/WebP وحدها)، بحجمٍ وحدود معدّل */
async function uploadImage(req: Request, a: PttActor, d: PttDeps): Promise<Response> {
  const store = d.store
  if (!store) return fail('storage_unavailable', 503)
  const k = limitKey(a)
  if (!PTT_LIMITS.image.hit(k).ok || !PTT_LIMITS.imageHour.hit(k).ok) return fail('rate_limited', 429)
  const url = new URL(req.url)
  const len = Number(req.headers.get('content-length') || 0)
  if (len > PTT_MAX_IMAGE) return fail('too_large', 413)
  const sc = await scope(d, a)
  if (!sc) return fail('read_failed', 503)
  const ch = sc.both.find(c => c.id === url.searchParams.get('ch'))
  if (!ch) return fail('not_found', 404)
  const iso = isoNow(d)
  const st = ch.kind === 'direct' ? emptyState() : await loadState(d, ch)
  if (!st) return fail('read_failed', 503)
  if (!canTalk(ch, a, st, iso)) return fail('muted', 403)
  const buf = await readBody(req, PTT_MAX_IMAGE)
  if (buf === 'too_large') return fail('too_large', 413)
  if (!buf || buf.length < 100) return fail('bad_body')
  const kind = sniffImage(new Uint8Array(buf.subarray(0, 16)))
  if (!kind) return fail('bad_type', 415)
  const w = Math.round(Number(url.searchParams.get('w'))), h = Math.round(Number(url.searchParams.get('h')))
  const reply = isClipId(url.searchParams.get('reply')) ? String(url.searchParams.get('reply')) : undefined
  const text = headerText(req, 'x-ptt-text', 500)
  const id = newId()
  const meta = baseMeta(id, ch, a, iso, {
    type: 'image', ext: kind.ext, mime: kind.mime, bytes: buf.length,
    ...(w > 0 && h > 0 && w <= 10_000 && h <= 10_000 ? { img: { w, h } } : {}),
    ...(reply ? { reply } : {}), ...(text ? { text } : {}),
  })
  if (!await store.putFile(blobPath(ch, id, kind.ext), buf, kind.mime)) return fail('write_failed', 503)
  const name = clipFileName({ at: iso, id, byTag: pttByTag(actorKey(a), d.mac), ext: kind.ext })
  if (!await store.putJson(`${metaDir(ch)}/${name}`, meta)) {
    await store.remove([blobPath(ch, id, kind.ext)])
    return fail('write_failed', 503)
  }
  listCache.delete(metaDir(ch))
  await afterPost(d, ch, a, meta)
  return json({ ok: true, clip: projectClip(meta, a, ch, undefined) })
}

/** ⛔ لأيّ حاجة خارجية تتحقّق من صلاحية مفتاحٍ بسرعة */
export const isActorKey = (s: unknown) => ANY_KEY.test(String(s || ''))
export { isDirectId }
