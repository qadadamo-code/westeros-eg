import { describe, expect, it } from "vitest";
import { orderMinutes } from "./autoTime";

describe("kitchen order time (Saqr 2026-11-26)", () => {
  it("first 3 orders 12 min, then +3 per order", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => orderMinutes(n, 0))).toEqual([12, 12, 12, 15, 18, 21, 24, 27]);
  });
  it("adds 1 minute per distinct category", () => {
    expect(orderMinutes(1, 3)).toBe(15);
    expect(orderMinutes(4, 2)).toBe(17);
  });
});

import { itemsExtra, DEFAULT_KITCHEN_TIME } from "./autoTime";
describe("عدد الأصناف (Saqr 2026-12-23)", () => {
  it("كل N صنف يزود M دقيقة، ومقفول افتراضياً", () => {
    expect(itemsExtra(10, DEFAULT_KITCHEN_TIME)).toBe(0);
    const t = { ...DEFAULT_KITCHEN_TIME, itemsEvery: 3, itemsMin: 2 };
    expect([2, 3, 5, 6, 7].map((n) => itemsExtra(n, t))).toEqual([0, 2, 2, 4, 4]);
    expect(orderMinutes(1, 0, t, t.baseMin, 6)).toBe(16);
  });
});
