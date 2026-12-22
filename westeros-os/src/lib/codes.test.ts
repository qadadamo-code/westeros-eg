import { describe, expect, it } from "vitest";
import { bareCode, codeHit, fmtCode, itemCode } from "./codes";

describe("codes", () => {
  it("formats with prefix and pad", () => {
    expect(fmtCode("warehouse", 3)).toBe("WHS-003");
    expect(fmtCode("raw", "1001")).toBe("RAW-1001");
    expect(fmtCode("device", "POS1")).toBe("POS1");
    expect(fmtCode("branch", null)).toBe("");
  });
  it("bare code from typed", () => {
    expect(bareCode("WHS-003")).toBe("3");
    expect(bareCode("whs 3")).toBe("3");
    expect(bareCode("0012")).toBe("12");
    expect(bareCode("1001")).toBe("1001");
    expect(bareCode("abc")).toBe("abc");
  });
  it("search hits", () => {
    expect(codeHit("WHS-3", "warehouse", 3)).toBe(true);
    expect(codeHit("whs-003", "warehouse", 3)).toBe(true);
    expect(codeHit("3", "warehouse", 3)).toBe(true);
    expect(codeHit("RAW", "raw", "1001")).toBe(true);
    expect(codeHit("4", "warehouse", 3)).toBe(false);
    expect(codeHit("MFG-12", "made", "M012")).toBe(true);
  });
  it("made products", () => {
    expect(fmtCode("made", "M012")).toBe("MFG-012");
    expect(itemCode({ sku: "M012", kind: "prep" })).toBe("MFG-012");
    expect(itemCode({ sku: "10001", kind: "raw" })).toBe("RAW-10001");
  });
});
