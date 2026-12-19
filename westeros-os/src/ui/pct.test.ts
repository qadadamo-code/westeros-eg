import { describe, expect, it } from "vitest";
import { pctOk } from "./Input";
describe("percent fields", () => {
  it("accepts 0–100 with up to 2 decimals, rejects big numbers and letters", () => {
    for (const v of ["", "0", "5", "14.5", "100", "99.99", "١٤", "12."]) expect(pctOk(v)).toBe(true);
    for (const v of ["101", "1000", "abc", "-5", "1.234"]) expect(pctOk(v)).toBe(false);
    expect(pctOk("-", -100)).toBe(true);
    expect(pctOk("-20", -100)).toBe(true);
  });
});
