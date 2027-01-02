/**
 * الخامات الأساسية (Saqr 2026-12-28): a base material («بطاطس مجمدة 9 مم») groups the raw materials that are bought for
 * it (one per brand / spec). Recipes, sale items and manufacturing use the base; buying, receiving, counting and waste
 * use the raw materials. Stock taken for a base comes out of its raw materials, the old stock first, until it ends.
 *
 * Stored on stock_items.spec (no migration): the base is a raw stock item with `spec.base = true` that never holds
 * stock; a raw material belongs to it with `spec.baseId`. They share one base unit (g, ml or pc).
 */
import type { Db } from "@/data/hooks";
import type { StockItem, StockLevel, StockMove } from "@/data/types";

type Spec = { base?: boolean; baseId?: string | null } & Record<string, unknown>;
const specOf = (i: Pick<StockItem, "spec"> | undefined | null) => (i?.spec ?? null) as Spec | null;

export const isBase = (i: Pick<StockItem, "spec"> | undefined | null) => !!specOf(i)?.base;
export const baseIdOf = (i: Pick<StockItem, "spec"> | undefined | null): string | null => (isBase(i) ? null : (specOf(i)?.baseId ?? null));
export const membersOf = (baseId: string, items: Iterable<StockItem>) => [...items].filter((i) => baseIdOf(i) === baseId);

/** moves that bring stock in: their latest date says how old the stock of a raw material is */
const INBOUND = ["opening", "receive", "transfer_in", "production_in"] as const;

/**
 * The raw materials of a base, oldest stock first: the one whose latest delivery is the oldest is used up first
 * (a raw material that never had a delivery counts as the oldest).
 */
export async function fifoOrder(db: Db, memberIds: string[]): Promise<string[]> {
  if (memberIds.length < 2) return memberIds;
  const moves = await db.list("stockMoves", { where: { itemId: memberIds, kind: [...INBOUND] as StockMove["kind"][] }, orderBy: [{ field: "at", dir: "desc" }], limit: 400 }).catch(() => [] as StockMove[]);
  const last = new Map<string, string>();
  for (const m of moves) if (m.qty > 0 && !last.has(m.itemId)) last.set(m.itemId, m.at);
  // a raw material with stock comes before an empty one (Saqr 2027-01-02): what nobody holds then lands on one that has stock
  const levels = await db.list("stockLevels", { where: { itemId: memberIds } }).catch(() => [] as StockLevel[]);
  const held = new Map<string, number>();
  for (const l of levels) held.set(l.itemId, (held.get(l.itemId) ?? 0) + l.qty);
  const has = (id: string) => ((held.get(id) ?? 0) > 0.0005 ? 0 : 1);
  return [...memberIds].sort((a, b) => has(a) - has(b) || (last.get(a) ?? "").localeCompare(last.get(b) ?? ""));
}

/**
 * Splits `qty` (base units) of a base over its raw materials: each takes what it holds (`have`), oldest first; what no
 * one holds stays on the first raw material in line (so a shortage names a real item, and a sale still goes through).
 */
export function splitOverMembers(qty: number, order: string[], have: (id: string) => number): { itemId: string; qty: number }[] {
  if (!order.length) return [];
  const out: { itemId: string; qty: number }[] = [];
  let left = qty;
  for (const id of order) {
    if (left <= 0.0005) break;
    const can = Math.min(left, Math.max(0, have(id)));
    if (can > 0.0005) { out.push({ itemId: id, qty: Math.round(can * 1000) / 1000 }); left -= can; }
  }
  if (left > 0.0005) {
    const first = out.find((o) => o.itemId === order[0]);
    if (first) first.qty = Math.round((first.qty + left) * 1000) / 1000;
    else out.unshift({ itemId: order[0], qty: Math.round(left * 1000) / 1000 });
  }
  return out;
}

/**
 * Turns every move on a base into moves on its raw materials, in the same warehouse: stock out takes the old stock
 * first; stock back in (a cancelled sale or batch) goes to the raw material in line now.
 */
export async function expandBaseMoves<M extends { itemId: string; locationId: string; qty: number; value?: number | null; kind: string }>(db: Db, moves: M[], items: Map<string, StockItem>): Promise<M[]> {
  if (!moves.some((m) => isBase(items.get(m.itemId)))) return moves;
  const all = [...items.values()];
  const orders = new Map<string, string[]>();
  const orderOf = async (baseId: string) => {
    if (!orders.has(baseId)) orders.set(baseId, await fifoOrder(db, membersOf(baseId, all).filter((i) => i.active).map((i) => i.id)));
    return orders.get(baseId)!;
  };
  const levels = new Map<string, number>();
  const haveAt = async (itemId: string, locationId: string) => {
    const k = `${locationId}:${itemId}`;
    if (!levels.has(k)) {
      const rows = await db.list("stockLevels", { where: { itemId, locationId } }).catch(() => [] as StockLevel[]);
      levels.set(k, rows.reduce((a, r) => a + r.qty, 0));
    }
    return levels.get(k)!;
  };
  const out: M[] = [];
  for (const m of moves) {
    if (!isBase(items.get(m.itemId))) { out.push(m); continue; }
    const order = await orderOf(m.itemId);
    if (!order.length) throw new Error(`الخامة الأساسية «${items.get(m.itemId)?.name.ar ?? ""}» ما تحتها ولا مادة خام`);
    if (m.qty >= 0) { out.push({ ...m, itemId: order[0] }); continue; }
    for (const id of order) await haveAt(id, m.locationId);
    const parts = splitOverMembers(-m.qty, order, (id) => levels.get(`${m.locationId}:${id}`) ?? 0);
    for (const p of parts) {
      levels.set(`${m.locationId}:${p.itemId}`, (levels.get(`${m.locationId}:${p.itemId}`) ?? 0) - p.qty);
      out.push({ ...m, itemId: p.itemId, qty: -p.qty, value: m.value == null ? m.value : Math.round((m.value * p.qty) / -m.qty) });
    }
  }
  return out;
}

/**
 * The price of a base = the price of the stock that is used next: the raw material first in line that holds stock
 * (its average cost), else the one bought last (its last price).
 */
export function baseCost(members: StockItem[], order: string[], levels: Pick<StockLevel, "itemId" | "qty" | "value">[]): number {
  for (const id of order) {
    const rows = levels.filter((l) => l.itemId === id && l.qty > 0);
    const qty = rows.reduce((a, l) => a + l.qty, 0);
    if (qty > 0.0005) return Math.round(rows.reduce((a, l) => a + l.value, 0) / qty);
  }
  const last = [...members].sort((a, b) => String((b.spec as Spec | null)?.lastPurchaseDate ?? b.updatedAt ?? "").localeCompare(String((a.spec as Spec | null)?.lastPurchaseDate ?? a.updatedAt ?? "")))[0];
  return last?.lastCost ?? 0;
}

/** Writes the current price on each base (one base unit, and its storage unit on the card) so every cost screen reads it. */
export async function syncBaseCosts(db: Db, baseIds: Iterable<string>): Promise<void> {
  const ids = [...new Set(baseIds)];
  if (!ids.length) return;
  const items = await db.list("stockItems");
  for (const baseId of ids) {
    const base = items.find((i) => i.id === baseId);
    if (!base || !isBase(base)) continue;
    const members = membersOf(baseId, items).filter((i) => i.active);
    if (!members.length) continue;
    const order = await fifoOrder(db, members.map((i) => i.id));
    const levels = await db.list("stockLevels", { where: { itemId: order } });
    const cost = baseCost(members, order, levels);
    if (cost === base.lastCost) continue;
    const factor = base.packs.find((p) => p.id === "buy")?.factor ?? 1;
    const spec = base.spec ? { ...base.spec, lastPrice: Math.round(cost * factor) } : base.spec;
    await db.update("stockItems", baseId, { lastCost: cost, spec });
  }
}

/** the bases whose raw materials are among these items */
export const basesTouched = (itemIds: Iterable<string>, items: Map<string, StockItem>) => {
  const out = new Set<string>();
  for (const id of itemIds) { const b = baseIdOf(items.get(id)); if (b) out.add(b); }
  return out;
};

/** آخر نوع انشرى من كل خامة أساسية (Saqr 2026-12-29): من آخر استلام شراء، وإلا آخر حركة دخول */
export async function lastBoughtTypes(db: Db, items: StockItem[]): Promise<Map<string, string>> {
  const members = items.filter((i) => i.active && baseIdOf(i));
  const out = new Map<string, string>();
  if (!members.length) return out;
  const moves = await db.list("stockMoves", { where: { itemId: members.map((i) => i.id), kind: [...INBOUND] as StockMove["kind"][] }, orderBy: [{ field: "at", dir: "desc" }], limit: 500 }).catch(() => [] as StockMove[]);
  const baseOf = new Map(members.map((i) => [i.id, baseIdOf(i)!]));
  for (const kind of ["receive", null] as const)
    for (const m of moves) {
      const b = baseOf.get(m.itemId);
      if (b && !out.has(b) && m.qty > 0 && (!kind || m.kind === kind)) out.set(b, m.itemId);
    }
  return out;
}
