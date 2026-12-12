import { describe, expect, it } from "vitest";
import { contractText } from "./contractDoc";
import { EMPLOYER_BLANK, RULE_BASE, ruleOf } from "./model";

const base = { date: "2026-12-12", typeName: "دائم", job: "كاشير", branch: "فرع مدينة نصر", start: "2026-12-12", end: null, probationEnd: "2027-03-12", salary: 10000, currency: "ج.م",
  rule: RULE_BASE, employer: { ...EMPLOYER_BLANK, name: "مطعم وستروس" }, employee: { name: "أحمد", nationality: "مصري", idKind: "national" as const, idNo: "29609152401594", birth: "1996-09-15", address: "القاهرة", phone: "010" } };
describe("contractText", () => {
  it("writes both parties, pay, hours and the law", () => {
    const t = contractText(base);
    expect(t).toContain("مطعم وستروس");
    expect(t).toContain("29609152401594");
    expect(t).toContain("أجر شهري شامل قدره 10,000");
    expect(t).toContain("15/09/1996");
    expect(t).toContain("قانون العمل رقم 14 لسنة 2025");
  });
  it("writes a daily wage for the daily contract and adds extra clauses", () => {
    const rule = { ...ruleOf({}, "daily"), clauses: [{ id: "x", title: "السكن", text: "بدون سكن" }] };
    const t = contractText({ ...base, rule, salary: 300 });
    expect(t).toContain("أجر يومي قدره 300");
    expect(t).toContain("السكن\nبدون سكن");
  });
});
