import { describe, expect, it } from "vitest";
import { splitShort, tripAlerts, tripStage, TRANSPORT_DEFAULT } from "./transport";
import type { StockRequest } from "@/data/types";

const trip = { driverId: "d", driverName: "سواق", assignedBy: null, assignedAt: "2026-12-28T10:00:00Z", code: "1234" };
const req = (t: Partial<typeof trip> & Record<string, unknown>, lines = [{ itemId: "a", name: { ar: "أ", en: "a" }, qty: 10, unit: "كجم", sentQty: 10 }]) =>
  ({ id: "r", status: "sent", receivedAt: null, lines, trip: { ...trip, ...t } }) as unknown as StockRequest;

describe("رقابة سواق التوريد", () => {
  it("knows the stage of the trip", () => {
    expect(tripStage(req({}))).toBe("load");
    expect(tripStage(req({ loadedAt: "2026-12-28T10:05:00Z" }))).toBe("road");
    expect(tripStage(req({ loadedAt: "x", handedAt: "y" }))).toBe("handed");
  });
  it("splits a short receipt by the driver's count", () => {
    const l = { itemId: "a", sentQty: 10 };
    expect(splitShort(l, 10, null)).toBeNull();
    expect(splitShort(l, 8, null)).toEqual({ by: "store", onDriver: 0, onStore: 2 });
    // counted 9 at loading, 6 arrived: 3 on the driver, 1 on the warehouse
    expect(splitShort(l, 6, { ...trip, loaded: { a: 9 } })).toEqual({ by: "driver", onDriver: 3, onStore: 1 });
    // counted 7, 7 arrived: all 3 on the warehouse
    expect(splitShort(l, 7, { ...trip, loaded: { a: 7 } })).toEqual({ by: "store", onDriver: 0, onStore: 3 });
  });
  it("raises late, stopped and silent-location alerts on the road", () => {
    const now = new Date("2026-12-28T11:30:00Z").getTime();
    const r = req({ loadedAt: "2026-12-28T10:00:00Z", stopSince: "2026-12-28T11:00:00Z" });
    const kinds = tripAlerts(r, { ...TRANSPORT_DEFAULT, on: true }, "2026-12-28T11:00:00Z", now).map((a) => a.kind);
    expect(kinds).toEqual(["late", "stop", "gps"]);
    expect(tripAlerts(req({}), { ...TRANSPORT_DEFAULT, on: true }, null, now)).toEqual([]);
  });
});
