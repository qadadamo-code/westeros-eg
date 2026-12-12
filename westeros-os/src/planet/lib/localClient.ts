// The demo (no Supabase): a stand-in for the Realtime part of the Supabase client, over BroadcastChannel —
// every tab on this device hears the others (signaling for the live voice, sync pings).
import type { SupabaseClient } from '@supabase/supabase-js'

type Cb = (m: { payload: unknown }) => void
export function localRealtimeClient(): SupabaseClient {
  const fake = {
    channel(name: string) {
      const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`planet-rt:${name}`) : null
      const subs: { event: string; cb: Cb }[] = []
      if (bc) bc.onmessage = (e: MessageEvent) => { const d = e.data as { event: string; payload: unknown }; subs.filter(s => s.event === d.event).forEach(s => s.cb({ payload: d.payload })) }
      const ch = {
        on(_type: string, f: { event: string }, cb: Cb) { subs.push({ event: f.event, cb }); return ch },
        subscribe(cb?: (s: string) => void) { setTimeout(() => cb?.('SUBSCRIBED'), 0); return ch },
        send(m: { event: string; payload: unknown }) { bc?.postMessage({ event: m.event, payload: m.payload }); return Promise.resolve('ok') },
        unsubscribe() { bc?.close(); return Promise.resolve('ok') },
        _close() { bc?.close() },
      }
      return ch
    },
    removeChannel(c: { _close?: () => void }) { c?._close?.(); return Promise.resolve('ok') },
    storage: { from() { throw new Error('no_storage') } },
  }
  return fake as unknown as SupabaseClient
}
