import { describe, expect, it } from "vitest";
import type { StaffRequest } from "@/data/types";
import { closeDayOf } from "./workDays";

const close = (day: string, fromAt: string, toAt: string) => ({ id: day, kind: "dayclose", data: { day, fromAt, toAt, auto: false, report: {} } }) as unknown as StaffRequest;
// Wednesday 23/12 closed at 02:00 Cairo (00:00Z) on the 24th
const closes = [close("2026-12-23", "2026-12-23T03:00:00Z", "2026-12-24T00:00:00Z")];

describe("closeDayOf (Saqr 2026-12-24: the advance day ends at the day close)", () => {
  it("Thursday afternoon is Thursday", () => expect(closeDayOf(closes, Date.parse("2026-12-24T14:00:00Z"))).toBe("2026-12-24"));
  it("after midnight, still Thursday", () => expect(closeDayOf(closes, Date.parse("2026-12-24T23:13:00Z"))).toBe("2026-12-24"));
  it("after 5 AM without a close, still Thursday", () => expect(closeDayOf(closes, Date.parse("2026-12-25T06:00:00Z"))).toBe("2026-12-24"));
  it("after Thursday is closed, Friday", () => {
    const c2 = [...closes, close("2026-12-24", "2026-12-24T00:00:00Z", "2026-12-25T00:30:00Z")];
    expect(closeDayOf(c2, Date.parse("2026-12-25T00:40:00Z"))).toBe("2026-12-25");
  });
});
