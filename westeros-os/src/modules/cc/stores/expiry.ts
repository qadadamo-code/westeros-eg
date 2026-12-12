/**
 * هينتهي قريب + اصرف الأقدم أولاً (Saqr 2026-12-12, suggestion 1).
 *
 * Stock is held per item per warehouse without lots, so what is left of each batch is worked out: a warehouse's lots are
 * the batches that entered it (made there, or scanned in on a supply request), stock is assumed to leave oldest first, so
 * the quantity on hand belongs to the newest lots and whatever is left over sits in the older ones. A raw material
 * counts as one lot with the expiry date on its card.
 */
import type { MfgBatch, StockItem, StockLevel, StockRequest } from "@/data/types";
import { toBaseQty } from "../lib";

export interface Lot {
  key: string;
  itemId: string;
  locationId: string;
  /** the batch it came from (absent for a raw material) */
  batchId: string | null;
  number: string;
  /** when it entered: the batch was made, or the raw material's last purchase */
  at: string;
  /** "YYYY-MM-DD", null = no expiry */
  expires: string | null;
  /** base units that entered */
  qty: number;
  /** base units still there (set by lotsLeft) */
  left: number;
}

export type ExpiryState = "expired" | "today" | "tomorrow" | "soon" | "ok";
export const EXPIRY_STATE: Record<ExpiryState, { label: string; tone: "danger" | "warn" | "info" | "ok"; color: string }> = {
  expired: { label: "منتهي", tone: "danger", color: "var(--sf-danger)" },
  today: { label: "ينتهي النهارده", tone: "danger", color: "#e8590c" },
  tomorrow: { label: "ينتهي بكرة", tone: "warn", color: "var(--sf-warn)" },
  soon: { label: "خلال 3 أيام", tone: "info", color: "#d4a72c" },
  ok: { label: "سليم", tone: "ok", color: "var(--sf-ok)" },
};

export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** days from `today` to the expiry (negative = already expired) */
export const daysLeft = (expires: string, today: string) => Math.round((Date.parse(`${expires}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
export function expiryState(expires: string | null, today: string, soonDays = 3): ExpiryState {
  if (!expires) return "ok";
  const d = daysLeft(expires, today);
  if (d < 0) return "expired";
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  return d <= soonDays ? "soon" : "ok";
}

const baseOf = (unit: "kg" | "pc", weightKg: number | null, count: number | null, item: StockItem | undefined) => {
  if (unit === "pc" || item?.baseUnit === "pc") return count ?? 0;
  return Math.round((weightKg ?? 0) * 1000 * 1000) / 1000;
};

/** every lot that entered a warehouse: batch outputs, batches received on supply requests, raw materials with an expiry */
export function lotsOf(batches: MfgBatch[], requests: StockRequest[], items: Map<string, StockItem>, levels: StockLevel[]): Lot[] {
  const lots: Lot[] = [];
  const byNumber = new Map<string, MfgBatch>();
  for (const b of batches) {
    if (b.status === "void") continue;
    byNumber.set(b.number, b);
    b.outputs.forEach((o, i) => {
      const qty = baseOf(o.unit, o.weightKg, o.count, items.get(o.stockItemId));
      if (qty > 0) lots.push({ key: `${b.id}:${i}`, itemId: o.stockItemId, locationId: o.locationId || b.locationId, batchId: b.id, number: b.number, at: b.madeAt, expires: o.expiresAt ? o.expiresAt.slice(0, 10) : null, qty, left: 0 });
    });
  }
  // a supply request carries the batch numbers of the stickers the branch scanned: the received quantity is split over them
  for (const r of requests) {
    if (r.kind !== "supply") continue;
    for (const l of r.lines) {
      if (!l.toLocationId || !l.receivedQty || !l.scans?.length) continue;
      const item = items.get(l.itemId);
      if (!item) continue;
      const nums = l.scans.filter((s) => s.startsWith("b:")).map((s) => s.split(":")[1]);
      if (!nums.length) continue;
      const each = toBaseQty(l.receivedQty, item) / nums.length;
      nums.forEach((n, i) => {
        const b = byNumber.get(n);
        const o = b?.outputs.find((x) => x.stockItemId === l.itemId);
        if (!b || !o) return;
        lots.push({ key: `${r.id}:${l.itemId}:${i}`, itemId: l.itemId, locationId: l.toLocationId!, batchId: b.id, number: b.number, at: r.receivedAt ?? r.sentAt ?? r.at, expires: o.expiresAt ? o.expiresAt.slice(0, 10) : null, qty: each, left: 0 });
      });
    }
  }
  // a raw material: one lot holding what is on hand, with the expiry date on its card
  for (const lv of levels) {
    const item = items.get(lv.itemId);
    if (!item || item.kind !== "raw" || lv.qty <= 0) continue;
    const exp = item.spec?.expiryDate;
    if (!exp) continue;
    lots.push({ key: `raw:${lv.id}`, itemId: item.id, locationId: lv.locationId, batchId: null, number: item.sku, at: item.spec?.lastPurchaseDate ?? lv.updatedAt, expires: exp.slice(0, 10), qty: lv.qty, left: 0 });
  }
  return lots;
}

/** what is left of each lot: the stock on hand belongs to the newest lots (oldest leaves first) */
export function lotsLeft(lots: Lot[], levels: StockLevel[]): Lot[] {
  const onHand = new Map<string, number>();
  for (const l of levels) onHand.set(`${l.locationId}|${l.itemId}`, (onHand.get(`${l.locationId}|${l.itemId}`) ?? 0) + l.qty);
  const groups = new Map<string, Lot[]>();
  for (const l of lots) {
    const k = `${l.locationId}|${l.itemId}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  const out: Lot[] = [];
  for (const [k, g] of groups) {
    let left = Math.max(0, onHand.get(k) ?? 0);
    for (const l of [...g].sort((a, b) => b.at.localeCompare(a.at))) {
      const take = Math.min(l.qty, left);
      left -= take;
      if (take > 1e-6) out.push({ ...l, left: Math.round(take * 1000) / 1000 });
    }
  }
  return out;
}

/** صرف الأقدم أولاً: the lot to take first from a warehouse (the earliest expiry, then the oldest) */
export function firstOut(lots: Lot[], itemId: string, locationId: string): Lot | null {
  const mine = lots.filter((l) => l.itemId === itemId && l.locationId === locationId && l.left > 0);
  mine.sort((a, b) => (a.expires ?? "9999").localeCompare(b.expires ?? "9999") || a.at.localeCompare(b.at));
  return mine[0] ?? null;
}
