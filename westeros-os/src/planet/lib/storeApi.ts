// 🗄️ Westeros: Planet's /api/store (named shared lists) answered in the browser.
// Supabase: table planet_store (one row per list per restaurant) + RPCs that add/change items atomically
// (migration 0127). Demo: localStorage. Same request/response shapes as Planet's server routes, so the
// ported hooks (useSharedList) work as they are.
import type { SupabaseClient } from '@supabase/supabase-js'
import { GZIP_HEADER } from './jsonBody'
import type { PlanetEnv } from './env'

// Westeros: one-to-one (Arabic names in keys must not collide)
const safeStoreKey = (k: string) => k.replace(/[^a-zA-Z0-9_-]/g, c => `~${c.charCodeAt(0).toString(36)}`)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

interface Backend {
  get(keys: string[]): Promise<Record<string, unknown[] | null>>
  set(key: string, value: unknown[]): Promise<void>
  append(key: string, items: unknown[], cap: number | null, retry: boolean): Promise<void>
  patch(key: string, ops: { id: string; item: unknown; prepend?: boolean }[]): Promise<void>
  versions(): Promise<Record<string, string>>
}

function supaBackend(c: SupabaseClient, rid: string): Backend {
  const t = () => c.from('planet_store')
  const must = <T,>(r: { error: unknown; data: T }) => { if (r.error) throw r.error; return r.data }
  return {
    async get(keys) {
      const rows = must(await t().select('key,value').eq('restaurant_id', rid).in('key', keys)) as { key: string; value: unknown[] }[]
      const out: Record<string, unknown[] | null> = {}
      for (const k of keys) out[k] = null
      for (const r of rows || []) out[r.key] = Array.isArray(r.value) ? r.value : []
      return out
    },
    async set(key, value) { must(await c.rpc('planet_store_set', { p_rid: rid, p_key: key, p_value: value })) },
    async append(key, items, cap, retry) { must(await c.rpc('planet_store_append', { p_rid: rid, p_key: key, p_items: items, p_cap: cap, p_retry: retry })) },
    async patch(key, ops) { must(await c.rpc('planet_store_patch', { p_rid: rid, p_key: key, p_ops: ops })) },
    async versions() {
      const rows = must(await t().select('key,version').eq('restaurant_id', rid)) as { key: string; version: number }[]
      const out: Record<string, string> = {}
      for (const r of rows || []) out[safeStoreKey(r.key)] = String(r.version)
      return out
    },
  }
}

function localBackend(rid: string): Backend {
  const k = (key: string) => `planet-store:${rid}:${key}`
  const read = (key: string): { value: unknown[]; version: number } | null => { try { const s = localStorage.getItem(k(key)); return s ? JSON.parse(s) : null } catch { return null } }
  const write = (key: string, value: unknown[]) => { const cur = read(key); localStorage.setItem(k(key), JSON.stringify({ value, version: (cur?.version || 0) + 1 })) }
  const list = (key: string) => (read(key)?.value || []) as { id?: string }[]
  return {
    async get(keys) { const out: Record<string, unknown[] | null> = {}; for (const key of keys) out[key] = read(key)?.value ?? null; return out },
    async set(key, value) { write(key, value) },
    async append(key, items, cap, retry) {
      let cur = list(key)
      for (const it of items as { id?: string }[]) { if (retry && it?.id && cur.some(x => x?.id === it.id)) continue; cur = [...cur, it] }
      if (cap && cur.length > cap) cur = cur.slice(-cap)
      write(key, cur)
    },
    async patch(key, ops) {
      let cur = list(key)
      for (const op of ops) {
        const i = cur.findIndex(x => x?.id === op.id)
        if (op.item == null) { if (i >= 0) cur = cur.filter((_, j) => j !== i) }
        else if (i >= 0) cur = cur.map((x, j) => (j === i ? op.item : x)) as { id?: string }[]
        else cur = op.prepend ? [op.item as { id?: string }, ...cur] : [...cur, op.item as { id?: string }]
      }
      write(key, cur)
    },
    async versions() {
      const out: Record<string, string> = {}
      const pre = `planet-store:${rid}:`
      for (let i = 0; i < localStorage.length; i++) {
        const full = localStorage.key(i) || ''
        if (!full.startsWith(pre)) continue
        try { out[safeStoreKey(full.slice(pre.length))] = String(JSON.parse(localStorage.getItem(full) || '{}').version || 0) } catch { /* skip */ }
      }
      return out
    },
  }
}

const backends = new WeakMap<PlanetEnv, Backend>()
const backendOf = (e: PlanetEnv): Backend => {
  let b = backends.get(e)
  if (!b) { b = e.demo ? localBackend(e.restaurantId) : supaBackend(e.client, e.restaurantId); backends.set(e, b) }
  return b
}

async function bodyOf(req: Request): Promise<any> {
  if (req.headers.get(GZIP_HEADER) === '1' && typeof DecompressionStream !== 'undefined') {
    const stream = (req.body as ReadableStream<Uint8Array>).pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
    return JSON.parse(await new Response(stream).text())
  }
  return req.json().catch(() => ({}))
}

/** answers /api/store, /api/store/{batch,versions,append,patch}; null = not a store path */
export async function storeApi(path: string, req: Request, e: PlanetEnv): Promise<Response | null> {
  if (!path.startsWith('/api/store')) return null
  const b = backendOf(e)
  const sub = path.slice('/api/store'.length)
  try {
    if (sub === '' || sub === '/') {
      if (req.method === 'GET') {
        const key = new URL(req.url).searchParams.get('key') || ''
        if (!key) return json({ error: 'no_key' }, 400)
        // Planet reads «presence» as a map {empId: {lastSeen}} — kept here as the list presence_list (lib/presence)
        if (key === 'presence') {
          const list = ((await b.get(['presence_list'])).presence_list || []) as { id?: string; lastSeen?: string; empName?: string }[]
          const map: Record<string, unknown> = {}
          for (const p of list) if (p?.id) map[p.id] = { empId: p.id, empName: p.empName, lastSeen: p.lastSeen }
          return json({ value: map })
        }
        return json({ value: (await b.get([key]))[key] })
      }
      const d = await bodyOf(req)
      if (!d?.key || !Array.isArray(d.value)) return json({ error: 'bad_request' }, 400)
      await b.set(String(d.key), d.value)
      return json({ ok: true })
    }
    if (sub === '/batch') {
      const d = await bodyOf(req)
      const keys: string[] = Array.isArray(d?.keys) ? d.keys.map(String).slice(0, 200) : []
      const got = keys.length ? await b.get(keys) : {}
      const results: Record<string, { value: unknown[] | null }> = {}
      for (const k of keys) results[k] = { value: got[k] ?? null }
      return json({ results })
    }
    if (sub === '/versions') return json({ versions: await b.versions() })
    if (sub === '/append') {
      const d = await bodyOf(req)
      const items = Array.isArray(d?.items) ? d.items : d?.item !== undefined ? [d.item] : []
      if (!d?.key || !items.length) return json({ error: 'bad_request' }, 400)
      await b.append(String(d.key), items, Number(d.cap) > 0 ? Number(d.cap) : null, !!d.retry)
      return json({ ok: true })
    }
    if (sub === '/patch') {
      const d = await bodyOf(req)
      const ops = Array.isArray(d?.ops) ? d.ops.filter((o: any) => o && typeof o.id === 'string').map((o: any) => ({ id: o.id, item: o.item ?? null, ...(o.prepend ? { prepend: true } : {}) })) : []
      if (!d?.key) return json({ error: 'bad_request' }, 400)
      if (ops.length) await b.patch(String(d.key), ops)
      return json({ ok: true, merged: 0 })
    }
    return json({ error: 'not_found' }, 404)
  } catch {
    return json({ error: 'store_failed' }, 503)
  }
}
