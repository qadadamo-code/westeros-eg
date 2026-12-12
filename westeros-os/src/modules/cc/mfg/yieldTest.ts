/**
 * اختبار العائد لكل مورد (Saqr 2026-12-12, suggestion 9): every chicken / meat batch already weighs the raw material
 * before (mainWeightKg) and the usable meat after (netWeightKg), so each batch is a yield test. The supplier is the one
 * of the last purchase invoice of that raw material on or before the batch day. Per raw material × supplier: average
 * yield, the last batches, and an alert when the recent yield drops; plus a suggestion to update the raw card's yield
 * (StockItem.yieldBp, which grosses up menu recipes that use the raw material directly). Pure.
 */
import type { MfgBatch } from "@/data/types";
import type { FinDoc } from "@/data/financeTypes";

export interface Buy { itemId: string; date: string; supplierId: string }

export function buysOf(docs: Pick<FinDoc, "kind" | "status" | "date" | "data">[]): Buy[] {
  const out: Buy[] = [];
  for (const d of docs) {
    if (d.kind !== "purchase" || d.status === "cancelled" || d.status === "draft") continue;
    const p = d.data as { supplierId?: string; lines?: { type?: string; itemId?: string | null }[] };
    if (!p.supplierId) continue;
    for (const l of p.lines ?? []) if (l.type === "item" && l.itemId) out.push({ itemId: l.itemId, date: (d.date ?? "").slice(0, 10), supplierId: p.supplierId });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface BatchYield { batch: MfgBatch; itemId: string; yieldBp: number; supplierId: string | null }

export function batchYields(batches: MfgBatch[], buys: Buy[]): BatchYield[] {
  const byItem = new Map<string, Buy[]>();
  for (const b of buys) byItem.set(b.itemId, [...(byItem.get(b.itemId) ?? []), b]);
  const out: BatchYield[] = [];
  for (const b of batches) {
    if (b.status !== "done" || !b.mainItemId || !(b.mainWeightKg! > 0) || !(b.netWeightKg! > 0)) continue;
    if (b.method !== "chicken" && b.method !== "burger") continue;
    const list = byItem.get(b.mainItemId) ?? [];
    let sup: string | null = null;
    for (const x of list) if (x.date <= b.day) sup = x.supplierId;
    out.push({ batch: b, itemId: b.mainItemId, yieldBp: Math.round((b.netWeightKg! / b.mainWeightKg!) * 10_000), supplierId: sup });
  }
  return out.sort((a, b) => a.batch.madeAt.localeCompare(b.batch.madeAt));
}

export interface SupplierYield {
  itemId: string;
  supplierId: string | null;
  n: number;
  avgBp: number;
  lastBp: number;
  /** average of the last 3 batches */
  recentBp: number;
  /** last 8 yields, oldest first */
  trend: number[];
  dropping: boolean;
}

/** a recent average 3 points under the supplier's own average is a drop */
export const DROP_BP = 300;

export function supplierYields(rows: BatchYield[]): SupplierYield[] {
  const g = new Map<string, BatchYield[]>();
  for (const r of rows) { const k = `${r.itemId}|${r.supplierId ?? ""}`; g.set(k, [...(g.get(k) ?? []), r]); }
  const avg = (xs: number[]) => Math.round(xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length));
  return [...g.values()].map((list) => {
    const ys = list.map((r) => r.yieldBp);
    const avgBp = avg(ys);
    const recentBp = avg(ys.slice(-3));
    return { itemId: list[0].itemId, supplierId: list[0].supplierId, n: ys.length, avgBp, lastBp: ys[ys.length - 1], recentBp, trend: ys.slice(-8), dropping: ys.length >= 4 && avgBp - recentBp >= DROP_BP };
  }).sort((a, b) => a.itemId.localeCompare(b.itemId) || b.avgBp - a.avgBp);
}

/** the raw card yield worth suggesting: the average of all batches of the item, when it differs by 2 points or more */
export function suggestedCardYield(rows: BatchYield[], itemId: string, cardBp: number): number | null {
  const ys = rows.filter((r) => r.itemId === itemId).map((r) => r.yieldBp);
  if (ys.length < 3) return null;
  const a = Math.round(ys.reduce((s, x) => s + x, 0) / ys.length / 10) * 10;
  const card = cardBp > 0 && cardBp < 10_000 ? cardBp : 10_000;
  return Math.abs(a - card) >= 200 ? a : null;
}
