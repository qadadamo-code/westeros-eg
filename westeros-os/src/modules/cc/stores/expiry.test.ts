import { describe, expect, it } from "vitest";
import { expiryState, firstOut, lotsLeft, type Lot } from "./expiry";

const lot = (key: string, at: string, expires: string, qty: number): Lot => ({ key, itemId: "i", locationId: "L", batchId: key, number: key, at, expires, qty, left: 0 });
const level = (qty: number) => ({ id: "x", locationId: "L", itemId: "i", qty } as never);

describe("expiry and first out", () => {
  it("states", () => {
    expect(expiryState("2026-12-11", "2026-12-12")).toBe("expired");
    expect(expiryState("2026-12-12", "2026-12-12")).toBe("today");
    expect(expiryState("2026-12-13", "2026-12-12")).toBe("tomorrow");
    expect(expiryState("2026-12-15", "2026-12-12")).toBe("soon");
    expect(expiryState("2026-12-20", "2026-12-12")).toBe("ok");
    expect(expiryState(null, "2026-12-12")).toBe("ok");
  });
  it("on hand belongs to the newest lots; the oldest left is sent first", () => {
    const lots = [lot("a", "2026-12-01", "2026-12-08", 5000), lot("b", "2026-12-05", "2026-12-12", 5000), lot("c", "2026-12-10", "2026-12-17", 5000)];
    const left = lotsLeft(lots, [level(7000)]);
    expect(left.map((l) => [l.key, l.left])).toEqual([["c", 5000], ["b", 2000]]);
    expect(firstOut(left, "i", "L")?.key).toBe("b");
    expect(lotsLeft(lots, [level(0)])).toEqual([]);
  });
});
