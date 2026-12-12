import { describe, expect, it } from "vitest";
import { coldKind, missingSlots, readingOf, slotOf, tempState } from "./temps";

describe("fridge temperature log", () => {
  it("knows cold warehouses and ranges", () => {
    expect(coldKind({ kind: "store", type: "freezer" })).toBe("freezer");
    expect(coldKind({ kind: "fridge", type: null })).toBe("fridge");
    expect(coldKind({ kind: "store", type: "dry" })).toBe(null);
    expect(tempState(6, { min: 0, max: 5 })).toBe("high");
    expect(tempState(-12, { min: -25, max: -15 })).toBe("high");
    expect(tempState(3, { min: 0, max: 5 })).toBe("ok");
  });
  it("reads log rows and finds the missing reading", () => {
    const r = readingOf({ taskId: "temp:L1", title: "4.5", doneAt: "x", doneBy: null }, ["10:00", "20:00"], () => "09:30");
    expect(r).toMatchObject({ locationId: "L1", temp: 4.5, slot: 0 });
    expect(readingOf({ taskId: "clean", title: "4", doneAt: "x", doneBy: null }, undefined, () => "1")).toBe(null);
    expect(slotOf("16:00", ["10:00", "20:00"])).toBe(1);
    expect(missingSlots([{ slot: 0 }], "21:00", ["10:00", "20:00"])).toEqual([1]);
    expect(missingSlots([], "09:00", ["10:00", "20:00"])).toEqual([]);
  });
});
