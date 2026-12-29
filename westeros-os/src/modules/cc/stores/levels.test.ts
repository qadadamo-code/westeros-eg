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

describe("auto supply", () => {
  it("fills each item back to its ideal quantity, rounded up", async () => {
    const { suggestSupply } = await import("./levels");
    const raw = { id: "r", active: true, kind: "raw", baseUnit: "g", packs: [{ id: "buy", name: { ar: "كرتونة", en: "" }, factor: 10000 }], levels: { min: 0, par: 0, max: 0 }, branchLevels: { b: { min: 10000, par: 30000, max: 0 } } };
    const made = { id: "m", active: true, kind: "prep", baseUnit: "g", packs: [], levels: { min: 0, par: 0, max: 0 }, branchLevels: { b: { min: 0, par: 5000, max: 0 } } };
    const none = { id: "n", active: true, kind: "raw", baseUnit: "g", packs: [], levels: { min: 0, par: 0, max: 0 }, branchLevels: {} };
    const levels = [{ locationId: "L", itemId: "r", qty: 12000 }, { locationId: "L", itemId: "m", qty: 3800 }] as never;
    expect(suggestSupply([raw, made, none] as never, levels, [{ id: "L", branchId: "b" }], "b")).toEqual([{ itemId: "r", qty: 2 }, { itemId: "m", qty: 1.5 }]);
  });
});

describe("base materials carry the limits (Saqr 2026-12-29)", () => {
  it("sums the raw materials into the base, no alert while a substitute has stock, supply on the last bought type", async () => {
    const { suggestSupply } = await import("./levels");
    const base = { id: "B", active: true, kind: "raw", baseUnit: "g", packs: [], spec: { base: true }, levels: { min: 0, par: 0, max: 0 }, branchLevels: { b: { min: 5000, par: 10000, max: 0 } } };
    const a = { id: "A", active: true, kind: "raw", baseUnit: "g", packs: [], spec: { baseId: "B" }, levels: { min: 0, par: 0, max: 0 }, branchLevels: { b: { min: 9000, par: 0, max: 0 } } };
    const c = { id: "C", active: true, kind: "raw", baseUnit: "g", packs: [], spec: { baseId: "B" }, levels: { min: 0, par: 0, max: 0 }, branchLevels: {} };
    const locs = [{ id: "L", branchId: "b" }];
    const lv = [{ locationId: "L", itemId: "A", qty: 0 }, { locationId: "L", itemId: "C", qty: 6000 }] as never;
    const items = [base, a, c] as never[];
    expect(lowIn(items, lv, locs, "b").length).toBe(0);
    expect(suggestSupply(items, lv, locs, "b", () => "C")).toEqual([{ itemId: "C", qty: 4 }]);
  });
});
