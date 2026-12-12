import { describe, expect, it } from "vitest";
import { expectedFee, machineAlerts, machineDays, machineMonths, matchStatement, newMachine, splitFee } from "./visa";
import { loadDefaultChart, settingsOf } from "./ops";
import { submitEntry } from "./journalOps";
import { financeDb } from "./testDb";
import { postVisaTransfer, saveMachine } from "./visaOps";

const U = 100_000;
const m = { ...newMachine("m"), name: "CIB", accountId: "acc", bankId: "bank", feeBp: 200, fixedFee: 0, vatPct: 14, settleDays: 1 };
const sale = (date: string, egp: number) => ({ date, status: "posted" as const, lines: [{ account: "acc", debit: egp * U, credit: 0 }], sourceType: "possales", reverses: null, reversedBy: null });
const settle = (from: string, to: string, received: number, fee: number) => ({ id: from, kind: "settlement", status: "posted", data: { fromId: "acc", toId: "bank", date: to, received: received * U, commission: fee * U, commissionVat: 0, periodFrom: from, periodTo: to } }) as never;

describe("visa machines", () => {
  it("expected fee: percent, its VAT and the fixed fee once per transfer", () => {
    expect(expectedFee({ feeBp: 200, fixedFee: 5 * U, vatPct: 14 }, 1000 * U)).toEqual({ fee: 25 * U, vat: 3.5 * U, net: 971.5 * U });
    expect(splitFee(22.8 * U, 14)).toEqual({ fee: 20 * U, vat: 2.8 * U });
  });
  it("days: settlements cover the oldest days first, an old open day is late", () => {
    const days = machineDays(m, [sale("2026-12-01", 1000), sale("2026-12-02", 500), sale("2026-12-10", 300)], [settle("2026-12-01", "2026-12-01", 977.2, 22.8)], "2026-12-11");
    expect(days.map((d) => [d.date, d.state])).toEqual([["2026-12-10", "waiting"], ["2026-12-02", "late"], ["2026-12-01", "settled"]]);
    const months = machineMonths("acc", days, [settle("2026-12-01", "2026-12-01", 977.2, 22.8)]);
    expect(months[0]).toMatchObject({ sales: 1800 * U, received: 977.2 * U, rateBp: 228 });
    expect(machineAlerts(m, days, months).map((a) => a.tone)).toEqual(["danger"]);
  });
  it("bank statement: one deposit for one day, one for two days together, a stranger stays unmatched", () => {
    const days = machineDays(m, [sale("2026-12-01", 1000), sale("2026-12-02", 500), sale("2026-12-03", 200)], [], "2026-12-03");
    const r = matchStatement(m, [
      { line: 1, date: "2026-12-02", amount: 977.2 * U, ref: "a" },
      { line: 2, date: "2026-12-04", amount: 683.9 * U, ref: "b" },
      { line: 3, date: "2026-12-04", amount: 50 * U, ref: "c" },
    ], days);
    expect(r.matched.map((x) => x.days)).toEqual([["2026-12-01"], ["2026-12-02", "2026-12-03"]]);
    expect(r.unmatched.map((x) => x.line)).toEqual([3]);
  });
});


describe("visa machines on the books", () => {
  it("a new machine gets its own account and cashier method; a transfer settles it with the fee", async () => {
    const db = await financeDb();
    await loadDefaultChart(db);
    const acc = Object.fromEntries((await db.list("finAccounts")).map((a) => [a.code, a.id]));
    const bank = (await db.list("finAccounts")).find((a) => a.kind === "bank" && a.postable);
    const bankId = bank?.id ?? acc["110101"];
    const saved = await saveMachine(db, { ...newMachine("x"), name: "CIB", bankId, feeBp: 200 }, { makeMethod: true });
    const s = settingsOf((await db.list("finSettings"))[0]);
    expect(s.visaMachines?.[0].accountId).toBe(saved.accountId);
    expect(s.payMethods?.sales?.find((p) => p.id === saved.payMethodId)?.accountId).toBe(saved.accountId);
    const machineAcc = (await db.list("finAccounts")).find((a) => a.id === saved.accountId)!;
    expect(machineAcc.parentCode).toBe("1103");
    await submitEntry(db, null, { date: "2026-11-10", memo: "بيع فيزا", branchId: null, lines: [{ account: saved.accountId, debit: 1000 * U, credit: 0 }, { account: acc["4101"] ?? acc["41"], debit: 0, credit: 1000 * U }] }, { id: null, name: "م", canApprove: true });
    const boss = { id: null, name: "م", canApprove: true };
    const feeId = acc[s.links["exp.bankfees"]];
    await postVisaTransfer(db, saved, { from: "2026-11-10", to: "2026-11-10", sales: 1000 * U, received: 977.2 * U, date: "2026-11-11", ref: "" }, feeId, boss);
    const days = machineDays(saved, await db.list("finEntries"), await db.list("finDocs"), "2026-11-12");
    expect(days.map((d) => d.state)).toEqual(["settled"]);
  });
});
