/**
 * تقارير التوصيل ونقاط المندوبين (Saqr 2026-12-11، التوصيل مرحلة 4):
 * أوقات كل مرحلة، الطلبات المتأخرة، المناطق، ساعات الذروة، القنوات والتطبيقات، وترتيب المندوبين بالنقاط.
 */
import { feeBasis } from "@/modules/cc/finance/delivery";
import type { Order } from "@/data/types";

export type ROrder = Pick<Order, "id" | "number" | "openedAt" | "driverId" | "deliveryStatus" | "dispatch" | "delivery" | "deliveryFee" | "channelId" | "mode">;
const mins = (a?: string | null, b?: string | null) => (a && b ? (Date.parse(b) - Date.parse(a)) / 60_000 : null);
const ok = (m: number | null, max = 240): m is number => m != null && m >= 0 && m <= max;
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/** وقت كل مرحلة بالدقيقة: المطبخ (فتح ← جاهز)، الانتظار (جاهز ← استلام)، الطريق (استلام ← تسليم)، والإجمالي */
export function stageOf(o: ROrder) {
  const d = o.dispatch;
  const kitchen = mins(o.openedAt, d?.readyAt);
  const wait = mins(d?.readyAt, d?.pickedUpAt);
  const road = mins(d?.pickedUpAt, d?.deliveredAt);
  const total = mins(o.openedAt, d?.deliveredAt);
  return { kitchen: ok(kitchen) ? kitchen : null, wait: ok(wait) ? wait : null, road: ok(road, 180) ? road : null, total: ok(total, 300) ? total : null };
}

export function stageAverages(orders: ROrder[]) {
  const done = orders.filter((o) => o.deliveryStatus === "delivered");
  const s = done.map(stageOf);
  const pick = (k: keyof ReturnType<typeof stageOf>) => avg(s.map((x) => x[k]).filter((x): x is number => x != null));
  return { delivered: done.length, kitchen: pick("kitchen"), wait: pick("wait"), road: pick("road"), total: pick("total") };
}

/** متأخر: الإجمالي عدّى الوعد (promisedAt) لو متسجل، وإلا عدّى `lateMin` دقيقة */
export function lateOrders(orders: ROrder[], lateMin: number) {
  return orders.filter((o) => o.deliveryStatus === "delivered").map((o) => {
    const t = stageOf(o).total;
    const promise = mins(o.openedAt, o.dispatch?.promisedAt);
    const limit = ok(promise) && promise > 0 ? promise : lateMin;
    return { o, total: t, over: t != null ? Math.round(t - limit) : null };
  }).filter((x) => x.over != null && x.over > 0).sort((a, b) => (b.over ?? 0) - (a.over ?? 0));
}

export function byZone(orders: ROrder[]) {
  const m = new Map<string, { area: string; orders: number; road: number[]; total: number[]; fees: number }>();
  for (const o of orders) {
    const area = (o.delivery?.area || "من غير منطقة").trim();
    const z = m.get(area) ?? { area, orders: 0, road: [], total: [], fees: 0 };
    z.orders++;
    z.fees += feeBasis(o);
    const s = stageOf(o);
    if (s.road != null) z.road.push(s.road);
    if (s.total != null) z.total.push(s.total);
    m.set(area, z);
  }
  return [...m.values()].map((z) => ({ area: z.area, orders: z.orders, road: avg(z.road), total: avg(z.total), fees: z.fees })).sort((a, b) => b.orders - a.orders);
}

/** عدد الطلبات بكل ساعة (بتوقيت الجهاز) */
export function byHour(orders: ROrder[]) {
  const h = Array.from({ length: 24 }, () => 0);
  for (const o of orders) h[new Date(o.openedAt).getHours()]++;
  return h;
}

export function byChannel(orders: ROrder[], name: (o: ROrder) => string) {
  const m = new Map<string, { name: string; orders: number; fees: number }>();
  for (const o of orders) {
    const n = name(o);
    const x = m.get(n) ?? { name: n, orders: 0, fees: 0 };
    x.orders++;
    x.fees += feeBasis(o);
    m.set(n, x);
  }
  return [...m.values()].sort((a, b) => b.orders - a.orders);
}

/** نقاط المندوب: 10 لكل تسليم، +5 لو في الوقت، −5 لو متأخر، ونجوم التقييم ×2.
 *  تقييمات الزبائن (Saqr 2026-12-27): لما rate موجود (نقاط سؤال المندوب بالأوزان + اللي اتحمّله بموافقة المدير) بيحل محل النجوم ×2 */
export const POINTS = { delivered: 10, onTime: 5, late: -5, star: 2 } as const;
export function driverPoints(orders: ROrder[], driverId: string, lateMin: number, stars: Map<string, number>, rate?: Map<string, number>) {
  const mine = orders.filter((o) => o.driverId === driverId && o.deliveryStatus === "delivered");
  const late = new Set(lateOrders(mine, lateMin).map((x) => x.o.id));
  let pts = 0, starSum = 0, rated = 0;
  for (const o of mine) {
    pts += POINTS.delivered + (late.has(o.id) ? POINTS.late : POINTS.onTime);
    const s = stars.get(o.id);
    if (s) { pts += rate ? rate.get(o.id) ?? 0 : s * POINTS.star; starSum += s; rated++; }
  }
  return { delivered: mine.length, late: late.size, points: Math.max(0, pts), rating: rated ? Math.round((starSum / rated) * 10) / 10 : null };
}
