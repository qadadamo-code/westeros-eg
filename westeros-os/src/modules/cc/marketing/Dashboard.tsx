/** لوحة التسويق: العروض الشغالة، استخدامها وتكلفتها هذا الشهر، كروت الهدايا المستحقة، وأكتر العروض استخداماً. */
import { useMemo } from "react";
import { BadgePercent, Gift, Ticket, TrendingUp } from "lucide-react";
import { useLive } from "@/data/hooks";
import { formatMoney, sumUnits } from "@/lib/money";
import { windowCheck } from "@/lib/promo";
import { StatTile } from "@/ui";
import { BarList, Section } from "@/modules/marketing/ui";
import { outstanding } from "./gift";

const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });

export default function Dashboard() {
  const promos = useLive("promotions").data;
  const reds = useLive("promoRedemptions", { where: { status: "redeemed" } }).data;
  const cards = useLive("giftCards").data;
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const live = promos.filter((p) => p.active && !windowCheck(p, now));
  const thisMonth = reds.filter((r) => r.createdAt.slice(0, 7) === month);
  const disc = sumUnits(thisMonth.map((r) => r.discount + r.deliveryDiscount));
  const rev = sumUnits(thisMonth.map((r) => r.revenue));
  const top = useMemo(() => {
    const by = new Map<string, number>();
    for (const r of thisMonth) if (r.promotionId) by.set(r.promotionId, (by.get(r.promotionId) ?? 0) + 1);
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ key: id, label: promos.find((p) => p.id === id)?.name.ar ?? "—", value: n }));
  }, [thisMonth, promos]);
  const cost = useMemo(() => {
    const by = new Map<string, number>();
    for (const r of thisMonth) if (r.promotionId) by.set(r.promotionId, (by.get(r.promotionId) ?? 0) + r.discount + r.deliveryDiscount);
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, v]) => ({ key: id, label: promos.find((p) => p.id === id)?.name.ar ?? "—", value: v, tone: "var(--sf-brass)" }));
  }, [thisMonth, promos]);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} icon={<BadgePercent />} label="عروض شغالة دلوقتي" value={String(live.filter((p) => p.kind === "auto").length)} sub={`${live.filter((p) => p.kind === "coupon").length} كوبون شغال`} />
        <StatTile index={1} icon={<Ticket />} label="استخدام العروض الشهر ده" value={String(thisMonth.length)} sub={`فواتير بقيمة ${money(rev)}`} />
        <StatTile index={2} tone="warn" icon={<TrendingUp />} label="تكلفة الخصومات الشهر ده" value={money(disc)} sub={rev ? `${Math.round((disc / (rev + disc)) * 1000) / 10}% من قيمة الفواتير قبل الخصم` : undefined} />
        <StatTile index={3} tone="brass" icon={<Gift />} label="كروت هدايا مستحقة" value={money(outstanding(cards))} sub={`${cards.filter((c) => c.status === "active").length} كارت شغال`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="أكتر العروض استخداماً" subtitle="الشهر ده">
          {top.length ? <BarList rows={top} /> : <p className="text-[13px] text-muted">لسه مفيش استخدام للعروض الشهر ده.</p>}
        </Section>
        <Section title="تكلفة كل عرض" subtitle="الخصم اللي اتدى الشهر ده">
          {cost.length ? <BarList rows={cost} format={money} /> : <p className="text-[13px] text-muted">لسه مفيش خصومات من العروض الشهر ده.</p>}
        </Section>
      </div>
      <p className="text-[12.5px] text-muted">قبل ما تحفظ أي عرض، شوف «هامش الربح بعد الخصم» تحت الفورم: بيحسب من تكلفة الوصفة وبيعلّم بالأحمر الصنف اللي هيتباع بأقل من تكلفته.</p>
    </div>
  );
}
