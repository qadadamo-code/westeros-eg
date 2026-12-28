/**
 * وين يظهر الخيار (Saqr 2026-12-28): every side option can be hidden from the kitchen, the cashier or the customer. A hidden
 * option still deducts its stock and counts in the cost and the price; it is only left off that screen or paper.
 * - cashier: not listed in the options sheet; inside a required group, or when it is a default, it is picked by itself.
 * - kitchen: left off the KDS and the kitchen tickets.
 * - customer: left off the order site and the receipt.
 * The kitchen and customer marks are stamped on the order line when it is added, so every screen reads them from the line.
 */
import type { MfgLists } from "@/data/productionTypes";
import type { Modifier, OrderItemModifier } from "@/data/types";
import { allSideOptions, type SideOpt } from "./sideOptions";

export type ShowTo = "kitchen" | "cashier" | "customer";
export const SHOW_TO: { key: ShowTo; label: string }[] = [
  { key: "kitchen", label: "المطبخ" },
  { key: "cashier", label: "الكاشير" },
  { key: "customer", label: "الزبون" },
];

/** is the option shown there? (missing = shown) */
export const shownTo = (o: Pick<SideOpt, "show"> | null | undefined, a: ShowTo) => o?.show?.[a] !== false;

type Lists = Pick<MfgLists, "sideOptions" | "sideOptionsByBranch"> | null | undefined;

/** the modifier ids hidden from one screen */
export function hiddenMods(lists: Lists, mods: Pick<Modifier, "id" | "sideOptionId">[], a: ShowTo): Set<string> {
  const off = new Set(allSideOptions(lists).filter((o) => !shownTo(o, a)).map((o) => o.id));
  return new Set(off.size ? mods.filter((m) => m.sideOptionId && off.has(m.sideOptionId)).map((m) => m.id) : []);
}

/** the marks a line's option carries (kitchen / customer) */
export function hideMarks(lists: Lists, mods: Pick<Modifier, "id" | "sideOptionId">[]): Map<string, ("kitchen" | "customer")[]> {
  const byId = new Map(allSideOptions(lists).filter((o) => o.show).map((o) => [o.id, o]));
  const out = new Map<string, ("kitchen" | "customer")[]>();
  if (!byId.size) return out;
  for (const m of mods) {
    const o = m.sideOptionId ? byId.get(m.sideOptionId) : undefined;
    if (!o) continue;
    const h = (["kitchen", "customer"] as const).filter((a) => !shownTo(o, a));
    if (h.length) out.set(m.id, h);
  }
  return out;
}

/** a line's options stamped with where they are hidden */
export const stampHide = (lists: Lists, src: Pick<Modifier, "id" | "sideOptionId">[], mods: OrderItemModifier[]): OrderItemModifier[] => {
  const marks = hideMarks(lists, src);
  return marks.size ? mods.map((m) => (marks.has(m.modifierId) ? { ...m, hide: marks.get(m.modifierId) } : m)) : mods;
};

/** the options of a line that one screen shows */
export const shownMods = <M extends { hide?: string[] | null }>(mods: M[], a: "kitchen" | "customer"): M[] => (mods.some((m) => m.hide?.includes(a)) ? mods.filter((m) => !m.hide?.includes(a)) : mods);
