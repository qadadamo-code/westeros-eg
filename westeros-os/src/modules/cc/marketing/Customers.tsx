/**
 * الزبائن والولاء (التسويق): كل زبون بنقاطه ومستواه وزياراته، وكارته (QR بموبايله يتمسح في الكاشير).
 * الموظف زبون برضه: لو موبايله في ملف شراء الموظفين بيظهر «موظف» بخصمه ووجبة ورديته.
 */
import { guestBase } from "@/lib/site";
import { useMemo, useState } from "react";
import { Crown, Search, Users } from "lucide-react";
import { useLive } from "@/data/hooks";
import { useSession } from "@/auth/session";
import type { Customer, LoyaltyEntry, LoyaltyProgram } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { nextTier, tierFor } from "@/lib/promo";
import { Badge, Button, Dialog, EmptyState, Input, Table, type Column } from "@/ui";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { hasPhone, profileOf, type BuyProfile } from "../staffbuy/model";
import { fmtAt } from "../lib";

const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });
const KIND: Record<LoyaltyEntry["kind"], string> = { earn: "كسب", redeem: "استبدال", expire: "انتهاء", adjust: "تعديل", bonus: "مكافأة" };

/** the staff buying profiles (موبايلات الموظفين وخصمهم) */
export function useStaffProfiles(): BuyProfile[] {
  const rows = useLive("staffRequests", { where: { kind: "profile" } }).data;
  return useMemo(() => rows.filter((r) => r.status !== "cancelled").map(profileOf), [rows]);
}

/** كارت الولاء: المستوى، النقاط وقيمتها، الباقي للمستوى الجاي، وQR بالموبايل */
export function LoyaltyCard({ name, phone, points, lifetime, program, staff }: { name: string; phone: string; points: number; lifetime: number; program: LoyaltyProgram | null; staff?: BuyProfile | null }) {
  const tier = program ? tierFor(lifetime, program.tiers) : null;
  const next = program ? nextTier(lifetime, program.tiers) : null;
  const value = program ? points * program.pointValue : 0;
  const pct = next ? Math.min(100, Math.round(((lifetime - (tier?.minPoints ?? 0)) / Math.max(1, next.tier.minPoints - (tier?.minPoints ?? 0))) * 100)) : 100;
  return (
    <div className="grid gap-3">
      <div className="rounded-[22px] p-5 text-white shadow-sf-lg" style={{ background: `linear-gradient(135deg, ${tier?.color ?? "#1c1c1c"}, color-mix(in srgb, ${tier?.color ?? "#1c1c1c"} 40%, black))` }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[17px] font-bold">{name || "زبون"}</p>
            <p className="num text-[13px] opacity-80" dir="ltr">{phone}</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/30 px-3 py-1 text-[13px] font-bold"><Crown className="size-4" />{tier?.name.ar ?? "بدون مستوى"}</span>
        </div>
        <p className="mt-4 font-display text-[34px] font-semibold leading-none"><span className="num">{points.toLocaleString("en")}</span> <span className="text-[15px] opacity-80">نقطة</span></p>
        <p className="mt-1 text-[13px] opacity-80">تساوي {money(value)} خصم</p>
        {next ? (
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-white/80" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-[12px] opacity-80">فاضل <span className="num">{next.missing.toLocaleString("en")}</span> نقطة لمستوى {next.tier.name.ar}</p>
          </div>
        ) : null}
        {staff ? <p className="mt-3 rounded-xl bg-black/30 px-3 py-1.5 text-[12.5px]">موظف · خصم {staff.pct}%{staff.meal ? ` · وجبة الوردية ${money(staff.meal)}` : ""}{staff.limit ? ` · حد شهري ${money(staff.limit)}` : ""}</p> : null}
      </div>
      {tier?.perks.filter((x) => x.ar.trim()).length ? <ul className="grid gap-1 text-[13px]">{tier.perks.filter((x) => x.ar.trim()).map((x, i) => <li key={i}>✓ {x.ar}</li>)}</ul> : null}
      {phone ? (
        <div className="grid place-items-center gap-1">
          <div className="rounded-2xl bg-white p-2"><QrSvg value={phone} fg="#000" className="size-32" /></div>
          <p className="text-[12px] text-muted">يتمسح في الكاشير من «عروض وكوبونات ونقاط»</p>
        </div>
      ) : null}
    </div>
  );
}

export default function Customers() {
  const program = useLive("loyaltyPrograms").data[0] ?? null;
  const customers = useLive("customers", { orderBy: [{ field: "loyaltyPoints", dir: "desc" }] }).data;
  const staff = useStaffProfiles();
  const [q, setQ] = useState("");
  const [tierId, setTierId] = useState("all");
  // كل جدول بيكمل بزر «عرض المزيد» (Saqr 2027-01-01 22:09)
  const [shown, setShown] = useState(500);
  const [open, setOpen] = useState<Customer | null>(null);
  const ledger = useLive("loyaltyLedger", { where: { customerId: open?.id ?? "-" }, orderBy: [{ field: "createdAt", dir: "desc" }], limit: 30 }, { enabled: !!open }).data;
  const staffOf = (c: Customer) => staff.find((s) => c.phone && hasPhone(s, c.phone)) ?? null;
  const tierOf = (c: Customer) => (program ? (c.tierId ? program.tiers.find((t) => t.id === c.tierId) : null) ?? tierFor(c.lifetimePoints ?? 0, program.tiers) : null);
  const rows = customers.filter((c) => !c.mergedInto && (!q.trim() || c.name.includes(q) || c.phone.includes(q.trim())) && (tierId === "all" || (tierId === "staff" ? !!staffOf(c) : tierOf(c)?.id === tierId)));
  const cols: Column<Customer>[] = [
    { key: "name", header: "الزبون", cell: (c) => <span className="grid"><span className="font-semibold">{c.name || "—"}{staffOf(c) ? <Badge size="sm" tone="brass" className="ms-2">موظف</Badge> : null}</span><span className="num text-[12px] text-muted" dir="ltr">{c.phone}</span></span> },
    { key: "tier", header: "المستوى", cell: (c) => { const t = tierOf(c); return t ? <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold"><span className="size-2.5 rounded-full" style={{ background: t.color }} />{t.name.ar}</span> : <span className="text-muted">—</span>; } },
    { key: "pts", header: "النقاط", align: "end", cell: (c) => <span className="num font-semibold">{c.loyaltyPoints.toLocaleString("en")}</span> },
    { key: "visits", header: "الزيارات", align: "end", hideOnMobile: true, cell: (c) => <span className="num">{c.visits}</span> },
    { key: "spent", header: "إجمالي الشراء", align: "end", hideOnMobile: true, cell: (c) => <span className="num">{money(c.totalSpent)}</span> },
    { key: "last", header: "آخر زيارة", hideOnMobile: true, cell: (c) => <span className="num text-[12.5px] text-muted">{c.lastVisitAt ? fmtAt(c.lastVisitAt) : "—"}</span> },
  ];
  const owed = customers.reduce((t, c) => t + c.loyaltyPoints, 0) * (program?.pointValue ?? 0);
  return (
    <div className="grid gap-4">
      {!program?.enabled ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">برنامج الولاء مقفول. فعّله وحدد النقاط والمستويات من تبويب «الولاء» عشان الزبون يكسب نقاط مع كل فاتورة عليها موبايله.</p> : null}
      <div className="flex flex-wrap items-end gap-3">
        <Input wrapClassName="min-w-60 flex-1" icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم أو موبايل" aria-label="بحث" />
        <div className="flex flex-wrap gap-1.5">
          {[{ id: "all", name: "الكل" }, ...(program?.tiers ?? []).map((t) => ({ id: t.id, name: t.name.ar })), { id: "staff", name: "الموظفين" }].map((t) => (
            <button key={t.id} type="button" onClick={() => setTierId(t.id)} className={`h-9 rounded-full border px-3 text-[13px] font-semibold ${tierId === t.id ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-surface-2"}`}>{t.name}</button>
          ))}
        </div>
      </div>
      <ClubLink />
      <p className="text-[13px] text-muted">{customers.length.toLocaleString("en")} زبون · قيمة النقاط اللي عليهم {money(owed)}</p>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-sf-sm">
        <Table columns={cols} rows={rows.slice(0, shown)} rowKey={(c) => c.id} onRowClick={setOpen} caption="الزبائن" empty={<EmptyState compact icon={<Users />} title="مفيش زباين هنا" />} />
      </div>
      {rows.length > shown ? <div className="flex justify-center"><Button variant="secondary" onClick={() => setShown((n) => n + 500)}>عرض المزيد ({(rows.length - shown).toLocaleString("en")} زبون)</Button></div> : null}
      <Dialog open={!!open} onClose={() => setOpen(null)} title="كارت الولاء">
        {open ? (
          <div className="grid gap-3 pb-1">
            <LoyaltyCard name={open.name} phone={open.phone} points={open.loyaltyPoints} lifetime={open.lifetimePoints ?? 0} program={program} staff={staffOf(open)} />
            <ul className="grid gap-1 text-[13px]">
              {ledger.map((e) => (
                <li key={e.id} className="flex justify-between rounded-xl bg-surface-2 px-3 py-1.5">
                  <span>{KIND[e.kind]}{e.note ? ` · ${e.note}` : ""} · <span className="num">{fmtAt(e.createdAt)}</span></span>
                  <span className={`num font-semibold ${e.points < 0 ? "text-danger" : "text-ok"}`}>{e.points > 0 ? "+" : ""}{e.points}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

/** لينك نادي الولاء للزبون: يشترك بموبايله وياخد نقاط الترحيب، ويشوف نقاطه ومستواه. يتطبع QR على الفاتورة أو الترابيزة. */
function ClubLink() {
  const { restaurant } = useSession();
  if (!restaurant?.slug) return null;
  const url = `${location.origin}${guestBase()}r/${restaurant.slug}/me`;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-3">
      <div className="rounded-xl bg-white p-1.5"><QrSvg value={url} fg="#000" className="size-20" /></div>
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="text-[14px] font-semibold">لينك كارت الزبون ونادي الولاء</p>
        <p className="text-[12.5px] text-muted">الزبون يشترك بموبايله وياخد نقاط الترحيب (من تبويب الولاء)، ويشوف نقاطه ومستواه. اطبع الـQR على الفاتورة أو الترابيزة.</p>
        <a href={url} target="_blank" rel="noreferrer" className="num truncate text-[12.5px] text-primary underline" dir="ltr">{url}</a>
      </div>
    </div>
  );
}
