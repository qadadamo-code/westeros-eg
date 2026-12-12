import { describe, expect, it } from "vitest";
import { spotOf } from "./accept";
import { zoneFor } from "@/modules/delivery/geo";

describe("customer location", () => {
  it("reads coordinates from the map link in address notes", () => {
    expect(spotOf("جنب الصيدلية 📍 https://maps.google.com/?q=30.06123,31.33456")).toEqual({ lat: 30.06123, lng: 31.33456 });
    expect(spotOf("من غير لينك")).toBeNull();
    expect(spotOf(null)).toBeNull();
  });
  it("finds the zone whose drawn boundary holds the point", () => {
    const sq = (id: string, a: number, b: number, sort: number) => ({ id, sort, active: true, hours: null, geometry: { kind: "polygon" as const, points: [{ lat: a, lng: a }, { lat: a, lng: b }, { lat: b, lng: b }, { lat: b, lng: a }] } });
    const zones = [sq("outer", 0, 10, 2), sq("inner", 4, 6, 1)];
    expect(zoneFor({ lat: 5, lng: 5 }, zones)?.id).toBe("inner");
    expect(zoneFor({ lat: 2, lng: 2 }, zones)?.id).toBe("outer");
    expect(zoneFor({ lat: 20, lng: 20 }, zones)).toBeNull();
  });
});
