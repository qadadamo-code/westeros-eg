/** نظام الصالة (Saqr 2026-11-29): one setup per branch, inside the branch's printing setup (اعدادات التشغيل > الصالة). Pure. */
import type { HallSetup, HallSystem, MfgLists, Order, OrderItem } from "@/data/types";
import { printOf } from "../print/setup";

export const HALL_LABEL: Record<HallSystem, string> = { self: "خدمة ذاتية", semi: "خدمة شبه ذاتية", full: "خدمة كاملة" };

export const DEFAULT_HALL: HallSetup = {
  // خدمة كاملة = what the cashier did before (it picks the table)
  system: "full",
  pagers: { on: false, numbers: [] },
  queue: { on: false, title: "الطلبات الجاهزة", sound: "bell", theme: "dark", info: "", images: [] },
  qr: {
    on: false,
    title: "طلبك",
    welcome: "هنبلغك أول ما طلبك يجهز",
    survey: { on: true, questions: ["الأكل عجبك؟", "السرعة كانت كويسة؟", "تنصح بينا صحابك؟"] },
    googleUrl: "",
    reward: { on: false, kind: "pct", value: 10, days: 30, note: "خصم على طلبك الجاي" },
  },
};

export function hallOf(lists: Pick<MfgLists, "printing" | "printingByBranch"> | null | undefined, branchId?: string | null): HallSetup {
  const h = printOf(lists, branchId).hall ?? {};
  return {
    system: h.system ?? DEFAULT_HALL.system,
    pagers: { ...DEFAULT_HALL.pagers, ...(h.pagers ?? {}) },
    queue: { ...DEFAULT_HALL.queue, ...(h.queue ?? {}) },
    qr: {
      ...DEFAULT_HALL.qr,
      ...(h.qr ?? {}),
      survey: { ...DEFAULT_HALL.qr.survey, ...(h.qr?.survey ?? {}) },
      reward: { ...DEFAULT_HALL.qr.reward, ...(h.qr?.reward ?? {}) },
    },
  };
}

/** the cashier picks the table only in خدمة كاملة; in the other two the order has no table (semi: the waiter places it) */
export const cashierPicksTable = (h: HallSetup) => h.system === "full";
/** a self-service dine-in order needs a pager number when pagers are on */
export const needsPager = (h: HallSetup) => h.system === "self" && h.pagers.on && h.pagers.numbers.length > 0;

/** pagers still with a customer: on an order not void whose lines are not all handed over */
export function busyPagers(orders: Pick<Order, "id" | "pager" | "status">[], items: Pick<OrderItem, "orderId" | "status">[], except?: string | null): Set<string> {
  const out = new Set<string>();
  for (const o of orders) {
    if (!o.pager || o.status === "void" || o.id === except) continue;
    const live = items.filter((i) => i.orderId === o.id && i.status !== "void");
    if (!live.length || live.some((i) => i.status !== "served")) out.add(o.pager);
  }
  return out;
}

/** where a self-service order is for the queue screen and the customer page */
export type PickupStage = "received" | "preparing" | "ready" | "picked";
export function pickupStage(items: Pick<OrderItem, "status">[]): PickupStage {
  const live = items.filter((i) => i.status !== "void");
  if (!live.length) return "received";
  if (live.every((i) => i.status === "served")) return "picked";
  if (live.every((i) => i.status === "ready" || i.status === "served")) return "ready";
  return live.some((i) => i.status !== "new") ? "preparing" : "received";
}

/** the customer's page for an order (QR on the receipt) */
export const pickupUrl = (orderId: string, origin = typeof location !== "undefined" ? location.origin : "") => `${origin}${import.meta.env.BASE_URL ?? "/"}p/${orderId}`.replace(/([^:])\/\/+/g, "$1/");
