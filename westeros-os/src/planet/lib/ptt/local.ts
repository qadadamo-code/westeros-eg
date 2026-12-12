// 📡 `/api/ptt` inside the browser: Planet's own service (lib/ptt/service — the same code its server runs) answers
// the requests of the ported screens, acting as the Westeros employee signed in on this device, against the
// restaurant's private `ptt` Storage bucket (RLS: members of the restaurant only). No new server, no extra cost.
import { storeApi } from '../storeApi'
import { pttGet, pttPost, type PttDeps, type RosterRow } from './service'
import { pttStore } from './store'
import { hmacHex } from '../nodeCrypto'
import { whenPlanetEnv, type PlanetEnv } from '../env'
import type { PttActor } from './model'

const actorOf = (e: PlanetEnv): PttActor => ({ kind: 'emp', id: e.me.id, name: e.me.name, dept: e.me.dept, mgmt: e.me.manage, restricted: !!e.me.restricted })
function depsOf(e: PlanetEnv): PttDeps {
  return {
    store: pttStore(),
    mac: msg => hmacHex(`westeros/ptt/${e.restaurantId}`, `planet/voice/v1|${msg}`),
    roster: async (): Promise<RosterRow[]> => e.roster.map(r => ({ id: r.id, name: r.name, dept: r.dept, mgmt: !!r.mgmt, restricted: !!r.restricted })),
    guests: async () => [],
    ...(e.notify ? { notify: e.notify } : {}),
  }
}

let installed = false
export function installPlanetApi(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  const orig = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    let u: URL
    try { u = new URL(raw, location.origin) } catch { return orig(input, init) }
    if (u.origin === location.origin) {
      if (u.pathname === '/api/ptt') {
        const e = await whenPlanetEnv()
        const req = input instanceof Request && !init ? input : new Request(u.href, init)
        try { return req.method === 'GET' || req.method === 'HEAD' ? await pttGet(req, actorOf(e), depsOf(e)) : await pttPost(req, actorOf(e), depsOf(e)) }
        catch { return new Response(JSON.stringify({ ok: false, error: 'failed' }), { status: 500, headers: { 'content-type': 'application/json' } }) }
      }
      if (u.pathname.startsWith('/api/store')) {
        const e = await whenPlanetEnv()
        const req = input instanceof Request && !init ? input : new Request(u.href, init)
        const r = await storeApi(u.pathname, req, e)
        if (r) return r
      }
      // Planet server features Westeros does not have (AI, music search, meeting mode…): a plain «not here»
      if (/^\/api\/(ai|chat|chat-monitor|meeting-mode|music|files|upload|voice)(\/|$)/.test(u.pathname)) return new Response(JSON.stringify({ ok: false, error: 'not_available' }), { status: 404, headers: { 'content-type': 'application/json' } })
      // TURN: Westeros has no paid relay — STUN + the free public relay built into lib/webrtc
      if (u.pathname === '/api/turn') return new Response(JSON.stringify({ ok: false }), { headers: { 'content-type': 'application/json' } })
    }
    return orig(input, init)
  }
}
