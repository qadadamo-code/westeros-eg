/** أكواد النقاط (Saqr 2026-12-17): مين حوّل نقاطه لكود، كام نقطة وبكام، اتستخدم ولا لسه، وفين. */
import { useMemo, useState } from "react";
import { Coins, Search, TicketPercent } from "lucide-react";
import { useLive } from "@/data/hooks";
import type { LoyaltyEntry, PromoRedemption } from "@/data/types";
import { formatMoney, sumUnits } from "@/lib/money";
import { Badge, EmptyState, Input, Money, Segmented, StatTile, Table, type Column } from "@/ui";
import { fmtAt } from "../lib";

const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });
const CHANNEL: Record<string, string> = { pos: "الكاشير", online: "أونلاين", qr: "QR الطاولة", delivery: "دليفري", kiosk: "كشك" };
type Row = { e: LoyaltyEntry; code: string; use: PromoRedemption | null; state: "used" | "open" | "expired" };

export default function PointsCodes() {
  const entries = useLive("loyaltyLedger", { where: { rewardId: "points-code" }, orderBy: [{ field: "at", dir: "desc" }] }).data;
  const uses = useLive("promoRedemptions", { where: { rewardId: "points-code" } }).data;
  const customers = useLive("customers").data;
  const checkIds = [...new Set(uses.map((u) => u.checkId).filter((x): x is string => !!x))];
  const checks = useLive("checks", { where: { id: checkIds.length ? checkIds : ["-"] } }, { enabled: checkIds.length > 0 }).data;
  const branches = useLive("branches").data;
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | Row["state"]>("all");
  const now = new Date().toISOString();

  const all: Row[] = useMemo(
    () =>
      entries.map((e) => {
        const code = e.note.replace(/^code:/, "");
        const use = uses.filter((u) => u.code === code && u.status !== "voided").sort((a, b) => (a.status === "redeemed" ? -1 : 1) - (b.status === "redeemed" ? -1 : 1))[0] ?? null;
        return { e, code, use, state: use?.status === "redeemed" ? "used" : e.expiresAt && e.expiresAt < now ? "expired" : "open" };
      }),
    [entries, uses, now],
  );
  const nameOf = (id: string) => customers.find((c) => c.id === id);
  const rows = all.filter((r) => (f === "all" || r.state === f) && (!q.trim() || r.code.includes(q.trim().toUpperCase()) || nameOf(r.e.customerId)?.name.includes(q.trim()) || nameOf(r.e.customerId)?.phone?.includes(q.trim())));
  const sum = (s: Row["state"]) => sumUnits(all.filter((r) => r.state === s).map((r) => r.e.spend));

  const cols: Column<Row>[] = [
    { key: "code", header: "الكود", cell: (r) => <span className="num font-semibold" dir="ltr">{r.code}</span> },
    {
      key: "who",
      header: "الزبون",
      cell: (r) => {
        const c = nameOf(r.e.customerId);
        return (
          <span className="grid text-[13px]">
            <span className="font-semibold">{c?.name || "—"}</span>
            {c?.phone ? <span className="num text-[12px] text-muted" dir="ltr">{c.phone}</span> : null}
          </span>
        );
      },
    },
    { key: "pts", header: "النقاط", align: "end", cell: (r) => <span className="num">{(-r.e.points).toLocaleString("en")}</span> },
    { key: "val", header: "القيمة", align: "end", cell: (r) => <Money value={r.e.spend} className="font-semibold" /> },
    { key: "at", header: "اتعمل", hideOnMobile: true, cell: (r) => <span className="num text-[12.5px] text-muted">{fmtAt(r.e.at)}</span> },
    { key: "exp", header: "صالح لحد", hideOnMobile: true, cell: (r) => <span className="num text-[12.5px] text-muted">{r.e.expiresAt ? fmtAt(r.e.expiresAt).split(" ")[0] : "—"}</span> },
    {
      key: "st",
      header: "الحالة",
      cell: (r) => (
        <Badge size="sm" tone={r.state === "used" ? "ok" : r.state === "expired" ? "danger" : r.use ? "warn" : "neutral"}>
          {r.state === "used" ? "اتستخدم" : r.state === "expired" ? "انتهى" : r.use ? "على فاتورة مفتوحة" : "لسه"}
        </Badge>
      ),
    },
    {
      key: "where",
      header: "اتستخدم فين",
      hideOnMobile: true,
      cell: (r) => {
        if (!r.use) return <span className="text-muted">—</span>;
        const ch = checks.find((c) => c.id === r.use!.checkId);
        const br = branches.find((b) => b.id === ch?.branchId);
        return (
          <span className="grid text-[12.5px]">
            <span>
              {CHANNEL[r.use.channel] ?? r.use.channel}
              {br ? ` · ${typeof br.name === "string" ? br.name : br.name.ar}` : ""}
            </span>
            <span className="num text-muted">
              {ch?.receiptNo ? `إيصال ${ch.receiptNo} · ` : ""}
              {fmtAt(r.use.at)}
            </span>
          </span>
        );
      },
    },
  ];

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<TicketPercent />} label="أكواد اتعملت" value={all.length.toLocaleString("en")} sub={`${sumUnits(all.map((r) => -r.e.points)).toLocaleString("en")} نقطة`} />
        <StatTile index={1} tone="ok" label="اتستخدمت" help="قيمة الأكواد اللي اتستخدمت = نقاطها × قيمة النقطة." value={money(sum("used"))} sub={`${all.filter((r) => r.state === "used").length} كود`} />
        <StatTile index={2} icon={<Coins />} label="لسه مستخدمتش" help="قيمة الأكواد اللي لسه سارية ومستخدمتش = نقاطها × قيمة النقطة." value={money(sum("open"))} sub={`${all.filter((r) => r.state === "open").length} كود`} />
        <StatTile index={3} tone="warn" label="انتهت" help="قيمة الأكواد اللي انتهت من غير ما تستخدم." value={money(sum("expired"))} sub={`${all.filter((r) => r.state === "expired").length} كود`} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Input wrapClassName="min-w-60 flex-1" icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="الكود أو اسم الزبون أو موبايله" aria-label="بحث" />
        <Segmented
          value={f}
          label="الحالة"
          onChange={(v) => setF(v)}
          options={[
            { value: "all", label: "الكل" },
            { value: "open", label: "لسه" },
            { value: "used", label: "اتستخدم" },
            { value: "expired", label: "انتهى" },
          ]}
        />
      </div>
      <p className="text-[13px] text-muted">الكاشير بيحوّل نقاط الزبون لكود من شريط النقاط على الفاتورة. الكود لمرة واحدة، صالح ٩٠ يوم، ويتمسح عند الكاشير من «عروض وكوبونات ونقاط» من غير صلاحية.</p>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-sf-sm">
        <Table columns={cols} rows={rows} rowKey={(r) => r.e.id} caption="أكواد النقاط" empty={<EmptyState compact icon={<TicketPercent />} title="مفيش أكواد نقاط لسه" />} />
      </div>
    </div>
  );
}
