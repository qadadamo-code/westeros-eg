import { describe, expect, it } from "vitest";
import { byHour, byZone, driverPoints, lateOrders, stageAverages, type ROrder } from "./reports";

const t = (m: number) => new Date(Date.UTC(2026, 11, 11, 18, 0) + m * 60_000).toISOString();
const o = (id: string, p: { ready: number; pick: number; drop: number; area?: string; driver?: string; promise?: number }): ROrder => ({
  id, number: 1, openedAt: t(0), driverId: p.driver ?? "d1", deliveryStatus: "delivered", deliveryFee: 2000, channelId: null, mode: "delivery",
  delivery: { area: p.area ?? "مدينة نصر" } as never,
  dispatch: { readyAt: t(p.ready), pickedUpAt: t(p.pick), deliveredAt: t(p.drop), promisedAt: p.promise != null ? t(p.promise) : null } as never,
});

describe("delivery reports", () => {
  const list = [o("a", { ready: 12, pick: 15, drop: 35 }), o("b", { ready: 20, pick: 30, drop: 70, area: "التجمع", promise: 45 })];
  it("averages each stage", () => {
    expect(stageAverages(list)).toEqual({ delivered: 2, kitchen: 16, wait: 7, road: 30, total: 53 });
  });
  it("lists late orders against the promise", () => {
    const late = lateOrders(list, 60);
    expect(late.map((x) => x.o.id)).toEqual(["b"]);
    expect(late[0].over).toBe(25);
  });
  it("groups by zone and hour", () => {
    expect(byZone(list).map((z) => z.area)).toEqual(["مدينة نصر", "التجمع"].sort((x, y) => (x === "مدينة نصر" ? -1 : y === "مدينة نصر" ? 1 : 0)));
    expect(byHour(list).reduce((a, b) => a + b, 0)).toBe(2);
  });
  it("scores drivers", () => {
    const p = driverPoints(list, "d1", 60, new Map([["a", 5]]));
    expect(p).toEqual({ delivered: 2, late: 1, points: 10 + 5 + 10 + 10 - 5, rating: 5 });
  });
});
