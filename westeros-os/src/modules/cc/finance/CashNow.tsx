/**
 * الفلوس والورديات دلوقتي (Saqr 2026-12-23): بدل «خطوات الإقفال» في الحسابات. لكل فرع وإجمالي الفروع: الكاش المتوقع
 * في صناديق الكاشير (الورديات المفتوحة، زي اللي الكاشير شايفه)، الكاش في الخزائن والبنوك من الحسابات، وورديات اليوم
 * الشغالة والمنتهية، والضغط على الوردية بيفتح تفاصيلها كاملة (تقرير X أو Z).
 */
import { useMemo, useState } from "react";
import { Banknote, ClipboardList, Landmark, Vault } from "lucide-react";
import type { Shift } from "@/data/types";
import { useLive } from "@/data/hooks";
import { useSession } from "@/auth/session";
import { workDayOf, workDayRange } from "@/lib/workDay";
import type { Units } from "@/lib/money";
import { buildZ, driverFeesOf, withDriverFees, zToUnits, type ZReportU } from "@/modules/pos/sale";
import { ZReportView } from "@/modules/pos/components/ZReportView";
import { methodsOf } from "./delivery";
import { zMethodNames } from "./payMethods";
import { BOX_LINK } from "./posSync";
import { movement } from "./tree";
import { Badge, Card, Dialog } from "@/ui";
import { fmt, GroupTitle } from "./ui";
import { useFinance } from "./useFinance";

const time = (iso: string | null) => (iso ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");

export function CashNow({ branchId }: { branchId: string | null }) {
  const fin = useFinance();
  const { restaurant } = useSession();
  const day = workDayOf();
  const since = workDayRange(day).from;
  const all = useLive("shifts").data;
  const shifts = useMemo(() => all.filter((s) => (!branchId || s.branchId === branchId) && (s.status === "open" || (s.closedAt ?? "") >= since)).sort((a, b) => a.openedAt.localeCompare(b.openedAt)), [all, branchId, since]);
  const openIds = shifts.filter((s) => s.status === "open").map((s) => s.id);
  const receipts = useLive("receipts", { where: { shiftId: openIds.length ? openIds : ["-"] } }, { enabled: openIds.length > 0 }).data;
  const moves = useLive("cashMovements", { where: { shiftId: openIds.length ? openIds : ["-"] } }, { enabled: openIds.length > 0 }).data;
  const checkIds = [...new Set(receipts.filter((r) => r.kind === "SC").map((r) => r.checkId))];
  const feeOrders = useLive("orders", { where: { checkId: checkIds.length ? checkIds : ["-"], mode: "delivery" } }, { enabled: checkIds.length > 0 }).data;
  const finRow = useLive("finSettings").data[0];
  const members = useLive("memberships").data;
  const who = (id: string | null) => (id ? members.find((m) => m.id === id)?.name ?? "—" : "—");

  /** تقرير كل وردية: المفتوحة X محسوب دلوقتي، والمقفولة Z المحفوظ */
  const reports = useMemo(() => {
    const methods = methodsOf((finRow?.data ?? {}) as never);
    const m = new Map<string, ZReportU | null>();
    for (const s of shifts) {
      if (s.status !== "open") { m.set(s.id, (s.zReport as unknown as ZReportU | null) ?? null); continue; }
      try {
        const rs = receipts.filter((r) => r.shiftId === s.id);
        const mv = moves.filter((x) => x.shiftId === s.id);
        m.set(s.id, withDriverFees(zToUnits(buildZ(s as Shift, rs, mv, null)), driverFeesOf(rs, feeOrders, methods)));
      } catch {
        m.set(s.id, null);
      }
    }
    return m;
  }, [shifts, receipts, moves, feeOrders, finRow]);

  /** أرصدة الخزائن والبنوك من الحسابات (صناديق الكاشير ليها رقمها من الوردية) */
  const money = useMemo(() => {
    const mv = movement(fin.entries, {});
    return fin.accounts.filter((a) => a.postable && a.active && ["cash", "bank", "wallet"].includes(a.kind) && a.linkType !== BOX_LINK).map((a) => { const t = mv.get(a.id); return { a, balance: (t ? t.debit - t.credit : 0) as Units }; });
  }, [fin.accounts, fin.entries]);

  const branches = useMemo(() => {
    const ids = new Set<string>([...shifts.map((s) => s.branchId ?? ""), ...money.filter((x) => x.a.branchId).map((x) => x.a.branchId!)]);
    return [...ids].filter((id) => !branchId || id === branchId);
  }, [shifts, money, branchId]);
  const rowsOf = (b: string | null) => {
    const ss = shifts.filter((s) => b == null || (s.branchId ?? "") === b);
    const box = ss.filter((s) => s.status === "open").reduce((t, s) => t + (reports.get(s.id)?.cash.expected ?? 0), 0);
    const ms = money.filter((x) => b == null ? !branchId || x.a.branchId === branchId || !x.a.branchId : x.a.branchId === b);
    const cash = ms.filter((x) => x.a.kind === "cash").reduce((t, x) => t + x.balance, 0);
    const bank = ms.filter((x) => x.a.kind !== "cash").reduce((t, x) => t + x.balance, 0);
    return { ss, box, cash, bank, ms };
  };
  const [view, setView] = useState<Shift | null>(null);
  const vz = view ? reports.get(view.id) ?? null : null;

  const block = (title: string, b: string | null) => {
    const r = rowsOf(b);
    return (
      <Card key={title} className="grid gap-3 p-4">
        <div className="text-[15.5px] font-bold">{title}</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Stat icon={<Banknote className="size-4" />} label="المتوقع في صناديق الكاشير" value={fmt(r.box)} sub={`${r.ss.filter((s) => s.status === "open").length} وردية شغالة`} />
          <Stat icon={<Vault className="size-4" />} label="الكاش في الخزائن" value={fmt(r.cash)} sub="من الحسابات" />
          <Stat icon={<Landmark className="size-4" />} label="البنوك والمحافظ" value={fmt(r.bank)} sub="من الحسابات" />
        </div>
        {b != null && r.ms.length ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {r.ms.filter((x) => x.balance).map((x) => <span key={x.a.id}>{x.a.name.ar}: <span className="num font-semibold text-ink" dir="ltr">{fmt(x.balance)}</span></span>)}
          </div>
        ) : null}
        {b != null && r.ss.length ? (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {r.ss.map((s) => { const z = reports.get(s.id); return (
              <button key={s.id} type="button" onClick={() => setView(s as Shift)} className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-start text-[14px] hover:bg-surface-2">
                <ClipboardList className="size-4 text-muted" />
                <div className="min-w-0 flex-1"><div className="font-semibold">{s.device}{s.zNumber ? <span className="num ms-2 text-[12.5px] text-muted" dir="ltr">Z{s.zNumber}</span> : null}</div><div className="text-[12.5px] text-muted">{who(s.openedBy)} · <span className="num">{time(s.openedAt)} ← {s.closedAt ? time(s.closedAt) : "شغالة"}</span></div></div>
                {z ? <span className="grid text-end"><span className="num font-semibold" dir="ltr">{fmt(z.sales.total - z.returns.total)}</span><span className="text-[12px] text-muted">{s.status === "open" ? "في الدرج" : "اتعدّ"} <span className="num" dir="ltr">{fmt(s.status === "open" ? z.cash.expected : (z.cash.counted ?? z.cash.expected))}</span></span></span> : null}
                {s.status === "open" ? <Badge size="sm" tone="primary">شغالة</Badge> : <Badge size="sm" tone="ok">منتهية</Badge>}
              </button>
            ); })}
          </div>
        ) : null}
      </Card>
    );
  };

  return (
    <section className="grid gap-2.5">
      <GroupTitle>الفلوس والورديات دلوقتي</GroupTitle>
      {branches.length > 1 ? block("إجمالي الفروع", null) : null}
      {branches.map((b) => block(fin.branchName(b || null), b))}
      {!branches.length ? <Card className="p-4 text-[13.5px] text-muted">ما فيه ورديات النهارده ولا خزائن متعرفة.</Card> : null}
      <Dialog open={!!view} onClose={() => setView(null)} size="md" title={view ? `وردية ${view.device}${view.zNumber ? ` · Z${view.zNumber}` : ""} · ${who(view.openedBy)}` : ""}>
        {view && vz && restaurant ? (
          <div className="mx-auto w-fit shadow-sf-lg"><ZReportView z={vz} kind={view.status === "open" ? "X" : "Z"} zNumber={view.zNumber} restaurant={restaurant.name} cashier={who(view.openedBy)} lang="ar" categoryName={(id) => id} methodNames={zMethodNames((finRow?.data ?? {}) as never, view.branchId)} /></div>
        ) : <p className="text-[13.5px] text-muted">ما فيه تقرير للوردية دي.</p>}
      </Dialog>
    </section>
  );
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="grid gap-0.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted">{icon}{label}</span>
      <span className="num text-[20px] font-bold" dir="ltr">{value}</span>
      {sub ? <span className="text-[12px] text-muted">{sub}</span> : null}
    </div>
  );
}
