/**
 * تسويات الشركات (Saqr 2026-12-11): per company: what it owes (posted + bills not posted yet), aging, its orders in a
 * period with the expected commission / fees, a WhatsApp statement before collecting, matching its Excel statement by
 * order code, and recording the payout / collection in one click (./settle).
 */
import DeliveryFees from "../finance/DeliveryFees";
import { useEffect, useMemo, useRef, useState } from "react";
import { useExcelRight } from "../useAccess";
import { AlertTriangle, Bike, FileSpreadsheet, HandCoins, MessageCircle, Smartphone, Wallet } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { Units } from "@/lib/money";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, Input, Segmented, Switch, useToast } from "@/ui";
import { MoneyInput } from "@/modules/marketing/ui";
import { Head } from "../Help";
import { readTable, sheetCode, sheetNumber } from "../xlsx";
import { AccountSelect, addDays, fmt, today } from "../finance/ui";
import { useFinance } from "../finance/useFinance";
import { major } from "@/lib/money";
import { APP_MODE_LABEL, CYCLE_LABEL, aging, commissionOf, costPerOrder, fleetFee, matchStatement, partsOf, partsText, type MatchRow, type Partner } from "./model";
import { MONTHLY_FROM, partnerOrders, recordPartnerPayment, recordSettlement, settledTotal, type PartnerOrder } from "./settle";
import { usePartnerDebts, usePartners } from "./usePartnerDebts";

const STATUS: Record<MatchRow["status"], { label: string; tone: "ok" | "warn" | "danger" | "info" }> = {
  ok: { label: "مطابق", tone: "ok" }, diff: { label: "فرق مبلغ", tone: "danger" }, missing_ours: { label: "عندهم بس", tone: "warn" }, missing_theirs: { label: "عندنا بس", tone: "info" },
};

export default function Settlements({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const list = usePartners().filter((p) => p.receivableId || p.active);
  const [id, setId] = useState("");
  const [kind, setKind] = useState<Partner["kind"]>("app");
  const [bump, setBump] = useState(0);
  const debts = usePartnerDebts(list, bump);
  const shown = list.filter((x) => x.kind === kind);
  const p = shown.find((x) => x.id === id) ?? shown[0];
  const [from, setFrom] = useState(addDays(today(), -7));
  const [to, setTo] = useState(today());
  const [orders, setOrders] = useState<PartnerOrder[] | null>(null);
  const [theirs, setTheirs] = useState<{ code: string; total: number }[] | null>(null);
  const [pay, setPay] = useState(false);
  const [payOut, setPayOut] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const xlsOk = useExcelRight("import");
  const { toast } = useToast();

  useEffect(() => {
    if (!p) return;
    let live = true;
    setOrders(null);
    void partnerOrders(db, p, from, to).then((o) => live && setOrders(o)).catch(() => live && setOrders([]));
    return () => { live = false; };
  }, [db, p?.id, from, to, bump]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = p ? debts.get(p.id) : undefined;
  const gross = (orders ?? []).reduce((a, o) => a + o.total, 0);
  const comm = p && p.kind === "app" ? commissionOf(p, orders ?? []) : null;
  const fees = p && p.kind === "fleet" ? (orders ?? []).reduce((a, o) => a + Math.max(0, fleetFee(p, o) - (o.feeAtTill ?? 0)), 0) : 0;
  const ages = d ? aging(d.open, today()) : null;
  const rows = useMemo(() => (theirs && orders ? matchStatement(orders.map((o) => ({ code: o.code, total: o.total })), theirs.map((t) => ({ ...t, total: major(t.total) }))) : null), [theirs, orders]);

  if (!list.length) return <Card className="p-4 text-[13px] text-muted">فعّل شركة أو تطبيق الأول من اعدادات التشغيل ← التوصيل ← «شركات التوصيل والتطبيقات».</Card>;
  const alerts = list.filter((x) => debts.get(x.id) && debts.get(x.id)!.level !== "ok");

  const statement = () => {
    const lines = [
      `كشف حساب ${p.name}`,
      `الفترة: ${from} إلى ${to}`,
      `عدد الطلبات: ${orders?.length ?? 0}`,
      `إجمالي الطلبات: ${fmt(gross as Units)}`,
      comm ? `العمولة المتوقعة (شاملة الضريبة): ${fmt(comm.total)}` : fees ? `رسوم التوصيل (مع المناديب): ${fmt(fees as Units)}` : "",
      p.kind === "fleet" && partsOf(p).monthly ? `الاشتراك الشهري: ${fmt(partsOf(p).monthly!)}` : "",
      d ? `الرصيد المستحق عليكم: ${fmt(d.debt)}` : "",
    ].filter(Boolean);
    const phone = (p.phone ?? "").replace(/\D/g, "").replace(/^0/, "20");
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
  };
  const upload = async (f: File) => {
    try {
      const t = await readTable(f);
      const h = t.head.map((x) => x.toLowerCase());
      const ci = h.findIndex((x) => /code|order|رقم|كود/.test(x));
      const ti = h.findIndex((x) => /total|amount|مبلغ|إجمالي|اجمالي|قيمة/.test(x));
      if (ci < 0 || ti < 0) { toast({ tone: "warn", title: "الملف لازم يكون فيه عمود كود الطلب وعمود المبلغ" }); return; }
      setTheirs(t.body.map((r) => ({ code: sheetCode(r[ci]), total: sheetNumber(r[ti]) })).filter((r) => r.code));
    } catch { toast({ tone: "error", title: "الملف ما اتقراش" }); }
  };

  const header = (
    <>
      {alerts.length ? (
        <div className="grid gap-1 rounded-2xl border border-danger/40 bg-danger-soft p-3 text-[13.5px]">
          <b className="flex items-center gap-1.5 text-danger"><AlertTriangle className="size-4" />مديونيات قربت أو عدّت الحد</b>
          {alerts.map((x) => { const d = debts.get(x.id)!; return (
            <button key={x.id} type="button" onClick={() => { setKind(x.kind); setId(x.id); setTheirs(null); }} className={cn("text-start", d.level === "over" ? "font-semibold text-danger" : "text-warn")}>
              {x.name}: عليهم <span className="num">{fmt(d.debt)}</span> من حد <span className="num">{fmt((x.maxDebt ?? 0) as Units)}</span> · {d.level === "over" ? "عدّت الحد: حصّل منهم" : "قربت من الحد"}
            </button>
          ); })}
        </div>
      ) : null}
      <Segmented label="النوع" value={kind} onChange={(k) => { setKind(k); setId(""); setTheirs(null); }} options={[{ value: "app", label: "تطبيقات الطلبات", icon: <Smartphone /> }, { value: "fleet", label: "شركات التوصيل", icon: <Bike /> }]} />
      {shown.length ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((x) => { const d = debts.get(x.id); return (
            <button key={x.id} type="button" onClick={() => { setId(x.id); setTheirs(null); }} className={cn("grid gap-1 rounded-2xl border bg-surface p-3 text-start", x.id === p?.id ? "border-primary ring-2 ring-primary/30" : "border-line", d?.level === "over" && "border-danger", d?.level === "near" && "border-warn")}>
              <span className="flex items-center gap-2"><b className="flex-1 truncate text-[14.5px]">{x.name}</b>{x.active ? null : <Badge size="sm">متوقفة</Badge>}</span>
              <span className="text-[12px] text-muted">{x.kind === "app" ? APP_MODE_LABEL[x.appMode ?? "full"] : partsText(x, (u) => fmt(u as Units))} · {CYCLE_LABEL[x.cycle ?? "weekly"]}</span>
              <span className={cn("text-[13px]", d?.level === "over" ? "font-semibold text-danger" : d?.level === "near" ? "text-warn" : "")}>{(d?.debt ?? 0) < 0 ? "الرصيد لهم" : "الرصيد عليهم"}: <b className="num">{fmt(Math.abs(d?.debt ?? 0) as Units)}</b></span>
            </button>
          ); })}
        </div>
      ) : <Card className="p-4 text-[13px] text-muted">مفيش {kind === "app" ? "تطبيقات" : "شركات توصيل"} مفعّلة.</Card>}
    </>
  );
  if (!p) return <div className="grid gap-4">{header}</div>;

  return (
    <div className="grid gap-4">
      {header}
      <Card className="grid gap-3 p-4">
        <Head icon={<Wallet />} title={`تسوية ${p.name}`} help="الرصيد = اللي اترحّل في الحسابات + الفواتير اللي لسه ما اترحّلتش. التحويل أو التوريد بيتسجل بقيد واحد بيخصم العمولة أو الرسوم." />
        <p className="text-[12.5px] text-muted">{p.kind === "app" ? `${APP_MODE_LABEL[p.appMode ?? "full"]} · عمولة ${p.commissionPct ?? 0}٪${p.fixedFee ? ` + ${fmt(p.fixedFee)} للطلب` : ""} + ضريبة ${p.commissionVatPct ?? 0}٪ · بيحوّل ${CYCLE_LABEL[p.cycle ?? "weekly"]}` : `${partsText(p, (u) => fmt(u as Units))} · بيورّد ${CYCLE_LABEL[p.cycle ?? "weekly"]}${p.maxDebt ? ` · حد المديونية ${fmt(p.maxDebt)}` : ""}`}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Input label="من" type="date" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} wrapClassName="w-40" />
          <Input label="إلى" type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} wrapClassName="w-40" />
        </div>
        <div className="grid gap-2 sm:grid-cols-4">
          <Stat label={(d?.debt ?? 0) < 0 ? "الرصيد لهم (مستحق علينا)" : "الرصيد عليهم"} value={Math.abs(d?.debt ?? 0)} tone={d?.level === "over" ? "danger" : d?.level === "near" ? "warn" : undefined} hint={p.maxDebt ? `الحد ${fmt(p.maxDebt)}` : undefined} />
          <Stat label="فواتير لسه ما اترحّلتش" value={d?.unposted.total ?? 0} hint={`${d?.unposted.count ?? 0} فاتورة`} />
          <Stat label={`طلبات الفترة (${orders?.length ?? "…"})`} value={gross} />
          <Stat label={p.kind === "app" ? "العمولة المتوقعة + الضريبة" : "رسومهم في الفترة"} value={comm ? comm.total : fees} />
        </div>
        {ages ? (
          <div className="grid gap-1">
            <span className="text-[13px] font-semibold">أعمار المديونية</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[12.5px]">
              {([["d0", "أسبوع"], ["d8", "8 لـ 14 يوم"], ["d15", "15 لـ 30 يوم"], ["d30", "أكتر من 30 يوم"]] as const).map(([k, l]) => (
                <div key={k} className={cn("rounded-xl border border-line px-2.5 py-1.5", k === "d30" && ages[k] > 0 && "border-danger text-danger")}>{l}: <span className="num font-semibold">{fmt(ages[k] as Units)}</span></div>
              ))}
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={<MessageCircle />} onClick={statement}>كشف واتساب</Button>
          {xlsOk ? <Button size="sm" variant="outline" icon={<FileSpreadsheet />} onClick={() => file.current?.click()}>مطابقة كشفهم (إكسل)</Button> : null}
          {readOnly ? null : <Button size="sm" icon={<Wallet />} onClick={() => setPay(true)}>{p.kind === "app" ? "تسجيل تحويل" : "تسجيل توريد"}</Button>}
          {readOnly || p.kind !== "fleet" ? null : <Button size="sm" variant="secondary" icon={<HandCoins />} onClick={() => setPayOut(true)}>دفعة للشركة</Button>}
          <input ref={file} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        </div>
      </Card>
      {rows ? (
        <Card className="grid gap-2 p-4">
          <Head title="مطابقة الكشف" action={<Button size="sm" variant="ghost" onClick={() => setTheirs(null)}>قفل</Button>} />
          <p className="text-[12.5px] text-muted">مطابق {rows.filter((r) => r.status === "ok").length} · فرق {rows.filter((r) => r.status === "diff").length} · عندهم بس {rows.filter((r) => r.status === "missing_ours").length} · عندنا بس {rows.filter((r) => r.status === "missing_theirs").length}</p>
          <div className="max-h-96 overflow-auto rounded-xl border border-line">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-2"><tr><th className="p-2 text-start">كود الطلب</th><th className="p-2 text-start">عندنا</th><th className="p-2 text-start">عندهم</th><th className="p-2 text-start">الحالة</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code} className="border-t border-line">
                    <td className="num p-2" dir="ltr">{r.code}</td>
                    <td className="num p-2">{r.ours == null ? "—" : fmt(r.ours as Units)}</td>
                    <td className="num p-2">{r.theirs == null ? "—" : fmt(r.theirs as Units)}</td>
                    <td className="p-2"><Badge size="sm" tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      {p.kind === "fleet" ? <FleetCostReport list={list.filter((x) => x.kind === "fleet")} /> : null}
      {/* رسوم التوصيل الشهرية اتنقلت هنا (Saqr 2026-12-31) */}
      {p.kind === "fleet" ? <DeliveryFees embedded /> : null}
      {payOut ? <PayOutDialog p={p} owed={Math.max(0, -(d?.debt ?? 0))} onClose={() => setPayOut(false)} onDone={() => { setPayOut(false); setBump((x) => x + 1); }} /> : null}
      {pay ? <PayDialog p={p} debt={d?.debt ?? 0} suggest={{ gross: gross as Units, commission: comm?.commission ?? (0 as Units), vat: comm?.vat ?? (0 as Units), fees: fees as Units }} onClose={() => setPay(false)} onDone={() => { setPay(false); setBump((x) => x + 1); }} /> : null}
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "warn" | "danger" }) {
  return (
    <div className={cn("grid gap-0.5 rounded-2xl border border-line bg-surface-2 p-3", tone === "danger" && "border-danger bg-danger-soft", tone === "warn" && "border-warn bg-warn-soft")}>
      <span className="text-[12px] text-muted">{label}</span>
      <b className="num text-[17px]">{fmt(value as Units)}</b>
      {hint ? <span className="text-[11.5px] text-muted">{hint}</span> : null}
    </div>
  );
}

function PayDialog({ p, debt, suggest, onClose, onDone }: { p: Partner; debt: number; suggest: { gross: Units; commission: Units; vat: Units; fees: Units }; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const fin = useFinance();
  const { toast } = useToast();
  const app = p.kind === "app";
  const [date, setDate] = useState(today());
  const [moneyId, setMoneyId] = useState(p.bankAccountId ?? "");
  const [commission, setCommission] = useState<Units>(app ? suggest.commission : (0 as Units));
  const [vat, setVat] = useState<Units>(app ? suggest.vat : (0 as Units));
  const [discounts, setDiscounts] = useState<Units>(0 as Units);
  const monthlyFee = !app ? (partsOf(p).monthly ?? 0) : 0;
  const [withMonthly, setWithMonthly] = useState(false);
  const [fees, setFees] = useState<Units>(!app && p.deductFees !== false ? suggest.fees : (0 as Units));
  const [received, setReceived] = useState<Units>(Math.max(0, (app ? suggest.gross - suggest.commission - suggest.vat : debt - (!app && p.deductFees !== false ? suggest.fees : 0))) as Units);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const total = settledTotal({ received, commission, vat, discounts, fees });
  const save = async () => {
    setBusy(true);
    try {
      await recordSettlement(db, p, { date, moneyId, received, commission, vat, discounts, fees, note, branchId: null });
      toast({ tone: "success", title: "القيد اتسجل" });
      onDone();
    } catch (e) { toast({ tone: "error", title: e instanceof Error ? e.message : "حصلت مشكلة" }); }
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={app ? `تحويل من ${p.name}` : `توريد من ${p.name}`} description="بيتعمل قيد واحد: الفلوس اللي وصلت + اللي اتخصم = اللي بيتشال من حسابهم." size="md"
      footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-[13px]">بيتشال من حسابهم: <b className="num">{fmt(total)}</b>{total > debt && debt > 0 ? <span className="text-warn"> (أكتر من الرصيد)</span> : null}</span><Button loading={busy} onClick={save}>تسجيل</Button></div>}>
      <div className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="التاريخ" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
          <AccountSelect fin={fin} label="الفلوس دخلت على" value={moneyId} onChange={setMoneyId} filter={(a) => a.kind === "bank" || a.kind === "cash" || a.kind === "wallet"} noOpen />
          <MoneyInput label="المبلغ اللي وصل" value={received} onChange={setReceived} />
          {app ? <>
            <MoneyInput label="العمولة" value={commission} onChange={setCommission} />
            <MoneyInput label="ضريبة العمولة" value={vat} onChange={setVat} />
            {p.discountBearer !== "them" ? <MoneyInput label="خصومات علينا" value={discounts} onChange={setDiscounts} /> : null}
          </> : p.deductFees !== false ? <MoneyInput label="رسومهم المخصومة (على الطلبات)" value={fees} onChange={setFees} /> : null}
        </div>
        {!app && monthlyFee > 0 && p.deductFees !== false && date.slice(0, 7) < MONTHLY_FROM ? (
          <Switch label={`ضيف الاشتراك الشهري ${fmt(monthlyFee as Units)} للتسوية دي (مرة في الشهر)`} checked={withMonthly} onChange={(v) => { setWithMonthly(v); setFees((x) => Math.max(0, x + (v ? monthlyFee : -monthlyFee)) as Units); setReceived((x) => Math.max(0, x - (v ? monthlyFee : -monthlyFee)) as Units); }} />
        ) : null}
        <Input label="ملاحظة (رقم التحويل / الفترة)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** دفعة لشركة توصيل (Saqr 2026-12-23): الاشتراك الشهري بيتسجل لوحده أول كل شهر على حسابها، والدفعات بتنزّله */
function PayOutDialog({ p, owed, onClose, onDone }: { p: Partner; owed: number; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const fin = useFinance();
  const { toast } = useToast();
  const [date, setDate] = useState(today());
  const [moneyId, setMoneyId] = useState(p.bankAccountId ?? "");
  const [amount, setAmount] = useState<Units>(owed as Units);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await recordPartnerPayment(db, p, { date, moneyId, amount, note });
      toast({ tone: "success", title: `اتسجلت دفعة ${fmt(amount)} لـ ${p.name}` });
      onDone();
    } catch (e) { toast({ tone: "error", title: e instanceof Error ? e.message : "حصلت مشكلة" }); }
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={`دفعة لـ ${p.name}`} description="بيتعمل قيد: من الخزينة أو البنك على حساب الشركة، فالمستحق لهم بيقل." size="md"
      footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-[13px]">المستحق لهم دلوقتي: <b className="num">{fmt(owed as Units)}</b></span><Button loading={busy} onClick={save}>تسجيل الدفعة</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="التاريخ" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
        <AccountSelect fin={fin} label="الفلوس طلعت من" value={moneyId} onChange={setMoneyId} filter={(a) => a.kind === "bank" || a.kind === "cash" || a.kind === "wallet"} noOpen />
        <MoneyInput label="المبلغ" value={amount} onChange={setAmount} />
        <Input label="ملاحظة (رقم التحويل / الشهر)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** تقرير شهري (Saqr 2026-12-12): تكلفة التوصيل الفعلية للطلب الواحد مع كل شركة، عشان المقارنة بينهم */
function FleetCostReport({ list }: { list: Partner[] }) {
  const db = useDb();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [rows, setRows] = useState<{ p: Partner; r: ReturnType<typeof costPerOrder> }[] | null>(null);
  useEffect(() => {
    let live = true;
    setRows(null);
    const from = `${month}-01`;
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    void Promise.all(list.map(async (p) => ({ p, r: costPerOrder(p, await partnerOrders(db, p, from, last)) })))
      .then((x) => live && setRows(x)).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [db, month, list.map((x) => x.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  const best = rows?.filter((x) => x.r.count).sort((a, b) => a.r.each - b.r.each)[0];
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<Bike />} title="تكلفة التوصيل للطلب الواحد" help="كل اللي الشركة بتاخده في الشهر (الاشتراك + رسوم الطلبات + النسب + الثابت) مقسوم على عدد طلباتها." />
      <Input label="الشهر" type="month" dir="ltr" value={month} onChange={(e) => setMonth(e.target.value)} wrapClassName="w-44" />
      <div className="overflow-auto rounded-xl border border-line">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2"><tr>{["الشركة", "الطلبات", "رسوم الطلبات", "الاشتراك", "الإجمالي", "تكلفة الطلب"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
          <tbody>
            {(rows ?? []).map(({ p, r }) => (
              <tr key={p.id} className="border-t border-line">
                <td className="p-2 font-semibold">{p.name}{best?.p.id === p.id && rows!.filter((x) => x.r.count).length > 1 ? <Badge size="sm" tone="ok" className="ms-1.5">الأوفر</Badge> : null}</td>
                <td className="num p-2">{r.count}</td>
                <td className="num p-2">{fmt(r.perOrderFees)}</td>
                <td className="num p-2">{fmt(r.monthly)}</td>
                <td className="num p-2">{fmt(r.total)}</td>
                <td className="num p-2 font-bold">{r.count ? fmt(r.each) : "—"}</td>
              </tr>
            ))}
            {!rows ? <tr><td colSpan={6} className="p-3 text-muted">بيحمّل…</td></tr> : null}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
