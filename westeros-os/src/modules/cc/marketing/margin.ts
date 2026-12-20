/**
 * هامش الربح بعد الخصم (مقترح التسويق، 2026-12-11): for an offer, each item it touches with its price, its cost from
 * the recipe (تكلفة الصنف في المنيو), the price the guest pays after the offer and the margin before and after, so an
 * offer that sells below cost shows in red before it is saved. Pure.
 */
import type { Promotion } from "@/data/types";

type Offer = Pick<Promotion, "type" | "value" | "target" | "bogo" | "combo">;
export interface MarginItem { id: string; categoryId: string; name: string; price: number }
export interface MarginRow { id: string; name: string; price: number; cost: number | null; after: number; marginBefore: number | null; marginAfter: number | null; /** الربح في الوحدة بعد الخصم (بالسالب = خسارة) */ profitAfter: number | null }
export interface Margins { rows: MarginRow[]; /** الكومبو: سعره، تكلفة أصنافه وهامشه */ combo: { price: number; listPrice: number; cost: number | null; margin: number | null } | null; whole: boolean }

const pct = (price: number, cost: number | null) => (cost == null || price <= 0 ? null : Math.round(((price - cost) / price) * 1000) / 10);

/** the price of one unit after the offer (an even share of «اشتري X وخد Y»; a free item is free) */
export function priceAfter(o: Offer, price: number): number {
  switch (o.type) {
    case "percent": return Math.max(0, Math.round(price * (1 - o.value / 10_000)));
    case "amount": return Math.max(0, price - o.value);
    case "bogo": {
      const buy = Math.max(1, o.bogo?.buyQty ?? 1), get = Math.max(1, o.bogo?.getQty ?? 1);
      return Math.round((price * buy + price * get * (1 - o.value / 10_000)) / (buy + get));
    }
    case "free_item": return 0;
    default: return price;
  }
}

export function promoMargins(o: Offer, items: MarginItem[], costOf: (id: string) => number | null): Margins {
  if (o.type === "free_delivery") return { rows: [], combo: null, whole: false };
  if (o.type === "combo") {
    const picked = items.filter((i) => o.combo?.itemIds.includes(i.id));
    if (!picked.length) return { rows: [], combo: null, whole: false };
    const costs = picked.map((i) => costOf(i.id));
    const cost = costs.some((c) => c == null) ? null : costs.reduce((t, c) => t! + c!, 0)!;
    return { rows: [], combo: { price: o.value, listPrice: picked.reduce((t, i) => t + i.price, 0), cost, margin: pct(o.value, cost) }, whole: false };
  }
  const t = o.target;
  const whole = !t || (!t.itemIds.length && !t.categoryIds.length);
  // خصم مبلغ على الشيك كله بيتوزع على الطلب كله، مش على كل صنف
  if (whole && o.type === "amount") return { rows: [], combo: null, whole };
  const on = whole ? items : items.filter((i) => t!.itemIds.includes(i.id) || t!.categoryIds.includes(i.categoryId));
  // نفس الصنف في أكتر من منيو (منيو لكل فرع) بيظهر مرة واحدة لو سعره وتكلفته واحدين (Saqr 2026-12-20)
  const seen = new Set<string>();
  const rows = on.filter((i) => { const k = `${i.name.trim()}|${i.price}|${costOf(i.id)}`; if (seen.has(k)) return false; seen.add(k); return true; }).map((i) => {
    const cost = costOf(i.id);
    const after = priceAfter(o, i.price);
    return { id: i.id, name: i.name, price: i.price, cost, after, marginBefore: pct(i.price, cost), marginAfter: after <= 0 ? null : pct(after, cost), profitAfter: cost == null ? null : after - cost };
  });
  return { rows, combo: null, whole };
}
