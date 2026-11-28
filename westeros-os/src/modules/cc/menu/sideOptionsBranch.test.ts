import { describe, expect, it } from "vitest";
import type { MfgLists } from "@/data/productionTypes";
import { allSideOptions, sideOptionsOf, withSideOptionsFor } from "./sideOptions";

const a = { id: "a", name: "Double Beef", price: 85 };
describe("side options per branch", () => {
  const lists = { sideOptions: [a] } as unknown as MfgLists;
  it("main branch and a new branch read the main list", () => {
    expect(sideOptionsOf(lists, "main", "main")).toEqual([a]);
    expect(sideOptionsOf(lists, "b2", "main")).toEqual([a]);
  });
  it("a branch change stays in that branch", () => {
    const next = withSideOptionsFor(lists, "b2", "main", [{ ...a, available: false }]);
    expect(sideOptionsOf(next, "main", "main")[0].available).toBeUndefined();
    expect(sideOptionsOf(next, "b2", "main")[0].available).toBe(false);
    expect(allSideOptions(next)).toHaveLength(1);
  });
  it("the main branch writes the main list", () => {
    const next = withSideOptionsFor(lists, "main", "main", [{ ...a, price: 90 }]);
    expect(next.sideOptions?.[0].price).toBe(90);
    expect(next.sideOptionsByBranch).toBeUndefined();
  });
});
