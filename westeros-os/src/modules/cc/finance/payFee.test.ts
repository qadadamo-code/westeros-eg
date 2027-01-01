import { describe, expect, it } from "vitest";
import { feeFor } from "./payFee";
import { voucherLines } from "./treasury";
import { payLines } from "./purchases";

const U = 100_000;
describe("عمولة الدفع", () => {
  it("percent with min and max", () => {
    const r = { pct: 0.1, min: 0.5 * U, max: 20 * U, fixed: 0 };
    expect(feeFor(r, 5000 * U)).toBe(5 * U);
    expect(feeFor(r, 100 * U)).toBe(0.5 * U);
    expect(feeFor(r, 100000 * U)).toBe(20 * U);
    expect(feeFor({ pct: 0, min: 0, max: 0, fixed: 1 * U }, 300 * U)).toBe(1 * U);
    expect(feeFor(null, 300 * U)).toBe(0);
  });
  it("payment voucher books the fee on top from the same account", () => {
    const l = voucherLines({ type: "payment", date: "2027-01-01", moneyId: "insta", otherId: "sup", amount: 5000 * U, fee: 5 * U, feeId: "fees", memo: "", party: "", branchId: null } as never);
    expect(l.find((x) => x.account === "fees")?.debit).toBe(5 * U);
    expect(l.find((x) => x.account === "insta")?.credit).toBe(5005 * U);
    expect(l.reduce((a, x) => a + x.debit - x.credit, 0)).toBe(0);
  });
  it("expense voucher", () => {
    const l = voucherLines({ type: "expense", date: "2027-01-01", moneyId: "insta", otherId: "exp", amount: 100 * U, vat: 0, fee: 1 * U, feeId: "fees", memo: "", party: "", branchId: null } as never);
    expect(l.reduce((a, x) => a + x.debit - x.credit, 0)).toBe(0);
    expect(l.filter((x) => x.account === "insta").reduce((a, x) => a + x.credit, 0)).toBe(101 * U);
  });
  it("supplier payment", () => {
    const l = payLines({ supplierId: "s", date: "2027-01-01", moneyId: "insta", amount: 5000 * U, memo: "", branchId: null, fee: 5 * U, feeId: "fees" }, { supplierAccountId: "sup" });
    expect(l.find((x) => x.account === "sup")?.debit).toBe(5000 * U);
    expect(l.find((x) => x.account === "insta")?.credit).toBe(5005 * U);
  });
});
