import { describe, expect, it } from "vitest";
import { completeness, expiries } from "./model";

describe("ملف الشركة", () => {
  it("التنبيه قبل الانتهاء بـ 30 يوم", () => {
    const e = expiries({ legal: [{ id: "a", kind: "السجل التجاري", number: "1", expires: "2027-01-10" }, { id: "b", kind: "رخصة المحل", number: "2", expires: "2027-06-01" }], docs: [{ id: "d", name: "عقد الإيجار", category: "عقود", path: "x", mime: "application/pdf", size: 1, expires: "2026-12-01", addedAt: "" }] }, "2026-12-14");
    expect(e.map((x) => [x.what, x.days])).toEqual([["عقد الإيجار", -13], ["السجل التجاري", 27]]);
  });
  it("نسبة الاكتمال", () => {
    expect(completeness({})).toBe(0);
    expect(completeness({ nameAr: "وستروس", nameEn: "Westeros", legalForm: "x" })).toBe(25);
  });
});
