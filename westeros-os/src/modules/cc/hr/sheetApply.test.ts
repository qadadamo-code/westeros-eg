import { describe, expect, it } from "vitest";
import type { Membership, MfgUserType } from "@/data/types";
import type { StaffProfile } from "@/data/hrTypes";
import { groupPeople, guessRole, matchPeople } from "./sheetApply";
import type { ArchivePeriod } from "./sheetImport";

const per = (name: string, start: string, end: string, extra: Partial<ArchivePeriod> = {}): ArchivePeriod => ({
  key: `${name}|${start}`, name, empNo: "", nationalId: "", nationality: "مصري", birth: "", phone: "", hours: "9", salary: 7000, daily: false, day: 0, hour: 0, otHour: 0,
  eveningStart: "", advanceLimit: 0, job: "كرو", start, end, note: "", current: !end, advances: [], punches: [], marks: {}, payslips: [], ...extra,
});
const mem = (id: string, name: string, phone = ""): Membership => ({ id, name, phone, role: "kitchen" } as unknown as Membership);

describe("sheet people", () => {
  it("joins a rehired person's periods", () => {
    const g = groupPeople([per("كريم عادل", "2025-11-30", "2026-02-05"), per("كريم  عادل", "2026-11-23", ""), per("سامي", "2026-01-01", "")]);
    expect(g).toHaveLength(2);
    expect(g[0].periods).toHaveLength(2);
    expect(g[0].current).toBe(true);
  });
  it("finds users already in the system by phone, then by a short name that fits one person only", () => {
    const g = groupPeople([per("خالد وليد عبد ربه الخليلي", "2024-08-24", ""), per("محمد محمد حلمي طه", "2025-11-01", "2025-12-31", { phone: "01111949956" }), per("سيف محمد محمد حلمي", "2026-05-21", "2026-08-31")]);
    matchPeople(g, [mem("a", "خالد الخليلي"), mem("b", "محمد حلمي", "01111949956"), mem("c", "محمد صقر")], new Map<string, StaffProfile>());
    expect(g.map((p) => p.memberId)).toEqual(["a", "b", null]);
  });
  it("guesses a role per job", () => {
    const types = [{ id: "chef", name: "مساعد شيف", role: "kitchen" }, { id: "svc", name: "خدمات عامة", role: "kitchen" }, { id: "cash", name: "كاشير فرع", role: "cashier" }] as MfgUserType[];
    expect(guessRole("كاشير", types)).toBe("cash");
    expect(guessRole("نظافة صالة", types)).toBe("svc");
    expect(guessRole("مساعد تحضير", types)).toBe("chef");
  });
});
