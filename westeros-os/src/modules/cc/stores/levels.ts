/**
 * الحد الأدنى والكمية المثالية لكل صنف في كل فرع (Saqr 2026-12-12, suggestion 4). Stored in base units on the stock
 * card: `branchLevels[branchId]`, falling back to `levels` (every branch) when a branch has none of its own.
 */
import type { StockItem, StockLevel, StockLevels, StorageLocation } from "@/data/types";
import { toLine } from "../lib";

export type LevelState = "empty" | "below_min" | "below_par" | "ok" | "unset";

export const levelsFor = (item: Pick<StockItem, "levels" | "branchLevels">, branchId: string): StockLevels =>
  item.branchLevels?.[branchId] ?? item.levels ?? { min: 0, par: 0, max: 0 };

/** what a branch holds of each item, all its warehouses together (base units) */
export function branchQty(levels: StockLevel[], locations: Pick<StorageLocation, "id" | "branchId">[], branchId: string): Map<string, number> {
  const mine = new Set(locations.filter((l) => l.branchId === branchId).map((l) => l.id));
  const out = new Map<string, number>();
  for (const l of levels) if (mine.has(l.locationId)) out.set(l.itemId, (out.get(l.itemId) ?? 0) + l.qty);
  return out;
}

export function levelState(qty: number, lv: StockLevels): LevelState {
  if (!(lv.min > 0) && !(lv.par > 0)) return "unset";
  if (qty <= 0) return "empty";
  if (lv.min > 0 && qty < lv.min) return "below_min";
  if (lv.par > 0 && qty < lv.par) return "below_par";
  return "ok";
}

/** what the branch needs to reach its ideal quantity (base units, 0 when it has enough) */
export const toPar = (qty: number, lv: StockLevels) => Math.max(0, (lv.par > 0 ? lv.par : lv.min) - Math.max(0, qty));

/** the items of a branch under their minimum (or empty with a minimum set) */
export function lowIn(items: StockItem[], levels: StockLevel[], locations: Pick<StorageLocation, "id" | "branchId">[], branchId: string) {
  const q = branchQty(levels, locations, branchId);
  return items.filter((i) => i.active).map((i) => ({ item: i, qty: q.get(i.id) ?? 0, lv: levelsFor(i, branchId) }))
    .filter((r) => { const s = levelState(r.qty, r.lv); return s === "below_min" || (s === "empty" && r.lv.min > 0); });
}

/**
 * طلب التوريد التلقائي: per item of the branch with limits, what brings it back to its ideal quantity, in the unit the
 * request is typed in, rounded up (a whole storage unit of a raw material, half a kilo, a whole piece)
 */
export function suggestSupply(items: StockItem[], levels: StockLevel[], locations: Pick<StorageLocation, "id" | "branchId">[], branchId: string): { itemId: string; qty: number }[] {
  const q = branchQty(levels, locations, branchId);
  const out: { itemId: string; qty: number }[] = [];
  for (const i of items) {
    if (!i.active) continue;
    const lv = levelsFor(i, branchId);
    if (!(lv.min > 0) && !(lv.par > 0)) continue;
    const need = toPar(q.get(i.id) ?? 0, lv);
    if (!(need > 0)) continue;
    const line = toLine(need, i);
    const step = i.kind === "prep" && i.baseUnit !== "pc" ? 0.5 : 1;
    out.push({ itemId: i.id, qty: Math.ceil(line / step - 1e-9) * step });
  }
  return out;
}
