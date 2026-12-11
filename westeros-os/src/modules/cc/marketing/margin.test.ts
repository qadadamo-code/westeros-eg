import { describe, expect, it } from "vitest";
import { priceAfter, promoMargins } from "./margin";

const items = [
  { id: "a", categoryId: "c1", name: "A", price: 10_000 },
  { id: "b", categoryId: "c2", name: "B", price: 5_000 },
];
const cost = (id: string) => (id === "a" ? 4_000 : null);
const base = { target: null, bogo: null, combo: null } as never;

describe("هامش الربح بعد الخصم", () => {
  it("prices after each kind of offer", () => {
    expect(priceAfter({ ...(base as object), type: "percent", value: 2_000 } as never, 10_000)).toBe(8_000);
    expect(priceAfter({ ...(base as object), type: "amount", value: 3_000 } as never, 10_000)).toBe(7_000);
    expect(priceAfter({ ...(base as object), type: "bogo", value: 10_000, bogo: { buyQty: 1, getQty: 1 } } as never, 10_000)).toBe(5_000);
    expect(priceAfter({ ...(base as object), type: "free_item", value: 1 } as never, 10_000)).toBe(0);
  });
  it("targets items or categories, with margin before and after from the recipe cost", () => {
    const m = promoMargins({ type: "percent", value: 5_000, target: { itemIds: [], categoryIds: ["c1"] }, bogo: null, combo: null } as never, items, cost);
    expect(m.whole).toBe(false);
    expect(m.rows).toEqual([{ id: "a", name: "A", price: 10_000, cost: 4_000, after: 5_000, marginBefore: 60, marginAfter: 20, profitAfter: 1_000 }]);
  });
  it("shows a loss when the offer sells under cost, and nothing per item for an amount off the whole bill", () => {
    const m = promoMargins({ type: "free_item", value: 1, target: { itemIds: ["a"], categoryIds: [] }, bogo: null, combo: null } as never, items, cost);
    expect(m.rows[0].profitAfter).toBe(-4_000);
    expect(promoMargins({ type: "amount", value: 1_000, target: null, bogo: null, combo: null } as never, items, cost).rows).toEqual([]);
  });
  it("costs a combo from its items", () => {
    const m = promoMargins({ type: "combo", value: 12_000, target: null, bogo: null, combo: { itemIds: ["a", "b"] } } as never, items, (id) => (id === "a" ? 4_000 : 2_000));
    expect(m.combo).toEqual({ price: 12_000, listPrice: 15_000, cost: 6_000, margin: 50 });
  });
});
