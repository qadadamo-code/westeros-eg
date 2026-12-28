/**
 * Saving and voiding a manufacturing batch. A saved batch:
 *   - is numbered `<category>-<DDMMYYYY>#<run>(<chef code>)` and signed with the chef's membership (who made it),
 *   - takes its ingredients out of stock and puts the products in at the batch cost (./build.ts),
 *   - leaves a lot per product with its expiry date, so the stock alerts warn before it expires,
 *   - sets the product's last cost — the "last production price" the next recipes are costed with.
 */
import type { Db } from "@/data/hooks";
import type { Membership, MfgBatch, MfgSettings, StockItem } from "@/data/types";
import { uuid } from "@/lib/id";
import { nowIso } from "@/lib/time";
import { fifoOrder, isBase, membersOf, splitOverMembers } from "@/modules/inventory/bases";
import { applyMoves, homeLocation, StockShortError, UNIT_AR, type MoveInput } from "@/modules/inventory/stock";
import { buildBatch, type BatchDraft, type BuildError } from "./build";
import { batchNumber, cairoDay } from "./calc";

export class BatchError extends Error {
  constructor(public errors: BuildError[]) {
    super(`batch is not complete: ${errors.join(", ")}`);
  }
}

export async function mfgSettings(db: Db): Promise<MfgSettings | null> {
  return (await db.list("mfgSettings"))[0] ?? null;
}

/** The chef's code in batch numbers; a chef without one gets the next free number the first time they make a batch. */
export async function chefCodeFor(db: Db, chefId: string): Promise<number> {
  const s = await mfgSettings(db);
  const have = s?.chefCodes[chefId];
  if (have) return have;
  const next = Math.max(0, ...Object.values(s?.chefCodes ?? {})) + 1;
  if (s) await db.update("mfgSettings", s.id, { chefCodes: { ...s.chefCodes, [chefId]: next } });
  return next;
}

/** a raw material the batch needs more of than all the warehouses hold, in its base unit */
export interface Shortage { itemId: string; name: string; unit: string; have: number; need: number }
export class ShortageError extends StockShortError {
  constructor(readonly items: Shortage[]) {
    super(`الكمية مش موجودة في المخازن: ${items.map((x) => `«${x.name}» المتاح ${x.have} ${x.unit} والمطلوب ${x.need}`).join("، ")}.`);
  }
}

export async function saveBatch(db: Db, draft: BatchDraft, p: { chef: Pick<Membership, "id" | "name">; branchId: string; note?: string; madeAt?: string; /** the warehouse chosen for each output, by its stock item */ outputLocations?: Record<string, string>; /** صلاحية mfg.makeShort (Saqr 2026-12-22): save even when the raw materials are short */ allowShort?: boolean }): Promise<MfgBatch> {
  const madeAt = p.madeAt ?? nowIso();
  const [products, stockItems, settings, everyLocation] = await Promise.all([db.list("mfgProducts"), db.list("stockItems"), mfgSettings(db), db.list("storageLocations")]);
  const locations = everyLocation.filter((l) => l.branchId === p.branchId);
  const items = new Map(stockItems.map((i) => [i.id, i]));
  const built0 = buildBatch(draft, { products: new Map(products.map((x) => [x.id, x])), items, settings, unitCost: (id) => items.get(id)?.lastCost ?? 0, madeAt });
  // كميات الوصفة أرقام صحيحة (Saqr 2026-12-21): what leaves the store is the whole number the chef sees
  const built = { ...built0, inputs: built0.inputs.map((l) => (l.qty >= 1 ? { ...l, qty: Math.round(l.qty) } : l)) };
  if (built.errors.length || !built.outputs.length) throw new BatchError(built.errors.length ? built.errors : ["outputs"]);

  const day = cairoDay(madeAt);
  const lead = built.outputs[0];
  const sameDay = (await db.list("mfgBatches", { where: { day } })).filter((b) => b.outputs[0]?.productId === lead.productId);
  const seq = Math.max(0, ...sameDay.map((b) => b.seq)) + 1;
  const chefCode = await chefCodeFor(db, p.chef.id);
  const id = uuid();
  const { errors: _e, unpriced: _u, ...fields } = built;
  const locationOf = (it: StockItem | undefined) => homeLocation(it, p.branchId, locations)?.id ?? settings?.productLocationId ?? locations[0]?.id ?? "";
  // an output goes to the warehouse chosen for it (it may belong to another branch: the central kitchen)
  const outLoc = (stockItemId: string) => { const chosen = everyLocation.find((l) => l.id === p.outputLocations?.[stockItemId] && l.active); return chosen ? { id: chosen.id, branchId: chosen.branchId } : { id: locationOf(items.get(stockItemId)), branchId: p.branchId }; };
  const locationId = outLoc(lead.stockItemId).id;

  const number = batchNumber({ categoryCode: built.categoryCode, day, seq, chefCode });

  const ref = { refType: "mfg_batch", refId: id, groupId: id, at: madeAt, branchId: p.branchId };
  // المكونات بتتسحب من المخزن اللي فيه الرصيد (Saqr 2026-12-21: «التصنيع مش شايف المخازن»، «ملفوف أبيض» موجود في المخازن
  // والتشغيلة رفضت): the item's home warehouse first, then the branch's other warehouses that hold it, then any other
  // branch's warehouse (the central kitchen's stores), each move on the branch of its warehouse
  // الخامات الأساسية (Saqr 2026-12-28): a base in the recipe is taken from its raw materials, the old stock first
  const memberIdsOf = (id: string) => membersOf(id, items.values()).filter((i) => i.active).map((i) => i.id);
  const baseIds = [...new Set(built.inputs.filter((l) => isBase(items.get(l.itemId))).map((l) => l.itemId))];
  const inIds = [...new Set([...built.inputs.map((l) => l.itemId), ...baseIds.flatMap(memberIdsOf)])];
  const branchLocs = new Set(locations.filter((l) => l.active).map((l) => l.id));
  const liveLocs = new Map(everyLocation.filter((l) => l.active).map((l) => [l.id, l]));
  const levels = inIds.length ? (await db.list("stockLevels", { where: { itemId: inIds } })).filter((lv) => liveLocs.has(lv.locationId) && lv.qty > 0) : [];
  const taken = new Map<string, number>();
  const outsOf = (itemId: string, need: number): { locationId: string; branchId: string; qty: number }[] => {
    const home = locationOf(items.get(itemId));
    const avail = (loc: string) => (levels.find((lv) => lv.itemId === itemId && lv.locationId === loc)?.qty ?? 0) - (taken.get(`${loc}:${itemId}`) ?? 0);
    const mine = levels.filter((lv) => lv.itemId === itemId && lv.locationId !== home);
    const order = [home, ...mine.filter((lv) => branchLocs.has(lv.locationId)).sort((a, b) => b.qty - a.qty).map((lv) => lv.locationId), ...mine.filter((lv) => !branchLocs.has(lv.locationId)).sort((a, b) => b.qty - a.qty).map((lv) => lv.locationId)];
    const bOf = (loc: string) => liveLocs.get(loc)?.branchId ?? p.branchId;
    const res: { locationId: string; branchId: string; qty: number }[] = [];
    let left = need;
    for (const loc of order) {
      if (left <= 0.0005) break;
      const can = Math.min(left, Math.max(0, avail(loc)));
      if (can > 0.0005) { res.push({ locationId: loc, branchId: bOf(loc), qty: can }); left -= can; }
    }
    // not enough anywhere: the rest stays on the home warehouse (the shortage message names the item)
    if (left > 0.0005) { const h = res.find((r) => r.locationId === home); if (h) h.qty += left; else res.push({ locationId: home, branchId: p.branchId, qty: left }); }
    for (const r of res) taken.set(`${r.locationId}:${itemId}`, (taken.get(`${r.locationId}:${itemId}`) ?? 0) + r.qty);
    return res;
  };
  const totalOf = (id: string) => levels.filter((lv) => lv.itemId === id).reduce((a, lv) => a + lv.qty, 0);
  const fifo = new Map<string, string[]>();
  for (const b of baseIds) fifo.set(b, await fifoOrder(db, memberIdsOf(b)));
  const usedOf = new Map<string, number>();
  const useLines = built.inputs.flatMap((l) => {
    const order = fifo.get(l.itemId);
    if (!order) return [l];
    if (!order.length) throw new Error(`الخامة الأساسية «${items.get(l.itemId)?.name.ar ?? ""}» ما تحتها ولا مادة خام`);
    return splitOverMembers(l.qty, order, (id) => totalOf(id) - (usedOf.get(id) ?? 0)).map((p) => (usedOf.set(p.itemId, (usedOf.get(p.itemId) ?? 0) + p.qty), { ...l, itemId: p.itemId, qty: p.qty }));
  });
  const moves: MoveInput[] = [
    ...useLines.flatMap((l): MoveInput[] => outsOf(l.itemId, l.qty).map((o) => ({ ...ref, itemId: l.itemId, locationId: o.locationId, branchId: o.branchId, kind: "production_out", qty: -o.qty, note: number }))),
    ...built.outputs.map((o): MoveInput => ({ ...ref, itemId: o.stockItemId, locationId: outLoc(o.stockItemId).id, branchId: outLoc(o.stockItemId).branchId, kind: "production_in", qty: outQty(o), value: o.totalCost, note: number })),
  ];
  // نقص الخامات (Saqr 2026-12-21 «التشغيلات بتنحفظ في السجل وهي مرفوضة»): checked BEFORE the batch is saved, so a refused
  // batch never reaches the runs log
  // كل النواقص مرة واحدة (Saqr 2026-12-21): the chef sees the whole list and can ask for a supply request with it
  const need = new Map<string, number>();
  for (const l of built.inputs) need.set(l.itemId, (need.get(l.itemId) ?? 0) + l.qty);
  const short: Shortage[] = [];
  for (const [itemId, qty] of need) {
    const have = Math.max(0, fifo.has(itemId) ? memberIdsOf(itemId).reduce((a, id) => a + totalOf(id), 0) : totalOf(itemId));
    if (have + 0.0005 < qty) { const it = items.get(itemId); short.push({ itemId, name: it?.name.ar ?? "صنف", unit: UNIT_AR[it?.baseUnit ?? ""] ?? it?.baseUnit ?? "", have: Math.round(have * 1000) / 1000, need: Math.round(qty * 1000) / 1000 }); }
  }
  if (short.length && !p.allowShort) throw new ShortageError(short);
  const batch = await db.insert("mfgBatches", {
    ...fields, outputs: built.outputs.map((o) => ({ ...o, locationId: outLoc(o.stockItemId).id })), id, branchId: p.branchId, locationId, number, seq, madeAt, day,
    chefId: p.chef.id, chefName: p.chef.name, chefCode, status: "done", voidedBy: null, voidedAt: null, voidReason: "", note: p.note ?? "", labelsPrinted: 0, moveGroupId: id,
  });
  try {
    await applyMoves(db, moves, { items, allowShort: p.allowShort });
  } catch (e) {
    // nothing was moved (the shortage check runs before any write): the batch row goes too, so no empty batch is left behind
    await db.remove("mfgBatches", id).catch(() => undefined);
    throw e;
  }
  for (const o of built.outputs) {
    const qty = outQty(o);
    await db.insert("stockBatches", { branchId: outLoc(o.stockItemId).branchId, locationId: outLoc(o.stockItemId).id, itemId: o.stockItemId, lot: batch.number, receivedAt: madeAt, expiresOn: cairoDay(o.expiresAt), qty, remaining: qty, poId: null });
    // price of one base unit (gram or piece) from this batch
    if (items.has(o.stockItemId)) await db.update("stockItems", o.stockItemId, { lastCost: o.unit === "kg" ? Math.round(o.unitCost / 1000) : o.unitCost });
  }
  await db.audit("mfg.batch", "mfgBatches", id, { number: batch.number, chef: p.chef.name, total: built.totalCost });
  return batch;
}

/** stock quantity of an output in its base unit: grams when stored by the kilo, pieces otherwise */
export const outQty = (o: { unit: "kg" | "pc"; weightKg: number | null; count: number | null }) => (o.unit === "kg" ? Math.round((o.weightKg ?? 0) * 1_000_000) / 1000 : (o.count ?? 0));

/** Cancels a batch: the products leave stock and the ingredients come back at what they cost. The number is never reused. */
export async function voidBatch(db: Db, batchId: string, p: { reason: string; by: string | null }): Promise<MfgBatch> {
  const b = await db.get("mfgBatches", batchId);
  if (!b || b.status !== "done") throw new Error("batch is not active");
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const everyLocation = await db.list("storageLocations");
  const locations = everyLocation.filter((l) => l.branchId === b.branchId);
  const locationOf = (it: StockItem | undefined) => homeLocation(it, b.branchId, locations)?.id ?? b.locationId;
  // the product leaves the warehouse it was stored in
  const outLoc = (o: MfgBatch["outputs"][number]) => { const l = everyLocation.find((x) => x.id === o.locationId); return l ? { locationId: l.id, branchId: l.branchId } : { locationId: locationOf(items.get(o.stockItemId)) }; };
  const ref = { refType: "mfg_batch_void", refId: b.id, groupId: b.id, branchId: b.branchId, note: `إلغاء ${b.number}` };
  await applyMoves(
    db,
    [
      ...b.outputs.map((o): MoveInput => ({ ...ref, itemId: o.stockItemId, ...outLoc(o), kind: "production_in", qty: -outQty(o) })),
      ...b.inputs.map((l): MoveInput => ({ ...ref, itemId: l.itemId, locationId: locationOf(items.get(l.itemId)), kind: "production_out", qty: l.qty, value: l.cost })),
    ],
    { items },
  );
  for (const lot of await db.list("stockBatches", { where: { lot: b.number } })) await db.update("stockBatches", lot.id, { remaining: 0 });
  const row = await db.update("mfgBatches", b.id, { status: "void", voidedBy: p.by, voidedAt: nowIso(), voidReason: p.reason });
  await db.audit("mfg.batch.void", "mfgBatches", b.id, { number: b.number, reason: p.reason }, p.by);
  return row;
}

/** Deletes a cancelled batch for good (its stock moves already cancel out). Only a void batch can be deleted. */
export async function deleteVoidBatch(db: Db, batchId: string, by: string | null) {
  const b = await db.get("mfgBatches", batchId);
  if (!b || b.status !== "void") throw new Error("ألغِ التشغيلة الأول");
  await db.remove("mfgBatches", b.id);
  await db.audit("mfg.batch.delete", "mfgBatches", b.id, { number: b.number }, by);
}

export async function countLabels(db: Db, batchId: string, copies: number) {
  const b = await db.get("mfgBatches", batchId);
  if (b) await db.update("mfgBatches", b.id, { labelsPrinted: b.labelsPrinted + copies });
}
