import { describe, expect, it } from "vitest";
import { moveRecipeLines } from "./baseOps";

describe("moveRecipeLines (Saqr 2027-01-02: recipes and methods take from the base)", () => {
  it("moves recipe lines, product setup and manufacturing constants to the base", async () => {
    const calls: [string, string, Record<string, unknown>][] = [];
    const db = { update: async (t: string, id: string, p: Record<string, unknown>) => { calls.push([t, id, p]); } } as never;
    const to = (id: string) => (id === "a1" || id === "a2" ? "B" : id);
    const recipes = [{ id: "r1", lines: [{ itemId: "a1", qty: 1.5 }, { itemId: "a2", qty: 0.5 }, { itemId: "c", qty: 2 }] }, { id: "r2", lines: [{ itemId: "c", qty: 1 }] }] as never;
    const products = [{ id: "p1", lines: [], packaging: [], setup: { rawItemId: "a1", cuts: [{ id: "k", stockItemId: "a2", fatGramsPerKg: 200 }] } }, { id: "p2", lines: [], packaging: [], setup: { rawItemId: "c" } }] as never;
    const settings = { id: "s", chickenItemId: "a1", rawFatItemId: null, mincedChickenItemId: "c", meatTypes: [{ id: "t", stockItemId: "a2" }] } as never;
    const n = await moveRecipeLines(db, recipes, products, to, settings);
    expect(n).toBe(3);
    expect(calls.find((c) => c[1] === "r1")?.[2]).toEqual({ lines: [{ itemId: "B", qty: 2 }, { itemId: "c", qty: 2 }] });
    expect(calls.find((c) => c[1] === "p1")?.[2]).toEqual({ setup: { rawItemId: "B", cuts: [{ id: "k", stockItemId: "B", fatGramsPerKg: 200 }] } });
    expect(calls.find((c) => c[1] === "s")?.[2]).toMatchObject({ chickenItemId: "B", mincedChickenItemId: "c", meatTypes: [{ id: "t", stockItemId: "B" }] });
    expect(calls.some((c) => c[1] === "r2" || c[1] === "p2")).toBe(false);
  });
});
