/**
 * ماكينات الفيزا (Saqr 2026-12-11، Mohammed «نفذ» 2026-12-12): تعريف الماكينات بحساب وطريقة دفع لكل واحدة،
 * مطابقة يومية (مبيعات كل يوم، المتوقع يوصل، اللي وصل، المتأخر)، مطابقة كشف البنك من Excel، تنبيهات، وتقرير شهري.
 */
import { useMemo, useRef, useState } from "react";
import { useExcelRight } from "../useAccess";
import { AlertTriangle, CreditCard, FileUp, Landmark, Percent, Plus, Receipt, Trash2, Wallet } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, IconButton, Input, Segmented, Select, Switch, useToast } from "@/ui";
import { readTable, sheetNumber } from "../xlsx";
import { useActor, useFinPerms } from "./perms";
import { SETTLEMENT } from "./sales";
import { moneyAccounts } from "./treasury";
import { Tiles } from "./Summaries";
import { BranchSelect, fmt, fromText, GroupTitle, sheetDay, toText, today, Toolbar } from "./ui";
import { useFinance, type Fin } from "./useFinance";
import { expectedFee, machineAlerts, machineDays, machineMonths, matchStatement, newMachine, PROVIDER_LABEL, type BankRow, type StatementMatch, type VisaDay, type VisaMachine, type VisaProvider } from "./visa";
import { postVisaTransfer, removeMachine, saveMachine } from "./visaOps";

const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dm = (d: string) => d.split("-").reverse().join("/");
const pc = (bp: number | null) => (bp == null ? "—" : `${(bp / 100).toFixed(2)}%`);
const monthName = (m: string) => new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(`${m}-15T12:00:00Z`));
const STATE: Record<VisaDay["state"], { text: string; tone: "ok" | "info" | "warn" | "danger" }> = { settled: { text: "وصل", tone: "ok" }, partial: { text: "وصل جزء", tone: "info" }, waiting: { text: "مستني التحويل", tone: "warn" }, late: { text: "متأخر", tone: "danger" } };

type Tab = "recon" | "bank" | "report" | "setup";

export default function VisaMachines() {
  const fin = useFinance();
  const machines = fin.settings.visaMachines ?? [];
  const [tab, setTab] = useState<Tab>(machines.length ? "recon" : "setup");
  const [pick, setPick] = useState("");
  const m = machines.find((x) => x.id === pick) ?? machines.find((x) => x.active) ?? machines[0] ?? null;
  const docs = useLive("finDocs", { where: { kind: SETTLEMENT } }).data;
  const now = today();
  const days = useMemo(() => (m ? machineDays(m, fin.entries, docs, now) : []), [m, fin.entries, docs, now]);
  const months = useMemo(() => (m ? machineMonths(m.accountId, days, docs) : []), [m, days, docs]);
  const alerts = useMemo(() => (m ? machineAlerts(m, days, months) : []), [m, days, months]);
  return (
    <div className="grid gap-5">
      <Toolbar note="كل ماكينة ليها حساب لوحدها وطريقة دفع في الكاشير. البنك بيحوّل صافي كل يوم بعد العمولة."
        actions={machines.length ? <Select label="الماكينة" className="w-56" value={m?.id ?? ""} onChange={(e) => setPick(e.target.value)} options={machines.map((x) => ({ value: x.id, label: `${x.name}${x.active ? "" : " (موقوفة)"}` }))} /> : null}>
        <Segmented size="sm" label="القسم" value={tab} onChange={setTab} options={[{ value: "recon", label: "المطابقة اليومية" }, { value: "bank", label: "كشف البنك" }, { value: "report", label: "التقرير الشهري" }, { value: "setup", label: "الماكينات" }]} />
      </Toolbar>
      {alerts.length && tab !== "setup" ? (
        <div className="grid gap-2">{alerts.map((a) => <div key={a.text} className={cn("flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-[14px] font-semibold", a.tone === "danger" ? "border-danger/30 bg-danger-soft text-danger" : "border-warn/30 bg-warn-soft text-warn")}><AlertTriangle className="size-4 shrink-0" />{m?.name}: {a.text}</div>)}</div>
      ) : null}
      {tab === "setup" ? <Setup fin={fin} machines={machines} />
        : !m ? <Card><EmptyState icon={<CreditCard />} title="لسه مفيش ماكينات" body="ضيف أول ماكينة من «الماكينات»: النظام بيفتحلها حساب وطريقة دفع في الكاشير." action={<Button icon={<Plus />} onClick={() => setTab("setup")}>ضيف ماكينة</Button>} /></Card>
        : tab === "recon" ? <Recon fin={fin} m={m} days={days} />
        : tab === "bank" ? <BankMatch fin={fin} m={m} days={days} />
        : <Report m={m} months={months} />}
    </div>
  );
}

/* ───────── الماكينات ───────── */

function Setup({ fin, machines }: { fin: Fin; machines: VisaMachine[] }) {
  const db = useDb();
  const { toast } = useToast();
  const can = useFinPerms().has("settings");
  const [edit, setEdit] = useState<VisaMachine | null>(null);
  const [del, setDel] = useState<VisaMachine | null>(null);
  // البنك، أو محفظة الشركة لو بتحوّل على محفظة (Paymob مثلاً)
  const banks = useMemo(() => { const all = moneyAccounts(fin.ix.ordered()); const own = new Set(machines.map((x) => x.accountId)); return [...all.filter((a) => a.kind === "bank"), ...all.filter((a) => a.kind === "wallet" && !own.has(a.id) && !/فيزا|card/i.test(`${a.name.ar} ${a.name.en}`))]; }, [fin.ix, machines]);
  const methodName = (id: string | null) => (fin.settings.payMethods?.sales ?? []).find((p) => p.id === id)?.name ?? "—";
  return (
    <section className="grid gap-2.5">
      <div className="flex items-center gap-2"><GroupTitle className="flex-1">الماكينات</GroupTitle>{can ? <Button size="sm" icon={<Plus />} onClick={() => setEdit(newMachine(Math.random().toString(36).slice(2, 10)))}>ماكينة جديدة</Button> : null}</div>
      {machines.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {machines.map((x) => (
            <Card key={x.id} className="grid gap-2 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><CreditCard className="size-5" /></span>
                <div className="grid flex-1"><span className="text-[15.5px] font-bold">{x.name}</span><span className="text-[12.5px] text-muted">{PROVIDER_LABEL[x.provider]}{x.serial ? ` · ${x.serial}` : ""}</span></div>
                <Badge size="sm" tone={x.active ? "ok" : "neutral"}>{x.active ? "شغالة" : "موقوفة"}</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
                <dt className="text-muted">العمولة</dt><dd className="num font-semibold" dir="ltr">{pc(x.feeBp)}{x.fixedFee ? ` + ${fmt(x.fixedFee)}` : ""}</dd>
                <dt className="text-muted">ضريبة العمولة</dt><dd className="num" dir="ltr">{x.vatPct}%</dd>
                <dt className="text-muted">التحويل بيوصل</dt><dd>{x.settleDays ? `بعد ${x.settleDays} يوم` : "نفس اليوم"}</dd>
                <dt className="text-muted">البنك</dt><dd>{fin.byId.get(x.bankId)?.name.ar ?? "—"}</dd>
                <dt className="text-muted">الحساب</dt><dd>{fin.byId.get(x.accountId)?.code ?? "—"}</dd>
                <dt className="text-muted">في الكاشير</dt><dd>{methodName(x.payMethodId)}</dd>
              </dl>
              {can ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(x)}>تعديل</Button><IconButton label="حذف" size="sm" onClick={() => setDel(x)}><Trash2 /></IconButton></div> : null}
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState compact icon={<CreditCard />} title="لسه مفيش ماكينات" body="ضيف كل ماكينة فيزا عندك، بنكها وعمولتها، والنظام بيفتحلها حساب وطريقة دفع لوحدها." /></Card>}
      {edit ? <MachineDialog fin={fin} m={edit} banks={banks} onClose={() => setEdit(null)} /> : null}
      {del ? (
        <Dialog open onClose={() => setDel(null)} title={`حذف ${del.name}؟`} description="الماكينة بس هتتشال من هنا. الحساب وطريقة الدفع وحركاتهم بيفضلوا زي ما هم، وتقدر توقف طريقة الدفع من الإعدادات."
          footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDel(null)}>إلغاء</Button><Button variant="danger" onClick={() => void removeMachine(db, del.id).then(() => { setDel(null); toast({ tone: "success", title: "اتشالت" }); }, (e) => toast({ tone: "error", title: "تعذر", description: err(e) }))}>حذف</Button></div>} />
      ) : null}
    </section>
  );
}

function MachineDialog({ fin, m: m0, banks, onClose }: { fin: Fin; m: VisaMachine; banks: Fin["accounts"]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const isNew = !(fin.settings.visaMachines ?? []).some((x) => x.id === m0.id);
  const [m, setM] = useState<VisaMachine>({ ...m0, bankId: m0.bankId || banks[0]?.id || "" });
  const [fee, setFee] = useState(m0.feeBp ? String(m0.feeBp / 100) : "");
  const [fixed, setFixed] = useState(toText(m0.fixedFee));
  const [makeMethod, setMakeMethod] = useState(true);
  const [busy, setBusy] = useState(false);
  const methods = (fin.settings.payMethods?.sales ?? []).filter((p) => (p.base ?? "card") === "card");
  const accounts = fin.ix.ordered().filter((a) => a.postable && a.active && a.kind === "wallet");
  const ex = expectedFee({ feeBp: Math.round((Number(fee) || 0) * 100), fixedFee: fromText(fixed), vatPct: m.vatPct }, 1000 * 100_000);
  const save = async () => {
    setBusy(true);
    try { await saveMachine(db, { ...m, feeBp: Math.round((Number(fee) || 0) * 100), fixedFee: fromText(fixed) }, { makeMethod }); toast({ tone: "success", title: isNew ? "اتضافت الماكينة" : "اتحفظت" }); onClose(); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={isNew ? "ماكينة فيزا جديدة" : m0.name}
      footer={<div className="flex flex-wrap items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">على كل 1,000 ج.م بيوصل <b className="num" dir="ltr">{fmt(ex.net)}</b></span><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="اسم الماكينة" autoFocus value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="مثلاً: فيزا CIB الكاشير" />
        <Select label="الجهة" value={m.provider} onChange={(e) => setM({ ...m, provider: e.target.value as VisaProvider })} options={Object.entries(PROVIDER_LABEL).map(([value, label]) => ({ value, label }))} />
        <Select label="البنك اللي التحويل بيوصله" value={m.bankId} onChange={(e) => setM({ ...m, bankId: e.target.value })} options={[{ value: "", label: "اختر" }, ...banks.map((a) => ({ value: a.id, label: a.name.ar }))]} hint={banks.length ? undefined : "ضيف حساب البنك الأول من شجرة الحسابات"}  />
        <Input label="رقم الماكينة (TID)" dir="ltr" value={m.serial ?? ""} onChange={(e) => setM({ ...m, serial: e.target.value })} />
        <Input label="العمولة %" dir="ltr" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="1.5" />
        <Input label="رسوم ثابتة على كل تحويل (ج.م)" dir="ltr" inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} placeholder="0" />
        <Input label="ضريبة على العمولة %" dir="ltr" inputMode="decimal" value={String(m.vatPct)} onChange={(e) => setM({ ...m, vatPct: Number(e.target.value) || 0 })} />
        <Input label="التحويل بيوصل بعد كام يوم" dir="ltr" inputMode="numeric" value={String(m.settleDays)} onChange={(e) => setM({ ...m, settleDays: Math.max(0, Math.round(Number(e.target.value) || 0)) })} hint="لو اتأخر عن كده بيظهر تنبيه" />
        <BranchSelect fin={fin} label="الفرع" className="w-full" all="كل الفروع" value={m.branchId ?? ""} onChange={(v) => setM({ ...m, branchId: v || null })} />
        <Select label="حساب الماكينة" value={m.accountId} onChange={(e) => setM({ ...m, accountId: e.target.value })} options={[{ value: "", label: "+ حساب جديد للماكينة (تلقائي)" }, ...accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name.ar}` }))]} />
        <Select label="طريقة الدفع في الكاشير" value={m.payMethodId ?? ""} onChange={(e) => setM({ ...m, payMethodId: e.target.value || null })} options={[{ value: "", label: makeMethod ? "+ طريقة دفع جديدة باسم الماكينة" : "من غير" }, ...methods.map((p) => ({ value: p.id, label: p.name }))]} hint={m.payMethodId ? "فلوس الطريقة دي هتروح لحساب الماكينة" : undefined} />
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line pt-3 sm:col-span-2">
          {!m.payMethodId ? <Switch label="اعمل طريقة دفع جديدة في الكاشير" checked={makeMethod} onChange={setMakeMethod} /> : null}
          <Switch label="الماكينة شغالة" checked={m.active} onChange={(v) => setM({ ...m, active: v })} />
        </div>
      </div>
    </Dialog>
  );
}

/* ───────── المطابقة اليومية ───────── */

function Recon({ fin, m, days }: { fin: Fin; m: VisaMachine; days: VisaDay[] }) {
  const can = useFinPerms().has("vouchers");
  const [month, setMonth] = useState(today().slice(0, 7));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [transfer, setTransfer] = useState<VisaDay[] | null>(null);
  const rows = days.filter((d) => d.date.startsWith(month));
  const open = days.filter((d) => d.open > 0);
  const sum = (k: "sales" | "open" | "settled") => rows.reduce((a, d) => a + d[k], 0);
  const toggle = (d: string) => { const s = new Set(sel); if (s.has(d)) s.delete(d); else s.add(d); setSel(s); };
  return (
    <section className="grid gap-4">
      <Tiles title={monthName(month)} tiles={[
        { label: "مبيعات الماكينة", value: fmt(sum("sales")), icon: <CreditCard /> },
        { label: "المتوقع يوصل", value: fmt(expectedFee(m, sum("sales")).net), sub: `بعد عمولة ${pc(m.feeBp)} وضريبتها`, icon: <Receipt /> },
        { label: "اتسوى", value: fmt(sum("settled")), icon: <Wallet />, tone: "ok" },
        { label: "لسه ما وصلش (كل الأيام)", value: fmt(open.reduce((a, d) => a + d.open, 0)), sub: `${open.length} يوم`, icon: <AlertTriangle />, tone: open.some((d) => d.state === "late") ? "warn" : undefined },
      ]} />
      <div className="flex flex-wrap items-end gap-2">
        <Input label="الشهر" type="month" dir="ltr" className="w-44" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <span className="flex-1" />
        {can && sel.size ? <Button icon={<Landmark />} onClick={() => setTransfer(days.filter((d) => sel.has(d.date)).sort((a, b) => a.date.localeCompare(b.date)))}>سجّل تحويل للأيام المختارة ({sel.size})</Button> : null}
      </div>
      {rows.length ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["", "اليوم", "المبيعات", "العمولة المتوقعة", "المتوقع يوصل", "اتسوى", "الباقي", "الحالة", ""].map((h, i) => <th key={i} className={cn("border-b border-line px-3 py-2.5 font-semibold", i >= 2 && i <= 6 ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((d) => (
              <tr key={d.date} className={cn("border-t border-line/60", sel.has(d.date) && "bg-brand/5")}>
                <td className="px-3 py-2">{d.open > 0 && can ? <input type="checkbox" aria-label={`اختار ${dm(d.date)}`} className="size-4 accent-[var(--brand)]" checked={sel.has(d.date)} onChange={() => toggle(d.date)} /> : null}</td>
                <td className="num px-3 py-2 font-semibold">{dm(d.date)}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(d.sales)}</td>
                <td className="num px-3 py-2 text-end text-muted" dir="ltr">{fmt(d.expectedFee)}</td>
                <td className="num px-3 py-2 text-end font-semibold" dir="ltr">{fmt(d.expectedNet)}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(d.settled, "—")}</td>
                <td className={cn("num px-3 py-2 text-end", d.open > 0 ? "font-semibold text-warn" : "text-muted")} dir="ltr">{fmt(d.open, "0.00")}</td>
                <td className="px-3 py-2"><Badge size="sm" tone={STATE[d.state].tone}>{STATE[d.state].text}{d.state === "late" ? ` ${d.lateDays} يوم` : ""}</Badge></td>
                <td className="px-3 py-2">{can && d.open > 0 ? <Button size="sm" variant="ghost" onClick={() => setTransfer([d])}>وصل</Button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      ) : <Card><EmptyState compact icon={<CreditCard />} title="مفيش مبيعات على الماكينة دي في الشهر ده" body="المبيعات بتدخل لما الكاشير يدفع بطريقة الدفع بتاعة الماكينة." /></Card>}
      {transfer ? <TransferDialog fin={fin} m={m} days={transfer} onClose={() => { setTransfer(null); setSel(new Set()); }} /> : null}
    </section>
  );
}

function TransferDialog({ fin, m, days, onClose }: { fin: Fin; m: VisaMachine; days: VisaDay[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const sales = days.reduce((a, d) => a + d.open, 0);
  const ex = expectedFee(m, sales);
  const [received, setReceived] = useState(toText(ex.net));
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const r = fromText(received);
  const feeId = fin.accounts.find((a) => a.code === fin.settings.links["exp.bankfees"])?.id ?? "";
  const diff = r - ex.net;
  const save = async () => {
    setBusy(true);
    try { await postVisaTransfer(db, m, { from: days[0].date, to: days[days.length - 1].date, sales, received: r, date, ref }, feeId, actor); toast({ tone: "success", title: "اتسجل التحويل" }); onClose(); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={`تحويل ${m.name}`} description={days.length === 1 ? `يوم ${dm(days[0].date)}` : `${days.length} أيام من ${dm(days[0].date)} لـ ${dm(days[days.length - 1].date)}`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!r || !feeId} onClick={save}>حفظ وترحيل</Button></div>}>
      <div className="grid gap-3">
        <dl className="grid grid-cols-2 gap-y-1 rounded-xl bg-surface-2 p-3 text-[14px]">
          <dt className="text-muted">المبيعات</dt><dd className="num text-end" dir="ltr">{fmt(sales)}</dd>
          <dt className="text-muted">العمولة المتوقعة مع الضريبة</dt><dd className="num text-end" dir="ltr">{fmt(ex.fee + ex.vat)}</dd>
          <dt className="font-semibold">المتوقع يوصل</dt><dd className="num text-end font-bold" dir="ltr">{fmt(ex.net)}</dd>
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="اللي وصل البنك فعلاً (ج.م)" dir="ltr" inputMode="decimal" autoFocus value={received} onChange={(e) => setReceived(e.target.value)}
            hint={received.trim() ? (Math.abs(diff) < 100_000 ? "مطابق للمتوقع" : <span className="font-semibold text-warn">{diff < 0 ? "أقل" : "أكتر"} من المتوقع بـ {fmt(Math.abs(diff))}</span>) : undefined} />
          <Input label="تاريخ التحويل" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="رقم العملية في كشف البنك" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
        <p className="text-[13px] text-muted">الفرق بين المبيعات واللي وصل بيتسجل عمولة فيزا وضريبتها على حساب «عمولات بنوك وفيزا».{feeId ? "" : " (اربط حساب العمولات من إعدادات الحسابات الأول)"}</p>
      </div>
    </Dialog>
  );
}

/* ───────── كشف البنك ───────── */

interface Mapping { date: number; amount: number; ref: number }

function BankMatch({ fin, m, days }: { fin: Fin; m: VisaMachine; days: VisaDay[] }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const xlsOk = useExcelRight("import");
  const can = useFinPerms().has("vouchers") && xlsOk;
  const file = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState<{ head: string[]; body: string[][] } | null>(null);
  const [map, setMap] = useState<Mapping>({ date: -1, amount: -1, ref: -1 });
  const [result, setResult] = useState<{ matched: StatementMatch[]; unmatched: BankRow[] } | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const feeId = fin.accounts.find((a) => a.code === fin.settings.links["exp.bankfees"])?.id ?? "";
  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const t = await readTable(f);
      const find = (re: RegExp) => t.head.findIndex((h) => re.test(h));
      setMap({ date: find(/تاريخ|date|value/i), amount: find(/دائن|إيداع|ايداع|credit|deposit|amount|مبلغ/i), ref: find(/وصف|بيان|مرجع|desc|ref|narr/i) });
      setTable(t); setResult(null);
    } catch (e) { toast({ tone: "error", title: "تعذر قراية الملف", description: `لازم يكون Excel أو CSV. ${err(e)}` }); }
    if (file.current) file.current.value = "";
  };
  const preview = () => {
    if (!table) return;
    const rows: BankRow[] = table.body.map((r, i) => ({ line: i + 2, date: sheetDay(r[map.date]) ?? "", amount: Math.round(sheetNumber(r[map.amount]) * 100_000), ref: map.ref >= 0 ? String(r[map.ref] ?? "") : "" })).filter((r) => r.date && r.amount > 0);
    setResult(matchStatement(m, rows, days)); setSkip(new Set()); setTable(null);
  };
  const post = async () => {
    if (!result) return;
    setBusy(true);
    let n = 0;
    try {
      for (const x of result.matched) {
        if (skip.has(x.row.line)) continue;
        await postVisaTransfer(db, m, { from: x.days[0], to: x.days[x.days.length - 1], sales: x.sales, received: x.row.amount, date: x.row.date, ref: x.row.ref.slice(0, 60) }, feeId, actor);
        n++;
      }
      toast({ tone: "success", title: `اتسجل ${n} تحويل` }); setResult(null);
    } catch (e) { toast({ tone: "error", title: `اتسجل ${n} وبعدين وقف`, description: err(e) }); } finally { setBusy(false); }
  };
  const cols = table ? [{ value: "-1", label: "—" }, ...table.head.map((h, i) => ({ value: String(i), label: h || `عمود ${i + 1}` }))] : [];
  return (
    <section className="grid gap-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand"><FileUp className="size-5" /></span>
        <div className="grid flex-1"><span className="font-bold">ارفع كشف حساب البنك</span><span className="text-[13px] text-muted">Excel أو CSV من البنك. النظام بيطابق كل إيداع مع أيام {m.name} اللي لسه ما وصلتش، وبيوريك قبل ما يسجل.</span></div>
        <input ref={file} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button icon={<FileUp />} disabled={!can} onClick={() => file.current?.click()}>اختار الملف</Button>
      </Card>
      {table ? (
        <Dialog open onClose={() => setTable(null)} title="أعمدة الكشف" description={`${table.body.length} سطر. اختار كل عمود بيقابل إيه.`}
          footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setTable(null)}>إلغاء</Button><Button disabled={map.date < 0 || map.amount < 0} onClick={preview}>معاينة المطابقة</Button></div>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select label="التاريخ" value={String(map.date)} onChange={(e) => setMap({ ...map, date: Number(e.target.value) })} options={cols} />
            <Select label="المبلغ الداخل (دائن)" value={String(map.amount)} onChange={(e) => setMap({ ...map, amount: Number(e.target.value) })} options={cols} />
            <Select label="البيان / المرجع" value={String(map.ref)} onChange={(e) => setMap({ ...map, ref: Number(e.target.value) })} options={cols} />
          </div>
          <div className="mt-3 max-h-56 overflow-auto rounded-xl border border-line text-[12.5px]">
            <table className="w-full"><tbody>{table.body.slice(0, 6).map((r, i) => <tr key={i} className="border-t border-line/60 first:border-0">{[map.date, map.amount, map.ref].map((c, k) => <td key={k} className="px-2 py-1.5" dir="auto">{c >= 0 ? r[c] : "—"}</td>)}</tr>)}</tbody></table>
          </div>
        </Dialog>
      ) : null}
      {result ? (
        <>
          <GroupTitle>اتطابق {result.matched.length} إيداع{result.unmatched.length ? ` · ${result.unmatched.length} ما اتطابقش` : ""}</GroupTitle>
          {result.matched.length ? (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-[14px]">
                <thead><tr className="text-[12.5px] text-muted">{["", "الإيداع", "المبلغ", "الأيام", "مبيعاتها", "العمولة الفعلية", "الفرق عن المتوقع"].map((h, i) => <th key={i} className={cn("border-b border-line px-3 py-2.5 font-semibold", i === 2 || i >= 4 ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
                <tbody>{result.matched.map((x) => (
                  <tr key={x.row.line} className={cn("border-t border-line/60", skip.has(x.row.line) && "opacity-50")}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label="سجّل" className="size-4 accent-[var(--brand)]" checked={!skip.has(x.row.line)} onChange={() => { const s = new Set(skip); if (s.has(x.row.line)) s.delete(x.row.line); else s.add(x.row.line); setSkip(s); }} /></td>
                    <td className="px-3 py-2"><span className="num">{dm(x.row.date)}</span>{x.row.ref ? <span className="block max-w-56 truncate text-[12px] text-muted">{x.row.ref}</span> : null}</td>
                    <td className="num px-3 py-2 text-end font-semibold" dir="ltr">{fmt(x.row.amount)}</td>
                    <td className="num px-3 py-2">{x.days.map(dm).join("، ")}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{fmt(x.sales)}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{fmt(x.fee)} <span className="text-[12px] text-muted">({pc(x.sales ? Math.round((x.fee / x.sales) * 10_000) : null)})</span></td>
                    <td className={cn("num px-3 py-2 text-end", Math.abs(x.diff) >= 100_000 ? "text-warn" : "text-muted")} dir="ltr">{fmt(x.diff, "0.00")}</td>
                  </tr>
                ))}</tbody>
              </table>
            </Card>
          ) : null}
          {result.unmatched.length ? (
            <Card className="p-4 text-[13.5px]"><p className="mb-2 font-semibold">إيداعات ما لقيناش ليها أيام</p><ul className="grid gap-1 text-muted">{result.unmatched.slice(0, 30).map((r) => <li key={r.line} className="flex gap-3"><span className="num">{dm(r.date)}</span><span className="num" dir="ltr">{fmt(r.amount)}</span><span className="truncate">{r.ref}</span></li>)}</ul><p className="mt-2 text-[12.5px]">ممكن تكون من ماكينة تانية أو تحويل مش فيزا. سجّلها من «المطابقة اليومية» لو هي فعلاً منها.</p></Card>
          ) : null}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setResult(null)}>إلغاء</Button><Button loading={busy} disabled={!feeId || !result.matched.some((x) => !skip.has(x.row.line))} onClick={post}>سجّل المختار ({result.matched.filter((x) => !skip.has(x.row.line)).length})</Button></div>
        </>
      ) : null}
    </section>
  );
}

/* ───────── التقرير الشهري ───────── */

function Report({ m, months }: { m: VisaMachine; months: ReturnType<typeof machineMonths> }) {
  const agreed = Math.round(m.feeBp * (1 + m.vatPct / 100));
  const last = months.find((x) => x.settled > 0) ?? null;
  return (
    <section className="grid gap-4">
      <Tiles title={`${m.name} · المتفق عليه ${pc(agreed)} مع الضريبة`} tiles={[
        { label: "النسبة الفعلية آخر شهر", value: pc(last?.rateBp ?? null), sub: last ? monthName(last.month) : "بتطلع بعد أول تحويل", icon: <Percent />, tone: last?.rateBp != null && last.rateBp > agreed + 15 ? "warn" : "brass" },
        { label: "العمولة آخر شهر", value: fmt(last?.fee ?? 0), icon: <Receipt /> },
        { label: "وصل البنك آخر شهر", value: fmt(last?.received ?? 0), icon: <Landmark /> },
        { label: "لسه ما وصلش", value: fmt(months.reduce((a, x) => a + x.open, 0)), icon: <AlertTriangle /> },
      ]} />
      {months.length ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["الشهر", "المبيعات", "وصل البنك", "العمولة", "النسبة الفعلية", "عدد التحويلات", "لسه ما وصلش"].map((h, i) => <th key={h} className={cn("border-b border-line px-3 py-2.5 font-semibold", i ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
            <tbody>{months.map((x) => (
              <tr key={x.month} className="border-t border-line/60">
                <td className="px-3 py-2 font-semibold">{monthName(x.month)}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(x.sales)}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(x.received, "—")}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(x.fee, "—")}</td>
                <td className={cn("num px-3 py-2 text-end font-bold", x.rateBp != null && x.rateBp > agreed + 15 && "text-warn")} dir="ltr">{pc(x.rateBp)}</td>
                <td className="num px-3 py-2 text-end">{x.transfers}</td>
                <td className={cn("num px-3 py-2 text-end", x.open > 0 ? "font-semibold text-warn" : "text-muted")} dir="ltr">{fmt(x.open, "0.00")}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      ) : <Card><EmptyState compact icon={<Receipt />} title="لسه مفيش حركة" /></Card>}
    </section>
  );
}

