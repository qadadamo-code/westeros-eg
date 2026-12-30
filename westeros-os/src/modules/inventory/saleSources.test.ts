import { describe, expect, it } from "vitest";
import { saleSources } from "./deduct";

const loc = (id: string, sort: number, branchId = "b1") => ({ id, branchId, active: true, sort, code: sort, kind: "store" }) as never;
const L = [loc("main", 1), loc("kitchen", 2), loc("cold", 3), loc("other", 1, "b2")];

describe("خصم البيع (Saqr 2026-12-30)", () => {
  it("home: the item's home warehouse in the branch, else the branch sale warehouse, else the first by order", () => {
    expect(saleSources({ defaultLocationIds: ["cold"] }, "x", 5, "b1", L, undefined, new Map())).toEqual([["cold", 5]]);
    expect(saleSources({ defaultLocationIds: [] }, "x", 5, "b1", L, { store: { b1: "kitchen" } }, new Map())).toEqual([["kitchen", 5]]);
    expect(saleSources({ defaultLocationIds: [] }, "x", 5, "b1", L, undefined, new Map())).toEqual([["main", 5]]);
  });
  it("stock: home first, then the other warehouses that hold it, the rest from home (negative)", () => {
    const h = new Map([["cold|x", 2], ["main|x", 1], ["kitchen|x", 10], ["other|x", 50]]);
    expect(saleSources({ defaultLocationIds: ["cold"] }, "x", 5, "b1", L, { from: "stock" }, h)).toEqual([["cold", 2], ["main", 1], ["kitchen", 2]]);
    expect(h.get("kitchen|x")).toBe(8);
    const e = new Map([["main|x", 1]]);
    expect(saleSources({ defaultLocationIds: ["cold"] }, "x", 4, "b1", L, { from: "stock" }, e)).toEqual([["main", 1], ["cold", 3]]);
  });
});
