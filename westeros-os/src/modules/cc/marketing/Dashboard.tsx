/** لوحة التسويق: العروض الشغالة، استخدامها وتكلفتها هذا الشهر، كروت الهدايا المستحقة، وأكتر العروض استخداماً. */
import { useMemo } from "react";
import { BadgePercent, Coins, Gift, MessageSquareHeart, Ticket, TrendingUp, UtensilsCrossed } from "lucide-react";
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
  const program = useLive("loyaltyPrograms").data[0] ?? null;
  const customers = useLive("customers").data;
  const ledger = useLive("loyaltyLedger", { gte: { createdAt: `${month}-01T00:00:00.000Z` } }).data;
  const orders = useLive("orders", { gte: { createdAt: `${month}-01T00:00:00.000Z` } }).data;
  const staffUsed = useLive("staffRequests", { where: { kind: "request", status: "used" } }).data.filter((r) => r.createdAt.slice(0, 7) === month);
  const earned = ledger.filter((e) => e.points > 0).reduce((t, e) => t + e.points, 0);
  const spentPts = -ledger.filter((e) => e.kind === "redeem").reduce((t, e) => t + e.points, 0);
  const rewards = orders.filter((o) => o.reward);
  const rewardsUsed = rewards.filter((o) => o.reward?.usedAt).length;
  const staffDisc = staffUsed.reduce((t, r) => t + (Number((r.data as { discount?: number }).discount) || 0), 0);
  const staffMeal = staffUsed.reduce((t, r) => t + (Number((r.data as { meal?: number }).meal) || 0), 0);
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
        <StatTile index={1} icon={<Ticket />} label="استخدام العروض الشهر ده" help="عدد الفواتير اللي اتطبق عليها عرض أو كوبون الشهر ده، وتحته قيمتها بعد الخصم." value={String(thisMonth.length)} sub={`فواتير بقيمة ${money(rev)}`} />
        <StatTile index={2} tone="warn" icon={<TrendingUp />} label="تكلفة الخصومات الشهر ده" help="مجموع خصومات العروض والكوبونات في فواتير الشهر. النسبة = الخصم ÷ (قيمة الفواتير + الخصم)." value={money(disc)} sub={rev ? `${Math.round((disc / (rev + disc)) * 1000) / 10}% من قيمة الفواتير قبل الخصم` : undefined} />
        <StatTile index={3} tone="brass" icon={<Gift />} label="كروت هدايا مستحقة" help="مجموع الرصيد الباقي على كروت الهدايا الشغالة (التزام على المطعم)." value={money(outstanding(cards))} sub={`${cards.filter((c) => c.status === "active").length} كارت شغال`} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={4} tone="brass" icon={<Coins />} label="نقاط اتكسبت الشهر ده" help="مجموع النقاط اللي الزباين كسبوها من الفواتير الشهر ده." value={earned.toLocaleString("en")} sub={program?.enabled ? `اتستبدل ${spentPts.toLocaleString("en")} نقطة` : "برنامج الولاء مقفول"} />
        <StatTile index={5} icon={<Coins />} label="قيمة النقاط اللي على الزباين" help="مجموع نقاط كل الزباين × قيمة النقطة في برنامج الولاء." value={money(customers.reduce((t, c) => t + c.loyaltyPoints, 0) * (program?.pointValue ?? 0))} sub={`${customers.filter((c) => c.loyaltyPoints > 0).length} زبون معاه نقاط`} />
        <StatTile index={6} icon={<MessageSquareHeart />} label="مكافآت استطلاع الصالة" value={String(rewards.length)} sub={`اتستخدم منها ${rewardsUsed} الشهر ده`} />
        <StatTile index={7} tone="warn" icon={<UtensilsCrossed />} label="خصم الموظفين ووجبات الوردية" help="مجموع خصم الموظفين على فواتيرهم + تكلفة وجبات الوردية الشهر ده." value={money(staffDisc + staffMeal)} sub={`خصم ${money(staffDisc)} · وجبات ${money(staffMeal)}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="أكتر العروض استخداماً" subtitle="الشهر ده">
          {top.length ? <BarList rows={top} /> : <p className="text-[13px] text-muted">لسه مفيش استخدام للعروض الشهر ده.</p>}
        </Section>
        <Section title="تكلفة كل عرض" subtitle="الخصم اللي اتدى الشهر ده">
          {cost.length ? <BarList rows={cost} format={money} /> : <p className="text-[13px] text-muted">لسه مفيش خصومات من العروض الشهر ده.</p>}
        </Section>
      </div>
      <p className="text-[12.5px] text-muted">مكافأة استطلاع الصالة بتتظبط من اعدادات التشغيل ← الصالة ← الإعدادات، وكودها بيتمسح QR في الكاشير من خانة الكوبون. خصم الموظفين ووجبة الوردية بيتظبطوا من ملف كل موظف في الموارد البشرية.</p>
      <p className="text-[12.5px] text-muted">قبل ما تحفظ أي عرض، شوف «هامش الربح بعد الخصم» تحت الفورم: بيحسب من تكلفة الوصفة وبيعلّم بالأحمر الصنف اللي هيتباع بأقل من تكلفته.</p>
    </div>
  );
}
