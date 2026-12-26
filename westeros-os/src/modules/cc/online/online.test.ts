import { describe, expect, it } from "vitest";
import { firstOrderDiscount, rebuildLines } from "./accept";
import { DEFAULT_ONLINE, egPhone, onlineOf, unitPrice, zoneFeeFor } from "./setup";

const item = (id: string, price: number, discount = 0) => ({ id, price, discount, modifierGroupIds: [] }) as never;
const mod = (id: string, price: number) => ({ id, groupId: "g", price }) as never;

describe("online ordering", () => {
  it("fills defaults", () => {
    expect(onlineOf(null)).toEqual(DEFAULT_ONLINE);
    expect(onlineOf({ online: { on: true, firstOrder: { on: true } } as never }).firstOrder).toEqual({ on: true, kind: "pct", value: 10 });
  });
  it("normalises phones", () => {
    expect(egPhone("+20 101 234 5678")).toBe("01012345678");
    expect(egPhone("٠١٠١٢٣٤٥٦٧٨")).toBe("01012345678");
    expect(egPhone("123")).toBeNull();
  });
  it("prices a unit with options and discounts", () => {
    expect(unitPrice({ price: 100, discount: 10 }, [{ m: { price: 5, discount: 0 }, qty: 2 }])).toBe(100);
  });
  it("free delivery above the threshold", () => {
    expect(zoneFeeFor({ fee: 30, freeOver: 500 }, 499)).toBe(30);
    expect(zoneFeeFor({ fee: 30, freeOver: 500 }, 500)).toBe(0);
    expect(zoneFeeFor(null, 100)).toBe(0);
  });
  it("rebuilds lines and repeats options by qty, skipping what is gone", () => {
    const r = rebuildLines({ lines: [{ itemId: "a", qty: 2, mods: [{ id: "m", qty: 3 }, { id: "gone", qty: 1 }], notes: "x" }, { itemId: "old", qty: 1, mods: [], notes: "" }] },
      { items: [item("a", 100)], mods: [mod("m", 5)] });
    expect(r.missed).toBe(2);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].modifiers.map((m) => m.id)).toEqual(["m", "m", "m"]);
    expect(r.lines[0].qty).toBe(2);
  });
  it("first-order discount", () => {
    expect(firstOrderDiscount(DEFAULT_ONLINE)).toBeNull();
    expect(firstOrderDiscount({ ...DEFAULT_ONLINE, firstOrder: { on: true, kind: "pct", value: 15 } })).toEqual({ kind: "percent", rate: 1500 });
    expect(firstOrderDiscount({ ...DEFAULT_ONLINE, firstOrder: { on: true, kind: "amount", value: 20 } })?.kind).toBe("amount");
  });
});

import { dineInfo, dineNote } from "./setup";
describe("الطلب المحلي من الترابيزة", () => {
  it("marks the note and reads the table back", () => {
    expect(dineInfo(dineNote("5", "💳 كارت عند الكاشير · من غير بصل"))).toEqual({ table: "5", rest: "💳 كارت عند الكاشير · من غير بصل" });
    expect(dineInfo(dineNote("", ""))).toEqual({ table: "", rest: "" });
    expect(dineInfo(dineNote("A 12", ""))).toEqual({ table: "A 12", rest: "" });
    expect(dineInfo("⏰ مطلوب الساعة 9")).toBeNull();
  });
});

import { scheduledAt as schedAt } from "./shopKit";
describe("scheduled order time from the note (Saqr 2026-12-26)", () => {
  it("reads 12h Arabic times, rolls past times to tomorrow", () => {
    const now = new Date(2026, 11, 26, 20, 0);
    expect(schedAt("x · ⏰ مطلوب الساعة 9:30 م · y", now)?.getHours()).toBe(21);
    expect(schedAt("⏰ مطلوب الساعة 12:15 ص", now)?.getDate()).toBe(27);
    expect(schedAt("⏰ مطلوب الساعة 7:45 م", now)?.getDate()).toBe(26);
    expect(schedAt("no time", now)).toBeNull();
  });
});
