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
    expect(t).toContain("أجر شهري شامل 10,000 جنيه مصري، فقط عشرة آلاف جنيهاً مصرياً لا غير");
    expect(t).toContain("غير محدد المدة");
    expect(t).toContain("البند الحادي عشر");
    expect(t).toContain("قانون العمل رقم 14 لسنة 2025");
  });
  it("writes a daily wage for the daily contract and adds extra clauses", () => {
    const rule = { ...ruleOf({}, "daily"), clauses: [{ id: "x", title: "السكن", text: "بدون سكن" }] };
    const t = contractText({ ...base, rule, salary: 300 });
    expect(t).toContain("أجر يومي 300 جنيه مصري");
    expect(t).toContain("السكن:\nبدون سكن");
  });
});

describe("numberWords", () => {
  it("writes amounts in Arabic words", async () => {
    const { numberWords } = await import("./contractDoc");
    expect(numberWords(7500)).toBe("سبعة آلاف وخمسمائة");
    expect(numberWords(12350)).toBe("اثنا عشر ألف وثلاثمائة وخمسون");
    expect(numberWords(2000)).toBe("ألفان");
    expect(numberWords(1000000)).toBe("مليون");
  });
  it("follows the 2026 contract for a fixed-term contract with the arbitrator", () => {
    const t = contractText({ ...base, end: "2027-12-11", employer: { ...EMPLOYER_BLANK, name: "مطعم ويستروس", arbitrator: "فلان" } });
    expect(t).toContain("عقد عمل فردي محدد المدة");
    expect(t).toContain("وتنتهي في: 11/12/2027");
    expect(t).toContain("تعتبر الثلاثة أشهر الأولى");
    expect(t).toContain("بالتحكيم عند المحكم فلان");
    expect(t).toContain("لا تقل عن 14 يوماً");
  });
});
