/**
 * لينك متابعة التوصيل للزبون (Saqr 2026-12-11، المرحلة 2): /r/:slug/d/:orderId بيتبعت على واتساب ببلاش (wa.me)،
 * والزبون يشوف مرحلة طلبه، الوقت المتوقع، المندوب ومكانه، كود التسليم، وبعد ما يستلم يقيّم.
 */
import { guestBase } from "@/lib/site";
import type { Repo } from "@/data/repo";
import type { Order } from "@/data/types";

export type TrackStage = "received" | "kitchen" | "ready" | "on_way" | "arrived" | "delivered" | "void";
export interface TrackInfo {
  number: number;
  stage: TrackStage;
  openedAt: string;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  etaAt: string | null;
  due: number;
  total: number;
  branch: { name: unknown; phone: string; mapUrl: string } | null;
  driver: { name: string; phone: string | null } | null;
  position: { lat: number; lng: number; at: string } | null;
  door: { lat: number; lng: number } | null;
  otp: string | null;
  rated: boolean;
}

export const trackUrl = (slug: string, orderId: string, origin = typeof location !== "undefined" ? location.origin : "") =>
  `${origin}${guestBase()}r/${slug}/d/${orderId}`;

const intl = (phone: string) => phone.replace(/\D/g, "").replace(/^0/, "20");
/** رسالة واتساب جاهزة للزبون: الكاشير أو المشرف أو المندوب بيدوس «ابعت» من موبايله */
export const trackWa = (phone: string, restaurant: string, number: number, url: string) =>
  `https://wa.me/${intl(phone)}?text=${encodeURIComponent(`أهلًا من ${restaurant} 👋\nطلبك رقم ${number} اتسجل.\nتابع طلبك والمندوب لحد باب البيت من هنا:\n${url}`)}`;

type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };
const clientOf = (repo: Repo) => (repo as unknown as { client?: Rpc }).client ?? null;

/** نسخة التجربة على الجهاز بتحسبها من البيانات المحلية بنفس قواعد السيرفر */
export function trackOf(o: Order, x: { items: { status: string }[]; total: number; paid: number; driver?: { name: string; phone?: string } | null; rated: boolean }): TrackInfo {
  const live = x.items.filter((i) => i.status !== "void");
  const done = live.filter((i) => i.status === "ready" || i.status === "served").length;
  const fresh = live.filter((i) => i.status === "new").length;
  const stage: TrackStage = o.status === "void" ? "void"
    : o.deliveryStatus === "delivered" ? "delivered"
    : o.deliveryStatus === "picked_up" ? (o.dispatch?.arrivedAt ? "arrived" : "on_way")
    : live.length && done === live.length ? "ready"
    : live.length && fresh < live.length ? "kitchen" : "received";
  const moving = stage === "on_way" || stage === "arrived";
  return {
    number: o.number, stage, openedAt: o.openedAt, pickedUpAt: o.dispatch?.pickedUpAt ?? null, deliveredAt: o.dispatch?.deliveredAt ?? null, etaAt: o.dispatch?.etaAt ?? null,
    due: Math.max(0, x.total - x.paid), total: x.total, branch: null,
    driver: x.driver && (moving || stage === "delivered") ? { name: x.driver.name.split(" ")[0], phone: stage === "delivered" ? null : x.driver.phone ?? null } : null,
    position: null, door: o.delivery?.lat != null && o.delivery?.lng != null ? { lat: o.delivery.lat, lng: o.delivery.lng } : null,
    otp: moving ? o.dispatch?.otp ?? null : null, rated: x.rated,
  };
}

export async function deliveryTrack(repo: Repo, slug: string, orderId: string): Promise<TrackInfo | null> {
  const c = clientOf(repo);
  if (c) {
    const { data, error } = await c.rpc("guest_delivery_track", { p_slug: slug, p_order_id: orderId });
    if (error) throw new Error(error.message);
    return data as TrackInfo | null;
  }
  const o = await repo.get("orders", orderId);
  if (!o || o.mode !== "delivery") return null;
  const items = await repo.list("orderItems", { where: { orderId } });
  const chk = o.checkId ? await repo.get("checks", o.checkId) : null;
  const d = o.driverId ? await repo.get("finDocs", o.driverId) : null;
  const rated = (await repo.list("guestFeedback")).some((f) => f.orderId === orderId);
  return trackOf(o, { items, total: chk?.total ?? 0, paid: chk?.paid ?? 0, driver: d ? { name: d.name, phone: (d.data as { phone?: string }).phone } : null, rated });
}

/** تقييم التوصيل: بيتسجل في تقييمات الزبائن (guest_feedback) على الطلب، مرة واحدة */
export async function rateDelivery(repo: Repo, slug: string, orderId: string, stars: number, comment: string): Promise<void> {
  const c = clientOf(repo);
  if (c) {
    const { error } = await c.rpc("guest_feedback_submit", { p_slug: slug, p_check_id: null, p_order_id: orderId, p_stars: stars, p_comment: comment, p_tags: ["delivery"] });
    if (error) throw new Error(error.message);
    return;
  }
  const o = await repo.get("orders", orderId);
  if (!o || (await repo.list("guestFeedback")).some((f) => f.orderId === orderId)) return;
  await repo.insert("guestFeedback", { branchId: o.branchId, checkId: o.checkId, orderId, tableId: null, stars: Math.max(1, Math.min(5, stars)), tags: ["delivery"], comment: comment.slice(0, 500) } as never);
}
