import { describe, expect, it } from "vitest";
import { DEFAULT_POINTS, employeeOfMonth, monthPoints, type PointsInput } from "./points";

const base: PointsInput = { lateCount: 0, absent: 0, scheduled: 26, tasksDone: 0, covers: 0, warnings: [], evals: [], custody: [], manual: [], month: "2026-12" };

describe("points", () => {
  it("clean month +10 and 10 EGP per point above 100", () => {
    const m = monthPoints({ ...base, tasksDone: 12, covers: 1 }, DEFAULT_POINTS);
    expect(m.total).toBe(127);
    expect(m.level).toBe("gold");
    expect(m.cash).toBe(270);
  });
  it("late, absence and a written warning", () => {
    const m = monthPoints({ ...base, lateCount: 3, absent: 1, warnings: [{ id: "w", date: "2026-12-05", action: "written", name: "x" }], evals: [{ id: "e", date: "2026-12-20", total: 84 }] }, DEFAULT_POINTS);
    expect(m.total).toBe(100 - 3 - 10 - 10 + 8);
    expect(m.level).toBe("normal");
    expect(m.cash).toBe(0);
  });
  it("probation gets no cash; employee of month needs no penalty", () => {
    expect(monthPoints({ ...base }, DEFAULT_POINTS, false).cash).toBe(0);
    const a = monthPoints({ ...base, tasksDone: 30, warnings: [{ id: "w", date: "2026-12-05", action: "verbal", name: "x" }] }, DEFAULT_POINTS);
    const b = monthPoints({ ...base, tasksDone: 5 }, DEFAULT_POINTS);
    expect(employeeOfMonth([{ id: "a", m: a, evalAvg: 90, eligible: true }, { id: "b", m: b, evalAvg: 70, eligible: true }])).toBe("b");
  });
});
