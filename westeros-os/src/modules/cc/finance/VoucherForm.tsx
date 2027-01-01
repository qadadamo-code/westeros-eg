/** سندات القبض والصرف والتحويل بنفس شكل الفواتير (Saqr 2026-12-10): 1 الطرف والمستند · 2 البنود · 3 الخزينة والإجمالي */
import { usePayFee } from "./payFee";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Paperclip, X } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { FinAccount, FinEntry } from "@/data/financeTypes";
import { cn } from "@/lib/cn";
import type { Units } from "@/lib/money";
import { readImage } from "@/modules/inventory/bits";
import { Button, Dialog, Input, Segmented, Select, Textarea, useToast } from "@/ui";
import { cashProblem } from "./journal";
import { payLines, supplierBook, SUPPLIER_LINK, type PayInput } from "./purchases";
import { paySupplier } from "./purchaseOps";
import { CUSTOMER_LINK } from "./customerCredit";
import { useActor, useFinPerms } from "./perms";
import { MONEY_LABEL, moneyAccounts, tafqeet, VOUCHER_LABEL, voucherLines, voucherProblem, needsFx, crossCurrency, type VoucherInput } from "./treasury";
import { saveVoucher } from "./treasuryOps";
import { AccountSelect, BranchSelect, fmt, fromText, toText, today } from "./ui";
import { useAmountCurrency } from "./AmountCurrency";
import { baseOf, currencyName, currencyOf, currencySymbol, parseRate, rateOf, rateText } from "./currency";
import type { Fin } from "./useFinance";
import { printVoucher } from "./Treasury";

type Kind = "receipt" | "payment" | "transfer";
type Side = "general" | "supplier" | "customer";
type Row = { key: number; accountId: string; memo: string; centreId: string; amount: string };
let seq = 0;
const newRow = (accountId = ""): Row => ({ key: ++seq, accountId, memo: "", centreId: "", amount: "" });
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const kbd = (k: string) => <kbd className="rounded border border-line px-1 text-[11px]">{k}</kbd>;
const head = (n: string, title: string, extra?: ReactNode) => <div className="flex flex-wrap items-center gap-2 text-[14.5px] font-bold"><span className="grid size-6 place-items-center rounded-full bg-brass text-[12px] text-bg num">{n}</span>{title}{extra}</div>;
const balanceOf = (fin: Fin, id: string) => { let n = 0; if (id) for (const e of fin.entries) if (e.status === "posted") for (const l of e.lines) if (l.account === id) n += l.debit - l.credit; return n; };

/** خزائن وبنوك كأزرار (لو كتير قائمة) */
function MoneyTiles({ fin, accounts, value, onPick, label }: { fin: Fin; accounts: FinAccount[]; value: string; onPick: (id: string) => void; label: string }) {
  const tag = (a: FinAccount) => { const c = currencyOf(a, fin.settings); return c !== baseOf(fin.settings) ? ` · ${c}` : ""; };
  if (!accounts.length) return <div className="grid gap-1.5"><span className="text-[13px] font-semibold text-ink-2">{label}</span><span className="text-[12.5px] text-muted">مفيش خزائن أو بنوك. ضيفها من الخزائن والبنوك.</span></div>;
  if (accounts.length > 8) return <Select label={label} value={value} onChange={(e) => onPick(e.target.value)} options={[{ value: "", label: "اختر" }, ...accounts.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]}${tag(a)})` }))]} />;
  return (
    <div className="grid gap-1.5">
      <span className="text-[13px] font-semibold text-ink-2">{label}</span>
      <div className="grid grid-cols-2 gap-2">
        {accounts.map((a) => (
          <button key={a.id} type="button" data-nonav onClick={() => onPick(a.id)}
            className={cn("min-h-11 rounded-xl border px-2 py-2 text-[13.5px] font-semibold transition", a.id === value ? "border-brass bg-brass-soft text-ink shadow-sm" : "border-line bg-surface hover:border-brass/50")}>
            {a.name.ar}<span className="text-[11px] font-normal text-muted">{tag(a)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function VoucherForm({ fin, type, moneyId, onClose, onSaved }: { fin: Fin; type: Kind; moneyId?: string; onClose: () => void; onSaved: (e: FinEntry) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const perms = useFinPerms();
  const showBal = perms.has("balances");
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  const docs = useLive("finDocs").data;
  const customers = useLive("customers").data;
  const creditCustomers = useMemo(() => new Set(customers.filter((c) => c.creditOn).map((c) => c.id)), [customers]);
  const book = useMemo(() => supplierBook(docs, fin.entries, today()).filter((s) => s.doc.status === "active" || s.open.balance), [docs, fin.entries]);
  const entryById = useMemo(() => new Map(fin.entries.map((e) => [e.id, e])), [fin.entries]);
  const [side, setSide] = useState<Side>("general");
  const [d, setD] = useState({ date: today(), moneyId: moneyId ?? money[0]?.id ?? "", otherId: "", partyId: "", supplierId: "", party: "", memo: "", branchId: fin.branchId ?? "", ref: "", rate: "", fromBase: "", amount: "", fee: "", withhold: "", discount: "", onAccount: "" });
  const [rows, setRows] = useState<Row[]>(() => [newRow()]);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<FinEntry["attachments"]>([]);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const nav = useRef<HTMLDivElement>(null);
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const put = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const centres = fin.centres.filter((c) => c.active);
  const sup = side === "supplier" ? book.find((s) => s.doc.id === d.supplierId) : undefined;
  const payToSupplier = type === "payment" && side === "supplier";
  // الطرف: حساب الزبون/المورد بيبقى أول بند
  const partyAcc = side === "customer" ? d.partyId : side === "supplier" ? sup?.data.accountId ?? "" : "";
  const partyName = side === "customer" ? fin.byId.get(d.partyId)?.name.ar ?? "" : side === "supplier" ? sup?.doc.name ?? "" : d.party.trim();
  const pickParty = (p: Partial<typeof d>, acc: string) => {
    set(p);
    setRows((rs) => (rs.length === 1 && !rs[0].amount.trim() ? [{ ...rs[0], accountId: acc }] : rs.map((r, i) => (i === 0 && (!r.accountId || r.accountId === partyAcc) ? { ...r, accountId: acc } : r))));
  };

  /* ───── العملة: نفس حسابات السند القديم ───── */
  const base = baseOf(fin.settings);
  const multi = (fin.settings.currencies ?? []).length > 0;
  const mc = currencyOf(fin.byId.get(d.moneyId), fin.settings);
  const oc = type === "transfer" && d.otherId ? currencyOf(fin.byId.get(d.otherId), fin.settings) : undefined;
  const fxBase = { base, money: mc, other: oc };
  const fxOn = !payToSupplier && needsFx(fxBase, type);
  const cross = crossCurrency(fxBase, type);
  const neither = cross && mc !== base && oc !== base;
  const inverse = cross && mc === base;
  const lastRate = inverse ? rateOf(oc!, fin.settings) : cross ? ((rateOf(mc, fin.settings) ?? 0) && (rateOf(oc!, fin.settings) ?? 0) ? rateOf(mc, fin.settings)! / rateOf(oc!, fin.settings)! : null) : rateOf(mc !== base ? mc : oc ?? mc, fin.settings);
  const fxKey = `${mc}>${oc ?? ""}`;
  const [seen, setSeen] = useState("");
  if (fxOn && seen !== fxKey) { setSeen(fxKey); setD((x) => ({ ...x, rate: rateText(lastRate), fromBase: rateText(rateOf(mc, fin.settings)) })); }
  const typed = parseRate(d.rate);
  const rate = inverse ? (typed ? 1 / typed : 0) : typed;
  const mcRate = mc === base ? 1 : cross ? (oc === base ? typed : parseRate(d.fromBase)) : typed;
  const ac = useAmountCurrency(fin, payToSupplier ? base : mc);
  const sym = (c: string) => (c === base ? currencySymbol(c) : c);
  const oneLine = fxOn || ac.on;

  /* ───── البنود ───── */
  const lines = rows.filter((r) => r.accountId || r.amount.trim()).map((r) => ({ accountId: r.accountId, amount: fromText(r.amount), vat: 0, memo: r.memo.trim(), centreId: r.centreId || null }));
  const typedTotal = type === "transfer" ? fromText(d.amount) : lines.reduce((a, x) => a + x.amount, 0);
  const amount = ac.convert(typedTotal, mcRate);
  const feeAcc = useMemo(() => fin.accounts.find((a) => a.code === fin.settings.links["exp.bankfees"] && a.postable), [fin.accounts, fin.settings.links]);
  const manualFee = type === "transfer" && feeAcc ? fromText(d.fee) : 0;
  const first = lines[0];
  const input: VoucherInput = {
    type, date: d.date, moneyId: d.moneyId, otherId: type === "transfer" ? d.otherId : first?.accountId ?? "", amount, vat: 0,
    party: partyName, memo: d.memo || (lines.length === 1 ? first.memo : ""), branchId: d.branchId || null, centreId: type === "transfer" ? null : lines.length === 1 ? first.centreId : null, method: MONEY_LABEL[fin.byId.get(d.moneyId)?.kind ?? ""] ?? "", ref: d.ref, attachments: files,
    ...(type !== "transfer" && lines.length > 1 ? { items: lines } : {}),
    
  };
  input.paidIn = ac.paidIn(typedTotal);
  if (fxOn) input.fx = { ...fxBase, rate, ...(neither ? { fromBase: parseRate(d.fromBase) } : {}) };
  const fxLines = fxOn ? voucherLines(input, "vat") : [];
  const value = fxOn ? fxLines.reduce((s, l) => s + l.debit, 0) - manualFee : amount;
  const received = cross ? Math.round(amount * rate) : 0;

  /* ───── سداد مورد: الفواتير المفتوحة ───── */
  const items = sup?.open.items ?? [];
  const settled = Object.entries(picked).reduce((a, [, v]) => a + fromText(v), 0) + fromText(d.onAccount);
  const discount = fromText(d.discount);
  const bp = Math.round((Number(d.withhold) || 0) * 100);
  const net = Math.max(0, settled - discount);
  const cash = bp ? Math.round((net * (10_000 - bp)) / 10_000) : net;
  const withheld = net - cash;
  const pay: PayInput | null = sup ? { supplierId: sup.doc.id, date: d.date, moneyId: d.moneyId, amount: ac.convert(ac.on ? fromText(d.amount) : cash), paidIn: ac.paidIn(fromText(d.amount)), withholdBp: bp, discount, memo: d.memo, method: input.method, ref: d.ref, branchId: d.branchId || null, applied: Object.entries(picked).filter(([, v]) => fromText(v) > 0).map(([entryId, v]) => ({ entryId, amount: fromText(v) })) } : null;
  // عمولة الدفع من الحساب (Saqr 2027-01-01): تلقائي من كارت الحساب، وإلا رسوم التحويل اليدوية
  const pf = usePayFee(fin, d.moneyId, payToSupplier ? pay?.amount ?? 0 : amount, { off: type === "receipt" || fxOn });
  const fee = pf.field ? pf.fee : manualFee;
  if (fee) { input.fee = fee; input.feeId = pf.field ? pf.feeId : feeAcc!.id; if (pay) { pay.fee = fee; pay.feeId = input.feeId; } }
  const oldest = () => { let left = settled > 0 ? settled : sup?.open.balance ?? 0; const p: Record<string, string> = {}; for (const i of items) { if (left <= 0) break; const take = Math.min(i.open, left); p[i.entryId] = toText(take); left -= take; } setPicked(p); set({ onAccount: left > 0 ? toText(left) : "" }); };

  /* ───── المشاكل ───── */
  const total = (payToSupplier ? (pay?.amount ?? 0) : amount) + (type === "receipt" ? 0 : fee);
  const problem = (() => {
    if (!d.moneyId) return type === "receipt" ? "اختر الخزينة أو البنك اللي استلمنا فيه" : "اختر الخزينة أو البنك";
    if (typedTotal > 0 && ac.problem) return ac.problem;
    if (payToSupplier) {
      if (!sup) return "اختر المورد";
      if (!(settled > 0)) return "علّم الفواتير اللي بتسددها أو اكتب مبلغ تحت الحساب";
      if (discount > settled) return "الخصم أكبر من المبلغ";
      if (Object.entries(picked).some(([id, v]) => fromText(v) > (items.find((i) => i.entryId === id)?.open ?? 0))) return "مبلغ فاتورة أكبر من الباقي عليها";
      return cashProblem(payLines(pay!, { supplierAccountId: "x", withholdId: "w", discountId: "d" }), fin.entries, fin.byId);
    }
    if (side === "customer" && !d.partyId) return "اختر الزبون";
    if (side === "supplier" && !sup) return "اختر المورد";
    if (side === "supplier" && !partyAcc) return "المورد ده ملوش حساب لسه";
    if (oneLine && lines.length > 1) return "أكتر من بند مش متاح مع عملة تانية";
    if (type === "transfer" && fee && fxOn) return "رسوم التحويل مش متاحة مع عملة تانية";
    return voucherProblem(input) || (amount > 0 ? cashProblem(voucherLines(input, "vat"), fin.entries, fin.byId) : "");
  })();
  const limit = fin.settings.approvalLimit;
  const waits = limit != null && total > limit && !actor.canApprove;

  const save = async (print = false) => {
    if (problem || busy) return;
    setBusy(true);
    try {
      const e = payToSupplier ? await paySupplier(db, pay!, actor) : await saveVoucher(db, input, actor);
      toast({ tone: "success", title: e.status === "pending" ? "السند في انتظار الاعتماد" : `تم ترحيل ${VOUCHER_LABEL[type]} رقم ${e.meta.voucherNo}` });
      if (print && e.status !== "pending") printVoucher(fin, e);
      onSaved(e);
    } catch (x) { toast({ tone: "error", title: "تعذر الحفظ", description: err(x), duration: 9000 }); } finally { setBusy(false); }
  };

  /* ───── الكيبورد: Enter للخانة اللي بعدها، Enter في آخر بند يزود بند، Ctrl+Enter حفظ ───── */
  const fields = () => [...(nav.current?.querySelectorAll<HTMLElement>("input:not([type=file]):not([type=checkbox]), select") ?? [])].filter((x) => x.offsetParent !== null && !(x as HTMLInputElement).disabled);
  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); void save(); return; }
    const el = e.target as HTMLElement;
    if (!/^(INPUT|SELECT)$/.test(el.tagName) || el.closest("[data-nonav]")) return;
    e.preventDefault();
    const row = el.closest<HTMLElement>("[data-row]");
    const cells = row ? fields().filter((x) => row.contains(x)) : [];
    if (!oneLine && row && row.dataset.row === String(rows[rows.length - 1]?.key) && cells[cells.length - 1] === el) {
      const r = newRow();
      setRows((rs) => [...rs, r]);
      setTimeout(() => nav.current?.querySelector<HTMLElement>(`[data-row="${r.key}"] select, [data-row="${r.key}"] input`)?.focus(), 30);
      return;
    }
    const all = fields();
    all[all.indexOf(el) + 1]?.focus();
  };

  const balLine = (id: string, delta: Units) => {
    if (!showBal || !id) return null;
    const a = fin.byId.get(id);
    if (a && currencyOf(a, fin.settings) !== base) return <span className="text-[12px] text-muted">الحساب بعملة {currencyName(currencyOf(a, fin.settings))}</span>;
    const b = balanceOf(fin, id);
    return <span className="num text-[12.5px] text-muted" dir="rtl">الرصيد <b dir="ltr">{fmt(b)}</b>{delta ? <> ← بعد <b dir="ltr">{fmt(b + delta)}</b></> : null}</span>;
  };
  const partyBal = partyAcc && showBal ? balanceOf(fin, partyAcc) : null;
  const chips = (
    <div className="flex flex-wrap gap-2 text-[12.5px]">
      {partyBal != null ? <span className="rounded-full bg-surface-2 px-3 py-1">رصيد {side === "customer" ? "الزبون" : "المورد"}: <b className="num" dir="ltr">{fmt(Math.abs(partyBal))}</b> {partyBal > 0 ? "(عليه)" : partyBal < 0 ? "(له)" : ""}</span> : null}
      {sup && sup.overdue ? <span className="rounded-full bg-danger/10 px-3 py-1 text-danger">متأخر <b className="num" dir="ltr">{fmt(sup.overdue)}</b></span> : null}
      {sup && sup.data.withholdBp ? <span className="rounded-full bg-surface-2 px-3 py-1">خصم من المنبع {sup.data.withholdBp / 100}%</span> : null}
    </div>
  );
  const currencyBox = multi ? (
    <div className="grid gap-2 rounded-xl border border-brass/40 bg-brass-soft/30 p-3 text-[13px]">
      <div className="flex justify-between"><span className="text-muted">عملة الدفع</span><b>{currencyName(ac.on ? ac.cur : mc)} ({ac.on ? ac.cur : mc})</b></div>
      {type === "transfer" && oc && oc !== mc ? <div className="flex justify-between"><span className="text-muted">عملة الاستلام</span><b>{currencyName(oc)} ({oc})</b></div> : null}
      {!payToSupplier && type !== "transfer" && lines.length <= 1 ? ac.select : null}
      {fxOn ? <>
        <Input label={inverse ? `سعر الصرف: 1 ${oc} = كام ${sym(base)}` : cross ? `سعر الصرف: 1 ${mc} = كام ${oc === base ? sym(base) : oc}` : `سعر الصرف: 1 ${mc} = كام ${sym(base)}`} dir="ltr" inputMode="decimal" value={d.rate} onChange={(e) => set({ rate: e.target.value })} hint={lastRate ? `آخر سعر: ${rateText(lastRate)}` : "أول مرة بهذه العملة"} />
        {neither ? <Input label={`سعر 1 ${mc} بالعملة الأساسية`} dir="ltr" inputMode="decimal" value={d.fromBase} onChange={(e) => set({ fromBase: e.target.value })} /> : null}
        <div className="flex justify-between"><span className="text-muted">{cross ? `اللي هيوصل (${sym(oc!)})` : `بالعملة الأساسية (${sym(base)})`}</span><b className="num" dir="ltr">{cross ? (received ? fmt(received) : "—") : value ? fmt(value) : "—"}</b></div>
      </> : null}
      {ac.on ? ac.box(typedTotal, mcRate) : null}
      {!fxOn && !ac.on ? <span className="text-[12px] text-muted">نفس عملة الحسابات، مفيش سعر تحويل</span> : null}
    </div>
  ) : null;
  const grid = "md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_120px_32px]";
  const delta = type === "receipt" ? amount : -total;
  const title = type === "transfer" ? "تحويل بين الخزائن والبنوك" : VOUCHER_LABEL[type];

  const attach = (label: string) => (
    <div className="flex flex-wrap items-center gap-2">
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 2 * 1024 * 1024) return toast({ tone: "error", title: "الملف أكبر من 2 ميجا" }); setFiles([...files, { name: f.name, url: await readImage(f, 1200) }]); }} />
      <Button type="button" variant="outline" size="sm" icon={<Paperclip />} onClick={() => file.current?.click()}>{label}</Button>
      {files.map((f, i) => <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[13px]"><Paperclip className="size-3.5" />{f.name}<button type="button" aria-label="حذف المرفق" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="size-3.5" /></button></span>)}
    </div>
  );
  const docFields = (
    <>
      <Input label="رقم مرجعي" placeholder="شيك، تحويل، إيصال" dir="ltr" value={d.ref} onChange={(e) => set({ ref: e.target.value })} />
      <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => set({ date: e.target.value })} />
      <BranchSelect fin={fin} label="الفرع" className="w-full" all={null} value={d.branchId} onChange={(v) => set({ branchId: v })} />
    </>
  );

  return (
    <Dialog open onClose={onClose} size="2xl" title={title}>
      <div ref={nav} onKeyDown={onKeys} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          {type === "transfer" ? <>
            <section className="grid gap-3">
              {head("1", "من وإلى")}
              <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
                <div className="grid gap-2 rounded-2xl border border-line p-3">
                  <MoneyTiles fin={fin} label="من" accounts={money} value={d.moneyId} onPick={(id) => set({ moneyId: id, ...(id === d.otherId ? { otherId: "" } : {}) })} />
                  {balLine(d.moneyId, -(amount + fee))}
                </div>
                <ArrowLeft className="mx-auto size-6 text-brass max-md:-rotate-90" />
                <div className="grid gap-2 rounded-2xl border border-line p-3">
                  <MoneyTiles fin={fin} label="إلى" accounts={money.filter((a) => a.id !== d.moneyId)} value={d.otherId} onPick={(id) => set({ otherId: id })} />
                  {balLine(d.otherId, cross ? 0 : amount)}
                </div>
              </div>
            </section>
            <section className="grid gap-3 border-t border-line pt-4">
              {head("2", "المبلغ والمستند")}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Input label={`المبلغ (${sym(ac.cur)})`} autoFocus dir="ltr" inputMode="decimal" value={d.amount} onChange={(e) => set({ amount: e.target.value })} />
                {pf.field ?? (type === "transfer" && feeAcc ? <Input label="رسوم تحويل (لو فيه)" dir="ltr" inputMode="decimal" value={d.fee} onChange={(e) => set({ fee: e.target.value })} hint={`على حساب ${feeAcc.name.ar}`} /> : null)}
                {docFields}
              </div>
              <Textarea label="البيان" rows={2} value={d.memo} onChange={(e) => set({ memo: e.target.value })} />
              {attach("إرفاق إيصال الإيداع أو التحويل")}
            </section>
          </> : <>
            <section className="grid gap-3">
              {head("1", type === "receipt" ? "استلمنا من" : "صرفنا إلى")}
              <div className="grid items-end gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
                <Segmented size="sm" label="نوع الحساب" value={side} onChange={(v) => { setSide(v); setPicked({}); set({ partyId: "", supplierId: "", onAccount: "" }); setRows([newRow()]); }} options={[{ value: "general", label: "عام" }, { value: "supplier", label: "موردين" }, { value: "customer", label: "زبائن" }]} />
                {side === "general" ? <Input label={type === "receipt" ? "استلمنا من" : "المستفيد"} autoFocus value={d.party} onChange={(e) => set({ party: e.target.value })} />
                  : side === "customer" ? <AccountSelect fin={fin} manualOnly label="الزبون" placeholder="زبون يقبل آجل" value={d.partyId} onChange={(v) => pickParty({ partyId: v }, v)} filter={(a) => a.linkType === CUSTOMER_LINK && creditCustomers.has(a.linkId ?? "")} />
                  : <Select label="المورد" value={d.supplierId} onChange={(e) => { const s = book.find((x) => x.doc.id === e.target.value); setPicked({}); pickParty({ supplierId: e.target.value, withhold: s?.data.withholdBp ? String(s.data.withholdBp / 100) : "", onAccount: "" }, s?.data.accountId ?? ""); }} options={[{ value: "", label: "اختر المورد" }, ...book.map((s) => ({ value: s.doc.id, label: s.doc.name }))]} />}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">{docFields}</div>
              {chips}
            </section>
            <section className="grid gap-2 border-t border-line pt-4">
              {payToSupplier ? <>
                {head("2", "الفواتير المفتوحة", <span className="text-[12.5px] font-normal text-muted">· علّم اللي بتسدده، أو اكتب مبلغ تحت الحساب</span>)}
                {!sup ? <p className="text-[13px] text-muted">اختر المورد علشان تظهر فواتيره.</p> : !items.length ? <p className="text-[13px] text-muted">مفيش فواتير مفتوحة على المورد ده. تقدر تكتب مبلغ تحت الحساب.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13.5px]">
                      <thead><tr className="bg-surface-2/60 text-[12px] text-muted"><th className="w-8" /><th className="p-2 text-start">الفاتورة</th><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">الاستحقاق</th><th className="p-2 text-end">الباقي</th><th className="w-36 p-2 text-start">بيتسدد</th></tr></thead>
                      <tbody>{items.map((i) => { const e = entryById.get(i.entryId); const no = String(e?.meta?.invoiceNo ?? ""); const late = Math.round((Date.parse(today()) - Date.parse(i.due)) / 86_400_000); const on = picked[i.entryId] != null; return (
                        <tr key={i.entryId} className="border-b border-line/70">
                          <td className="p-2"><input type="checkbox" aria-label="تسديد الفاتورة" className="size-4 accent-[var(--color-brass,#b8892f)]" checked={on} onChange={(x) => { const p = { ...picked }; if (x.target.checked) p[i.entryId] = toText(i.open); else delete p[i.entryId]; setPicked(p); }} /></td>
                          <td className="p-2 font-semibold">{e?.memo.replace(/:.*$/, "") || i.ref}{no ? <span className="ms-1 text-muted" dir="ltr">{no}</span> : null}</td>
                          <td className="num p-2" dir="ltr">{i.date}</td>
                          <td className="p-2"><span className="num" dir="ltr">{i.due}</span>{late > 0 ? <span className="ms-1 rounded bg-danger/10 px-1.5 text-[11.5px] text-danger">متأخر {late} يوم</span> : null}</td>
                          <td className="num p-2 text-end" dir="ltr">{fmt(i.open)}</td>
                          <td className="p-1.5"><Input aria-label="بيتسدد" dir="ltr" inputMode="decimal" placeholder="—" value={picked[i.entryId] ?? ""} onChange={(x) => { const p = { ...picked }; if (x.target.value.trim()) p[i.entryId] = x.target.value; else delete p[i.entryId]; setPicked(p); }} /></td>
                        </tr>); })}</tbody>
                    </table>
                  </div>
                )}
                {sup ? <div className="flex flex-wrap items-end gap-3">
                  {items.length ? <button type="button" className="text-[13px] font-semibold text-brass-text" onClick={oldest}>سدد الأقدم أولاً</button> : null}
                  <Input label="+ مبلغ تحت الحساب" className="w-40" dir="ltr" inputMode="decimal" value={d.onAccount} onChange={(e) => set({ onAccount: e.target.value })} />
                </div> : null}
              </> : <>
                {head("2", "البنود")}
                <div className={cn("hidden gap-2 px-1 text-[12px] font-semibold text-muted md:grid", grid)}><span>الحساب</span><span>البيان</span><span>مركز التكلفة</span><span>المبلغ</span><span /></div>
                {(oneLine ? rows.slice(0, 1) : rows).map((r) => (
                  <div key={r.key} data-row={r.key} className={cn("grid items-center gap-2 rounded-xl border border-line/70 p-2 md:rounded-none md:border-0 md:border-b md:px-1", grid)}>
                    <AccountSelect fin={fin} manualOnly noOpen placeholder="الحساب" value={r.accountId} onChange={(v) => put(r.key, { accountId: v })} filter={(a) => !["cash", "bank", "wallet"].includes(a.kind) && (a.id === partyAcc || (a.linkType !== SUPPLIER_LINK && a.linkType !== CUSTOMER_LINK))} />
                    <Input aria-label="البيان" placeholder="البيان" value={r.memo} onChange={(e) => put(r.key, { memo: e.target.value })} />
                    {centres.length ? <Select aria-label="مركز التكلفة" value={r.centreId} onChange={(e) => put(r.key, { centreId: e.target.value })} options={[{ value: "", label: "بدون" }, ...centres.map((c) => ({ value: c.id, label: c.name.ar }))]} /> : <span className="text-[12px] text-muted max-md:hidden">—</span>}
                    <Input aria-label="المبلغ" placeholder={`المبلغ${ac.on || mc !== base ? ` (${sym(ac.cur)})` : ""}`} dir="ltr" inputMode="decimal" value={r.amount} onChange={(e) => put(r.key, { amount: e.target.value })} />
                    <Button size="sm" variant="ghost" icon={<X />} aria-label="حذف البند" tabIndex={-1} disabled={rows.length === 1} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} />
                  </div>
                ))}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-brass-text">
                  {oneLine ? <span className="font-normal text-muted">بالعملة التانية بند واحد بس</span> : <button type="button" onClick={() => setRows([...rows, newRow()])}>+ بند</button>}
                  <span className="ms-auto font-normal text-muted">{kbd("Enter")} للخانة اللي بعدها · {kbd("Alt+C")} حاسبة · {kbd("Ctrl+Enter")} حفظ</span>
                </div>
              </>}
              <Input label="البيان العام" value={d.memo} onChange={(e) => set({ memo: e.target.value })} />
              {attach(type === "receipt" ? "إرفاق صورة الشيك أو الإيصال" : "إرفاق الإيصال")}
            </section>
          </>}
        </div>
        <aside className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 lg:sticky lg:top-0 lg:self-start">
          {head("3", type === "transfer" ? "الملخص" : type === "receipt" ? "الاستلام والإجمالي" : "الدفع والإجمالي")}
          {type !== "transfer" ? <>
            <MoneyTiles fin={fin} label={type === "receipt" ? "استلمنا في" : "صرفنا من"} accounts={money} value={d.moneyId} onPick={(id) => set({ moneyId: id })} />
            {balLine(d.moneyId, delta)}
            {type === "payment" ? pf.field : null}
          </> : (
            <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-3 text-[13.5px]">
              <div className="flex justify-between"><span className="text-muted">من</span><b>{fin.byId.get(d.moneyId)?.name.ar ?? "—"}</b></div>
              <div className="flex justify-between"><span className="text-muted">إلى</span><b>{fin.byId.get(d.otherId)?.name.ar ?? "—"}</b></div>
              {feeAcc || fee ? <div className="flex justify-between"><span className="text-muted">رسوم</span><span className="num" dir="ltr">{fmt(fee)}</span></div> : null}
            </div>
          )}
          {currencyBox}
          {payToSupplier && ac.on ? <Input label={`المبلغ المدفوع (${ac.cur})`} dir="ltr" inputMode="decimal" value={d.amount} onChange={(e) => set({ amount: e.target.value })} /> : null}
          <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-3 text-[14px]">
            {payToSupplier ? <>
              <div className="flex justify-between"><span className="text-muted">المختار</span><span className="num" dir="ltr">{fmt(settled)}</span></div>
              <div className="flex items-center justify-between gap-2"><span className="text-muted">خصم مكتسب</span><Input aria-label="خصم مكتسب" className="w-28" dir="ltr" inputMode="decimal" placeholder="0" value={d.discount} onChange={(e) => set({ discount: e.target.value })} /></div>
              <div className="flex items-center justify-between gap-2"><span className="text-muted">خصم من المنبع %</span><Input aria-label="خصم من المنبع" className="w-28" dir="ltr" inputMode="decimal" placeholder="0" value={d.withhold} onChange={(e) => set({ withhold: e.target.value })} /></div>
              {withheld ? <div className="flex justify-between text-[13px]"><span className="text-muted">قيمة الخصم من المنبع</span><span className="num" dir="ltr">{fmt(withheld)}</span></div> : null}
              <div className="flex justify-between border-t border-line pt-2 text-[17px] font-bold"><span>المدفوع</span><span className="num" dir="ltr">{fmt(cash)}</span></div>
              {cash > 0 ? <div className="text-[12px] text-muted">{tafqeet(cash)}</div> : null}
            </> : <>
              <div className="flex justify-between text-[17px] font-bold"><span>{type === "transfer" ? "المبلغ" : "الإجمالي"}</span><span className="num" dir="ltr">{fmt(typedTotal)} <span className="text-[12px] font-normal">{sym(ac.cur)}</span></span></div>
              {typedTotal > 0 && ac.cur === base ? <div className="text-[12px] text-muted">{tafqeet(typedTotal)}</div> : null}
            </>}
          </div>
          {problem ? <span className="text-[13px] font-semibold text-danger">{problem}</span> : waits ? <span className="text-[13px] text-muted">المبلغ فوق حد الاعتماد، السند يروح للمدير</span> : null}
          <Button loading={busy} disabled={!!problem} onClick={() => save()}>{waits ? "إرسال للاعتماد" : "حفظ وترحيل"} <kbd className="ms-2 rounded border border-current/30 px-1 text-[11px] opacity-70">Ctrl+Enter</kbd></Button>
          {!waits ? <Button variant="ghost" disabled={!!problem || busy} onClick={() => save(true)}>حفظ وطباعة السند</Button> : null}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </aside>
      </div>
    </Dialog>
  );
}
