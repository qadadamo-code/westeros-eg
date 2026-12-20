import { describe, expect, it } from "vitest";
import { applyMoves } from "@/modules/inventory/stock";
import { T } from "@/modules/production/testKitchen";
import { WESTEROS_BRANCH_ID as B } from "@/data/westeros/seed";
import { lineUnit } from "../lib";
import { loadDefaultChart, saveSettings } from "./ops";
import { saveEmployee } from "./payroll";
import { postStaffSale, returnable, returnStaffSale, saleReturnOf, staffSaleOf, staffSaleProblem } from "./staffSale";
import { saveSupplier } from "./purchaseOps";
import { financeDb } from "./testDb";
import { movement, rollup } from "./tree";

const boss = { id: null, name: "م", canApprove: true };

describe("فاتورة مبيعات للموظفين", () => {
  it("rules", () => {
    const v = { employeeId: "", date: "2026-11-24", payment: "employee" as const, moneyId: null, revenueId: "r", note: "", lines: [{ itemId: "i", locationId: "l", qty: 1, price: 0 }] };
    expect(staffSaleProblem(v)).toMatch(/الموظف/);
    expect(staffSaleProblem({ ...v, employeeId: "e" })).toMatch(/سعر البيع/);
  });

  it("takes the stock out at cost and puts the price on the employee's account", async () => {
    const db = await financeDb();
    await loadDefaultChart(db);
    await saveSettings(db, { startDate: "2026-11-01" });
    const acc = Object.fromEntries((await db.list("finAccounts")).map((a) => [a.code, a.id]));
    const balance = async (code: string) => { const t = rollup(await db.list("finAccounts"), movement(await db.list("finEntries"))).get(code) ?? { debit: 0, credit: 0 }; return t.debit - t.credit; };
    await applyMoves(db, [{ itemId: T.mayo, locationId: T.fridge, branchId: B, kind: "opening", qty: 10_000, value: 100_000_000, refType: "opening", refId: "o1", groupId: "o1", at: "2026-11-02T08:00:00.000Z" }]);
    const emp = await saveEmployee(db, null, { name: "سيد", branchId: null, active: true, data: { job: "", phone: "", nationalId: "", hired: "2026-01-01", salary: 600_000, allowances: 0, insEmployee: 0, insEmployer: 0, tax: 0, centreId: null, note: "" } });
    const item = await db.get("stockItems", T.mayo);
    const factor = lineUnit(item!).factor;
    const qty = 1000 / factor; // 1000 base units
    await expect(postStaffSale(db, { employeeId: emp.id, date: "2026-11-24", payment: "employee", moneyId: null, revenueId: acc["4201"], note: "", lines: [{ itemId: T.mayo, locationId: T.fridge, qty: 20_000 / factor, price: 100_000 }] }, boss)).rejects.toThrow(/المتوفرة/);
    const doc = await postStaffSale(db, { employeeId: emp.id, date: "2026-11-24", payment: "employee", moneyId: null, revenueId: acc["4201"], note: "", lines: [{ itemId: T.mayo, locationId: T.fridge, qty, price: 5_000_000 / qty }] }, boss);
    const d = staffSaleOf(doc);
    expect(d.total).toBe(5_000_000);
    expect(d.cost).toBe(10_000_000);
    expect(await balance("4201")).toBe(-5_000_000);
    const lv = (await db.list("stockLevels")).find((l) => l.itemId === T.mayo && l.locationId === T.fridge)!;
    expect(lv.qty).toBeCloseTo(9_000, 3);
  });

  it("sells to a supplier (less owed to him) or a customer, with VAT and discount", async () => {
    const db = await financeDb();
    await loadDefaultChart(db);
    await saveSettings(db, { startDate: "2026-11-01" });
    const acc = Object.fromEntries((await db.list("finAccounts")).map((a) => [a.code, a.id]));
    await applyMoves(db, [{ itemId: T.mayo, locationId: T.fridge, branchId: B, kind: "opening", qty: 10_000, value: 100_000_000, refType: "opening", refId: "o1", groupId: "o1", at: "2026-11-02T08:00:00.000Z" }]);
    const item = await db.get("stockItems", T.mayo);
    const qty = 1000 / lineUnit(item!).factor;
    const sup = await saveSupplier(db, null, { name: "مورد", active: true, data: { phone: "", taxId: "", address: "", contact: "", note: "", termsDays: 0, withholdBp: 0, credit: true } as never });
    const v = { party: "supplier" as const, employeeId: sup.id, date: "2026-11-24", payment: "credit" as const, moneyId: null, revenueId: acc["4201"], note: "", discount: 1_000_000, lines: [{ itemId: T.mayo, locationId: T.fridge, qty, price: 11_000_000 / qty, vatBp: 1400 }] };
    expect(staffSaleProblem({ ...v, employeeId: "" })).toMatch(/المورد/);
    const doc = await postStaffSale(db, v, boss);
    const d = staffSaleOf(doc);
    expect(d.net).toBe(10_000_000);
    expect(d.vat).toBe(1_540_000);
    expect(d.total).toBe(11_540_000);
    const all = await db.list("finAccounts");
    const supAcc = all.find((a) => a.linkType === "supplier" && a.linkId === sup.id)!;
    const e = (await db.list("finEntries")).find((x) => x.sourceId === doc.id && x.sourceType === "staff-sale")!;
    expect(e.lines.find((l) => l.account === supAcc.id)!.debit).toBe(11_540_000);
    const cust = await db.insert("customers", { phone: "0100", name: "زبون", email: null, visits: 0, lastVisitAt: null, totalSpent: 0, loyaltyPoints: 0, tags: [], notes: "", birthday: null, addresses: [] } as never);
    const c = await postStaffSale(db, { ...v, party: "customer", employeeId: cust.id, payment: "cash", moneyId: acc["1111"] ?? all.find((a) => a.kind === "cash" && a.postable)!.id, discount: 0, lines: [{ ...v.lines[0], vatBp: 0 }] }, boss);
    expect(c.name).toBe("زبون");
    expect(staffSaleOf(c).total).toBe(11_000_000);
    // مرتجع نص الكمية على حساب المورد، وبعدين إلغاء الباقي
    const lvBefore = (await db.list("stockLevels")).find((l) => l.itemId === T.mayo && l.locationId === T.fridge)!.qty;
    const r = await returnStaffSale(db, { ofId: doc.id, date: "2026-11-25", refund: "credit", moneyId: null, lines: [{ index: 0, qty: qty / 2 }], note: "" }, boss);
    expect(saleReturnOf(r).total).toBe(5_770_000);
    expect(saleReturnOf(r).cost).toBe(5_000_000);
    const lvAfter = (await db.list("stockLevels")).find((l) => l.itemId === T.mayo && l.locationId === T.fridge)!.qty;
    expect(lvAfter - lvBefore).toBeCloseTo(500, 3);
    const docs = await db.list("finDocs");
    expect(returnable((await db.get("finDocs", doc.id))!, docs)[0]).toBeCloseTo(qty / 2, 3);
    await returnStaffSale(db, { ofId: doc.id, date: "2026-11-25", refund: "credit", moneyId: null, lines: [], note: "", cancel: true }, boss);
    expect((await db.get("finDocs", doc.id))!.status).toBe("cancelled");
    let bal = 0;
    for (const e of await db.list("finEntries")) if (e.status === "posted") for (const l of e.lines) if (l.account === supAcc.id) bal += l.debit - l.credit;
    expect(bal).toBe(0);
  });
});
