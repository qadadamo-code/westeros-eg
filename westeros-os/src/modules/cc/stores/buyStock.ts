/**
 * دخول المشتريات للمخزن (Saqr 2027-01-01، اعدادات التشغيل ← المخازن):
 *   invoice  فاتورة الشراء بتدخّل الأصناف المخزن (زي الأول)، والاستلام للتوثيق بس
 *   receipt  توثيق مسؤول المخازن بيدخّلها بالكمية المستلمة (بسعر الفاتورة لو موجودة، وإلا بآخر سعر شراء)
 *   both     ما بتدخل إلا لما يكون في فاتورة + توثيق استلام: بالكمية المستلمة وسعر الوحدة من الفاتورة
 * في receipt و both الفاتورة بتسجل الحساب بس (حساب «بضاعة مستلمة لم تصل فاتورتها» بيشيل الفرق لحد الاستلام)، والحركة
 * المخزنية بتتسجل على طلب الشراء. فرق السعر بين اللي دخل المخزن والفاتورة بيروح «فروق الأسعار».
 */
import type { Db } from "@/data/hooks";
import type { MfgLists, StockRequest } from "@/data/types";
import { applyMoves } from "@/modules/inventory/stock";
import { toBaseQty } from "../lib";

export type BuyStock = NonNullable<MfgLists["buyStock"]>;

export const BUY_STOCK: { value: BuyStock; label: string; help: string }[] = [
  { value: "invoice", label: "فاتورة الشراء", help: "البضاعة بتدخل المخزن أول ما تتسجل فاتورة الشراء. توثيق أمين المخزن للاستلام للمتابعة بس." },
  { value: "receipt", label: "توثيق مسؤول المخازن", help: "البضاعة بتدخل المخزن لما أمين المخزن يوثق الاستلام، بالكمية اللي وصلت. الفاتورة بتسجل الحساب والسعر." },
  { value: "both", label: "الاثنين مع بعض", help: "البضاعة ما بتدخل المخزن إلا لما يكون في فاتورة شراء وتوثيق استلام: بالكمية اللي وصلت وسعر الفاتورة." },
];
export const buyStockOf = (lists: Pick<MfgLists, "buyStock"> | null | undefined): BuyStock => lists?.buyStock ?? "invoice";
export const buyStockText = (m: BuyStock) => `طريقة دخول المشتريات للمخزن: بعد ${BUY_STOCK.find((x) => x.value === m)!.label}. ${BUY_STOCK.find((x) => x.value === m)!.help}`;

export async function readBuyStock(db: Db): Promise<BuyStock> {
  const s = (await db.list("mfgSettings"))[0];
  return buyStockOf(s?.lists as MfgLists | undefined);
}

type Unit = { unit: number; ok: boolean };
/** the invoice's net price of one request unit of the raw material (after the invoice discount) */
async function invoiceUnit(db: Db, invoiceId: string, itemId: string): Promise<Unit> {
  const { PURCHASE, purchaseOf, purchaseTotals } = await import("../finance/purchases");
  const doc = await db.get("finDocs", invoiceId);
  if (!doc || doc.kind !== PURCHASE || doc.status === "cancelled") return { unit: 0, ok: false };
  const p = purchaseOf(doc);
  const t = purchaseTotals(p.lines, p.discount);
  let q = 0, v = 0;
  p.lines.forEach((l, i) => { if (l.type === "item" && l.itemId === itemId) { q += l.qty; v += t.nets[i]; } });
  return q > 0 ? { unit: v / q, ok: true } : { unit: 0, ok: false };
}

/**
 * Puts the received lines of a purchase request in the warehouse when the mode allows it (receipt: every received
 * line; both: received lines that have an invoice), then settles the price difference of invoiced lines.
 */
export async function stockFromRequest(db: Db, reqId: string, setting: BuyStock): Promise<StockRequest | null> {
  // بالفاتورة: بس الأسطر اللي فاتورتها اتسجلت وهي مستنية الاستلام (قبل ما الإعداد يتغير)
  const mode: BuyStock = setting === "invoice" ? "both" : setting;
  const req = await db.get("stockRequests", reqId);
  if (!req || req.kind !== "purchase") return null;
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const locs = new Map((await db.list("storageLocations")).map((l) => [l.id, l]));
  const units = new Map<string, Unit>();
  const unitOf = async (invoiceId: string, itemId: string) => { const k = `${invoiceId}|${itemId}`; if (!units.has(k)) units.set(k, await invoiceUnit(db, invoiceId, itemId)); return units.get(k)!; };
  const moves: Parameters<typeof applyMoves>[1] = [];
  const lines = [...req.lines];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const qty = l.receivedQty ?? 0;
    if (qty <= 0 || l.stocked) continue;
    // a line from before the setting (its invoice already entered it) stays as it is
    if (l.stocked === undefined && l.invoiceId && !(await isHeld(db, l.invoiceId))) continue;
    if (mode === "both" && !l.invoiceId) { if (setting === "both" && l.stocked === undefined) lines[i] = { ...l, stocked: false }; continue; }
    const item = items.get(l.itemId), loc = locs.get(l.locationId ?? req.toLocationId ?? "");
    if (!item || !loc) continue;
    const u = l.invoiceId ? await unitOf(l.invoiceId, l.itemId) : { unit: 0, ok: false };
    const base = toBaseQty(qty, item);
    const value = Math.round(u.ok ? u.unit * qty : item.lastCost * base);
    moves.push({ itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "receive", qty: base, value, refType: "stock_request", refId: req.id, groupId: req.id, note: `طلب شراء رقم ${req.number}: استلام` });
    lines[i] = { ...l, stocked: true, stockValue: value, varianced: 0 };
  }
  if (moves.length) await applyMoves(db, moves, { items });
  // فرق السعر: اللي دخل المخزن (بآخر سعر، أو بسعر فاتورة اتعدلت) مقابل الفاتورة
  const vLines: { account: string; debit: number; credit: number; branchId: string | null }[] = [];
  let diffSum = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.stocked || !l.invoiceId) continue;
    const u = await unitOf(l.invoiceId, l.itemId);
    if (!u.ok) continue;
    const d = Math.round(u.unit * (l.receivedQty ?? 0)) - (l.stockValue ?? 0) - (l.varianced ?? 0);
    if (!d) continue;
    diffSum += d;
    lines[i] = { ...l, varianced: (l.varianced ?? 0) + d };
  }
  if (diffSum) {
    const { journalContext, postSystem } = await import("../finance/journalOps");
    const j = await journalContext(db);
    const code = (k: string) => j.accounts.find((a) => a.code === j.settings.links[k])?.id;
    const accrued = code("purchases.accrued"), variance = code("price.variance");
    if (accrued && variance) {
      const br = req.branchId ?? null;
      // الفاتورة أكتر من اللي دخل: الباقي على «بضاعة لم تصل فاتورتها» بيتقفل في فروق الأسعار، والعكس
      vLines.push(...(diffSum > 0 ? [{ account: variance, debit: diffSum, credit: 0, branchId: br }, { account: accrued, debit: 0, credit: diffSum, branchId: br }] : [{ account: accrued, debit: -diffSum, credit: 0, branchId: br }, { account: variance, debit: 0, credit: -diffSum, branchId: br }]));
      await postSystem(db, { date: new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }), memo: `فرق سعر استلام طلب الشراء رقم ${req.number} مع الفاتورة`, branchId: br, kind: "auto", sourceType: "purchase-receipt-variance", sourceId: `${req.id}:${Date.now()}`, meta: {}, lines: vLines }, j);
    }
  }
  const changed = lines.some((l, i) => l !== req.lines[i]);
  const saved = changed ? await db.update("stockRequests", req.id, { lines }) : req;
  if (moves.length) void import("../finance/sync").then(({ syncStock }) => syncStock(db)).catch(() => undefined);
  return saved;
}

async function isHeld(db: Db, invoiceId: string) {
  const doc = await db.get("finDocs", invoiceId);
  return (doc?.data as { stockBy?: string } | undefined)?.stockBy === "receipt";
}
