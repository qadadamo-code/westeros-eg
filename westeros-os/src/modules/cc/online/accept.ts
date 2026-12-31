/**
 * قبول طلب أونلاين عند الكاشير: نفس طريقة الكول سنتر. الزبون بيتلاقي برقمه (أو بيتسجل)، الطلب بيتفتح على قناة التوصيل أو
 * التيك أواي بأسعارها، بخصم أول طلب لو مفعّل، وبيتبعت للمطبخ؛ والدفع عند الاستلام زي أي طلب توصيل.
 */
import { applyCustomerDiscount } from "@/modules/pos/customerDiscount";
import type { Db } from "@/data/hooks";
import type { Customer, DeliveryInfo, Discount, MenuCategory, MenuItem, Modifier, OnlineOrder } from "@/data/types";
import type { OnlineSetup } from "@/data/productionTypes";
import type { SalesChannelDef } from "@/data/channels";
import { major, type Units } from "@/lib/money";
import { nowIso } from "@/lib/time";
import { addLine, loadTicket, openTicket, sendToKitchen, setBillDiscount, setTicketMeta } from "@/modules/pos/ops";
import { dineInfo, unitPrice, zoneFeeFor } from "./setup";
import { clientOf } from "@/modules/cc/print/station";

export interface AcceptMenu {
  cats: MenuCategory[];
  /** the items at the channel's price level */
  items: MenuItem[];
  /** the options at the channel's price level */
  mods: Modifier[];
  /** every menu item (boxes and their parts) */
  all: MenuItem[];
}

/** the lines the till can still make: items and options no longer on sale are left out (and counted) */
export function rebuildLines(oo: Pick<OnlineOrder, "lines">, menu: Pick<AcceptMenu, "items" | "mods">) {
  let missed = 0;
  const lines: { item: MenuItem; modifiers: Modifier[]; qty: number; notes: string }[] = [];
  for (const l of oo.lines) {
    const item = menu.items.find((i) => i.id === l.itemId);
    if (!item) { missed++; continue; }
    const modifiers: Modifier[] = [];
    for (const x of l.mods ?? []) {
      const m = menu.mods.find((mm) => mm.id === x.id);
      if (!m) { missed++; continue; }
      for (let k = 0; k < Math.max(1, Math.min(20, x.qty || 1)); k++) modifiers.push(m);
    }
    lines.push({ item, modifiers, qty: l.qty, notes: l.notes ?? "" });
  }
  return { lines, missed };
}

export const firstOrderDiscount = (s: OnlineSetup): Discount | null =>
  !s.firstOrder.on || !(s.firstOrder.value > 0) ? null
    : s.firstOrder.kind === "amount" ? { kind: "amount", value: major(s.firstOrder.value) } : { kind: "percent", rate: Math.min(10_000, Math.round(s.firstOrder.value * 100)) };

/** إحداثيات الزبون من لينك الخريطة اللي موقع الأونلاين بيضيفه في ملاحظات العنوان («📍 https://maps.google.com/?q=lat,lng»). */
export function spotOf(notes: string | null | undefined): { lat: number; lng: number } | null {
  const m = /[?&]q=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(notes ?? "");
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** طلب دفعه بتحويل (إنستاباي / محفظة / فودافون كاش): الكاشير لازم يشوف الوصل قبل القبول */
export const isTransfer = (oo: Pick<OnlineOrder, "note" | "receipt">) => !!oo.receipt || /💳 دفع بتحويل/.test(oo.note);

/** طلب واحد بيتقبل مرة واحدة (Saqr 2026-12-31: الكاشير ومساعد الإدخال قبلوه بنفس الوقت واتسجل مرتين):
 *  the first screen turns «new» into «accepted» on the server in one step; the other is told it was already taken */
async function claim(db: Db, oo: OnlineOrder, staffId: string | null): Promise<boolean> {
  const client = clientOf(db);
  if (!client) {
    const cur = await db.get("onlineOrders", oo.id);
    if (cur && cur.status !== "new") return false;
    await db.update("onlineOrders", oo.id, { status: "accepted", handledBy: staffId, handledAt: nowIso() });
    return true;
  }
  const { data, error } = await client.from("online_orders").update({ status: "accepted", handled_by: staffId, handled_at: nowIso() }).eq("id", oo.id).eq("status", "new").select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

export async function acceptOnline(db: Db, oo: OnlineOrder, ctx: { menu: AcceptMenu; channel: SalesChannelDef | null; setup: OnlineSetup; staffId: string | null }) {
  const { lines, missed } = rebuildLines(oo, ctx.menu);
  if (!lines.length) throw new Error("ولا صنف من الطلب متاح دلوقتي");
  if (!(await claim(db, oo, ctx.staffId))) throw new Error("الطلب ده اتقبل من جهاز تاني");
  try {
    return await build(db, oo, ctx, lines, missed);
  } catch (e) {
    // nothing was opened for it: back to «new» so it can be accepted again
    await db.update("onlineOrders", oo.id, { status: "new", handledBy: null, handledAt: null }).catch(() => undefined);
    throw e;
  }
}

async function build(db: Db, oo: OnlineOrder, ctx: { menu: AcceptMenu; channel: SalesChannelDef | null; setup: OnlineSetup; staffId: string | null }, lines: ReturnType<typeof rebuildLines>["lines"], missed: number) {
  // الزبون برقمه
  const [found] = await db.list("customers", { where: { phone: oo.customer.phone }, limit: 1 });
  const addr: DeliveryInfo | null = oo.mode === "delivery" && oo.address
    ? { address: oo.address.address, area: oo.address.area, notes: oo.address.notes, lat: spotOf(oo.address.notes)?.lat ?? null, lng: spotOf(oo.address.notes)?.lng ?? null, zoneId: oo.address.zoneId, fee: oo.address.fee }
    : null;
  let customer: Customer | null = found ?? null;
  const prior = customer ? (await db.list("orders", { where: { customerId: customer.id }, limit: 1 })).length : 0;
  if (!customer) {
    customer = await db.insert("customers", { phone: oo.customer.phone, name: oo.customer.name, email: null, visits: 0, lastVisitAt: null, totalSpent: 0 as Units, loyaltyPoints: 0, tags: ["online"], notes: "", birthday: null, addresses: addr ? [addr] : [] });
  } else if (addr && !customer.addresses.some((a) => a.address === addr.address)) {
    await db.update("customers", customer.id, { addresses: [addr, ...customer.addresses].slice(0, 30), ...(customer.name ? {} : { name: oo.customer.name }) });
  }
  const sub = lines.reduce((a, l) => a + unitPrice(l.item, l.modifiers.map((m) => ({ m, qty: 1 }))) * l.qty, 0);
  let fee = 0;
  if (addr?.zoneId) {
    const z = await db.get("deliveryZones", addr.zoneId);
    fee = z ? zoneFeeFor(z, sub) : oo.address?.fee ?? 0;
  }
  // الطلب المحلي من الترابيزة: بيتفتح صالة على الترابيزة لو اسمها متعرف في الفرع
  const dine = dineInfo(oo.note);
  const table = dine?.table ? (await db.list("tables", oo.branchId ? { where: { branchId: oo.branchId } } : {})).find((x) => x.label.trim() === dine.table) ?? null : null;
  const { check, order } = await openTicket(db, {
    mode: dine ? "dine_in" : oo.mode, pickup: !dine && oo.mode === "takeaway", tableIds: table ? [table.id] : [], guests: 1, customerId: customer.id, deliveryFee: fee, delivery: addr,
    pickupAt: null, source: "online", channelId: ctx.channel?.id ?? null, driverId: null,
  });
  for (const l of lines) await addLine(db, { orderId: order.id, checkId: check.id, items: [], tableId: null }, { item: l.item, modifiers: l.modifiers, qty: l.qty, notes: l.notes, seat: null, course: 1, separate: true }, ctx.menu.cats, ctx.menu.all);
  const disc = prior === 0 ? firstOrderDiscount(ctx.setup) : null;
  if (disc) await setBillDiscount(db, check.id, disc, "خصم أول طلب أونلاين", ctx.staffId);
  else await applyCustomerDiscount(db, check.id, customer, ctx.staffId).catch(() => false); // خصم دائم (Saqr 2026-12-31)
  const t = await loadTicket(db, check.id);
  if (t) {
    const note = [
      dine ? `محلي ${oo.code}${dine.table ? ` · ترابيزة ${dine.table}` : ""}` : `أونلاين ${oo.code}`,
      isTransfer(oo) ? "الدفع: تحويل (الوصل اتراجع)" : dine ? (oo.payment === "card" ? "الدفع: كارت عند الكاشير" : "الدفع: كاش عند الكاشير") : oo.payment === "card" ? "الدفع: كارت عند الاستلام" : "الدفع: كاش عند الاستلام",
      oo.coupon ? `كوبون: ${oo.coupon}` : "",
      missed ? `${missed} صنف/اختيار مش متاح اتشال` : "",
      dine ? dine.rest : oo.note,
    ].filter(Boolean).join(" · ");
    await setTicketMeta(db, t, { note });
    await sendToKitchen(db, t, undefined, { background: true });
  }
  await db.update("onlineOrders", oo.id, { status: "accepted", orderId: order.id, checkId: check.id, handledBy: ctx.staffId, handledAt: nowIso() });
  return { checkId: check.id, number: order.number, missed, firstOrder: !!disc };
}

export async function rejectOnline(db: Db, oo: OnlineOrder, reason: string, staffId: string | null) {
  await db.update("onlineOrders", oo.id, { status: "rejected", reason: reason.trim().slice(0, 200), handledBy: staffId, handledAt: nowIso() });
}
