import { describe, expect, it } from "vitest";
import { dailyStats, goalOf, monthTarget, newPlan, planProblem, suggestedGoal, type TargetPlan } from "./targets";

const U = 100_000;
const rec = (day: string, who: string, egp: number, lines: [string, number, number][] = [], kind = "SC") => ({ kind, issuedAt: `${day}T12:00:00Z`, issuedBy: who, bill: { payable: egp * U, lines: lines.map(([itemId, qty, t]) => ({ itemId, qty, total: t * U })) } });

describe("sales targets", () => {
  const recs = [
    rec("2026-11-20", "a", 4000), rec("2026-11-21", "a", 6000),
    rec("2026-12-01", "a", 6000, [["fries", 12, 600], ["shake", 3, 300]]),
    rec("2026-12-02", "a", 4000, [["fries", 5, 250]]),
    rec("2026-12-02", "a", 500, [], "RC"),
  ];
  const stats = dailyStats(recs);
  const plan: TargetPlan = { ...newPlan("2026-12-01"), name: "شتا", memberIds: ["a"], mode: "auto", upliftPct: 10, items: [{ itemId: "fries", name: "بطاطس", qty: 10 }], bonusKind: "fixed", bonus: 50 * U, upsellBp: 200, upsellItems: [{ itemId: "shake", name: "شيك" }] };
  it("suggests the average of the last 4 weeks plus the uplift, rounded to 50", () => {
    expect(suggestedGoal(stats.get("a"), "2026-12-01", 10)).toBe(5500 * U);
    expect(goalOf({ ...plan, mode: "suggested" }, "a", stats)).toMatchObject({ goal: 0, suggested: 5500 * U, approved: false });
    expect(goalOf({ ...plan, mode: "suggested", approved: { a: 5000 * U } }, "a", stats).goal).toBe(5000 * U);
  });
  it("a target day needs the sales and every item quantity; bonus and upsell follow", () => {
    const m = monthTarget(plan, "a", stats, "2026-12", "2026-01-01");
    expect(m.days.map((d) => [d.date, d.hit])).toEqual([["2026-12-01", true], ["2026-12-02", false]]);
    expect(m.days[1].sales).toBe(3500 * U);
    expect(m.bonus).toBe(50 * U);
    expect(m.upsell).toBe(6 * U);
  });
  it("no bonus before the months of service the plan asks for", () => {
    expect(monthTarget(plan, "a", stats, "2026-12", "2026-11-01")).toMatchObject({ eligible: false, bonus: 0, upsell: 0, hits: 1 });
  });
  it("checks a plan before it is saved", () => {
    expect(planProblem(newPlan("2026-12-01"))).toMatch(/اسم/);
    expect(planProblem(plan)).toBe("");
  });
});
