/**
 * Stock deduction on sale.
 *
 * WHEN: at SEND — the moment a line fires to the kitchen (POS send/fire, waiter app, QR auto-fire or waiter confirm,
 * online-order accept). That is when the food is actually made, so the kitchen's on-hand figure is right during
 * service (a 20:00 count matches the shelf even though the 19:30 tables have not paid yet). Lines that are never
 * sent (a soft drink rung up and paid at the counter) are deducted when the check closes. Both hooks call
 * `deductForItems`, which is idempotent per order line, so a line is never deducted twice whatever the path.
 * `settings.inventory.deductAt = "paid"` switches to paid-only (for venues that don't use the kitchen screens).
 *
 * WHAT: the menu item's recipe × qty (÷ yield), plus each chosen modifier's recipe ("extra cheese" +30 g, "no onion"
 * −20 g), plus — for combos — each component's recipe. Prep items (sauces, doughs) are deducted as their own stock;
 * they were produced earlier with `produce()`. Trim yield and cooking loss are grossed up.
 *
 * WHERE: the stock item's home location in that branch (first of `defaultLocationIds`), else the branch kitchen.
 *
 * VOID after send: the food was made, so the stock stays out — its cost moves from cost of sales to waste
 * (reason "void_after_send"). Before send nothing was deducted, so nothing happens.
 */
import type { Db } from "@/data/hooks";
import type { OrderItem } from "@/data/types";
import type { StockItem, StorageLocation, WasteReason } from "@/data/inventoryTypes";
import { uuid } from "@/lib/id";
import { COST_CONTROL_ONLY } from "@/costControl";
import { ACC, postJournal, signedLines } from "@/modules/accounting/api";
import { explodeContext, explodeLine } from "./explode";
import { addTo, COGS_CODE, postSaleCost, safePost, type ByAccount } from "./posting";
import { inventorySettings } from "./settings";
import { applyMoves, homeLocation, valueByAccount, type MoveInput } from "./stock";

export { homeLocation };

import { modPartsMap } from "@/modules/cc/menu/sideOptions";

export { explodeContext, explodeLine, recipeKey } from "./explode";

export type SaleDeduct = { from?: "home" | "stock"; store?: Record<string, string> };

/** the warehouse a sale takes an item from when it has no stock anywhere: its home in the branch, else the branch's sale
 *  warehouse (اعدادات التشغيل ← المخازن ← خصم البيع), else the kitchen / first warehouse */
export function saleHome(item: Pick<StockItem, "defaultLocationIds"> | undefined, branchId: string, locations: StorageLocation[], rule: SaleDeduct | undefined): StorageLocation | null {
  const inBranch = locations.filter((l) => l.branchId === branchId && l.active);
  const home = item ? inBranch.find((l) => item.defaultLocationIds.includes(l.id)) : undefined;
  const store = rule?.store?.[branchId] ? inBranch.find((l) => l.id === rule.store![branchId]) : undefined;
  return home ?? store ?? homeLocation(undefined, branchId, inBranch.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)));
}

/** where one sold item comes out: one warehouse («home»), or (from "stock") the branch's warehouses that hold it, home and
 *  sale warehouse first, then in the branch's order; whatever is not covered comes out of the home warehouse (goes negative).
 *  `onHand` is updated so the next line of the same sale sees what is left. */
export function saleSources(item: Pick<StockItem, "defaultLocationIds"> | undefined, itemId: string, qty: number, branchId: string, locations: StorageLocation[], rule: SaleDeduct | undefined, onHand: Map<string, number>): [string, number][] {
  const home = saleHome(item, branchId, locations, rule);
  if (!home) return [];
  if (rule?.from !== "stock") return [[home.id, qty]];
  const order = locations.filter((l) => l.branchId === branchId && l.active).sort((a, b) => (a.id === home.id ? -1 : b.id === home.id ? 1 : 0) || (a.sort ?? 0) - (b.sort ?? 0) || (a.code ?? 0) - (b.code ?? 0));
  const out: [string, number][] = [];
  let left = qty;
  for (const l of order) {
    if (left <= 1e-9) break;
    const k = `${l.id}|${itemId}`;
    const have = onHand.get(k) ?? 0;
    if (have <= 0) continue;
    const take = Math.min(have, left);
    out.push([l.id, take]);
    onHand.set(k, have - take);
    left -= take;
  }
  if (left > 1e-9) {
    const i = out.findIndex(([id]) => id === home.id);
    if (i >= 0) out[i] = [home.id, out[i][1] + left]; else out.push([home.id, left]);
    onHand.set(`${home.id}|${itemId}`, (onHand.get(`${home.id}|${itemId}`) ?? 0) - left);
  }
  return out;
}

type Line = Pick<OrderItem, "id" | "orderId" | "itemId" | "qty" | "modifiers" | "status" | "name">;

/**
 * Deducts the given order lines (skips lines already deducted, voided-before-send and unknown items).
 * Never throws — stock bookkeeping must not block service; failures go to the audit log.
 */
export async function deductForItems(db: Db, lines: Line[], opts: { trigger: "send" | "paid"; branchId?: string | null } = { trigger: "send" }): Promise<number> {
  try {
    // callers may pass the rows as they were before the send (status "new") — only voided lines are skipped
    const live = lines.filter((l) => l.status !== "void");
    if (!live.length) return 0;
    const [settings] = await db.list("settings");
    const s = inventorySettings(settings);
    if (s.deductAt === "paid" && opts.trigger === "send") return 0;
    const done = new Set((await db.list("stockMoves", { where: { refType: "order_item", refId: live.map((l) => l.id) } })).map((m) => m.refId));
    const todo = live.filter((l) => !done.has(l.id));
    if (!todo.length) return 0;
    const [menuItems, stockItems, recipes, locations, modifiers, mfg] = await Promise.all([db.list("menuItems"), db.list("stockItems"), db.list("recipes"), db.list("storageLocations"), db.list("modifiers"), db.list("mfgSettings").catch(() => [])]);
    const ctx = explodeContext(menuItems, stockItems, recipes, modifiers, modPartsMap(mfg[0]?.lists, modifiers));
    const orders = new Map((await db.list("orders", { where: { id: [...new Set(todo.map((l) => l.orderId))] } })).map((o) => [o.id, o]));
    const groupId = uuid();
    const inputs: MoveInput[] = [];
    let branchId: string | null = opts.branchId ?? null;
    // خصم البيع (Saqr 2026-12-30): مخزن البيع لكل فرع، و«من أي مخزن فيه رصيد» بدل المخزن التلقائي بس
    const rule = (mfg[0]?.lists as { saleDeduct?: SaleDeduct } | undefined)?.saleDeduct;
    const onHand = new Map<string, number>();
    if (rule?.from === "stock") {
      const items = [...new Set(todo.flatMap((l) => [...explodeLine(l, ctx, orders.get(l.orderId)?.mode).keys()]))];
      if (items.length) for (const x of await db.list("stockLevels", { where: { itemId: items } })) onHand.set(`${x.locationId}|${x.itemId}`, x.qty);
    }
    for (const l of todo) {
      const order = orders.get(l.orderId);
      const b = order?.branchId ?? opts.branchId ?? db.branchId;
      if (!b) continue;
      branchId = branchId ?? b;
      const note = `#${order?.number ?? ""} ${l.name.ar}`.trim();
      for (const [itemId, qty] of explodeLine(l, ctx, order?.mode)) {
        for (const [locationId, q] of saleSources(ctx.stockItems.get(itemId), itemId, qty, b, locations, rule, onHand))
          inputs.push({ itemId, locationId, branchId: b, kind: "sale", qty: -q, refType: "order_item", refId: l.id, groupId, note });
      }
    }
    if (!inputs.length) return 0;
    const moves = await applyMoves(db, inputs, { items: ctx.stockItems });
    // the Cost Control version keeps its books in الحسابات (cc/finance/sync.ts posts these movements); the old ledger is the backup's
    if (!COST_CONTROL_ONLY) await postSaleCost(db, { id: groupId, branchId, cost: valueByAccount(moves, ctx.stockItems), memo: `Cost of sales · ${todo.length} line(s) at ${opts.trigger}` });
    return moves.length;
  } catch (e) {
    await db.audit("stock.deduct.error", "orderItems", lines[0]?.id ?? null, { error: String((e as Error).message ?? e) }).catch(() => undefined);
    return 0;
  }
}

/** A line voided after it was sent: stock stays out (the food was made); its cost is reclassified to waste. */
export async function onLineVoided(db: Db, line: Pick<OrderItem, "id" | "name" | "voidReason">, opts: { waste?: boolean; reason?: WasteReason; frac?: number; refType?: string } = {}): Promise<void> {
  const waste = opts.waste !== false;
  // مرتجع جزء من الصنف (Saqr 2027-01-01): the share of the line's stock that was returned
  const f = Math.max(0, Math.min(1, opts.frac ?? 1));
  const ref = opts.refType ?? "order_item_void";
  try {
    const moves = await db.list("stockMoves", { where: { refType: "order_item", refId: line.id, kind: "sale" } });
    if (!moves.length) return;
    const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
    const groupId = uuid();
    const back: MoveInput[] = [];
    for (const m of moves) {
      back.push({ itemId: m.itemId, locationId: m.locationId, branchId: m.branchId, kind: "sale_reversal", qty: -m.qty * f, value: -m.value * f, refType: ref, refId: line.id, groupId });
      // no waste (Saqr 2026-11-26): the ingredients were not used, so the reversal alone puts them back in stock
      if (waste) back.push({ itemId: m.itemId, locationId: m.locationId, branchId: m.branchId, kind: "waste", qty: m.qty * f, reason: opts.reason ?? "void_after_send", refType: ref, refId: line.id, groupId, note: `${line.name.ar} — ${line.voidReason ?? ""}`.trim() });
    }
    const written = await applyMoves(db, back, { items });
    const wasted: ByAccount = {};
    for (const w of written.filter((x) => x.kind === "waste")) addTo(wasted, items.get(w.itemId)?.account ?? "food", -w.value);
    const rows = Object.entries(wasted).filter(([, v]) => v) as [keyof typeof COGS_CODE, number][];
    if (rows.length && !COST_CONTROL_ONLY)
      await safePost(db, "void-waste", () =>
        postJournal(db, {
          branchId: moves[0].branchId, sourceType: "void-waste", sourceId: groupId, memo: `Void after send · ${line.name.en}`,
          lines: signedLines([[ACC.waste, rows.reduce((a, [, v]) => a + v, 0)], ...rows.map(([a, v]) => [COGS_CODE[a], -v] as [string, number])]),
        }),
      );
  } catch (e) {
    await db.audit("stock.void.error", "orderItems", line.id, { error: String((e as Error).message ?? e) }).catch(() => undefined);
  }
}

/**
 * Catch-up sweep: deducts every sent/served line of the last `hours` that has no stock move yet (lines fired on a
 * device that was offline, or before the recipes existed). Idempotent; run from the inventory screen.
 */
export async function catchUpDeductions(db: Db, hours = 24): Promise<number> {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const lines = (await db.list("orderItems", { gte: { firedAt: since } })).filter((l) => l.status !== "new" && l.status !== "void");
  return deductForItems(db, lines, { trigger: "send" });
}
