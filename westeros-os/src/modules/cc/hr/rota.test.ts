import { describe, expect, it } from "vitest";
import { canTakeOff, coverOptions, offsUsed, planMonth, stationOf, staffed } from "./rota";

const st = stationOf("j", "s1");
describe("rota", () => {
  it("plans a month on the employee's shift, skipping weekly off days and existing rows", () => {
    const rows = planMonth("2026-12", [{ memberId: "a", jobId: "j", shiftId: "s1", branchId: "b", weeklyOff: [5], offMode: "weekly" }],
      new Map([["j", [{ id: "s1", name: "x", start: "09:00", end: "17:00", need: 1 }]]]), [{ membershipId: "a", date: "2026-12-14", note: "" }], "2026-12-13");
    expect(rows.every((r) => r.date >= "2026-12-13" && r.station === st)).toBe(true);
    expect(rows.some((r) => r.date === "2026-12-14")).toBe(false);
    expect(rows.some((r) => r.date === "2026-12-18")).toBe(false); // Friday
    expect(rows.length).toBe(19 - 1 - 2);
  });
  it("lets a day off go alone only when the shift stays covered, and within the monthly balance", () => {
    const rows = [{ date: "2026-12-20", station: st, membershipId: "a", note: "" }, { date: "2026-12-20", station: st, membershipId: "b", note: "" }, { date: "2026-12-02", station: st, membershipId: null, note: "off:a" }];
    expect(canTakeOff({ rows, row: rows[0], memberId: "a", need: 1, offMode: "monthly", offDays: 4, today: "2026-12-12" })).toMatchObject({ ok: true, alone: true });
    expect(canTakeOff({ rows, row: rows[0], memberId: "a", need: 2, offMode: "monthly", offDays: 4, today: "2026-12-12" })).toMatchObject({ ok: true, alone: false });
    expect(canTakeOff({ rows, row: rows[0], memberId: "a", need: 1, offMode: "monthly", offDays: 1, today: "2026-12-12" }).ok).toBe(false);
    expect(offsUsed(rows, "a", "2026-12")).toBe(1);
    expect(staffed(rows, "2026-12-20", st)).toBe(2);
  });
  it("offers free colleagues, and those on the other shift only when double shifts are allowed", () => {
    const rows = [{ date: "d", station: st, membershipId: "a" }, { date: "d", station: stationOf("j", "s2"), membershipId: "b" }];
    expect(coverOptions(rows, "d", st, ["a", "b", "c"], "a", false)).toEqual([{ memberId: "c", free: true, double: false }]);
    expect(coverOptions(rows, "d", st, ["a", "b", "c"], "a", true).map((x) => x.memberId)).toEqual(["b", "c"]);
  });
});
