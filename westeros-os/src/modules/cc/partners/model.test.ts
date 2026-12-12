import { describe, expect, it } from "vitest";
import type { Units } from "@/lib/money";
import { aging, commissionOf, debtLevel, fleetFee, matchStatement, newPartner, partnerProblem, settlesLater, termsAt } from "./model";

const U = (n: number) => (n * 100_000) as Units;

describe("partners model", () => {
  it("debt level: yellow at the alert %, red over the max", () => {
    const p = { maxDebt: U(1000), alertPct: 80 };
    expect(debtLevel(p, U(500))).toBe("ok");
    expect(debtLevel(p, U(800))).toBe("near");
    expect(debtLevel(p, U(1001))).toBe("over");
    expect(debtLevel({ maxDebt: 0 as Units }, U(99999))).toBe("ok");
  });

  it("commission changes apply from their date", () => {
    const p = { ...newPartner("a", "app", "طلبات"), commissionPct: 20, fixedFee: 0 as Units, commissionVatPct: 14, history: [{ from: "2026-12-10", commissionPct: 15, fixedFee: 0 as Units, commissionVatPct: 14 }] };
    expect(termsAt(p, "2026-12-09").commissionPct).toBe(15);
    expect(termsAt(p, "2026-12-10").commissionPct).toBe(20);
    const c = commissionOf(p, [{ total: U(100), day: "2026-12-09" }, { total: U(100), day: "2026-12-11" }]);
    expect(c.commission).toBe(U(35));
    expect(c.vat).toBe(Math.round(U(15) * 0.14) + Math.round(U(20) * 0.14));
  });

  it("fleet fee by model", () => {
    const p = { ...newPartner("f", "fleet", "سبيد"), feeModel: "order" as const, feeValue: U(25) };
    expect(fleetFee(p, { total: U(300), deliveryFee: U(30) })).toBe(U(25));
    expect(fleetFee({ ...p, feeModel: "pct", feePct: 10 }, { total: U(300), deliveryFee: U(30) })).toBe(U(27)); // ٪ من قيمة الطلب من غير رسوم التوصيل (Saqr 2026-12-12)
    expect(fleetFee({ ...p, feeModel: "area", feeTo: "company" }, { total: U(300), deliveryFee: U(30) })).toBe(U(30));
  });

  it("cash with a fleet settles later only on a weekly+ cycle", () => {
    const f = newPartner("f", "fleet", "سبيد");
    expect(settlesLater({ ...f, cycle: "weekly", cashBy: "company" })).toBe(true);
    expect(settlesLater({ ...f, cycle: "daily", cashBy: "company" })).toBe(false);
    expect(settlesLater({ ...f, cycle: "weekly", cashBy: "restaurant" })).toBe(false);
  });

  it("aging buckets", () => {
    const a = aging([{ day: "2026-12-10", amount: 1 }, { day: "2026-12-01", amount: 2 }, { day: "2026-11-20", amount: 4 }, { day: "2026-10-01", amount: 8 }], "2026-12-11");
    expect(a).toEqual({ d0: 1, d8: 2, d15: 4, d30: 8 });
  });

  it("statement matching by order code", () => {
    const r = matchStatement([{ code: "#A1", total: U(100) }, { code: "B2", total: U(50) }, { code: "C3", total: U(10) }], [{ code: "a1", total: U(100) }, { code: "B2", total: U(55) }, { code: "D4", total: U(7) }]);
    const by = Object.fromEntries(r.map((x) => [x.code, x.status]));
    expect(by).toEqual({ A1: "ok", B2: "diff", C3: "missing_theirs", D4: "missing_ours" });
    expect(r[0].status).toBe("diff");
  });

  it("problems before activating", () => {
    const a = newPartner("a", "app", "");
    expect(partnerProblem(a, [])).toBe("اكتب اسم الشركة");
    expect(partnerProblem({ ...a, name: "x", payOnline: false, payCash: false }, [])).toMatch("طريقة دفع");
    expect(partnerProblem({ ...a, name: "x", pricing: { mode: "markup", pct: 0 } }, [])).toMatch("الزيادة");
    expect(partnerProblem({ ...a, name: "x" }, [])).toBe("");
  });
});

import { costPerOrder, fleetCost, partsOf, partsText } from "./model";
describe("delivery company with several fee parts (Saqr 2026-12-12)", () => {
  const base = newPartner("s", "fleet", "سبيد");
  const M = (n: number) => n * 100_000;
  it("old single-choice companies keep their meaning", () => {
    expect(partsOf({ ...base, feeModel: "monthly", monthlyFee: M(10000) as never, feeTo: "company" })).toEqual({ monthly: M(10000), feeShare: 100 });
    expect(partsOf({ ...base, feeModel: "order", feeValue: M(25) as never })).toEqual({ perOrder: M(25) });
  });
  it("adds every enabled part and splits driver vs account", () => {
    const p = { ...base, parts: { monthly: M(10000) as never, feeShare: 50, orderPct: 5, perOrder: M(3) as never }, collectVia: "driver" as const };
    const c = fleetCost(p, { total: M(340), deliveryFee: M(40) });
    expect(c).toMatchObject({ share: M(20), pct: M(15), fixed: M(3), total: M(38), viaDriver: M(20), onAccount: M(18) });
    expect(fleetCost({ ...p, collectVia: "account" }, { total: M(340), deliveryFee: M(40) }).viaDriver).toBe(0);
    expect(partsText(p, (u) => String(u / 100_000))).toBe("اشتراك 10000 في الشهر + 50٪ من رسوم التوصيل + 5٪ من قيمة الطلب + 3 على كل طلب");
    const r = costPerOrder(p, [{ total: M(340), deliveryFee: M(40) }, { total: M(340), deliveryFee: M(40) }]);
    expect(r.total).toBe(M(10000) + M(76));
    expect(r.each).toBe(Math.round((M(10000) + M(76)) / 2));
  });
});
