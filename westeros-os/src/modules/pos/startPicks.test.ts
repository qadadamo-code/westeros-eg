import { describe, expect, it } from "vitest";
import { startPicks } from "./requiredOptions";

const m = (id: string, o: { def?: boolean; min?: number; off?: boolean } = {}) => ({ id, isDefault: !!o.def, available: !o.off, minQty: o.min });

describe("startPicks", () => {
  it("picks options with a minimum at that qty, then defaults", () => {
    expect(startPicks({ max: 5 }, [m("a"), m("b", { min: 2 }), m("c", { def: true })])).toEqual([["b", 2], ["c", 1]]);
  });
  it("caps by the group max and skips sold-out options", () => {
    expect(startPicks({ max: 1 }, [m("a", { min: 1, off: true }), m("b", { min: 1 }), m("c", { def: true })])).toEqual([["b", 1]]);
  });
  it("a default with a minimum starts at its minimum", () => {
    expect(startPicks({ max: 4 }, [m("a", { def: true, min: 3 })])).toEqual([["a", 3]]);
  });
});
