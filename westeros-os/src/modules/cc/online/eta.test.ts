import { describe, expect, it } from "vitest";
import { etaFor, etaRange, DRIVER_PICKUP_MIN } from "./shopKit";
import { travelMinutes } from "@/modules/delivery/geo";

describe("online ETA (Saqr 2026-12-26)", () => {
  const branch = { lat: 30.0626, lng: 31.3417 }, door = { lat: 30.075, lng: 31.36 };
  it("pickup is the prep time only", () => expect(etaFor({ mode: "takeaway", prep: 18, branch, to: door })).toBe(18));
  it("delivery = prep + ride by distance + driver pickup", () =>
    expect(etaFor({ mode: "delivery", prep: 18, branch, to: door })).toBe(18 + travelMinutes(branch, door, 22) + DRIVER_PICKUP_MIN));
  it("without a location the area's time stands in for the ride", () =>
    expect(etaFor({ mode: "delivery", prep: 15, zone: { etaMin: 20, etaMax: 30 } })).toBe(15 + 20 + DRIVER_PICKUP_MIN));
  it("shows a 10-minute window rounded to 5", () => expect(etaRange(41)).toBe("45–55"));
});
