import { describe, expect, it } from "vitest";
import { EMPTY_PRINT, printersFor, printOf, savedPrintOf, withPrintAll, withPrintFor } from "./setup";

describe("printers per category", () => {
  const p = { ...EMPTY_PRINT, printers: [{ id: "a", name: "مطبخ", paper: "80" as const }, { id: "b", name: "بار", paper: "58" as const }], kitchenDefaultPrinterId: "a", categoryPrinters: { burgers: ["a", "b"], drinks: ["b"], gone: ["zz"] } };
  it("a category can have more than one printer", () => expect(printersFor(p, "burgers")).toEqual(["a", "b"]));
  it("falls back to the default kitchen printer", () => {
    expect(printersFor(p, "sides")).toEqual(["a"]);
    expect(printersFor(p, "gone")).toEqual(["a"]);
  });
  it("fills defaults", () => expect(printOf(null).kitchen.fontSize).toBe(15));
});

describe("per-branch kitchen and hall system (Saqr 2026-12-14)", () => {
  it("a general save keeps each branch's own kitchen system, hall system and call method", () => {
    let l = withPrintFor({} as never, "a", { kitchenPrint: true, hall: { system: "self", pagers: { on: true, numbers: [] } } });
    l = withPrintFor(l, "b", { kitchenPrint: false, hall: { system: "full", pagers: { on: false, numbers: [] } } });
    const next = withPrintAll(l, ["a", "b"], { kitchenPrint: false, hall: { system: "semi", facilities: ["x"], pagers: { on: false, numbers: ["1"] } } });
    expect(savedPrintOf(next, "a").kitchenPrint).toBe(true);
    expect(savedPrintOf(next, "a").hall?.system).toBe("self");
    expect(savedPrintOf(next, "a").hall?.pagers).toEqual({ on: true, numbers: ["1"] });
    expect(savedPrintOf(next, "b").hall?.system).toBe("full");
    expect(savedPrintOf(next, "b").hall?.facilities).toEqual(["x"]);
  });
});
