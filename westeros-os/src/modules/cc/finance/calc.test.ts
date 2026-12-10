import { describe, expect, it } from "vitest";
import { calcEval } from "./Calc";
import { voucherLines, voucherProblem } from "./treasury";

describe("حاسبة الحسابات", () => {
  it("evaluates", () => {
    expect(calcEval("25*420-200")).toBe(10300);
    expect(calcEval("(10+5)×2÷3")).toBe(10);
    expect(calcEval("٢٠٠+١٤%")).toBe(200.14);
    expect(calcEval("1,250.5")).toBe(1250.5);
    expect(calcEval("5/0")).toBeNull();
    expect(calcEval("2+")).toBeNull();
  });
});

describe("مصروف بأكتر من بند", () => {
  it("debits each line and pays the total", () => {
    const v = { type: "expense" as const, date: "2026-12-10", moneyId: "cash", otherId: "e1", amount: 300, vat: 14, party: "", memo: "", branchId: null, items: [{ accountId: "e1", amount: 100, vat: 14 }, { accountId: "e2", amount: 200, vat: 0, memo: "x" }] };
    expect(voucherProblem(v)).toBe("");
    const l = voucherLines(v, "vat");
    expect(l.filter((x) => x.debit).map((x) => [x.account, x.debit])).toEqual([["e1", 100], ["e2", 200], ["vat", 14]]);
    expect(l.find((x) => x.credit)).toMatchObject({ account: "cash", credit: 314 });
  });
});

describe("supplier as المستفيد", () => {
  it("a paid expense passes through the supplier account, net zero", async () => {
    const { voucherLines } = await import("./treasury");
    const lines = voucherLines({ type: "expense", date: "2026-12-10", moneyId: "cash", otherId: "exp", amount: 1000, vat: 0, party: "x", memo: "", branchId: null, partyAccountId: "sup" });
    const sup = lines.filter((l) => l.account === "sup");
    expect(sup.reduce((a, l) => a + l.credit, 0)).toBe(1000);
    expect(sup.reduce((a, l) => a + l.debit, 0)).toBe(1000);
    expect(lines.reduce((a, l) => a + l.debit - l.credit, 0)).toBe(0);
  });
  it("open items: an entry paid in itself does not settle older invoices", async () => {
    const { openItems } = await import("./purchases");
    const e = (id: string, date: string, lines: { account: string; debit: number; credit: number }[]) => ({ id, date, year: 2026, no: 1, status: "posted", lines }) as never;
    const r = openItems("sup", [e("a", "2026-12-01", [{ account: "sup", debit: 0, credit: 500 }]), e("b", "2026-12-05", [{ account: "sup", debit: 0, credit: 300 }, { account: "sup", debit: 300, credit: 0 }])], () => null);
    expect(r.items.map((i) => i.entryId)).toEqual(["a"]);
    expect(r.balance).toBe(500);
  });
});

describe("expense with a supplier as المستفيد (db)", async () => {
  const { loadDefaultChart, saveSettings } = await import("./ops");
  const { submitEntry } = await import("./journalOps");
  const { saveSupplier } = await import("./purchaseOps");
  const { saveVoucher } = await import("./treasuryOps");
  const { SUPPLIER_CREDIT } = await import("./treasury");
  const { financeDb } = await import("./testDb");
  const boss = { id: null, name: "م", canApprove: true };
  const db = await financeDb();
  await loadDefaultChart(db);
  await saveSettings(db, { startDate: "2026-11-01" });
  const acc = Object.fromEntries((await db.list("finAccounts")).map((a) => [a.code, a.id]));
  const cash = (await db.list("finAccounts")).find((a) => a.kind === "cash" && a.postable)!;
  await submitEntry(db, null, { date: "2026-11-02", memo: "رأس مال", branchId: null, lines: [{ account: cash.id, debit: 100_000, credit: 0 }, { account: acc["3101"] ?? (await db.list("finAccounts")).find((a) => a.type === "equity" && a.postable)!.id, debit: 0, credit: 100_000 }] }, boss);
  const sup = await saveSupplier(db, null, { name: "مورد غاز", active: true, data: { phone: "", taxId: "", address: "", contact: "", note: "", termsDays: 0, withholdBp: 0 } });
  const exp = (await db.list("finAccounts")).find((a) => a.type === "expense" && a.postable)!;
  it("paid: shows on the supplier account both ways; on credit: owed to the supplier", async () => {
    const e = await saveVoucher(db, { type: "expense", date: "2026-11-05", moneyId: cash.id, otherId: exp.id, amount: 5_000, vat: 0, party: "مورد غاز", supplierId: sup.id, memo: "", branchId: null }, boss);
    const supAcc = (await db.list("finAccounts")).find((a) => a.linkId === sup.id)!;
    const on = e.lines.filter((l) => l.account === supAcc.id);
    expect([on.reduce((a, l) => a + l.credit, 0), on.reduce((a, l) => a + l.debit, 0)]).toEqual([5_000, 5_000]);
    expect(e.meta.supplierId).toBe(sup.id);
    const c = await saveVoucher(db, { type: "expense", date: "2026-11-06", moneyId: "", otherId: exp.id, amount: 2_000, vat: 0, creditId: SUPPLIER_CREDIT, party: "", supplierId: sup.id, memo: "", branchId: null }, boss);
    expect(c.lines.find((l) => l.credit > 0)?.account).toBe(supAcc.id);
    expect(c.meta.party).toBe("مورد غاز");
  });
});
