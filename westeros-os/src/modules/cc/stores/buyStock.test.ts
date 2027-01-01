import { describe, expect, it } from "vitest";
import { T } from "@/modules/production/testKitchen";
import { loadDefaultChart, saveSettings } from "../finance/ops";
import { postPurchase, saveSupplier, editPurchase } from "../finance/purchaseOps";
import { financeDb } from "../finance/testDb";
import { movement, rollup } from "../finance/tree";
import { documentReceipt } from "./purchase";
import { lineUnit } from "../lib";

const boss = { id: null, name: "م", canApprove: true };

async function setup(mode: "invoice" | "receipt" | "both") {
  const db = await financeDb();
  await loadDefaultChart(db);
  await saveSettings(db, { startDate: "2026-11-01" });
  const s = (await db.list("mfgSettings"))[0];
  if (s) await db.update("mfgSettings", s.id, { lists: { ...(s.lists as object), buyStock: mode } as never });
  else await db.insert("mfgSettings", { lists: { buyStock: mode } } as never);
  const sup = await saveSupplier(db, null, { name: "تاجر", active: true, data: { phone: "", termsDays: 0, note: "" } as never });
  const item = (await db.get("stockItems", T.mayo))!;
  const balance = async (code: string) => { const t = rollup(await db.list("finAccounts"), movement(await db.list("finEntries"))).get(code) ?? { debit: 0, credit: 0 }; return t.debit - t.credit; };
  const level = async () => (await db.list("stockLevels")).find((l) => l.itemId === T.mayo && l.locationId === T.fridge)?.qty ?? 0;
  return { db, sup, item, balance, level, f: lineUnit(item).factor };
}
const inv = (supplierId: string, qty: number, price: number) => ({ supplierId, date: "2026-11-20", invoiceNo: "", due: "", payment: "credit" as const, moneyId: null, lines: [{ type: "item" as const, itemId: T.mayo, locationId: T.fridge, qty, price, vatBp: 0 }], discount: 0, note: "", branchId: null });

describe("دخول المشتريات للمخزن", () => {
  it("both: invoice before receipt waits, the receipt enters what arrived at the invoice price", async () => {
    const { db, sup, balance, level, f } = await setup("both");
    const doc = await postPurchase(db, inv(sup.id, 10, 1000), boss);
    expect((doc.data as { stockBy?: string }).stockBy).toBe("receipt");
    expect(await level()).toBe(0);
    const req = (await db.list("stockRequests")).find((r) => r.lines.some((l) => l.invoiceId === doc.id))!;
    expect(req.status).toBe("sent");
    await documentReceipt(db, req.id, boss, "2026-11-21", { [T.mayo]: { qty: 8, locationId: T.fridge } });
    expect(await level()).toBeCloseTo(8 * f, 3);
    const after = (await db.get("stockRequests", req.id))!;
    expect(after.lines[0].stocked).toBe(true);
    expect(after.lines[0].stockValue).toBe(8000);
    // الفاتورة 10000 والمستلم 8000: الفرق 2000 لسا على بضاعة لم تصل فاتورتها لحد تعديل الفاتورة
    const { syncStock } = await import("../finance/sync");
    await syncStock(db);
    expect(await balance("2108")).toBe(2000);
    await editPurchase(db, doc.id, { ...inv(sup.id, 8, 1000), attachments: [] } as never, boss, "2026-11-22");
    await syncStock(db);
    expect(await balance("2108")).toBe(0);
    expect(await level()).toBeCloseTo(8 * f, 3);
  });

  it("receipt: the keeper's receipt enters at the last price, the invoice settles the price difference", async () => {
    const { db, sup, balance, level, f, item } = await setup("receipt");
    await db.update("stockItems", item.id, { lastCost: Math.round(900 / f) });
    const req = await db.insert("stockRequests", { kind: "purchase", number: 1, at: "2026-11-20T08:00:00Z", dueDate: null, branchLocationId: null, branchId: null, lines: [{ itemId: T.mayo, name: item.name, qty: 5, unit: "x" }], keeperId: null, keeperName: "", status: "sent", note: "", toLocationId: null, receivedAt: null, sentAt: "2026-11-20T08:00:00Z", history: [] } as never);
    await documentReceipt(db, req.id, boss, "2026-11-21", { [T.mayo]: { qty: 5, locationId: T.fridge } });
    expect(await level()).toBeCloseTo(5 * f, 3);
    await postPurchase(db, { ...inv(sup.id, 5, 1000), requestId: req.id }, boss);
    expect(await level()).toBeCloseTo(5 * f, 3);
    const { syncStock } = await import("../finance/sync");
    await syncStock(db);
    expect(await balance("2108")).toBe(0);
  });

  it("invoice (default): unchanged, the invoice enters the stock", async () => {
    const { db, sup, level, f } = await setup("invoice");
    await postPurchase(db, inv(sup.id, 3, 1000), boss);
    expect(await level()).toBeCloseTo(3 * f, 3);
    expect((await db.list("stockRequests")).length).toBe(0);
  });
});
