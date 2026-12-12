/**
 * المفروض مقابل الفعلي لكل صنف (Saqr 2026-12-12, suggestion 8): for each stock item in a period, what SHOULD have
 * left the warehouses (what was sold × the menu recipes + what the manufacturing batches put in) against what
 * ACTUALLY left them (the same, plus the waste people recorded, plus what the counts found missing).
 * The gap is the loss: recorded waste (explained) + count shortage (unexplained). Ranked by the biggest loss.
 * An item that was not counted in the period has no "actual" from a count: `counted` is false and its shortage is 0.
 * Pure.
 */
import type { StockMove } from "@/data/types";
import type { Units } from "@/lib/money";

export interface UsageLine {
  itemId: string;
  /** base units (g / ml / pc), all positive = quantity that left */
  sold: number;
  made: number;
  should: number;
  waste: number;
  /** count shortage (+) or surplus (−) */
  missing: number;
  actual: number;
  shouldValue: Units;
  wasteValue: Units;
  missingValue: Units;
  /** waste + missing */
  lossValue: Units;
  /** loss as a share of what should have been used, % (null when nothing should have been used) */
  lossPct: number | null;
  counted: boolean;
}

const q3 = (n: number) => Math.round(n * 1000) / 1000;

export function usageLines(moves: Pick<StockMove, "itemId" | "kind" | "qty" | "value">[]): UsageLine[] {
  const m = new Map<string, UsageLine>();
  const row = (id: string) => {
    let r = m.get(id);
    if (!r) m.set(id, (r = { itemId: id, sold: 0, made: 0, should: 0, waste: 0, missing: 0, actual: 0, shouldValue: 0, wasteValue: 0, missingValue: 0, lossValue: 0, lossPct: null, counted: false }));
    return r;
  };
  for (const x of moves) {
    const out = -x.qty;
    const v = -x.value;
    if (x.kind === "sale" || x.kind === "sale_reversal") { const r = row(x.itemId); r.sold += out; r.shouldValue += v; }
    else if (x.kind === "production_out") { const r = row(x.itemId); r.made += out; r.shouldValue += v; }
    else if (x.kind === "waste" || x.kind === "staff_meal") { const r = row(x.itemId); r.waste += out; r.wasteValue += v; }
    else if (x.kind === "count_adjust") { const r = row(x.itemId); r.counted = true; r.missing += out; r.missingValue += v; }
  }
  for (const r of m.values()) {
    r.sold = q3(r.sold); r.made = q3(r.made); r.waste = q3(r.waste); r.missing = q3(r.missing);
    r.should = q3(r.sold + r.made);
    r.actual = q3(r.should + r.waste + r.missing);
    r.lossValue = r.wasteValue + r.missingValue;
    r.lossPct = r.shouldValue > 0 ? Math.round((r.lossValue / r.shouldValue) * 1000) / 10 : null;
  }
  return [...m.values()].filter((r) => r.should || r.waste || r.missing).sort((a, b) => b.lossValue - a.lossValue);
}

export type LossLevel = "ok" | "warn" | "bad" | "gain";
/** up to 2% is normal kitchen loss, up to 5% needs a look, above that is a problem */
export function lossLevel(r: Pick<UsageLine, "lossPct" | "lossValue">): LossLevel {
  if (r.lossValue < 0) return "gain";
  if (r.lossPct == null) return r.lossValue > 0 ? "bad" : "ok";
  return r.lossPct <= 2 ? "ok" : r.lossPct <= 5 ? "warn" : "bad";
}

/** Egypt's work week starts on Saturday: the Saturday on or before `day` (YYYY-MM-DD) */
export function weekStart(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const back = (d.getUTCDay() + 1) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}
export function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
