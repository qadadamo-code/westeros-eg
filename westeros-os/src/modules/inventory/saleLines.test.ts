import { describe, expect, it } from "vitest";
import { flatLines, saleTree } from "./saleLines";
import { shownMods, stampHide } from "@/modules/cc/menu/optShow";

const recipes: Record<string, { lines: { itemId: string; qty: number; use?: "dine" | "pickup"; sale?: boolean }[]; yieldQty: number }> = {
  burger: { yieldQty: 1, lines: [{ itemId: "bun", qty: 1 }, { itemId: "box", qty: 1, use: "pickup" }, { itemId: "tray", qty: 1, use: "dine" }] },
  fries: { yieldQty: 1, lines: [{ itemId: "potato", qty: 200 }] },
  combo: { yieldQty: 1, lines: [{ itemId: "burger", qty: 2, sale: true }, { itemId: "fries", qty: 1, sale: true }, { itemId: "bag", qty: 1, use: "pickup" }] },
  loopA: { yieldQty: 1, lines: [{ itemId: "loopB", qty: 1, sale: true }, { itemId: "x", qty: 1 }] },
  loopB: { yieldQty: 1, lines: [{ itemId: "loopA", qty: 1, sale: true }, { itemId: "y", qty: 1 }] },
};
const of = (id: string) => recipes[id];

describe("sale item inside a sale item", () => {
  it("replaces a sale line by that item's lines × qty", () => {
    const out = flatLines(recipes.combo.lines, of, new Set(["combo"]));
    expect(out).toEqual([
      { itemId: "bun", qty: 2 }, { itemId: "box", qty: 2, use: "pickup" }, { itemId: "tray", qty: 2, use: "dine" },
      { itemId: "potato", qty: 200 }, { itemId: "bag", qty: 1, use: "pickup" },
    ]);
  });
  it("keeps the parent's kind of order and drops the other kind's packaging", () => {
    const out = flatLines([{ itemId: "burger", qty: 1, sale: true, use: "pickup" as const }], of);
    expect(out).toEqual([{ itemId: "bun", qty: 1, use: "pickup" }, { itemId: "box", qty: 1, use: "pickup" }]);
  });
  it("cuts a loop", () => {
    expect(flatLines(recipes.loopA.lines, of, new Set(["loopA"]))).toEqual([{ itemId: "y", qty: 1 }, { itemId: "x", qty: 1 }]);
    expect(saleTree("loopA", of).has("loopA")).toBe(true);
    expect(saleTree("combo", of)).toEqual(new Set(["burger", "fries"]));
  });
});

describe("where an option shows", () => {
  const lists = { sideOptions: [{ id: "s1", name: "Sauce", price: 0, show: { kitchen: false } }, { id: "s2", name: "Cup", price: 0, show: { customer: false, cashier: false } }, { id: "s3", name: "Cheese", price: 1 }] };
  const src = [{ id: "m1", sideOptionId: "s1" }, { id: "m2", sideOptionId: "s2" }, { id: "m3", sideOptionId: "s3" }];
  const mods = src.map((m) => ({ groupId: "g", modifierId: m.id, name: { ar: m.id, en: m.id }, price: 0 }));
  it("stamps the marks on the line and each screen reads them", () => {
    const st = stampHide(lists, src, mods);
    expect(st.map((m) => m.hide)).toEqual([["kitchen"], ["customer"], undefined]);
    expect(shownMods(st, "kitchen").map((m) => m.modifierId)).toEqual(["m2", "m3"]);
    expect(shownMods(st, "customer").map((m) => m.modifierId)).toEqual(["m1", "m3"]);
  });
});
