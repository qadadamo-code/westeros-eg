import { describe, expect, it } from "vitest";
import { fromFile, toFile } from "./account";
import { blankAddr } from "./shopKit";

describe("customer file addresses", () => {
  const a = { ...blankAddr(), id: "a1", zoneId: "z1", street: "شارع مكرم", building: "12", spot: { lat: 30.05, lng: 31.34 } };
  it("keeps the site form and the order's address text", () => {
    const f = toFile(a);
    expect(f.address).toContain("شارع مكرم");
    expect(f.lat).toBe(30.05);
    expect(fromFile(f, 0)).toEqual(a);
  });
  it("the cashier's area and location win, and its other fields survive a save", () => {
    const f = { ...toFile(a), zoneId: "z2", lat: 30.1, lng: 31.4, providerId: "fleet1", fee: 2500 };
    const back = fromFile(f, 0);
    expect(back.zoneId).toBe("z2");
    expect(back.spot).toEqual({ lat: 30.1, lng: 31.4 });
    expect(toFile(back)).toMatchObject({ providerId: "fleet1", fee: 2500, zoneId: "z2" });
  });
  it("an address the cashier typed comes in as text", () => {
    const back = fromFile({ address: "مدينة نصر عباس العقاد", area: "", notes: "", lat: null, lng: null, zoneId: "z1" }, 3);
    expect(back).toMatchObject({ id: "f3", street: "مدينة نصر عباس العقاد", zoneId: "z1", spot: null });
  });
});
