import { describe, expect, it } from "vitest";
import { levelState, levelsFor, lowIn, toPar } from "./levels";

describe("stock limits per branch", () => {
  it("states and what is missing", () => {
    expect(levelState(0, { min: 5, par: 10, max: 0 })).toBe("empty");
    expect(levelState(3, { min: 5, par: 10, max: 0 })).toBe("below_min");
    expect(levelState(7, { min: 5, par: 10, max: 0 })).toBe("below_par");
    expect(levelState(12, { min: 5, par: 10, max: 0 })).toBe("ok");
    expect(levelState(12, { min: 0, par: 0, max: 0 })).toBe("unset");
    expect(toPar(7, { min: 5, par: 10, max: 0 })).toBe(3);
    expect(toPar(-2, { min: 5, par: 0, max: 0 })).toBe(5);
  });
  it("a branch's own limits win; low items are under the branch minimum", () => {
    const item = { id: "i", active: true, levels: { min: 1, par: 2, max: 0 }, branchLevels: { b2: { min: 50, par: 80, max: 0 } } } as never;
    expect(levelsFor(item, "b1").min).toBe(1);
    expect(levelsFor(item, "b2").min).toBe(50);
    const locs = [{ id: "L1", branchId: "b1" }, { id: "L2", branchId: "b2" }];
    const levels = [{ locationId: "L1", itemId: "i", qty: 30 }, { locationId: "L2", itemId: "i", qty: 30 }] as never;
    expect(lowIn([item], levels, locs, "b1").length).toBe(0);
    expect(lowIn([item], levels, locs, "b2").length).toBe(1);
  });
});
