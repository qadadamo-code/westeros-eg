/** تاج بلون مستوى الزبون جنب اسمه (Saqr 2026-12-31): المستوى المحفوظ في كرته، وإلا من نقاطه */
import { Crown } from "lucide-react";
import type { Customer } from "@/data/types";
import { useLive } from "@/data/hooks";
import { tierFor } from "@/lib/promo/loyalty";
import { rulesOf } from "./ops";

export function useTierOf() {
  const program = useLive("loyaltyPrograms").data[0] ?? null;
  const tiers = rulesOf(program).tiers;
  return (c: Pick<Customer, "tierId" | "lifetimePoints"> | null | undefined) =>
    !c || !tiers.length ? null : (c.tierId ? tiers.find((t) => t.id === c.tierId) : null) ?? tierFor(c.lifetimePoints ?? 0, tiers);
}

export function TierCrown({ customer, withName = true }: { customer: Pick<Customer, "tierId" | "lifetimePoints"> | null | undefined; withName?: boolean }) {
  const tier = useTierOf()(customer);
  if (!tier) return null;
  const color = tier.color || "#c9a24a";
  return (
    <span className="ms-1.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 align-middle text-[11.5px] font-bold" style={{ background: `${color}26`, color }} title={tier.name.ar}>
      <Crown className="size-3.5" strokeWidth={2.6} style={{ color, fill: color }} />
      {withName ? tier.name.ar : null}
    </span>
  );
}
