/**
 * تنبيه الزبون والموبايل مقفول (Saqr 2026-11-29). Runs on every signed-in staff device: when a self-service order
 * with a customer push subscription turns ready (a trigger sets ready_at), one device claims it and sends the Web Push.
 * Also makes the restaurant's VAPID keys the first time (they stay in the restaurant's own database).
 */
import { useEffect } from "react";
import { useSession } from "@/auth/session";
import { useRepo } from "@/data/hooks";
import type { Repo } from "@/data/repo";
import { buildPush, makeVapidKeys, type VapidKeys } from "@/lib/webpush";
import { pickupUrl } from "./setup";

type Client = {
  from(t: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  auth: { getSession(): Promise<{ data: { session: { access_token: string } | null } }> };
};
const clientOf = (repo: Repo) => (repo.kind === "local" ? null : ((repo as unknown as { client?: Client }).client ?? null));

const keyCache = new Map<string, Promise<VapidKeys | null>>();
/** the restaurant's keys; made once by the first staff device (insert races: the loser reads the winner's) */
export function vapidKeysOf(repo: Repo, restaurantId: string): Promise<VapidKeys | null> {
  const c = clientOf(repo);
  if (!c) return Promise.resolve(null);
  if (!keyCache.has(restaurantId)) {
    keyCache.set(
      restaurantId,
      (async () => {
        const read = async () => {
          const { data } = await c.from("push_keys").select("public_key, private_jwk").eq("restaurant_id", restaurantId).maybeSingle();
          return data ? ({ publicKey: data.public_key, privateJwk: data.private_jwk } as VapidKeys) : null;
        };
        const have = await read();
        if (have) return have;
        const made = await makeVapidKeys();
        await c.from("push_keys").insert({ restaurant_id: restaurantId, public_key: made.publicKey, private_jwk: made.privateJwk });
        return (await read()) ?? null;
      })().catch(() => (keyCache.delete(restaurantId), null)),
    );
  }
  return keyCache.get(restaurantId)!;
}

/**
 * نادي الزبون (Saqr 2026-12-14 19:21): the customer's phone rings only when the pickup staff press «نادي الزبون», not
 * when the kitchen marks the order ready. The open customer page hears it at once (a realtime message on the order's
 * own channel, nothing saved), and a phone with the page closed or locked gets the Web Push.
 */
export const pickupChannel = (orderId: string) => `pickup-call-${orderId}`;
export async function callPickupGuest(repo: Repo, restaurantId: string, orderId: string, number: number | string, pager: string | null, again = false) {
  const c = clientOf(repo);
  if (!c) return;
  // the open page
  try {
    const ch = (c as unknown as { channel(n: string): RtChannel }).channel(pickupChannel(orderId));
    await new Promise<void>((done) => {
      const t = setTimeout(done, 4000);
      ch.subscribe((st: string) => {
        if (st !== "SUBSCRIBED") return;
        void ch.send({ type: "broadcast", event: "call", payload: { at: Date.now() } }).finally(() => (clearTimeout(t), done()));
      });
    });
    setTimeout(() => void (c as unknown as { removeChannel(x: RtChannel): unknown }).removeChannel(ch), 1500);
  } catch {
    /* the push below still goes */
  }
  // the locked phone: every subscription of the order, each call sends again
  try {
    // again = نداء تاني لنفس الطلب (Saqr 2026-12-18 20:19): send to every subscription of the order, not only the unsent ones
    const base = c.from("pickup_push").select("id, sub").eq("order_id", orderId).eq("restaurant_id", restaurantId);
    const { data: rows } = await (again ? base : base.is("notified_at", null));
    if (!rows?.length) return;
    const [keys, session] = await Promise.all([vapidKeysOf(repo, restaurantId), c.auth.getSession()]);
    if (!keys || !session.data.session) return;
    for (const r of rows as { id: string; sub: unknown }[]) {
      try {
        // Atomically claim this destination so ready-worker/manual actions cannot overlap.
        const now = new Date().toISOString();
        const claimQ = c.from("pickup_push").update({ ready_lease_until: new Date(Date.now() + 20_000).toISOString() })
          .eq("id", r.id).eq("restaurant_id", restaurantId);
        const { data: claim, error: claimError } = await (again ? claimQ : claimQ.is("notified_at", null))
          .or(`ready_lease_until.is.null,ready_lease_until.lt.${now}`).select("id").maybeSingle();
        // An explicit missing-column response is the only compatibility case before migration.
        if ((claimError && claimError.code !== "42703" && claimError.code !== "PGRST204") || (!claimError && !claim)) continue;
        const msg = await buildPush(r.sub as Parameters<typeof buildPush>[0], { title: again ? `🔔 تذكير: طلبك رقم ${number} جاهز` : `طلبك رقم ${number} جاهز 🔔`, body: pager ? `اتفضل استلمه (بيجر ${pager})` : "اتفضل استلمه من الاستلام", url: pickupUrl(orderId), tag: `pickup-${orderId}` }, keys, location.origin);
        const res = await fetch("/api/push-relay", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session.data.session.access_token}` }, body: JSON.stringify(msg), signal: AbortSignal.timeout(10_000) });
        const out = (await res.json().catch(() => null)) as { status?: number; detail?: string } | null;
        if (!res.ok || !out || (out.status ?? 0) >= 300) throw new Error(`push ${res.status}/${out?.status ?? "?"} ${out?.detail ?? ""}`.trim());
        await c.from("pickup_push").update({ notified_at: new Date().toISOString(), error: null }).eq("id", r.id);
      } catch (e) {
        await c.from("pickup_push").update({ error: String((e as Error).message).slice(0, 300) }).eq("id", r.id);
      }
    }
  } catch {
    /* no push */
  }
}
type RtChannel = { subscribe(cb: (s: string) => void): RtChannel; send(m: { type: "broadcast"; event: string; payload: unknown }): Promise<unknown>; on(t: "broadcast", f: { event: string }, cb: (m: unknown) => void): RtChannel };
/** the customer page: calls back when the staff press «نادي الزبون» for this order */
export function listenPickupCall(repo: Repo, orderId: string, onCall: () => void): () => void {
  const c = clientOf(repo) as unknown as { channel(n: string): RtChannel; removeChannel(x: RtChannel): unknown } | null;
  if (!c?.channel) return () => undefined;
  const ch = c.channel(pickupChannel(orderId)).on("broadcast", { event: "call" }, () => onCall()).subscribe(() => undefined);
  return () => void c.removeChannel(ch);
}

/** شاشة التسليم (Saqr 2026-12-18): which of these orders have a customer phone that will get the push (page closed or locked) */
export async function pushReadyOf(repo: Repo, orderIds: string[]): Promise<Set<string>> {
  const c = clientOf(repo);
  if (!c || !orderIds.length) return new Set();
  const { data } = await c.from("pickup_push").select("order_id").in("order_id", orderIds);
  return new Set(((data ?? []) as { order_id: string }[]).map((r) => r.order_id));
}

/** on every staff device: makes the restaurant's push keys early, so the customer page can subscribe */
export function PushRelay() {
  const repo = useRepo();
  const { restaurant } = useSession();
  const rid = restaurant?.id ?? null;
  const cloud = !!clientOf(repo);
  useEffect(() => {
    if (cloud && rid) void vapidKeysOf(repo, rid);
  }, [cloud, rid, repo]);
  return null;
}
