import { describe, expect, it } from "vitest";
import { boostAt, pointsFor, tierMeasure, type LoyaltyRules } from "./loyalty";

const at = (s: string) => new Date(s);
describe("loyalty extras (Saqr 2026-12-17)", () => {
  it("boost: day + night window crossing midnight, highest wins", () => {
    const rules = { boosts: [
      { id: "a", name: "التلات", days: [2], from: "", to: "", multiplier: 20_000, active: true },
      { id: "b", name: "بالليل", days: [], from: "23:00", to: "02:00", multiplier: 15_000, active: true },
    ] };
    expect(boostAt(rules, at("2026-12-15T12:00:00")).multiplier).toBe(20_000); // Tuesday
    expect(boostAt(rules, at("2026-12-17T23:30:00")).multiplier).toBe(15_000);
    expect(boostAt(rules, at("2026-12-18T01:00:00")).multiplier).toBe(15_000);
    expect(boostAt(rules, at("2026-12-17T12:00:00")).multiplier).toBe(10_000);
  });
  it("points with a boost", () => {
    const r = { enabled: true, earnPoints: 1, earnSpend: 1_000_000, earnChannels: [] } as unknown as LoyaltyRules;
    expect(pointsFor(25_000_000, r, null, undefined, 20_000)).toBe(50);
  });
  it("tier measure by basis", () => {
    const now = at("2026-12-17T12:00:00");
    const e = [
      { kind: "earn", spend: 500, at: "2026-12-01T10:00:00", checkId: "c1" },
      { kind: "earn", spend: 300, at: "2026-01-01T10:00:00", checkId: "c0" },
      { kind: "bonus", spend: 0, at: "2026-12-02T10:00:00", checkId: null },
    ];
    expect(tierMeasure({ tierBasis: "points" }, 99, e, now)).toBe(99);
    expect(tierMeasure({ tierBasis: "visits", tierMonths: 3 }, 99, e, now)).toBe(1);
    expect(tierMeasure({ tierBasis: "spend", tierMonths: 12 }, 99, e, now)).toBe(800);
  });
});
