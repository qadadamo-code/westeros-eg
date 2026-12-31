/**
 * لينك الطلب أونلاين (التسويق، Saqr 2026-12-11): the customer orders from /app/r/<slug>, the order waits at the branch's
 * cashier, and once accepted it is a normal order on the delivery / takeaway channel (prices, offers and points worked
 * out by the till itself). Cloud: guest_shop / guest_online_place / guest_online_status (migration 0115).
 * Local (demo): the same rules on the browser's own rows.
 */
import { guestBase, isOrderSite } from "@/lib/site";
import type { Repo } from "@/data/repo";
import type { Branch, DeliveryZoneRow, MenuCategory, MenuItem, Modifier, ModifierGroup, OnlineOrder, Settings } from "@/data/types";
import type { MfgLists, OnlineDine, OnlinePay, OnlineSetup } from "@/data/productionTypes";
import { channelsOf, soldOn, type SalesChannelDef, priced, channelPrice } from "@/data/channels";
import { rowFromDb } from "@/data/supabase/SupabaseAdapter";
import type { Units } from "@/lib/money";
import { modsAtLevel } from "../menu/sideOptions";
import { mainBranchOf, onMenuOf } from "../menu/menuBranch";

export const DEFAULT_ONLINE: OnlineSetup = {
  on: false,
  delivery: true,
  takeaway: true,
  branchId: null,
  deliveryChannelId: null,
  takeawayChannelId: null,
  minOrder: 0,
  welcome: "اطلب أونلاين وهنوصلك لحد الباب",
  catIds: [],
  payCard: false,
  firstOrder: { on: false, kind: "pct", value: 10 },
};

export const onlineOf = (lists: Pick<MfgLists, "online"> | null | undefined): OnlineSetup => ({
  ...DEFAULT_ONLINE,
  ...(lists?.online ?? {}),
  firstOrder: { ...DEFAULT_ONLINE.firstOrder, ...(lists?.online?.firstOrder ?? {}) },
});

export const DEFAULT_DINE: OnlineDine = { on: false, branchId: null, tables: [], channelId: null, pay: { cash: true, card: true, wallet: false, walletNo: "" } };
export const dineOf = (o: Pick<OnlineSetup, "dine">): OnlineDine => ({ ...DEFAULT_DINE, ...(o.dine ?? {}), pay: { ...DEFAULT_DINE.pay, ...(o.dine?.pay ?? {}) } });
/** زرار آخر خطوة في الطلب المحلي؛ لو ما اتختارش بيمشي على نظام الصالة (كاملة = الجرسون) */
export const dineFlow = (d: Pick<OnlineDine, "flow" | "system">): "cashier" | "waiter" | "show" => d.flow ?? ((d.system ?? "full") === "full" ? "waiter" : "cashier");

/**
 * الطلب المحلي goes up as a pickup order of the table's branch, marked at the start of its note (the server has no
 * dine-in kind yet): «🍽 محلي · طاولة 5 · …». The cashier's «المحلي» button reads the mark back.
 */
export const DINE_MARK = "🍽 محلي";
export const dineNote = (table: string, rest: string) => [`${DINE_MARK}${table ? ` · طاولة ${table}` : ""}`, rest].filter(Boolean).join(" · ");
export function dineInfo(note: string | null | undefined): { table: string; rest: string } | null {
  const n = note ?? "";
  if (!n.startsWith(DINE_MARK)) return null;
  const m = /^🍽 محلي(?: · طاولة ([^·]+?))?(?: · (.*))?$/s.exec(n.trim());
  return { table: (m?.[1] ?? "").trim(), rest: (m?.[2] ?? "").trim() };
}
/** the QR link of one table */
export const dineUrl = (slug: string, branchId: string | null, table: string, origin?: string) =>
  `${shopUrl(slug, origin)}?dine=${encodeURIComponent(branchId ?? "")}&t=${encodeURIComponent(table)}`;

/** the ordering link of a restaurant */
export const shopUrl = (slug: string, origin = typeof location !== "undefined" ? location.origin : "") => `${origin}${guestBase()}r/${slug}`;

export type ShopZone = Pick<DeliveryZoneRow, "id" | "slug" | "branchId" | "name" | "fee" | "minOrder" | "freeOver" | "etaMin" | "etaMax" | "sort"> & { geometry?: DeliveryZoneRow["geometry"] };
export type ShopBranch = Pick<Branch, "id" | "name" | "address" | "phone" | "isDefault" | "isCentral" | "openingHours">;
export interface Shop {
  restaurant: { id: string; slug: string; name: { ar: string; en: string } | string; phone: string | null; currency: string; brandColor: string };
  online: OnlineSetup;
  lists: Pick<MfgLists, "sideOptions" | "sideOptionsByBranch" | "offGroups" | "itemOffMods">;
  settings: Pick<Settings, "salesChannels" | "tax">;
  branches: ShopBranch[];
  zones: ShopZone[];
  cats: MenuCategory[];
  items: MenuItem[];
  groups: ModifierGroup[];
  mods: Modifier[];
}

export type OnlineStage = "new" | "accepted" | "preparing" | "ready" | "on_way" | "done" | "rejected" | "cancelled" | "void";
export interface OnlineStatus {
  id: string;
  code: string;
  status: OnlineOrder["status"];
  reason: string;
  mode: OnlineOrder["mode"];
  createdAt: string;
  number: number | null;
  /** the till order once accepted (0138): the self-service customer moves on to its pickup screen */
  orderId?: string | null;
  stage: OnlineStage;
  branch: { name: { ar: string; en: string }; phone: string | null; address: { ar: string; en: string } } | null;
}

export interface PlaceInput {
  mode: "delivery" | "takeaway";
  customer: { name: string; phone: string };
  address?: { zoneId: string; address: string; notes: string } | null;
  branchId?: string | null;
  lines: { itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string }[];
  note: string;
  payment: "cash" | "card";
  coupon: string;
  total: number;
  /** صورة وصل التحويل (JPEG data URL): بتتبعت لوحدها بعد الطلب (guest_online_receipt) */
  receipt?: string;
}

/** فيه طريقة تحويل متعرفة (رقم محفظة أو إنستاباي أو فودافون كاش) */
export const hasTransfer = (p: OnlinePay | null | undefined) => !!p?.wallet && !!(p.walletNo?.trim() || p.instaLink?.trim() || p.vfNo?.trim() || p.vfLink?.trim());
export const RECEIPT_MAX = 400_000;

type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };
async function rpc<T>(repo: Repo, fn: string, args: Record<string, unknown>): Promise<T> {
  const c = (repo as unknown as { client?: Rpc }).client;
  if (!c) throw new Error("no_backend");
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** شروط «مشتريات الموظفين» لرقم موبايل (Saqr 2026-12-26 21:44-21:47): null لو الرقم مش لموظف شغال أو السيرفر لسه ما اتحدثش */
export interface StaffDeal { pct: number; allCats: boolean; catIds: string[]; limit: number; monthUsed: number; meal: number; mealUsed: number }
export async function staffPriceFor(repo: Repo, slug: string, phone: string): Promise<StaffDeal | null> {
  if (repo.kind === "local") return null;
  try { return (await rpc<StaffDeal | null>(repo, "guest_staff_price", { p_slug: slug, p_phone: phone })) ?? null; } catch { return null; }
}

/** طلب جماعي (Saqr 2026-12-26 22:06): سلة مشتركة بلينك. Cloud only (0151). */
export type GroupLine = { itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string };
export type GroupCart = { host: string; status: "open" | "closed"; members: Record<string, { name: string; lines: GroupLine[]; at: string }> };
export const groupOpen = (repo: Repo, slug: string, host: string) => rpc<string>(repo, "guest_group_open", { p_slug: slug, p_host: host });
export const groupGet = (repo: Repo, slug: string, id: string) => rpc<GroupCart | null>(repo, "guest_group_get", { p_slug: slug, p_id: id });
export const groupPut = (repo: Repo, slug: string, id: string, member: string, name: string, lines: GroupLine[]) =>
  rpc<boolean>(repo, "guest_group_put", { p_slug: slug, p_id: id, p_member: member, p_name: name, p_lines: lines });
export const groupClose = (repo: Repo, slug: string, id: string) => rpc<boolean>(repo, "guest_group_close", { p_slug: slug, p_id: id });

const camel = <T,>(rows: unknown): T[] => (Array.isArray(rows) ? rows.map((r) => rowFromDb<T>(r as Record<string, unknown>)) : []);

export async function fetchShop(repo: Repo, slug: string): Promise<Shop | null> {
  if (repo.kind !== "local") {
    const v = await rpc<Record<string, unknown> | null>(repo, "guest_shop", { p_slug: slug });
    if (!v) return null;
    const lists = (v.lists ?? {}) as Shop["lists"];
    return {
      restaurant: v.restaurant as Shop["restaurant"],
      online: onlineOf({ online: v.online as OnlineSetup }),
      lists,
      settings: { salesChannels: ((v.settings as { salesChannels?: SalesChannelDef[] })?.salesChannels ?? []) as SalesChannelDef[], tax: (v.settings as { tax?: Settings["tax"] })?.tax as Settings["tax"] },
      branches: (v.branches ?? []) as ShopBranch[],
      zones: (v.zones ?? []) as ShopZone[],
      cats: camel<MenuCategory>(v.cats),
      items: camel<MenuItem>(v.items).map((i) => ({ ...i, modifierGroupIds: i.modifierGroupIds ?? [] })),
      groups: camel<ModifierGroup>(v.groups),
      mods: camel<Modifier>(v.mods),
    };
  }
  const [r] = await repo.list("restaurants", { where: { slug } });
  if (!r) return null;
  const rid = r.id;
  const [mfg, settings, branches, zones, cats, items, groups, mods] = await Promise.all([
    repo.list("mfgSettings", { where: { restaurantId: rid } }),
    repo.list("settings", { where: { restaurantId: rid } }),
    repo.list("branches", { where: { restaurantId: rid } }),
    repo.list("deliveryZones", { where: { restaurantId: rid } }),
    repo.list("menuCategories", { where: { restaurantId: rid } }),
    repo.list("menuItems", { where: { restaurantId: rid } }),
    repo.list("modifierGroups", { where: { restaurantId: rid } }),
    repo.list("modifiers", { where: { restaurantId: rid } }),
  ]);
  const lists = (mfg[0]?.lists ?? {}) as MfgLists;
  const s = settings[0];
  const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;
  return {
    restaurant: { id: rid, slug: r.slug, name: r.name, phone: r.phone, currency: r.currency, brandColor: r.brandColor },
    online: onlineOf(lists),
    lists: { sideOptions: lists.sideOptions ?? [], sideOptionsByBranch: lists.sideOptionsByBranch ?? {}, offGroups: lists.offGroups ?? [], itemOffMods: lists.itemOffMods ?? {} },
    settings: { salesChannels: s?.salesChannels ?? [], tax: s?.tax as Settings["tax"] },
    branches: branches.map((b) => ({ id: b.id, name: b.name, address: b.address, phone: b.phone, isDefault: b.isDefault, isCentral: !!b.isCentral, openingHours: b.openingHours })),
    zones: zones.filter((z) => z.active).sort(bySort).map((z) => ({ id: z.id, slug: z.slug, branchId: z.branchId, name: z.name, fee: z.fee, minOrder: z.minOrder, freeOver: z.freeOver, etaMin: z.etaMin, etaMax: z.etaMax, sort: z.sort, geometry: z.geometry })),
    cats: cats.filter((c) => c.active).sort(bySort),
    items: items.filter((i) => i.active).sort(bySort).map(({ cost: _c, ...i }) => ({ ...i, cost: null })),
    groups: groups.sort(bySort),
    mods: mods.sort(bySort),
  };
}

const ERRORS: Record<string, string> = {
  ordering_disabled: "الطلب أونلاين متوقف دلوقتي",
  bad_mode: "نوع الطلب ده مش متاح",
  bad_customer: "اكتب اسمك ورقم موبايل صحيح",
  too_many_orders: "بعت طلبات كتير ورا بعض، استنى شوية",
  empty_order: "السلة فاضية",
  bad_address: "اختار المنطقة واكتب العنوان",
  item_unavailable: "فيه صنف خلص دلوقتي، شيله من السلة",
  bad_qty: "الكمية مش صحيحة",
  bad_modifier: "فيه اختيار مش متاح دلوقتي",
  not_found: "المطعم مش موجود",
};
export const placeError = (e: unknown) => {
  const m = String((e as Error)?.message ?? e);
  return Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? "حصلت مشكلة، جرّب تاني";
};

export const egPhone = (p: string): string | null => {
  const d = p.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/\D/g, "");
  if (/^01[0125]\d{8}$/.test(d)) return d;
  if (/^201[0125]\d{8}$/.test(d)) return "0" + d.slice(2);
  if (/^00201[0125]\d{8}$/.test(d)) return "0" + d.slice(4);
  return /^\d{8,15}$/.test(d) ? d : null;
};

const code5 = () => Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, "X");

export async function placeOnline(repo: Repo, slug: string, input: PlaceInput): Promise<{ id: string; code: string; receiptSaved?: boolean }> {
  if (repo.kind !== "local") {
    const { receipt, ...order } = input;
    const r = await rpc<{ id: string; code: string }>(repo, "guest_online_place", { p_slug: slug, p_order: order });
    // the receipt goes on its own; before the server update (0138) it can't be stored and the cashier asks for it on WhatsApp
    // الصورة بتترفع في الخلفية، والزبون بيروح لصفحة طلبه على طول (Saqr 2026-12-26: «تأكيد الطلب أخد وقت كتير»)
    if (receipt) void rpc<boolean>(repo, "guest_online_receipt", { p_slug: slug, p_id: r.id, p_image: receipt }).catch(() => false);
    return { ...r, receiptSaved: !!receipt };
  }
  const shop = await fetchShop(repo, slug);
  if (!shop) throw new Error("not_found");
  if (!shop.online.on) throw new Error("ordering_disabled");
  if (!shop.online[input.mode]) throw new Error("bad_mode");
  const phone = egPhone(input.customer.phone);
  const name = input.customer.name.trim().slice(0, 80);
  if (!phone || !name) throw new Error("bad_customer");
  if (!input.lines.length || input.lines.length > 60) throw new Error("empty_order");
  for (const l of input.lines) if (!shop.items.some((i) => i.id === l.itemId && i.available)) throw new Error("item_unavailable");
  const zone = input.mode === "delivery" ? shop.zones.find((z) => z.id === input.address?.zoneId) : null;
  if (input.mode === "delivery" && (!zone || !input.address?.address.trim())) throw new Error("bad_address");
  const main = mainBranchOf(shop.branches);
  const branchId = (input.mode === "delivery" ? zone?.branchId : input.branchId) ?? shop.online.branchId ?? main;
  const code = code5();
  const row = await repo.insert("onlineOrders", {
    restaurantId: shop.restaurant.id, branchId, code, status: "new", mode: input.mode, customer: { name, phone },
    address: zone && input.address ? { zoneId: zone.id, area: zone.name.ar, address: input.address.address.trim().slice(0, 200), notes: input.address.notes.slice(0, 200), fee: zone.fee } : null,
    lines: input.lines.map((l) => ({ itemId: l.itemId, qty: Math.max(1, Math.min(50, l.qty)), mods: l.mods, notes: l.notes.slice(0, 200) })),
    note: input.note.slice(0, 300), payment: input.payment, coupon: input.coupon.trim().toUpperCase().slice(0, 40), totalEst: Math.max(0, Math.round(input.total)) as Units,
    orderId: null, checkId: null, reason: "", handledBy: null, handledAt: null, receipt: (input.receipt ?? "").slice(0, RECEIPT_MAX),
  } as never);
  return { id: (row as OnlineOrder).id, code, receiptSaved: !!input.receipt };
}

export async function onlineStatus(repo: Repo, slug: string, id: string): Promise<OnlineStatus | null> {
  if (repo.kind !== "local") return rpc<OnlineStatus | null>(repo, "guest_online_status", { p_slug: slug, p_id: id });
  const oo = await repo.get("onlineOrders", id);
  if (!oo) return null;
  const b = oo.branchId ? await repo.get("branches", oo.branchId) : null;
  let stage: OnlineStage = oo.status;
  let number: number | null = null;
  if (oo.orderId) {
    const o = await repo.get("orders", oo.orderId);
    const items = (await repo.list("orderItems", { where: { orderId: oo.orderId } })).filter((i) => i.status !== "void");
    number = o?.number ?? null;
    const done = (s: string) => s === "ready" || s === "served";
    stage = !o || o.status === "void" ? "void"
      : o.deliveryStatus === "delivered" || (o.status === "closed" && oo.mode === "takeaway") ? "done"
      : o.deliveryStatus === "picked_up" ? "on_way"
      : items.length && items.every((i) => done(i.status)) ? "ready"
      : items.some((i) => i.status !== "new") ? "preparing" : "accepted";
  }
  return { id: oo.id, code: oo.code, status: oo.status, reason: oo.reason, mode: oo.mode, createdAt: oo.createdAt, number, orderId: oo.orderId, stage, branch: b ? { name: b.name, phone: b.phone, address: b.address } : null };
}

/**
 * تقييم طلب الأونلاين (Saqr 2026-12-19): مرة واحدة، وبيدّي نقاط للزبون العضو (إعدادات الطلب أونلاين ← نقاط التقييم).
 * Cloud: guest_online_rate (0141, goes up after closing time; until then «not_ready»).
 */
export async function rateOnline(repo: Repo, slug: string, id: string, stars: number, comment: string): Promise<{ points: number; already: boolean }> {
  if (repo.kind !== "local") {
    try {
      return await rpc<{ points: number; already: boolean }>(repo, "guest_online_rate", { p_slug: slug, p_online_id: id, p_stars: stars, p_comment: comment.slice(0, 500) });
    } catch (e) {
      if (/guest_online_rate|function|schema cache/i.test(String((e as Error)?.message))) throw new Error("not_ready");
      throw e;
    }
  }
  const oo = await repo.get("onlineOrders", id);
  if (!oo?.orderId) throw new Error("not_found");
  const o = await repo.get("orders", oo.orderId);
  if (!o) throw new Error("not_found");
  if ((await repo.list("guestFeedback")).some((f) => f.orderId === o.id)) return { points: 0, already: true };
  await repo.insert("guestFeedback", { restaurantId: oo.restaurantId, branchId: o.branchId, checkId: o.checkId, orderId: o.id, tableId: null, stars: Math.max(1, Math.min(5, stars)), tags: ["online"], comment: comment.slice(0, 500) } as never);
  return { points: 0, already: false };
}

/**
 * تقييم الطلب بأكتر من سؤال (Saqr 2026-12-27): guest_rate_order (0153). قبل ما التحديث ينزل بيرجع للتقييم القديم بنجمة واحدة
 * (متوسط الإجابات) والإجابات مكتوبة في التعليق، فمفيش تقييم بيضيع.
 */
export async function rateOrder(repo: Repo, slug: string, ref: { onlineId?: string | null; orderId?: string | null }, scores: { k: string; t: string; s: number }[], comment: string): Promise<{ points: number; already: boolean }> {
  const avg = scores.length ? Math.round(scores.reduce((a, x) => a + x.s, 0) / scores.length) : 0;
  if (!avg) throw new Error("no_stars");
  if (repo.kind !== "local") {
    try {
      return await rpc<{ points: number; already: boolean }>(repo, "guest_rate_order", { p_slug: slug, p_online_id: ref.onlineId ?? null, p_order_id: ref.orderId ?? null, p_scores: scores.map(({ k, s }) => ({ k, s })), p_comment: comment.slice(0, 500), p_stars: avg });
    } catch (e) {
      if (!/guest_rate_order|function|schema cache/i.test(String((e as Error)?.message))) throw e;
    }
    const text = [scores.map((x) => `${x.t} ${x.s}★`).join(" · "), comment].filter(Boolean).join("\n").slice(0, 500);
    if (ref.onlineId) return rateOnline(repo, slug, ref.onlineId, avg, text);
    const { rateDelivery } = await import("../dispatch/track");
    await rateDelivery(repo, slug, ref.orderId!, avg, text);
    return { points: 0, already: false };
  }
  const oo = ref.onlineId ? await repo.get("onlineOrders", ref.onlineId) : null;
  const o = await repo.get("orders", oo?.orderId ?? ref.orderId ?? "");
  if (!o) throw new Error("not_found");
  if ((await repo.list("guestFeedback")).some((f) => f.orderId === o.id)) return { points: 0, already: true };
  const tags = o.mode === "delivery" ? ["delivery"] : oo ? ["online"] : ["dine"];
  await repo.insert("guestFeedback", { restaurantId: o.restaurantId, branchId: o.branchId, checkId: o.checkId, orderId: o.id, tableId: null, customerId: o.customerId ?? null, stars: avg, tags, comment: comment.slice(0, 500), scores } as never);
  return { points: 0, already: false };
}

/* ── the menu the page shows: same rules as the cashier for the channel ── */

export function shopChannel(shop: Pick<Shop, "settings" | "online">, mode: "delivery" | "takeaway"): SalesChannelDef | null {
  const list = channelsOf(shop.settings);
  const id = mode === "delivery" ? shop.online.deliveryChannelId : shop.online.takeawayChannelId;
  return list.find((c) => c.id === id) ?? list.find((c) => c.kind === mode && c.visible) ?? list.find((c) => c.kind === mode) ?? null;
}

/** الفئة ظاهرة على الموقع: القائمة الجديدة للمخفي، وإلا القديمة (فاضية = الكل) */
export const catShown = (o: Pick<OnlineSetup, "catIds" | "hiddenCatIds">, id: string) =>
  o.hiddenCatIds ? !o.hiddenCatIds.includes(id) : !o.catIds.length || o.catIds.includes(id);

export function shopMenu(shop: Shop, mode: "delivery" | "takeaway", branchId: string | null) {
  const main = mainBranchOf(shop.branches);
  const on = onMenuOf(branchId, main);
  const channel = shopChannel(shop, mode);
  const lv = channel?.level ?? 1;
  const off = new Set(shop.lists.offGroups ?? []);
  const cats = shop.cats.filter((c) => on(c) && catShown(shop.online, c.id));
  const shown = new Set(cats.map((c) => c.id));
  const items = shop.items
    .filter((i) => on(i) && shown.has(i.categoryId) && soldOn(i, channel) && !(branchId && (i.offBranches ?? []).includes(branchId)))
    .map((i) => (!priced(channel) ? i : { ...i, price: channelPrice(i, channel), discount: 0 as Units }));
  const groups = shop.groups.filter((g) => on(g) && !off.has(g.id));
  const gids = new Set(groups.map((g) => g.id));
  const mods = modsAtLevel(shop.lists, branchId, shop.mods.filter((m) => gids.has(m.groupId)), lv);
  return { channel, cats: siteCatOrder(cats.filter((c) => items.some((i) => i.categoryId === c.id)), shop.online.catOrder), items, groups, mods };
}

/** one unit of an item with its options (item discount and option discount off) */
export const unitPrice = (item: Pick<MenuItem, "price" | "discount">, mods: { m: Pick<Modifier, "price" | "discount">; qty: number }[]) =>
  item.price - (item.discount ?? 0) + mods.reduce((a, x) => a + (x.m.price - (x.m.discount ?? 0)) * x.qty, 0);

/** the delivery fee of an area for a subtotal (free above its threshold) */
export const zoneFeeFor = (z: Pick<ShopZone, "fee" | "freeOver"> | null | undefined, sub: number) => (!z ? 0 : z.freeOver && z.freeOver > 0 && sub >= z.freeOver ? 0 : z.fee);


/** Registers only this tracking link, using the same order-access contract as onlineStatus. */
export async function followOnlineReady(repo: Repo, slug: string, id: string): Promise<boolean> {
  if (repo.kind === "local" || Notification.permission !== "granted") return false;
  const args = { p_slug: slug, p_id: id };
  const key = await rpc<string | null>(repo, "guest_online_push_key", args);
  if (!key) return false;
  // موقع الطلب: لو الـworker لسه ما اتسجلش نسجله دلوقتي بدل ما نستنى على الفاضي
  if (isOrderSite() && !(await navigator.serviceWorker.getRegistration("/order/"))) await navigator.serviceWorker.register("/order/sw.js", { scope: "/order/" }).catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 8000); }),
  ]).finally(() => { if (timer !== undefined) clearTimeout(timer); });
  if (!reg?.pushManager) return false;
  const { unb64u } = await import("@/lib/webpush");
  const want = unb64u(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Never unsubscribe the shared PWA subscription from this per-order screen.
    const cur = sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
    if (!cur || cur.length !== want.length || cur.some((b, i) => b !== want[i])) return false;
  } else {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want as BufferSource });
  }
  return (await rpc<boolean>(repo, "guest_online_follow_ready", { ...args, p_sub: sub.toJSON() })) === true;
}

/** رقم الزبون المسجل بيتعرف عليه على طول في موقع الطلب (Saqr 2026-12-17): أول اسم، المستوى، النقاط وقيمتها */
export interface OnlineHello {
  known: boolean;
  firstName?: string;
  points?: number;
  lifetime?: number;
  pointValue?: number;
  tier?: { name: { ar: string; en: string }; color?: string; perks?: { ar: string; en: string }[] } | null;
  next?: { tier: { name: { ar: string; en: string } }; missing: number } | null;
  /** خصم دائم من كرت الزبون (Saqr 2026-12-31) */
  discount?: { bp: number; cap: number | null } | null;
}
/** أرقام المبيعات للموقع (Saqr 2026-12-26): «الأكثر طلباً»، «ترند»، و«يطلب عادة» من الأصناف اللي بتتطلب مع بعض */
export interface MenuStats { pop: Record<string, number>; trend: string[]; pairs: [string, string, number][] }
export async function menuStats(repo: Repo, slug: string): Promise<MenuStats | null> {
  if (repo.kind === "local") return null;
  return rpc<MenuStats | null>(repo, "guest_menu_stats", { p_slug: slug }).catch(() => null);
}
/** the most ordered items: top 5 with at least 3 orders. With the menu items given (Saqr 2026-12-27): the most ordered item of each
 *  category in the last 30 days (pop is a 30-day count from 0152), no minimum */
export function topItems(st: MenuStats | null, items?: { id: string; categoryId: string }[]): Set<string> {
  if (!st) return new Set();
  const sold = Object.entries(st.pop).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!items) return new Set(sold.filter(([, n]) => n >= 3).slice(0, 5).map(([id]) => id));
  const cat = new Map(items.map((i) => [i.id, i.categoryId]));
  const best = new Map<string, string>();
  for (const [id] of sold) { const c = cat.get(id); if (c && !best.has(c)) best.set(c, id); }
  return new Set(best.values());
}
/** «ترند» (Saqr 2026-12-27): at most 3, never on a «الأكثر طلباً» item. If the list covers too many of the sold
 *  items the shop has no history to compare with yet (new system), so nothing is shown. */
export function trendItems(st: MenuStats | null, top: Set<string>): Set<string> {
  if (!st) return new Set();
  const sold = Object.values(st.pop).filter((n) => n > 0).length;
  if (!st.trend.length || st.trend.length > Math.max(3, sold * 0.25)) return new Set();
  return new Set(st.trend.filter((id) => !top.has(id)).slice(0, 3));
}
/** «يطلب عادة»: items people usually order with what's in the cart, best first */
export function usuallyWith(st: MenuStats | null, cart: string[]): string[] {
  if (!st || !cart.length) return [];
  const inCart = new Set(cart), score = new Map<string, number>();
  for (const [a, b, n] of st.pairs) {
    if (inCart.has(a) && !inCart.has(b)) score.set(b, (score.get(b) ?? 0) + n);
    else if (inCart.has(b) && !inCart.has(a)) score.set(a, (score.get(a) ?? 0) + n);
  }
  return [...score.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

export async function onlineHello(repo: Repo, slug: string, phone: string): Promise<OnlineHello | null> {
  const p = egPhone(phone);
  if (!p) return null;
  if (repo.kind !== "local") return rpc<OnlineHello | null>(repo, "guest_online_hello", { p_slug: slug, p_phone: p }).catch(() => null);
  const [r] = await repo.list("restaurants", { where: { slug } });
  if (!r) return null;
  const tail = p.slice(-10);
  const c = (await repo.list("customers", { where: { restaurantId: r.id } })).find((x) => (x.phone ?? "").replace(/\D/g, "").endsWith(tail));
  if (!c) return { known: false };
  const [lp] = await repo.list("loyaltyPrograms", { where: { restaurantId: r.id } });
  const ledger = await repo.list("loyaltyLedger", { where: { customerId: c.id } });
  const lifetime = ledger.filter((e) => e.points > 0 && e.kind !== "adjust").reduce((a, e) => a + e.points, 0);
  const points = ledger.reduce((a, e) => a + e.points, 0);
  const tiers = ([...((lp as unknown as { tiers?: { name: { ar: string; en: string }; minPoints: number; color?: string; perks?: { ar: string; en: string }[] }[] })?.tiers ?? [])]).sort((a, b) => a.minPoints - b.minPoints);
  const tier = [...tiers].reverse().find((t) => t.minPoints <= lifetime) ?? null;
  const nx = tiers.find((t) => t.minPoints > lifetime);
  return { known: true, firstName: (c.name ?? "").trim().split(/\s+/)[0], points, lifetime, pointValue: (lp as unknown as { pointValue?: number })?.pointValue ?? 25000, discount: c.discountBp ? { bp: c.discountBp, cap: c.discountCap ?? null } : null, tier, next: nx ? { tier: nx, missing: nx.minPoints - lifetime } : null };
}

/* ── الأونلاين قناة بيع لحالها (Saqr 2026-12-19): قناة «أونلاين» لكل نوع شغال، مخفية من قايمة الكاشير، بتاخد مستوى
 *    السعر والضريبة والخدمة من القناة اللي كان الموقع شغال عليها، فالأسعار ما بتتغيرش، والأصناف بتتحكم فيها من كارت
 *    الصنف وجدول الأسعار من غير ما تأثر على توصيل/استلام الكاشير ── */
export const ONLINE_CH: Record<"delivery" | "takeaway", { id: string; name: string }> = {
  delivery: { id: "online_delivery", name: "أونلاين توصيل" },
  takeaway: { id: "online_takeaway", name: "أونلاين استلام" },
};
export const isOnlineCh = (id: string | null | undefined) => id === ONLINE_CH.delivery.id || id === ONLINE_CH.takeaway.id;

export function onlineChannelsPlan(channels: SalesChannelDef[], o: Pick<OnlineSetup, "delivery" | "takeaway" | "deliveryChannelId" | "takeawayChannelId">) {
  const next = [...channels];
  const moved: { from: string | null; to: string }[] = [];
  const patch: Partial<OnlineSetup> = {};
  for (const mode of ["delivery", "takeaway"] as const) {
    if (!(mode === "delivery" ? o.delivery : o.takeaway)) continue;
    const cur = mode === "delivery" ? o.deliveryChannelId : o.takeawayChannelId;
    if (isOnlineCh(cur)) continue;
    const def = ONLINE_CH[mode];
    const base = channels.find((c) => c.id === cur) ?? channels.find((c) => c.kind === mode && c.visible) ?? channels.find((c) => c.kind === mode) ?? null;
    if (!next.some((c) => c.id === def.id)) {
      next.push({ id: def.id, name: def.name, kind: mode, level: base?.level ?? 1, tax: base?.tax ?? false, service: base?.service ?? false, visible: false, ...(base?.markupPct ? { markupPct: base.markupPct } : {}), ...(base?.offBranches?.length ? { offBranches: base.offBranches } : {}) });
    }
    moved.push({ from: base?.id ?? null, to: def.id });
    if (mode === "delivery") patch.deliveryChannelId = def.id;
    else patch.takeawayChannelId = def.id;
  }
  return { next, moved, patch, changed: moved.length > 0 };
}

/** ترتيب الفئات على الموقع (Saqr 12-27): اللي في catOrder بترتيبه، والباقي بعدها بترتيب المنيو */
export function siteCatOrder<C extends { id: string }>(cats: C[], order: string[] | undefined): C[] {
  if (!order?.length) return cats;
  const at = new Map(order.map((id, i) => [id, i]));
  return cats.map((c, i) => ({ c, k: at.get(c.id) ?? order.length + i })).sort((a, b) => a.k - b.k).map((x) => x.c);
}

/* ── نادي الولاء على الموقع (Saqr 2026-12-30, 0155 guest_club / guest_club_play) ── */
type Nm = { ar: string; en?: string };
export interface ClubTier { id: string; name: Nm; color?: string; minPoints: number; multiplier: number; perks: Nm[]; freeDelivery: boolean }
export interface ClubGameState { mode: "daily" | "open" | "order"; can: boolean; prizes: { id: string; label: string; color: string | null }[] }
export interface ClubState {
  known: boolean; enabled?: boolean; name?: Nm; firstName?: string;
  member?: boolean; joinAfter?: number; counted?: number; left?: number;
  points?: number; lifetime?: number; pointValue?: number; earnPoints?: number; earnSpend?: number; welcome?: number; birthday?: number;
  tiers?: ClubTier[];
  games?: { wheel?: ClubGameState; scratch?: ClubGameState };
  gameCap?: number; gameUsed?: number;
  challenge?: { period: "week" | "month"; visits: number; points: number; done: number; won: boolean } | null;
  boosts?: { name: string; days: number[]; from: string; to: string; multiplier: number }[];
  referral?: { code: string; points: number } | null;
}
export interface ClubPrize { index: number; id: string; label: string; kind: "points" | "reward" | "none"; points: number; code: string | null; capped: boolean }
/** null: unknown phone, local demo, or the server doesn't have 0155 yet (the caller falls back to «أهلاً») */
export async function clubState(repo: Repo, slug: string, phone: string): Promise<ClubState | null> {
  const p = egPhone(phone);
  if (!p || repo.kind === "local") return null;
  return rpc<ClubState | null>(repo, "guest_club", { p_slug: slug, p_phone: p }).catch(() => null);
}
export const clubPlay = (repo: Repo, slug: string, phone: string, orderId: string, game: "wheel" | "scratch") =>
  rpc<ClubPrize>(repo, "guest_club_play", { p_slug: slug, p_phone: egPhone(phone) ?? phone, p_order_id: orderId, p_game: game });
