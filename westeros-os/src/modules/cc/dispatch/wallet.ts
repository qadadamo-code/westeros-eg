/**
 * تطوير التوصيل، المرحلة 1 (Saqr 2026-12-11): محفظة المندوب (الكاش اللي معاه)، بدل التوصيل بتاعه، ووقت الوصول المتوقع.
 * كله pure علشان يتختبر.
 */
import type { Order } from "@/data/types";
import { major, type Units } from "@/lib/money";
import { straightKm } from "@/modules/cc/finance/delivery";

/* ───────── المحفظة ───────── */

export interface WalletRow { o: Pick<Order, "id" | "number" | "driverId" | "deliveryFee" | "delivery"> & { dispatch?: { deliveredAt?: string | null } | null; openedAt?: string }; stage: string; due: number; open: boolean }

/**
 * الكاش اللي مع المندوب دلوقتي: فواتير طلباته اللي سلّمها ولسه مفتوحة (حصّلها ولسه ما ورّدهاش).
 * `share` = نصيبه من رسوم التوصيل حسب نظام تحاسب طريقة التوصيل؛ بياخده من الفلوس قبل ما يورّد.
 * Saqr 2026-12-16: الصافي لكل فاتورة بعد خصم التوصيل. والطلب المدفوع بغير الكاش: الكاشير يقدر يدفع للمندوب خدمته قبل ما
 * يخرج ويقفل الفاتورة، ولو الفاتورة فضلت مفتوحة (مدفوعة كلها) خدمتها بتتحسب لصالح المندوب اللي خدها وبتتقفل وقت التوريد.
 * `prepaid` = الفواتير دي.
 */
export function walletOf<R extends WalletRow>(rows: R[], driverId: string, share: (o: R["o"]) => number = () => 0, opts?: { out?: boolean }) {
  // Saqr 2026-12-22: التوريد ما كانش بيطلّع فلوس لأن المندوبين ما بيعلّموش «اتسلّم»؛ في التوريد بنحسب كمان الطلبات الجاهزة/في الطريق
  // المربوطة عليه وفاتورتها مفتوحة (out). المحفظة في شاشة المندوب والمشرف زي ما هي.
  // Saqr 2026-12-26 21:31: التوريد مربوط باسم المندوب، أول ما يتعيّن الطلب بيدخل حسابه حتى لو لسه في المطبخ
  const ok = (st: string) => st === "delivered" || !!opts?.out;
  const mine = rows.filter((r) => r.o.driverId === driverId && ok(r.stage) && r.open);
  const held = mine.filter((r) => r.due > 0);
  const prepaid = mine.filter((r) => r.due <= 0);
  const cash = held.reduce((a, r) => a + r.due, 0);
  const keep = [...held, ...prepaid].reduce((a, r) => a + Math.max(0, share(r.o)), 0);
  /** موجب = المندوب يورّد، سالب = الكاشير يدفعله */
  const balance = cash - keep;
  return { cash: cash as Units, keep: keep as Units, net: Math.max(0, balance) as Units, balance: balance as Units, orders: held, prepaid };
}

/** حد الكاش: 0 = من غير حد. بيرجع "over" لو عدّاه، "near" من 80% */
export function cashLevel(cash: number, maxPounds: number): "ok" | "near" | "over" {
  const max = major(Math.max(0, maxPounds || 0));
  if (!max) return "ok";
  if (cash >= max) return "over";
  return cash >= max * 0.8 ? "near" : "ok";
}

/* ───────── بدل التوصيل ───────── */

export interface Allowance {
  /** none = مفيش · order = مبلغ لكل طلب · km = لكل كيلو (من الفرع للزبون) · day = ثابت لكل يوم شغل فيه */
  mode: "none" | "order" | "km" | "day";
  /** بالجنيه */
  value: number;
}
export const ALLOWANCE_LABEL: Record<Allowance["mode"], string> = { none: "مفيش بدل", order: "مبلغ لكل طلب", km: "مبلغ لكل كيلو", day: "مبلغ ثابت لكل يوم" };
export const allowanceOf = (a: Partial<Allowance> | null | undefined): Allowance => ({ mode: a?.mode ?? "none", value: Math.max(0, Number(a?.value) || 0) });

/** بدل المندوب عن طلبات اتسلمت (كل طلب فيه تاريخ التسليم ولوكيشن الزبون لو موجود) */
export function allowanceFor(a: Allowance, delivered: { deliveredAt: string; to: { lat: number; lng: number } | null }[], shop: { lat: number; lng: number } | null): Units {
  if (a.mode === "none" || !a.value || !delivered.length) return 0 as Units;
  if (a.mode === "order") return major(a.value * delivered.length);
  if (a.mode === "day") return major(a.value * new Set(delivered.map((d) => d.deliveredAt.slice(0, 10))).size);
  const km = delivered.reduce((s, d) => s + (shop && d.to ? straightKm(shop, d.to) : 0), 0);
  return major(Math.round(a.value * km * 100) / 100);
}

/* ───────── وقت الوصول المتوقع ───────── */

export interface RoadStats {
  /** متوسط الطريق (من الاستلام للتسليم) لكل منطقة، بالدقيقة */
  byArea: Map<string, number>;
  /** متوسط الطريق لكل الطلبات */
  all: number | null;
  /** متوسط انتظار المندوب بعد ما الطلب يجهز */
  wait: number | null;
}
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const mins = (a: string | null | undefined, b: string | null | undefined) => (a && b ? (Date.parse(b) - Date.parse(a)) / 60_000 : NaN);
export const areaKey = (o: Pick<Order, "delivery">) => o.delivery?.zoneId || (o.delivery?.area ?? "").trim();

/** من آخر طلبات اتسلمت: متوسط الطريق لكل منطقة ومتوسط انتظار المندوب. أوقات غريبة (أقل من دقيقة أو أكتر من 3 ساعات) بتتشال */
export function roadStats(orders: Pick<Order, "delivery" | "dispatch" | "deliveryStatus">[]): RoadStats {
  const per = new Map<string, number[]>();
  const all: number[] = [];
  const wait: number[] = [];
  for (const o of orders) {
    if (o.deliveryStatus !== "delivered") continue;
    const m = mins(o.dispatch?.pickedUpAt, o.dispatch?.deliveredAt);
    if (m >= 1 && m <= 180) {
      all.push(m);
      const k = areaKey(o);
      if (k) per.set(k, [...(per.get(k) ?? []), m]);
    }
    const w = mins(o.dispatch?.readyAt, o.dispatch?.pickedUpAt);
    if (w >= 0 && w <= 120) wait.push(w);
  }
  return { byArea: new Map([...per].map(([k, v]) => [k, avg(v.slice(-30))!])), all: avg(all.slice(-60)), wait: avg(wait.slice(-60)) };
}

/** دقايق الطريق المتوقعة لطلب: متوسط منطقته، وإلا من المسافة (3 دقايق لكل كيلو + 5)، وإلا المتوسط العام، وإلا وقت المنطقة المكتوب */
export function roadMinutes(o: Pick<Order, "delivery">, stats: RoadStats | null, shop: { lat: number; lng: number } | null, zoneEta?: { etaMin: number; etaMax: number } | null): number {
  const k = areaKey(o);
  const known = k && stats ? stats.byArea.get(k) : undefined;
  if (known) return known;
  const to = o.delivery?.lat != null && o.delivery?.lng != null ? { lat: o.delivery.lat, lng: o.delivery.lng } : null;
  if (shop && to) return Math.round(straightKm(shop, to) * 3 + 5);
  if (stats?.all) return stats.all;
  if (zoneEta?.etaMin) return Math.round((zoneEta.etaMin + (zoneEta.etaMax || zoneEta.etaMin)) / 2);
  return 20;
}

/**
 * وقت الوصول المتوقع (ISO) حسب مرحلة الطلب: في المطبخ = وقت ما يجهز + انتظار المندوب + الطريق؛ جاهز = دلوقتي + الانتظار + الطريق؛
 * في الطريق = وقت الاستلام + الطريق (ولو عدّاه، دلوقتي + 3 دقايق).
 */
export function etaAt(stage: string, x: { now: number; dueAt: string | null; pickedUpAt: string | null; road: number; wait: number | null }): string | null {
  const min = 60_000;
  if (stage === "delivered" || stage === "new") return null;
  if (stage === "road") {
    const t = (x.pickedUpAt ? Date.parse(x.pickedUpAt) : x.now) + x.road * min;
    return new Date(Math.max(t, x.now + 3 * min)).toISOString();
  }
  const ready = stage === "kitchen" && x.dueAt ? Math.max(Date.parse(x.dueAt), x.now) : x.now;
  return new Date(ready + ((x.wait ?? 5) + x.road) * min).toISOString();
}
export const minsLeft = (iso: string | null, now: number) => (iso ? Math.max(0, Math.round((Date.parse(iso) - now) / 60_000)) : null);
