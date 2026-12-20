import { describe, expect, it } from "vitest";
import { offerItems } from "./ops";

const base = { target: { itemIds: [], categoryIds: [] }, combo: { itemIds: [] }, bogo: null, value: 0 } as never;
describe("offerItems (cashier offers star)", () => {
  it("combo parts, one of each", () => {
    expect(offerItems({ ...(base as object), type: "combo", combo: { itemIds: ["a", "b"] }, value: 100 } as never)).toEqual([{ itemId: "a", qty: 1 }, { itemId: "b", qty: 1 }]);
  });
  it("buy 2 get 1 of the same item", () => {
    expect(offerItems({ ...(base as object), type: "bogo", target: { itemIds: ["a"], categoryIds: [] }, bogo: { buyQty: 2, getQty: 1, getItemIds: [] } } as never)).toEqual([{ itemId: "a", qty: 3 }]);
  });
  it("buy one item, get another", () => {
    expect(offerItems({ ...(base as object), type: "bogo", target: { itemIds: ["a"], categoryIds: [] }, bogo: { buyQty: 1, getQty: 1, getItemIds: ["b"] } } as never)).toEqual([{ itemId: "a", qty: 1 }, { itemId: "b", qty: 1 }]);
  });
  it("category-only and delivery offers have no items to add", () => {
    expect(offerItems({ ...(base as object), type: "percent", target: { itemIds: [], categoryIds: ["c"] } } as never)).toEqual([]);
    expect(offerItems({ ...(base as object), type: "free_delivery" } as never)).toEqual([]);
  });
});
