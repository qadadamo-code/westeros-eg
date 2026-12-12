// 🗄️ تخزين «الووكي توكي» في Westeros — باكتٌ خاصّ `ptt` (أعضاء المطعم وحدهم: <restaurant>/<path>) بدل باكت
// Planet على الخادم. نفس الواجهة حرفياً، فالخدمة تعمل كما هي. والعرض التجريبي: IndexedDB على الجهاز.
//
// 🛑 «غير موجود» ≠ «تعذّرت القراءة»: أي عطل ⇒ `{ ok: false }`، ولا كتابة تُبنى عليه.
import { Buffer } from 'buffer'
import { planetEnv } from '../env'

export const PTT_BUCKET = 'ptt'

export type ReadResult<T> = { ok: true; value: T | null } | { ok: false }

export interface PttStore {
  readonly kind: 'supabase' | 'fs' | 'memory'
  getJson<T>(p: string): Promise<ReadResult<T>>
  putJson(p: string, value: unknown): Promise<boolean>
  putFile(p: string, body: Buffer, contentType: string): Promise<boolean>
  remove(paths: string[]): Promise<boolean>
  list(dir: string): Promise<{ ok: true; names: string[] } | { ok: false }>
  signedUrl?(p: string, seconds: number): Promise<string | null>
  readFile?(p: string): Promise<Buffer | null>
}

/** 🧱 حارس المسار — بادئاتٌ معروفة وحدها، بلا قفز */
export function assertPttPath(p: string): string {
  const s = String(p ?? '')
  if (!s || s.startsWith('/') || s.includes('\\') || s.includes('\0')) throw new Error('ptt_bad_path')
  if (s.split('/').some(seg => !seg || seg === '..' || seg === '.')) throw new Error('ptt_bad_path')
  if (!/^(data|team|ext|dm)(\/|$)/.test(s)) throw new Error('ptt_bad_path')
  return s
}

const isNotFound = (e: any): boolean => {
  const status = Number(e?.status ?? e?.statusCode ?? e?.originalError?.status ?? NaN)
  const msg = String(e?.message || e?.error || '').toLowerCase()
  if (status === 404 || String(e?.statusCode) === '404') return true
  if (status === 429 || status >= 500) return false
  return /not.?found|no such file|does not exist|object not found/.test(msg)
}

function supabaseStore(): PttStore {
  const env = planetEnv()!
  const b = () => env.client.storage.from(PTT_BUCKET)
  const full = (p: string) => `${env.restaurantId}/${assertPttPath(p)}`
  return {
    kind: 'supabase',
    async getJson<T>(p: string): Promise<ReadResult<T>> {
      try {
        const { data, error } = await b().download(full(p), {}, { cache: 'no-store' } as any)
        if (error) return isNotFound(error) ? { ok: true, value: null } : { ok: false }
        if (!data) return { ok: false }
        return { ok: true, value: JSON.parse(await data.text()) as T }
      } catch { return { ok: false } }
    },
    async putJson(p, value) {
      try {
        const { error } = await b().upload(full(p), new Blob([JSON.stringify(value)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' })
        return !error
      } catch { return false }
    },
    async putFile(p, body, contentType) {
      try {
        const { error } = await b().upload(full(p), new Blob([new Uint8Array(body)], { type: contentType }), { upsert: false, contentType })
        return !error
      } catch { return false }
    },
    async remove(ps) {
      if (!ps.length) return true
      try { const { error } = await b().remove(ps.map(full)); return !error } catch { return false }
    },
    async list(dir) {
      try {
        const names: string[] = []
        for (let offset = 0; offset < 20_000; offset += 1000) {
          const { data, error } = await b().list(full(dir), { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
          if (error) return isNotFound(error) ? { ok: true, names } : { ok: false }
          for (const f of data || []) if ((f as any)?.id) names.push(f.name)
          if ((data || []).length < 1000) break
        }
        return { ok: true, names }
      } catch { return { ok: false } }
    },
    async signedUrl(p, seconds) {
      try {
        const { data, error } = await b().createSignedUrl(full(p), Math.min(Math.max(seconds, 10), 600))
        return error || !data?.signedUrl ? null : data.signedUrl
      } catch { return null }
    },
    async readFile(p) {
      try { const { data } = await b().download(full(p)); return data ? Buffer.from(await data.arrayBuffer()) : null } catch { return null }
    },
  }
}

// ── 💾 العرض التجريبي: IndexedDB (كل تبويبات الجهاز تراها) ──
const DB = 'westeros-ptt'
let dbp: Promise<IDBDatabase> | null = null
const idb = () => (dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('f')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
}))
const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const d = await idb()
  return new Promise((res, rej) => { const q = fn(d.transaction('f', mode).objectStore('f')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) })
}
type LocalRow = { type: string; data: ArrayBuffer }
function localStore(): PttStore {
  const key = (p: string) => `${planetEnv()?.restaurantId || 'demo'}/${assertPttPath(p)}`
  const urls = new Map<string, string>()
  return {
    kind: 'memory',
    async getJson<T>(p: string): Promise<ReadResult<T>> {
      try { const v = await tx<LocalRow | undefined>('readonly', s => s.get(key(p))); return { ok: true, value: v ? JSON.parse(new TextDecoder().decode(v.data)) as T : null } } catch { return { ok: false } }
    },
    async putJson(p, value) {
      try { await tx('readwrite', s => s.put({ type: 'application/json', data: new TextEncoder().encode(JSON.stringify(value)).buffer }, key(p))); return true } catch { return false }
    },
    async putFile(p, body, contentType) {
      try {
        const k = key(p)
        if (await tx('readonly', s => s.count(k))) return false
        await tx('readwrite', s => s.put({ type: contentType, data: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) }, k)); return true
      } catch { return false }
    },
    async remove(ps) { try { for (const p of ps) await tx('readwrite', s => s.delete(key(p))); return true } catch { return false } },
    async list(dir) {
      try {
        const pre = key(dir) + '/'
        const keys = (await tx<IDBValidKey[]>('readonly', s => s.getAllKeys(IDBKeyRange.bound(pre, pre + '￿')))).map(String)
        return { ok: true, names: keys.map(k => k.slice(pre.length)).filter(n => n && !n.includes('/')).sort() }
      } catch { return { ok: false } }
    },
    async signedUrl(p) {
      const k = key(p)
      if (urls.has(k)) return urls.get(k)!
      const v = await tx<LocalRow | undefined>('readonly', s => s.get(k)).catch(() => undefined)
      if (!v) return null
      const u = URL.createObjectURL(new Blob([v.data], { type: v.type }))
      urls.set(k, u)
      return u
    },
    async readFile(p) { const v = await tx<LocalRow | undefined>('readonly', s => s.get(key(p))).catch(() => undefined); return v ? Buffer.from(v.data) : null },
  }
}

let cached: { rid: string; demo: boolean; s: PttStore } | null = null
export function pttStore(): PttStore | null {
  const env = planetEnv()
  if (!env) return null
  if (cached && cached.rid === env.restaurantId && cached.demo === env.demo) return cached.s
  cached = { rid: env.restaurantId, demo: env.demo, s: env.demo ? localStore() : supabaseStore() }
  return cached.s
}
