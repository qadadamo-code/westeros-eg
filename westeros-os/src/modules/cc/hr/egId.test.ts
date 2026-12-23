import { describe, expect, it } from "vitest";
import { cardDigits, decodeEgId, findEgId } from "./egId";

describe("decodeEgId", () => {
  it("decodes century, birth date, governorate and gender", () => {
    const r = decodeEgId("29501010112345", "2026-12-12");
    expect(r).toMatchObject({ birthDate: "1995-01-01", governorate: "القاهرة", gender: "female", age: 31 });
    expect(decodeEgId("30203152100035", "2026-12-12")).toMatchObject({ birthDate: "2002-03-15", governorate: "الجيزة", gender: "male", age: 24 });
  });
  it("reads Arabic-Indic digits and spaces", () => {
    expect(decodeEgId("٢٩٥٠١٠١٠١ ١٢٣٤٥")?.id).toBe("29501010112345");
  });
  it("rejects bad numbers", () => {
    expect(decodeEgId("1950101011234")).toBeNull(); // 13 digits
    expect(decodeEgId("19501010112345")).toBeNull(); // century 1
    expect(decodeEgId("29502300112345")).toBeNull(); // 30 Feb
    expect(decodeEgId("29501019912345")).toBeNull(); // governorate 99
  });
  it("finds the id inside OCR text", () => {
    expect(findEgId("محمد أحمد\nمدينة نصر\n٢ ٩٥٠١٠١٠١١٢٣٤٥ abc")?.id).toBe("29501010112345");
    expect(findEgId("7729501010112345")?.id).toBe("29501010112345");
  });
});

describe("repairEgId", () => {
  it("fixes zeros read as fives and votes between reads", async () => {
    const { repairEgId } = await import("./egId");
    expect(repairEgId(["29551510112345", "29541510112345", "39551565162345"], "2026-12-12")?.id).toBe("29501010112345");
  });
});

describe("cardDigits", () => {
  it("reads a Latin 0 among Arabic-Indic digits as ٥", () => {
    expect(cardDigits("٢٩0٠١٠١")).toBe("٢٩٥٠١٠١");
    expect(cardDigits("٣ O ١")).toBe("٣ ٥ ١");
  });
  it("leaves a read in Latin digits alone", () => {
    expect(cardDigits("29501010101234")).toBe("29501010101234");
  });
  it("reads a dot between Arabic-Indic digits as ٠", () => {
    expect(cardDigits("٢٩.١")).toBe("٢٩٠١");
  });
});
