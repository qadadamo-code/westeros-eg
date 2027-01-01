import { describe, expect, it } from "vitest";
import { T } from "@/modules/production/testKitchen";
import { loadDefaultChart, saveSettings } from "./ops";
import { postPurchase, saveSupplier } from "./purchaseOps";
import { financeDb } from "./testDb";
import { addDeposit, delivered, orderOf, quoteState, remaining, saveOrder, saveQuote } from "./orders";

const boss = { id: null, name: "م", canApprove: true };

describe("عروض الأسعار وأوامر الشراء", () => {
  it("quote → order → deposit → partial then full delivery closes the order", async () => {
    const db = await financeDb();
    await loadDefaultChart(db);
    await saveSettings(db, { startDate: "2026-11-01" });
    const sup = await saveSupplier(db, null, { name: "تاجر", active: true, data: { phone: "", termsDays: 0, note: "" } as never });
    const q = await saveQuote(db, null, { supplierId: sup.id, lines: [{ itemId: T.mayo, price: 1000 }], validUntil: "2026-12-31", note: "", attachments: [], requestId: null }, "م");
    expect(quoteState(q, "2026-12-01")).toBe("open");
    expect(quoteState(q, "2027-01-02")).toBe("expired");
    const o = await saveOrder(db, null, { supplierId: sup.id, quoteId: q.id, requestId: null, note: "", lines: [{ itemId: T.mayo, qty: 10, price: 1000, locationId: T.fridge, due: "2026-12-10" }] }, "م", null);
    expect((await db.get("finDocs", q.id))!.status).toBe("ordered");
    await addDeposit(db, o.id, { entryId: "e1", amount: 3000, date: "2026-12-01" });
    expect(orderOf((await db.get("finDocs", o.id))!).deposits).toHaveLength(1);
    const inv = (qty: number) => ({ supplierId: sup.id, date: "2026-12-05", invoiceNo: "", due: "", payment: "credit" as const, moneyId: null, lines: [{ type: "item" as const, itemId: T.mayo, locationId: T.fridge, qty, price: 1000, vatBp: 0 }], discount: 0, note: "", branchId: null, orderId: o.id });
    await postPurchase(db, inv(4), boss);
    let docs = await db.list("finDocs");
    expect(remaining(orderOf(o), delivered(o.id, docs))[0].left).toBe(6);
    expect((await db.get("finDocs", o.id))!.status).toBe("open");
    await postPurchase(db, inv(6), boss);
    docs = await db.list("finDocs");
    expect(remaining(orderOf(o), delivered(o.id, docs))[0].left).toBe(0);
    expect((await db.get("finDocs", o.id))!.status).toBe("done");
  });
});
