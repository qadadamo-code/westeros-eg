import { describe, expect, it } from "vitest";
import { suggestDriver, type SuggestDriver, type SuggestOrder } from "./suggest";

const shop = { lat: 30.05, lng: 31.33 };
const o = (id: string, p: Partial<SuggestOrder> = {}): SuggestOrder => ({ id, driverId: null, stage: "kitchen", door: { lat: 30.06, lng: 31.34 }, number: Number(id), ...p });
const d = (id: string, p: Partial<SuggestDriver> = {}): SuggestDriver => ({ id, name: id, at: null, over: false, doneToday: 0, ...p });

describe("suggestDriver", () => {
  it("batches with a nearby order still at the shop", () => {
    const orders = [o("1", { driverId: "a" }), o("2")];
    const s = suggestDriver(orders[1], orders, [d("a"), d("b")], shop);
    expect(s?.driverId).toBe("a");
    expect(s?.batchWith).toBe(1);
  });
  it("does not batch with an order already on the road", () => {
    const orders = [o("1", { driverId: "a", stage: "road" }), o("2")];
    expect(suggestDriver(orders[1], orders, [d("a"), d("b")], shop)?.driverId).toBe("b");
  });
  it("picks the free driver nearest the shop, then fewest deliveries", () => {
    const orders = [o("2")];
    const far = d("far", { at: { lat: 30.2, lng: 31.5 } });
    const near = d("near", { at: { lat: 30.051, lng: 31.331 }, doneToday: 9 });
    expect(suggestDriver(orders[0], orders, [far, near], shop)?.driverId).toBe("near");
    expect(suggestDriver(orders[0], orders, [d("x", { doneToday: 5 }), d("y", { doneToday: 1 })], shop)?.driverId).toBe("y");
  });
  it("skips drivers over the cash limit", () => {
    const orders = [o("2")];
    expect(suggestDriver(orders[0], orders, [d("a", { over: true })], shop)).toBeNull();
  });
});
