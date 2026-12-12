import { describe, expect, it } from "vitest";
import { parseEgCard, parseMrz } from "./idOcr";

describe("parseEgCard", () => {
  it("takes name, address and id from card text", () => {
    const t = "جمهورية مصر العربية\nبطاقة تحقيق الشخصية\nمحمد\nأحمد علي حسن\n١٢ شارع عباس العقاد\nمدينة نصر - القاهرة\n٢٩٥٠١٠١٠١١٢٣٤٥\n";
    const r = parseEgCard(t, "2026-12-12");
    expect(r.name).toBe("محمد أحمد علي حسن");
    expect(r.address).toContain("مدينة نصر");
    expect(r.id?.birthDate).toBe("1995-01-01");
  });
});

describe("parseMrz", () => {
  it("reads a passport MRZ", () => {
    const r = parseMrz("P<EGYHASSAN<<MOHAMED<AHMED<<<<<<<<<<<<<<<<<<<<\nA123456780EGY9501012M3001019<<<<<<<<<<<<<<02\n");
    expect(r).toEqual({ name: "MOHAMED AHMED HASSAN", number: "A12345678", birthDate: "1995-01-01", gender: "male" });
  });
});
