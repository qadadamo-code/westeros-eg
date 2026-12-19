import { describe, expect, it } from "vitest";
import { DEFAULT_PAY } from "../hr/model";
import { drawStateOf, periodStart } from "./draws";

const E = 100_000;
const row = (amount: number, day: string, status = "used") => ({ amount: amount * E, createdAt: `${day}T10:00:00Z`, status: status as never });

describe("draws", () => {
  it("period start: week from Saturday, month from the 1st", () => {
    expect(periodStart("2026-12-19", "week")).toBe("2026-12-19"); // Saturday
    expect(periodStart("2026-12-25", "week")).toBe("2026-12-19"); // Friday
    expect(periodStart("2026-12-26", "week")).toBe("2026-12-26");
    expect(periodStart("2026-12-25", "month")).toBe("2026-12-01");
  });
  it("week counts only this week, combined limit caps both", () => {
    const s = drawStateOf({
      today: "2026-12-22", pay: { ...DEFAULT_PAY, drawPeriod: "week", advancePct: 0, drawFixed: 1000 }, salary: 6000 * E, advanceLimit: 0, drawLimit: 0, buyLimit: 0,
      advances: [row(300, "2026-12-20"), row(500, "2026-12-15"), row(200, "2026-12-21", "pending")], buys: [row(400, "2026-12-22")],
    });
    expect(s.adv.taken).toBe(300 * E);
    expect(s.all.taken).toBe(700 * E);
    expect(s.all.limit).toBe(1000 * E);
    expect(s.advLeft).toBe(300 * E);
    expect(s.buyLeft).toBe(300 * E);
  });
  it("file limits win; month by default", () => {
    const s = drawStateOf({ today: "2026-12-22", pay: { ...DEFAULT_PAY, drawPct: 50 }, salary: 6000 * E, advanceLimit: 1000 * E, drawLimit: 1500 * E, buyLimit: 800 * E, advances: [row(500, "2026-12-02")], buys: [row(900, "2026-12-10")] });
    expect(s.adv.limit).toBe(1000 * E);
    expect(s.all.limit).toBe(1500 * E);
    expect(s.buyLeft).toBe(0);
    expect(s.advLeft).toBe(100 * E);
  });
});

import { advanceDayOk, advanceWhenText } from "../hr/policy";
describe("advance days", () => {
  it("weekday or month date", () => {
    const p = { advanceDays: [4], advanceDates: [1, 15] };
    expect(advanceDayOk(p, "2026-12-15")).toBe(true); // date
    expect(advanceDayOk(p, "2026-12-17")).toBe(true); // Thursday
    expect(advanceDayOk(p, "2026-12-16")).toBe(false);
    expect(advanceDayOk({ advanceDays: [], advanceDates: [] }, "2026-12-16")).toBe(true);
    expect(advanceWhenText(p)).toContain("15");
  });
});
