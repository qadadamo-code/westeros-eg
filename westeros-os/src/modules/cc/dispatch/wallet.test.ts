import { describe, expect, it } from "vitest";
import { major } from "@/lib/money";
import { allowanceFor, cashLevel, etaAt, roadMinutes, roadStats, walletOf } from "./wallet";

const row = (id: string, driverId: string, stage: string, due: number, open = true, fee = 0) => ({ o: { id, number: Number(id), driverId, deliveryFee: fee, delivery: null }, stage, due, open });

describe("محفظة المندوب", () => {
  it("بتجمع الفواتير اللي سلّمها ولسه مفتوحة بس، وتخصم نصيبه", () => {
    const rows = [row("1", "d", "delivered", major(100), true, major(20)), row("2", "d", "road", major(50)), row("3", "d", "delivered", major(70), false), row("4", "x", "delivered", major(30))];
    const w = walletOf(rows, "d", (o) => (o.deliveryFee ? major(10) : 0));
    expect(w.cash).toBe(major(100));
    expect(w.keep).toBe(major(10));
    expect(w.net).toBe(major(90));
    expect(w.orders.map((r) => r.o.id)).toEqual(["1"]);
  });
  it("الفاتورة المدفوعة بغير الكاش ولسه مفتوحة: خدمتها لصالح المندوب", () => {
    const rows = [row("1", "d", "delivered", major(100), true, major(20)), row("2", "d", "delivered", 0, true, major(20)), row("3", "d", "delivered", 0, false, major(20))];
    const w = walletOf(rows, "d", (o) => (o.deliveryFee ? major(10) : 0));
    expect(w.prepaid.map((r) => r.o.id)).toEqual(["2"]);
    expect(w.keep).toBe(major(20));
    expect(w.balance).toBe(major(80));
  });
  it("حد الكاش", () => {
    expect(cashLevel(major(500), 0)).toBe("ok");
    expect(cashLevel(major(850), 1000)).toBe("near");
    expect(cashLevel(major(1000), 1000)).toBe("over");
  });
});

describe("بدل التوصيل", () => {
  const d = (at: string, to: { lat: number; lng: number } | null = null) => ({ deliveredAt: at, to });
  it("لكل طلب ولكل يوم", () => {
    const list = [d("2026-12-10T10:00:00Z"), d("2026-12-10T12:00:00Z"), d("2026-12-11T10:00:00Z")];
    expect(allowanceFor({ mode: "order", value: 5 }, list, null)).toBe(major(15));
    expect(allowanceFor({ mode: "day", value: 50 }, list, null)).toBe(major(100));
    expect(allowanceFor({ mode: "none", value: 5 }, list, null)).toBe(0);
  });
  it("لكل كيلو من الفرع", () => {
    const shop = { lat: 30.05, lng: 31.3 };
    const v = allowanceFor({ mode: "km", value: 2 }, [d("2026-12-10T10:00:00Z", { lat: 30.05 + 0.009, lng: 31.3 })], shop);
    expect(v).toBeGreaterThan(major(1.9));
    expect(v).toBeLessThan(major(2.1));
  });
});

describe("وقت الوصول المتوقع", () => {
  const o = (area: string, pick: string, drop: string, ready?: string) => ({ delivery: { area, zoneId: null } as never, deliveryStatus: "delivered" as const, dispatch: { pickedUpAt: pick, deliveredAt: drop, readyAt: ready ?? null } as never });
  it("متوسط الطريق لكل منطقة وانتظار المندوب", () => {
    const s = roadStats([o("الحي السابع", "2026-12-10T10:00:00Z", "2026-12-10T10:20:00Z", "2026-12-10T09:56:00Z"), o("الحي السابع", "2026-12-10T11:00:00Z", "2026-12-10T11:30:00Z"), o("مكرم", "2026-12-10T11:00:00Z", "2026-12-10T11:10:00Z")]);
    expect(s.byArea.get("الحي السابع")).toBe(25);
    expect(s.all).toBe(20);
    expect(s.wait).toBe(4);
    expect(roadMinutes({ delivery: { area: "الحي السابع" } as never }, s, null)).toBe(25);
    expect(roadMinutes({ delivery: { area: "جديدة" } as never }, s, null)).toBe(20);
  });
  it("حسب المرحلة", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    expect(etaAt("road", { now, dueAt: null, pickedUpAt: "2026-12-11T11:50:00Z", road: 20, wait: 5 })).toBe("2026-12-11T12:10:00.000Z");
    expect(etaAt("kitchen", { now, dueAt: "2026-12-11T12:10:00Z", pickedUpAt: null, road: 20, wait: 5 })).toBe("2026-12-11T12:35:00.000Z");
    expect(etaAt("delivered", { now, dueAt: null, pickedUpAt: null, road: 20, wait: 5 })).toBeNull();
  });
});
