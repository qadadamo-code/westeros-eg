import { describe, expect, it } from "vitest";
import { canMoveUnder, depthOf, flatten, heightOf, subtree } from "./tree";

const n = (id: string, parentId: string | null = null) => ({ id, parentId });
const nodes = [n("eg"), n("cai", "eg"), n("nc1", "cai"), n("nc2", "cai"), n("alex", "eg"), n("x", "gone")];

describe("branch / warehouse tree", () => {
  it("orders parents before children with depth and path", () => {
    const rows = flatten(nodes, (x) => x);
    expect(rows.map((r) => `${r.item.id}:${r.depth}`)).toEqual(["eg:1", "cai:2", "nc1:3", "nc2:3", "alex:2", "x:1"]);
    expect(rows.find((r) => r.item.id === "nc1")!.path).toEqual(["eg", "cai"]);
  });
  it("breaks a cycle instead of looping", () => {
    const rows = flatten([n("a", "b"), n("b", "a")], (x) => x);
    expect(rows.length).toBe(2);
  });
  it("knows depth, height and subtree", () => {
    expect(depthOf(nodes, "nc2")).toBe(3);
    expect(heightOf(nodes, "eg")).toBe(3);
    expect([...subtree(nodes, "cai")].sort()).toEqual(["cai", "nc1", "nc2"]);
  });
  it("refuses moving under itself or past 5 levels", () => {
    expect(canMoveUnder(nodes, "eg", "nc1")).toBe(false);
    expect(canMoveUnder(nodes, "alex", "nc1")).toBe(true); // alex → level 4
    const deep = [n("1"), n("2", "1"), n("3", "2"), n("4", "3"), n("5", "4"), n("k"), n("k2", "k")];
    expect(canMoveUnder(deep, null, "5")).toBe(false);
    expect(canMoveUnder(deep, null, "4")).toBe(true);
    expect(canMoveUnder(deep, "k", "4")).toBe(false); // k has a child: 4 + 2 levels
    expect(canMoveUnder(deep, "k", "3")).toBe(true);
  });
});
