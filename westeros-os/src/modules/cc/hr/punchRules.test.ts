import { describe, expect, it } from "vitest";
import { applyPunchRule } from "./punchRules";

const p = (at: string, kind: "in" | "out" | "break_start" | "break_end", source: "device" | "pin" | "mobile" | "manual") => ({ at, kind, source, membershipId: "m1", voided: false });
const day = [p("2026-12-12T10:02:00Z", "in", "device"), p("2026-12-12T13:00:00Z", "break_start", "pin"), p("2026-12-12T13:30:00Z", "break_end", "pin"), p("2026-12-12T19:00:00Z", "out", "mobile")];

describe("punch source per job", () => {
  it("device only / system only / both", () => {
    expect(applyPunchRule(day, { from: "device", mode: "all" }, "Africa/Cairo")).toHaveLength(1);
    expect(applyPunchRule(day, { from: "system", mode: "all" }, "Africa/Cairo")).toHaveLength(3);
    expect(applyPunchRule(day, { from: "both", mode: "all" }, "Africa/Cairo")).toHaveLength(4);
  });
  it("first and last punch of the day become in and out", () => {
    const r = applyPunchRule(day, { from: "both", mode: "first_last" }, "Africa/Cairo");
    expect(r.map((x) => [x.at.slice(11, 16), x.kind])).toEqual([["10:02", "in"], ["19:00", "out"]]);
  });
  it("manual corrections always count", () => {
    expect(applyPunchRule([...day, p("2026-12-12T20:00:00Z", "out", "manual")], { from: "device", mode: "all" }, "Africa/Cairo")).toHaveLength(2);
  });
});
