// 🎙️🛟 **تسجيلٌ لا يضيع** — بطلب المالك: «لو طفى الجوال أو انقطع الآيباد/اللابتوب لازم يكون حافظ، ما يضيع شي
// من اللي تسجّل». كانت أغلب المسجّلات تبدأ بـ`MediaRecorder.start()` بلا تقطيع: الصوت كلّه في ذاكرة الصفحة حتى
// «إيقاف» — موت البطارية أو إغلاق التبويب أو انهيار Safari = التسجيل كلّه ضاع.
//
//   • `startSafe(mr, …)` = `mr.start(SAFE_SLICE_MS)` + حارس: كل شريحة (~٤ث) تُكتب في IndexedDB **فور** وصولها
//     (`safe-rec`: `meta` + `parts`) — بايتاتٍ خامّاً (`ArrayBuffer`) لا `Blob`، فتعمل على Safari القديم أيضاً.
//     الإخفاء/`pagehide` (قفل الشاشة · تبديل التطبيق · إغلاق التبويب) ⇒ `requestData()` فتُكتب الشريحة الجارية فوراً.
//   • النجاح (أُرسل/حُفظ) ⇒ `guard.done()` يمسح ما خُزِّن. لم يُستدعَ (انطفأ الجهاز · فشل الرفع) ⇒ يبقى «يتيماً»،
//     ويعرضه `RecoveredRecordings` عند الفتح التالي: «استرجاع التسجيل غير المكتمل» — استماع · حفظ الملف · مشاركة.
//   • لا يغيّر ما يصل المسجِّل نفسه: `ondataavailable` الخاصّ به يبقى يجمع الشرائح كما كان، والحارس يستمع بجانبه
//     (`addEventListener`) — والشرائح المتتالية من مسجّلٍ واحد تُلصق ملفاً صالحاً (webm/ogg · وmp4 المجزّأ في Safari).
//   • كل خطوة في `try/catch` — تعذّر التخزين (تصفّحٌ خاص · مساحة) ⇒ التسجيل يعمل كما كان تماماً.
//   • منطقٌ خالص أعلى الملف (يُختبر في `scratchpad/notebook-ink-voice-test.ts`) والمتصفّح أسفله.

/** طول الشريحة — أقصى ما قد يضيع لو انطفأ الجهاز فجأة (بلا إنذار `pagehide`) */
export const SAFE_SLICE_MS = 4000
/** تسجيلٌ لم تصله شريحةٌ منذ هذا ⇒ لم يعد يُسجَّل في أي تبويب (يتيم) */
export const ORPHAN_IDLE_MS = 20_000
/** اليتيم أقدم من هذا يُحذف وحده (لا تتراكم الأيام على الجهاز) */
export const ORPHAN_MAX_AGE_MS = 14 * 86_400_000
/** أقصى ما يُخزَّن لتسجيلٍ واحد (≈ ساعتان بجودة الكلام) — بعده يتوقّف التخزين لا التسجيل */
export const SAFE_MAX_BYTES = 120 * 1024 * 1024

export interface SafeRecMeta {
  id: string
  /** أين سُجِّل: `liverec` · `my-day` · `chat` · `team-feed` … */
  surface: string
  /** وصفٌ للموظف («ملاحظة صوتية لمهمة») */
  label: string
  mime: string
  startedAt: number
  updatedAt: number
  bytes: number
  parts: number
  /** مرجع المسجِّل (معرّف التسجيل الحيّ مثلاً) — للاستعادة في مكانه */
  ref?: string
  /** رقم المقطع وموضعه في التسجيل الحيّ (يُكمل به الرفع) */
  seq?: number
  at?: number
  /** انتهى التسجيل (أُوقف) ولم يُؤكَّد حفظه بعد */
  stopped?: boolean
  /** صفحة التسجيل — «افتح المكان» */
  href?: string
}

export const newSafeId = (now = Date.now(), rnd = Math.random()) => `sr_${now.toString(36)}_${Math.floor(rnd * 1e9).toString(36)}`
export const isSafeId = (x: unknown): x is string => typeof x === 'string' && /^sr_[a-z0-9]{4,12}_[a-z0-9]{1,8}$/.test(x)
/** مفتاح الشريحة — يُرتَّب نصّياً بترتيب التسجيل */
export const partKey = (id: string, n: number) => `${id}:${String(Math.max(0, Math.floor(n))).padStart(6, '0')}`

/** تسجيلٌ يتيم؟ — ليس شغّالاً في هذا التبويب، ولم تصله شريحةٌ منذ `ORPHAN_IDLE_MS` (أو أُوقف ولم يُؤكَّد)، وفيه صوت */
export function isOrphan(m: SafeRecMeta, now: number, activeIds: ReadonlySet<string>): boolean {
  if (!m || !isSafeId(m.id) || activeIds.has(m.id)) return false
  if (!(m.bytes > 0) || !(m.parts > 0)) return false
  return !!m.stopped || now - (m.updatedAt || 0) > ORPHAN_IDLE_MS
}
export const isExpired = (m: SafeRecMeta, now: number) => now - (m.updatedAt || m.startedAt || 0) > ORPHAN_MAX_AGE_MS

/** امتداد الملف المسترجَع من نوعه (Safari ⇒ m4a) */
export function safeExt(mime: string): string {
  const m = String(mime || '').toLowerCase()
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a'
  if (m.includes('ogg')) return 'ogg'
  if (m.includes('wav')) return 'wav'
  return 'webm'
}
/** المدّة التقريبية من عدد الشرائح (آخرها قد تكون أقصر) */
export const approxDurMs = (m: Pick<SafeRecMeta, 'parts' | 'startedAt' | 'updatedAt'>) =>
  Math.max(0, Math.min(m.parts * SAFE_SLICE_MS, (m.updatedAt || 0) - (m.startedAt || 0) + SAFE_SLICE_MS))
export function fmtDur(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60
  return h ? `${h}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`
}
/** اسم الملف عند الحفظ — بلا أسماء أشخاص */
export function safeFileName(m: Pick<SafeRecMeta, 'startedAt' | 'mime'>): string {
  const d = new Date(m.startedAt || Date.now())
  const p = (n: number) => String(n).padStart(2, '0')
  return `تسجيل-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${safeExt(m.mime)}`
}

// ══════════════════════════════ 🌐 المتصفّح ══════════════════════════════

const DB = 'safe-rec', META = 'meta', PARTS = 'parts'
interface StoredPart { key: string; id: string; n: number; buf: ArrayBuffer; type: string }
let dbP: Promise<IDBDatabase | null> | null = null
function db(): Promise<IDBDatabase | null> {
  if (dbP) return dbP
  dbP = new Promise(res => {
    try {
      if (typeof indexedDB === 'undefined') { res(null); return }
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(META)) r.result.createObjectStore(META, { keyPath: 'id' })
        if (!r.result.objectStoreNames.contains(PARTS)) r.result.createObjectStore(PARTS, { keyPath: 'key' })
      }
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
      r.onblocked = () => res(null)
    } catch { res(null) }
  })
  return dbP
}
function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | null> {
  return db().then(d => {
    if (!d) return null
    return new Promise<T | null>(res => {
      try {
        const t = d.transaction(stores, mode)
        const req = fn(t)
        t.oncomplete = () => res(req ? (req.result as T) : (true as unknown as T))
        t.onerror = () => res(null)
        t.onabort = () => res(null)
      } catch { res(null) }
    })
  }).catch(() => null)
}

/** تسجيلاتٌ شغّالة في هذا التبويب — لا تُعرض يتيمة */
const active = new Set<string>()

export interface SafeGuard {
  id: string
  /** نجح الحفظ/الإرسال ⇒ امسح النسخة الاحتياطية */
  done(): Promise<void>
  /** آخر شريحةٍ كُتبت (للاختبار والتشخيص) */
  flushed(): Promise<void>
}

export interface SafeOpts { surface: string; label?: string; ref?: string; seq?: number; at?: number; href?: string; slice?: number }

/**
 * ▶️ ابدأ المسجّل بشرائح ~٤ث واحفظ كلّاً منها فور وصولها. يعيد حارساً؛ `done()` بعد الحفظ الناجح.
 * لا يرمي أبداً: تعذّر `start(timeslice)` ⇒ `start()` كما كان (بلا حماية).
 */
export function startSafe(mr: MediaRecorder, o: SafeOpts): SafeGuard {
  const g = guardRecorder(mr, o)
  try { mr.start(o.slice || SAFE_SLICE_MS) } catch {
    // متصفّحٌ يرفض التقطيع ⇒ كما كان (الحارس يكتب الملف كاملاً عند الإيقاف) · فشل البدء نفسه ⇒ يُرمى للمتصل كما كان
    try { mr.start() } catch (e) { void g.done(); throw e }
  }
  return g
}

/** الحارس وحده (للمسجّل الذي يُبدأ بطريقته) — يستمع للشرائح ويكتبها */
export function guardRecorder(mr: MediaRecorder, o: SafeOpts): SafeGuard {
  const id = newSafeId()
  const startedAt = Date.now()
  let n = 0, bytes = 0, closed = false, full = false
  let chain: Promise<unknown> = Promise.resolve()
  const meta = (): SafeRecMeta => ({
    id, surface: String(o.surface || 'rec').slice(0, 40), label: String(o.label || 'تسجيل صوتي').slice(0, 120), mime: mr.mimeType || '',
    startedAt, updatedAt: Date.now(), bytes, parts: n, ...(o.ref ? { ref: o.ref } : {}), ...(Number.isInteger(o.seq) ? { seq: o.seq } : {}),
    ...(Number.isFinite(o.at) ? { at: o.at } : {}), ...(o.href ? { href: o.href } : {}),
    ...(typeof location !== 'undefined' && !o.href ? { href: location.pathname + location.search } : {}),
  })
  active.add(id)
  const onData = (e: BlobEvent) => {
    const b = e.data
    if (closed || full || !b || !b.size) return
    if (bytes + b.size > SAFE_MAX_BYTES) { full = true; return }
    const k = n++
    bytes += b.size
    chain = chain.then(async () => {
      if (closed) return
      try {
        const buf = await b.arrayBuffer()
        if (closed) return
        const part: StoredPart = { key: partKey(id, k), id, n: k, buf, type: b.type || mr.mimeType || '' }
        const m = meta()
        await tx([META, PARTS], 'readwrite', t => { t.objectStore(PARTS).put(part); t.objectStore(META).put(m) })
      } catch { /* التخزين تعذّر — التسجيل نفسه لا يتأثّر */ }
    })
  }
  // 🔒 قفل الشاشة · تبديل التطبيق · إغلاق التبويب ⇒ الشريحة الجارية تُكتب الآن (لا ننتظر ٤ث قد لا تأتي)
  const flushNow = () => { try { if (mr.state === 'recording') mr.requestData() } catch { /* */ } }
  const onVis = () => { if (document.visibilityState === 'hidden') flushNow() }
  const onStop = () => {
    detach()
    chain = chain.then(() => closed ? null : tx([META], 'readwrite', t => { t.objectStore(META).put({ ...meta(), stopped: true }) })).catch(() => null)
  }
  const detach = () => {
    try { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flushNow) } catch { /* */ }
    try { mr.removeEventListener('stop', onStop) } catch { /* */ }
  }
  try {
    mr.addEventListener('dataavailable', onData as EventListener)
    mr.addEventListener('stop', onStop)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flushNow)
  } catch { /* */ }
  return {
    id,
    flushed: () => chain.then(() => undefined, () => undefined),
    done: async () => {
      await chain.catch(() => null)
      closed = true
      active.delete(id)
      detach()
      try { mr.removeEventListener('dataavailable', onData as EventListener) } catch { /* */ }
      await dropSafe(id)
    },
  }
}

/** كل ما خُزِّن ولم يُؤكَّد حفظه (ويحذف المنتهي صلاحيته) */
export async function listOrphans(now = Date.now()): Promise<SafeRecMeta[]> {
  const all = (await tx<SafeRecMeta[]>([META], 'readonly', t => t.objectStore(META).getAll())) || []
  const out: SafeRecMeta[] = []
  for (const m of all) {
    if (!m || !isSafeId(m.id)) continue
    if (isExpired(m, now) || (!(m.parts > 0) && now - (m.updatedAt || 0) > ORPHAN_IDLE_MS)) { void dropSafe(m.id); continue }
    if (isOrphan(m, now, active)) out.push(m)
  }
  return out.sort((a, b) => b.startedAt - a.startedAt)
}

/** الصوت المسترجَع ملفاً واحداً (الشرائح بترتيبها) */
export async function orphanBlob(id: string): Promise<Blob | null> {
  if (!isSafeId(id)) return null
  const m = await tx<SafeRecMeta>([META], 'readonly', t => t.objectStore(META).get(id))
  const range = typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.bound(`${id}:`, `${id}:￿`) : null
  if (!range) return null
  const parts = (await tx<StoredPart[]>([PARTS], 'readonly', t => t.objectStore(PARTS).getAll(range))) || []
  if (!parts.length) return null
  parts.sort((a, b) => a.n - b.n)
  const type = m?.mime || parts[0].type || 'audio/webm'
  return new Blob(parts.map(p => p.buf), { type })
}

/** احذف تسجيلاً مخزّناً (بعد حفظه أو بتأكيد الموظف) */
export async function dropSafe(id: string): Promise<void> {
  if (!isSafeId(id)) return
  const range = typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.bound(`${id}:`, `${id}:￿`) : null
  await tx([META, PARTS], 'readwrite', t => { if (range) t.objectStore(PARTS).delete(range); t.objectStore(META).delete(id) })
}
