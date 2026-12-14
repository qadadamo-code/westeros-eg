import { describe, expect, it } from "vitest";
import { nameFits, sheetGroups, sheetPeople, type SysPerson } from "./merge";

const row = (memberId: string, name: string, x: Partial<{ empNo: string; nationalId: string; phone: string; start: string; current: boolean }> = {}) =>
  ({ memberId, data: { name, empNo: "", nationalId: "", phone: "", start: "2026-01-01", current: true, ...x } });
const u = (id: string, name: string, x: Partial<SysPerson> = {}): SysPerson => ({ id, name, phone: null, nationalId: null, role: "kitchen", active: true, ...x });

describe("unify with the sheet", () => {
  it("short names fit the long sheet name", () => {
    expect(nameFits("محمد الحايك", "محمد احمد الحايك")).toBe(true);
    expect(nameFits("أحمد علي", "احمد محمود علي")).toBe(true);
    expect(nameFits("علي", "علي محمد")).toBe(false);
    expect(nameFits("محمود علي", "احمد محمود علي")).toBe(false);
  });
  it("groups the hand-added user with the sheet user; the sheet number is the fingerprint", () => {
    const sheet = sheetPeople([row("s1", "محمد احمد الحايك", { empNo: "17", start: "2025-01-01", current: false }), row("s1", "محمد احمد الحايك", { empNo: "23", start: "2026-02-01" }), row("s2", "سعيد كمال", { phone: "01012345678" })]);
    expect(sheet.find((s) => s.memberId === "s1")!.empNo).toBe("23");
    const g = sheetGroups(sheet, [u("s1", "محمد احمد الحايك"), u("h1", "محمد الحايك"), u("s2", "سعيد كمال"), u("h2", "سعيد ك", { phone: "+201012345678" }), u("o", "محمد الحايك", { role: "owner" }), u("x", "شخص تاني")]);
    expect(g.find((x) => x.sheet.memberId === "s1")!.ids).toEqual(["s1", "h1"]);
    expect(g.find((x) => x.sheet.memberId === "s2")!.ids).toEqual(["s2", "h2"]);
  });
  it("a name that fits two sheet people is left alone; former employees need ID or phone", () => {
    const sheet = sheetPeople([row("s1", "احمد محمد علي"), row("s2", "احمد سعيد علي"), row("s3", "كريم حسن فؤاد", { current: false })]);
    const g = sheetGroups(sheet, [u("h1", "احمد علي"), u("h3", "كريم فؤاد")]);
    expect(g.every((x) => x.ids.length === 1)).toBe(true);
  });
});
