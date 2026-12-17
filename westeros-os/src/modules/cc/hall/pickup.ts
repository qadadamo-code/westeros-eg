/**
 * شاشة الزبون (QR على فاتورة الخدمة الذاتية, Saqr 2026-11-29): order stages, then an optional survey whose reward is a
 * one-use code for the next order. Cloud: the guest_pickup / guest_pickup_survey functions (migration 0071).
 * Local (demo): the same rules on the browser's own data.
 */
import type { Repo } from "@/data/repo";
import type { HallSetup, Order } from "@/data/types";
import { DEFAULT_HALL, hallOf, pickupStage, type PickupStage } from "./setup";

export type PickupReward = { code: string; kind: "pct" | "amount"; value: number; expiresAt: string; note?: string; usedAt?: string };
export type PickupInfo = {
  orderId: string;
  number: number;
  pager: string | null;
  stage: PickupStage;
  openedAt: string;
  dueAt: string | null;
  restaurant: string;
  qr: Partial<HallSetup["qr"]>;
  surveyDone: boolean;
  reward: PickupReward | null;
};

type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };
const clientOf = (repo: Repo) => (repo as unknown as { client?: Rpc }).client;

async function rpc<T>(repo: Repo, fn: string, args: Record<string, unknown>): Promise<T> {
  const c = clientOf(repo);
  if (!c) throw new Error("no_backend");
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** restaurants.name may be text or {ar,en} */
export const nameOf = (n: unknown): string => (typeof n === "string" ? n : n && typeof n === "object" ? String((n as { ar?: string; en?: string }).ar ?? (n as { en?: string }).en ?? "") : "");

/** the screen's settings with defaults filled in */
export function qrOf(info: Pick<PickupInfo, "qr"> | null): HallSetup["qr"] {
  const q = info?.qr ?? {};
  return { ...DEFAULT_HALL.qr, ...q, survey: { ...DEFAULT_HALL.qr.survey, ...(q.survey ?? {}) }, reward: { ...DEFAULT_HALL.qr.reward, ...(q.reward ?? {}) }, game: { ...DEFAULT_HALL.qr.game!, ...(q.game ?? {}) } };
}

const stripUse = (r: Order["reward"] | null | undefined): PickupReward | null => (r ? { code: r.code, kind: r.kind, value: r.value, expiresAt: r.expiresAt, note: (r as { note?: string }).note, usedAt: r.usedAt ?? undefined } : null);

export async function fetchPickup(repo: Repo, orderId: string): Promise<PickupInfo | null> {
  if (repo.kind !== "local") {
    const v = await rpc<PickupInfo | null>(repo, "guest_pickup", { p_order_id: orderId });
    // restaurants.name is {ar,en} in the cloud
    return v ? { ...v, restaurant: nameOf(v.restaurant), qr: v.qr ?? {} } : null;
  }
  const o = await repo.get("orders", orderId);
  if (!o || o.status === "void") return null;
  const [items, [settings], [r], fb] = await Promise.all([
    repo.list("orderItems", { where: { orderId } }),
    repo.list("mfgSettings", { where: { restaurantId: o.restaurantId } }),
    repo.list("restaurants", { where: { id: o.restaurantId } }),
    repo.list("guestFeedback", { where: { orderId } }),
  ]);
  const due = items.filter((i) => i.status === "sent" || i.status === "preparing").map((i) => i.dueAt).filter((x): x is string => !!x).sort().pop() ?? null;
  return {
    orderId: o.id, number: o.number, pager: o.pager ?? null, stage: pickupStage(items), openedAt: o.openedAt, dueAt: due,
    restaurant: nameOf(r?.name), qr: hallOf(settings?.lists, o.branchId).qr, surveyDone: fb.length > 0, reward: stripUse(o.reward),
  };
}

/** answers are 1..5 stars; returns the reward (null when the restaurant gives none). Throws "not_ready" before the order is ready. */
export async function submitPickupSurvey(repo: Repo, orderId: string, answers: number[], comment: string): Promise<PickupReward | null> {
  const clean = answers.map((a) => Math.max(1, Math.min(5, Math.round(a) || 5)));
  if (repo.kind !== "local") return rpc<PickupReward | null>(repo, "guest_pickup_survey", { p_order_id: orderId, p_answers: clean, p_comment: comment.slice(0, 500) });
  const o = await repo.get("orders", orderId);
  if (!o || o.status === "void") throw new Error("not_found");
  const items = await repo.list("orderItems", { where: { orderId } });
  if (items.some((i) => i.status === "new" || i.status === "sent" || i.status === "preparing")) throw new Error("not_ready");
  const fb = await repo.list("guestFeedback", { where: { orderId } });
  if (!fb.length) {
    const stars = clean.length ? Math.round(clean.reduce((a, b) => a + b, 0) / clean.length) : 5;
    await repo.insert("guestFeedback", { restaurantId: o.restaurantId, branchId: o.branchId, checkId: o.checkId, orderId: o.id, tableId: o.tableIds?.[0] ?? null, stars, tags: clean.map((a, i) => `q${i + 1}=${a}`), comment: comment.slice(0, 500) } as never);
  }
  if (o.reward) return stripUse(o.reward);
  const [settings] = await repo.list("mfgSettings", { where: { restaurantId: o.restaurantId } });
  const q = hallOf(settings?.lists, o.branchId).qr;
  if (!q.on || !q.reward.on) return null;
  const code = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "X");
  const reward = { code, kind: q.reward.kind, value: q.reward.value, expiresAt: new Date(Date.now() + q.reward.days * 86400_000).toISOString(), note: q.reward.note };
  await repo.update("orders", o.id, { reward, rewardCode: code } as never);
  return reward;
}

/**
 * تنبيه والموبايل مقفول: subscribes this phone to the restaurant's push for this order. Needs the notification
 * permission and a service worker (on iPhone only from the app added to the home screen). Returns whether it worked.
 */
export async function subscribePickup(repo: Repo, orderId: string): Promise<boolean> {
  try {
    if (repo.kind === "local" || typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
    const key = await rpc<string | null>(repo, "guest_push_key", { p_order_id: orderId });
    if (!key) return false;
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
    if (!reg?.pushManager) return false;
    const { unb64u } = await import("@/lib/webpush");
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      // a subscription made with another key can't be reused
      const cur = sub.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
      const want = unb64u(key);
      if (!cur || cur.length !== want.length || cur.some((b, i) => b !== want[i])) (await sub.unsubscribe(), (sub = null));
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) as BufferSource });
    return await rpc<boolean>(repo, "guest_pickup_subscribe", { p_order_id: orderId, p_sub: sub.toJSON() });
  } catch {
    return false;
  }
}

/** لعبة وقت الانتظار (Saqr 2026-12-15 17:45): أحسن 3 في الشهر، والزبون المسجل باسمه وآخر سكور ليه */
export type GameBoard = { name: string | null; lastScore: number | null; mine: number | null; top: { name: string; score: number }[] };
const ME_KEY = "westeros.pickup.me";
type Me = { name?: string; best?: number; last?: number };
export function readMe(): Me {
  try {
    return JSON.parse(localStorage.getItem(ME_KEY) || "{}") as Me;
  } catch {
    return {};
  }
}
function saveMe(p: Me) {
  try {
    localStorage.setItem(ME_KEY, JSON.stringify({ ...readMe(), ...p }));
  } catch {
    /* private mode */
  }
}
const LOCAL_BOARD = "westeros.pickup.board";
function localBoard(mine: number | null): GameBoard {
  const me = readMe();
  let top: { name: string; score: number; m: string }[] = [];
  try {
    top = JSON.parse(localStorage.getItem(LOCAL_BOARD) || "[]");
  } catch {
    /* empty */
  }
  const m = new Date().toISOString().slice(0, 7);
  return { name: me.name ?? null, lastScore: me.last ?? null, mine, top: top.filter((t) => t.m === m).slice(0, 3).map(({ name, score }) => ({ name, score })) };
}

/** the board, or null when the restaurant's database doesn't have the game yet (falls back to this phone) */
export async function fetchGameBoard(repo: Repo, orderId: string): Promise<GameBoard> {
  if (repo.kind !== "local") {
    try {
      const b = await rpc<GameBoard | null>(repo, "guest_game_board", { p_order_id: orderId });
      if (b) {
        if (b.name) saveMe({ name: b.name });
        return { ...b, top: b.top ?? [] };
      }
    } catch {
      /* not there yet */
    }
  }
  return localBoard(null);
}

/** saves a round; returns the reward when this round reached the coupon */
export async function sendGameScore(repo: Repo, orderId: string, score: number, name: string): Promise<{ reward: PickupReward | null; board: GameBoard }> {
  const s = Math.max(0, Math.min(1_000_000, Math.round(score)));
  const me = readMe();
  saveMe({ best: Math.max(me.best ?? 0, s), last: s, ...(name ? { name } : {}) });
  if (repo.kind !== "local") {
    try {
      const r = await rpc<{ reward: PickupReward | null; board: GameBoard }>(repo, "guest_game_score", { p_order_id: orderId, p_score: s, p_name: name.slice(0, 30) });
      return { reward: r.reward ?? null, board: { ...r.board, top: r.board?.top ?? [] } };
    } catch {
      /* the database doesn't have the game yet: this phone only */
    }
  }
  try {
    const m = new Date().toISOString().slice(0, 7);
    const all = (JSON.parse(localStorage.getItem(LOCAL_BOARD) || "[]") as { name: string; score: number; m: string }[]).filter((t) => t.m === m);
    all.push({ name: name || "انت", score: s, m });
    all.sort((a, b) => b.score - a.score);
    localStorage.setItem(LOCAL_BOARD, JSON.stringify(all.slice(0, 10)));
  } catch {
    /* private mode */
  }
  return { reward: null, board: localBoard(s) };
}
