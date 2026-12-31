/**
 * خصم دائم للزبون (Saqr 2026-12-31): نسبة من كرت الزبون بتنزل لحالها كخصم على الشيك أول ما الزبون يتختار
 * (كاشير، كول سنتر، طلب الموقع)، ومعاها حد أقصى بالجنيه للفاتورة. ما بتنضافش فوق خصم يدوي ولا سعر موظف.
 */
import type { Customer } from "@/data/types";
import type { Units } from "@/lib/money";
import type { Db } from "@/data/hooks";
import { setBillDiscount } from "./ops";
import { recomputeCheck } from "@/data/ops";

export const CUST_REASON = "خصم دائم";
export const isCustomerDiscount = (c: { discountReason?: string | null } | null | undefined) => !!c?.discountReason?.startsWith(CUST_REASON);
export const customerReason = (c: Pick<Customer, "name">) => `${CUST_REASON}: ${c.name || "زبون"}`;

/** the discount in Units on a bill whose items (after line discounts) come to `base` */
export function customerOff(c: Pick<Customer, "discountBp" | "discountCap"> | null | undefined, base: number): Units {
  const bp = c?.discountBp ?? 0;
  if (bp <= 0 || base <= 0) return 0 as Units;
  const v = Math.round((base * Math.min(bp, 10_000)) / 10_000);
  const cap = c?.discountCap ?? 0;
  return (cap > 0 ? Math.min(v, cap) : v) as Units;
}

/** يحط الخصم الدائم على شيك جديد (كول سنتر / الموقع) لو مفيش عليه خصم تاني */
export async function applyCustomerDiscount(db: Db, checkId: string, c: Customer | null, staffId: string | null = null): Promise<boolean> {
  if (!c?.discountBp) return false;
  const check = await db.get("checks", checkId);
  if (!check || check.discount) return false;
  const orders = await db.list("orders", { where: { checkId } });
  const items = orders.length ? await db.list("orderItems", { where: { orderId: orders.map((o) => o.id) } }) : [];
  const t = await recomputeCheck(db, checkId);
  const base = (t?.subtotal ?? check.subtotal) - items.filter((i) => i.status !== "void").reduce((a, i) => a + (i.discount || 0), 0);
  const off = customerOff(c, base);
  if (off <= 0) return false;
  await setBillDiscount(db, checkId, { kind: "amount", value: off }, customerReason(c), staffId);
  return true;
}
