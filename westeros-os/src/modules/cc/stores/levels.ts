/**
 * الحد الأدنى والكمية المثالية لكل صنف في كل فرع (Saqr 2026-12-12, suggestion 4). Stored in base units on the stock
 * card: `branchLevels[branchId]`, falling back to `levels` (every branch) when a branch has none of its own.
 */
import type { StockItem, StockLevel, StockLevels, StorageLocation } from "@/data/types";
import { toLine } from "../lib";
import { useEffect, useState } from "react";
import { useDb } from "@/data/hooks";
import { baseIdOf, isBase, lastBoughtTypes } from "@/modules/inventory/bases";

/**
 * الخامات الأساسية في الحدود (Saqr 2026-12-29 «نفذ»): الحد بيتحدد على الخامة الأساسية، ورصيدها = مجموع الخامات اللي
 * تحتها، والخامات اللي تحت أساسية ما بيتعملهاش حدود ولا تنبيهات لوحدها.
 */
export const underBase = (i: Pick<StockItem, "spec">, ids: Set<string>) => { const b = baseIdOf(i); return !!b && ids.has(b); };
/** the items that carry limits: everything except raw materials grouped under an existing base */
export function tracked<T extends StockItem>(items: T[]): T[] {
  const bases = new Set(items.filter((i) => isBase(i)).map((i) => i.id));
  return items.filter((i) => !underBase(i, bases));
}
/** adds each raw material's quantity to its base (same base unit) */
export function rollUp(q: Map<string, number>, items: StockItem[]): Map<string, number> {
  const out = new Map(q);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const i of items) {
    const b = baseIdOf(i);
    const base = b ? byId.get(b) : undefined;
    if (base && isBase(base) && base.baseUnit === i.baseUnit) out.set(base.id, (out.get(base.id) ?? 0) + (q.get(i.id) ?? 0));
  }
  return out;
}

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
  const q = rollUp(branchQty(levels, locations, branchId), items);
  return tracked(items).filter((i) => i.active).map((i) => ({ item: i, qty: q.get(i.id) ?? 0, lv: levelsFor(i, branchId) }))
    .filter((r) => { const s = levelState(r.qty, r.lv); return s === "below_min" || (s === "empty" && r.lv.min > 0); });
}

/**
 * طلب التوريد التلقائي: per item of the branch with limits, what brings it back to its ideal quantity, in the unit the
 * request is typed in, rounded up (a whole storage unit of a raw material, half a kilo, a whole piece)
 */
export function suggestSupply(items: StockItem[], levels: StockLevel[], locations: Pick<StorageLocation, "id" | "branchId">[], branchId: string, typeOf?: (baseId: string) => string | null | undefined): { itemId: string; qty: number }[] {
  const q = rollUp(branchQty(levels, locations, branchId), items);
  const out: { itemId: string; qty: number }[] = [];
  for (const base of tracked(items)) {
    if (!base.active) continue;
    const lv = levelsFor(base, branchId);
    if (!(lv.min > 0) && !(lv.par > 0)) continue;
    const need = toPar(q.get(base.id) ?? 0, lv);
    if (!(need > 0)) continue;
    // خامة أساسية: الطلب بيتعمل على آخر نوع انشرى منها (Saqr 2026-12-29)، وبيتغيّر من الطلب
    const i = isBase(base) ? items.find((x) => x.id === typeOf?.(base.id)) ?? items.find((x) => x.active && baseIdOf(x) === base.id) : base;
    if (!i) continue;
    const line = toLine(need, i);
    const step = i.kind === "prep" && i.baseUnit !== "pc" ? 0.5 : 1;
    out.push({ itemId: i.id, qty: Math.ceil(line / step - 1e-9) * step });
  }
  return out;
}

/** آخر نوع انشرى لكل خامة أساسية، لطلب التوريد التلقائي */
export function useLastBought(items: StockItem[]): (baseId: string) => string | undefined {
  const db = useDb();
  const [map, setMap] = useState<Map<string, string>>(new Map());
  const key = items.filter((i) => baseIdOf(i)).map((i) => i.id).join();
  useEffect(() => {
    let on = true;
    if (key) void lastBoughtTypes(db, items).then((m) => on && setMap(m));
    return () => { on = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (b) => map.get(b);
}
