import { describe, expect, it } from "vitest";
import { branchState, branchTitle } from "./shopKit";

const hours = { open: "16:00", close: "01:00", days: { "5": { open: "16:00", close: "01:00", closed: true } } };
const at = (iso: string) => new Date(iso);

describe("branchState (Saqr 2026-12-25)", () => {
  it("no hours = open, no line", () => expect(branchState({ openingHours: null }, "ar")).toEqual({ open: true, line: "" }));
  it("before opening says when it opens", () => {
    const s = branchState({ openingHours: hours }, "ar", at("2026-12-24T13:00:00"));
    expect(s.open).toBe(false);
    expect(s.line).toContain("بيفتح");
  });
  it("open says until when", () => expect(branchState({ openingHours: hours }, "ar", at("2026-12-24T20:00:00")).line).toContain("لحد"));
  it("a holiday points at the next day", () => expect(branchState({ openingHours: hours }, "ar", at("2026-12-25T20:00:00")).line).toContain("بكرة"));
  it("a pause wins", () => {
    const s = branchState({ openingHours: { ...hours, pause: { reason: "maintenance", from: "2026-12-24T00:00:00Z", until: null } } }, "ar", at("2026-12-24T20:00:00"));
    expect(s).toEqual({ open: false, line: "مقفول مؤقتاً (صيانة) · لحد إشعار آخر" });
  });
  it("an ended pause opens again", () => {
    const s = branchState({ openingHours: { ...hours, pause: { reason: "holiday", from: "2026-12-20T00:00:00Z", until: "2026-12-21T00:00:00Z" } } }, "ar", at("2026-12-24T20:00:00"));
    expect(s.open).toBe(true);
  });
  it("no double فرع", () => { expect(branchTitle("فرع مدينة نصر", "ar")).toBe("فرع مدينة نصر"); expect(branchTitle("مدينة نصر", "ar")).toBe("فرع مدينة نصر"); });
});
