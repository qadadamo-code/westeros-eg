/** كارتي (صفحتي): كارت الولاء للموظف بنقاطه ومستواه، وخصم الشراء ووجبة الوردية اللي اتصرفت الشهر ده. */
import { useLive } from "@/data/hooks";
import { formatMoney } from "@/lib/money";
import { Card, CardHeader } from "@/ui";
import { UtensilsCrossed } from "lucide-react";
import { hasPhone, profileOf } from "../staffbuy/model";
import { LoyaltyCard } from "./Customers";

const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });

export function MyCard({ memberId, name }: { memberId: string; name: string }) {
  const [row] = useLive("staffRequests", { where: { kind: "profile", memberId }, limit: 1 }).data;
  const profile = row ? profileOf(row) : null;
  const phone = profile?.phones[0] ?? "";
  const program = useLive("loyaltyPrograms").data[0] ?? null;
  const customers = useLive("customers", { where: phone ? { phone } : { phone: "-" } }, { enabled: !!phone }).data;
  const me = customers.find((c) => profile && hasPhone(profile, c.phone)) ?? null;
  const month = new Date().toISOString().slice(0, 7);
  const used = useLive("staffRequests", { where: { kind: "request", memberId, status: "used" } }).data.filter((r) => r.createdAt.slice(0, 7) === month);
  const disc = used.reduce((t, r) => t + (Number((r.data as { discount?: number }).discount) || 0), 0);
  const meal = used.reduce((t, r) => t + (Number((r.data as { meal?: number }).meal) || 0), 0);
  return (
    <div className="grid gap-4">
      <LoyaltyCard name={me?.name || name} phone={phone} points={me?.loyaltyPoints ?? 0} lifetime={me?.lifetimePoints ?? 0} program={program} staff={profile?.on ? profile : null} />
      {!phone ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">موبايلك مش متسجل في ملف شراء الموظفين. الإدارة تضيفه من الموارد البشرية ← ملفك.</p> : !me ? <p className="text-[13px] text-muted">النقاط بتبدأ تتحسب أول ما تشتري من الكاشير بموبايلك.</p> : null}
      {profile?.on ? (
        <Card>
          <CardHeader icon={<UtensilsCrossed />} title="خصمي ووجباتي الشهر ده" />
          <div className="grid grid-cols-3 gap-3 p-4 pt-0 text-center">
            <div><p className="text-[12.5px] text-muted">مرات الشراء</p><p className="num text-[20px] font-bold">{used.length}</p></div>
            <div><p className="text-[12.5px] text-muted">الخصم</p><p className="num text-[20px] font-bold">{money(disc)}</p></div>
            <div><p className="text-[12.5px] text-muted">وجبات الوردية</p><p className="num text-[20px] font-bold">{money(meal)}</p></div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
