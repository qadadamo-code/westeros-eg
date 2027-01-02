/**
 * فاتورة مبيعات من الحسابات (Mohammed 2026-11-24 للموظفين؛ Saqr 2026-12-20: نفس شكل فاتورة الشراء، والمستفيد
 * موظف أو مورد أو زبون). بيع خامات ومنتجات من المخزن بتكلفتها، وسعر البيع بيتكتب، والقيد على حساب المستفيد أو الخزينة.
 */
import { useMemo, useRef, useState } from "react";
import { Ban, Plus, ReceiptText, Undo2, X } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc, FinEntry } from "@/data/financeTypes";
import type { StockItem } from "@/data/inventoryTypes";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, Input, Segmented, Select, Textarea, useToast } from "@/ui";
import { fmtDay, lineUnit } from "../lib";
import { explodeContext, explodeLine } from "@/modules/inventory/explode";
import { EntryView } from "./Journal";
import { EMPLOYEE } from "./payroll";
import { useActor, useFinPerms } from "./perms";
import { SUPPLIER } from "./purchases";
import { onAccount, PARTY_LABEL, partyOf, postStaffSale, returnable, returnMoney, returnStaffSale, saleReturnOf, saleTotal, saleTotals, STAFF_SALE, STAFF_SALE_RETURN, staffSaleOf, staffSaleProblem, type SaleParty, type StaffSaleInput } from "./staffSale";
import { MONEY_LABEL, moneyAccounts } from "./treasury";
import { AccountSelect, gridArrow, useSectionKeys, BranchSelect, esc, fmt, fromText, printDoc, PrintButton, toText, today, useBalanceHint } from "./ui";
import { useFinance, type Fin } from "./useFinance";

const err = (e: unknown) => String((e as Error)?.message ?? e);
const PARTIES: SaleParty[] = ["customer", "employee", "supplier"];

type Who = { id: string; name: string; sub: string };
function useParties(): Record<SaleParty, Who[]> {
  const docs = useLive("finDocs").data;
  const customers = useLive("customers").data;
  const accounts = useLive("finAccounts").data;
  return useMemo(() => {
    // الموظف بيظهر مرة واحدة حتى لو ليه أكتر من سجل بنفس الاسم (Saqr 2026-12-20): السجل اللي ليه حساب أولى
    const withAcc = new Set(accounts.filter((a) => a.linkType === "employee" && a.linkId).map((a) => a.linkId));
    const byName = new Map<string, FinDoc>();
    for (const d of docs) {
      if (d.kind !== EMPLOYEE || d.status === "stopped") continue;
      const k = d.name.replace(/\s+/g, " ").trim();
      const had = byName.get(k);
      if (!had || (!withAcc.has(had.id) && withAcc.has(d.id))) byName.set(k, d);
    }
    return {
    employee: [...byName.values()].map((d) => ({ id: d.id, name: d.name, sub: "" })).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    supplier: docs.filter((d) => d.kind === SUPPLIER && d.status === "active").map((d) => ({ id: d.id, name: d.name, sub: "" })).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    // الاسم يظهر في القائمة (Saqr 2026-12-20)، والتليفون تحته؛ الزبون اللي ملوش اسم بيظهر برقمه
    customer: customers.map((c) => { const n = (c.name ?? "").trim(); const ok = /\p{L}/u.test(n); return { id: c.id, name: ok ? n : c.phone || n, sub: ok ? c.phone : "" }; }).sort((a, b) => Number(!a.sub) - Number(!b.sub) || a.name.localeCompare(b.name, "ar")),
  }; }, [docs, customers, accounts]);
}

export default function SalesInvoice() {
  const fin = useFinance();
  const perms = useFinPerms();
  const can = perms.has("vouchers");
  const docs = useLive("finDocs").data;
  const [add, setAdd] = useState(false);
  const [show, setShow] = useState<FinDoc | null>(null);
  const [entry, setEntry] = useState<FinEntry | null>(null);
  const [ret, setRet] = useState<{ doc: FinDoc; cancel: boolean } | null>(null);
  // فلاتر (Saqr 2026-12-20): التاريخ والمستفيد
  const [f, setF] = useState({ from: "", to: "", kind: "" as "" | SaleParty, q: "", type: "" as "" | "sale" | "return" });
  const all = useMemo(() => docs.filter((d) => d.kind === STAFF_SALE || d.kind === STAFF_SALE_RETURN), [docs]);
  const list = useMemo(() => {
    const k = f.q.trim();
    return all.filter((d) => {
      const isRet = d.kind === STAFF_SALE_RETURN;
      const p = isRet ? saleReturnOf(d).party : partyOf(staffSaleOf(d));
      return (!f.type || (f.type === "return") === isRet) && (!f.kind || p === f.kind) && (!f.from || (d.date ?? "") >= f.from) && (!f.to || (d.date ?? "") <= f.to) && (!k || d.name.includes(k) || d.code === k);
    }).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt.localeCompare(a.createdAt));
  }, [all, f]);
  const sum = list.reduce((s, d) => s + (d.status === "cancelled" ? 0 : d.kind === STAFF_SALE_RETURN ? -saleReturnOf(d).total : staffSaleOf(d).total), 0);
  const openEntry = (id: string | null | undefined) => { const e = fin.entries.find((x) => x.id === id); if (e) setEntry(e); };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-muted">كل فواتير المبيعات ومرتجعاتها. بيع خامات ومصنعات وأصناف بيع لزبون أو موظف أو مورد، والقيد على حساب المستفيد (آجل) أو في الخزينة (نقدي).</p>
        {can ? <Button icon={<Plus />} onClick={() => setAdd(true)}>فاتورة مبيعات جديدة</Button> : null}
      </div>
      <Card className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[150px_150px_auto_auto_minmax(0,1fr)] lg:items-end">
        <Input label="من تاريخ" type="date" dir="ltr" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <Input label="إلى تاريخ" type="date" dir="ltr" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <div className="grid gap-1.5"><span className="text-[13px] font-semibold text-ink-2">المستفيد</span><Segmented label="المستفيد" value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[{ value: "", label: "الكل" }, ...PARTIES.map((p) => ({ value: p, label: PARTY_LABEL[p] }))]} /></div>
        <div className="grid gap-1.5"><span className="text-[13px] font-semibold text-ink-2">النوع</span><Segmented label="النوع" value={f.type} onChange={(type) => setF({ ...f, type })} options={[{ value: "", label: "الكل" }, { value: "sale", label: "فواتير" }, { value: "return", label: "مرتجعات" }]} /></div>
        <Input label="بحث" placeholder="اسم المستفيد أو رقم الفاتورة" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </Card>
      {list.length ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["النوع", "رقم", "التاريخ", "المستفيد", "الدفع", "التكلفة", "الإجمالي", "الحالة"].map((h) => <th key={h} className="border-b border-line px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{list.map((d) => {
              const isRet = d.kind === STAFF_SALE_RETURN;
              const x = isRet ? null : staffSaleOf(d), r = isRet ? saleReturnOf(d) : null;
              const p = r ? r.party : partyOf(x!);
              const credit = r ? r.refund === "credit" : onAccount(x!);
              const moneyId = r ? r.moneyId : x!.moneyId;
              const of = r ? all.find((o) => o.id === r.ofId) : null;
              const left = x && d.status !== "cancelled" ? returnable(d, all).reduce((s, q, i) => s + Math.round(q * x.lines[i].price), 0) : 0;
              return (
              <tr key={d.id} className={cn("cursor-pointer border-t border-line/60 hover:bg-surface-2/60", d.status === "cancelled" && "opacity-60")} onClick={() => (isRet ? openEntry(r!.entryId) : setShow(d))}>
                <td className="px-3 py-2">{isRet ? <Badge size="sm" tone="warn">{r!.cancel ? "إلغاء" : "مرتجع"}</Badge> : <Badge size="sm" tone="ok">فاتورة</Badge>}</td>
                <td className="num px-3 py-2 font-semibold" dir="ltr">{d.code}{of ? <span className="ms-1 text-[11.5px] font-normal text-muted">← {of.code}</span> : null}</td>
                <td className="px-3 py-2">{fmtDay(d.date ?? "")}</td>
                <td className="px-3 py-2"><span className="me-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] text-muted">{PARTY_LABEL[p]}</span>{d.name}</td>
                <td className="px-3 py-2">{credit ? `على حساب ال${PARTY_LABEL[p]}` : fin.byId.get(moneyId ?? "")?.name.ar ?? "نقدي"}</td>
                <td className="num px-3 py-2" dir="ltr">{fmt(r ? r.cost : x!.cost)}</td>
                <td className={cn("num px-3 py-2 font-semibold", isRet && "text-danger")} dir="ltr">{isRet ? "-" : ""}{fmt(r ? r.total : x!.total)}</td>
                <td className="px-3 py-2">{d.status === "cancelled" ? <Badge size="sm" tone="danger">ملغاة</Badge> : x && left < saleTotal(x.lines) ? <Badge size="sm">{left ? "مرتجع جزئي" : "مرتجعة"}</Badge> : null}</td>
              </tr>); })}</tbody>
            <tfoot><tr className="border-t border-line font-bold"><td className="px-3 py-2.5" colSpan={6}>الصافي ({list.length})</td><td className="num px-3 py-2.5" dir="ltr">{fmt(sum)}</td><td /></tr></tfoot>
          </table>
        </Card>
      ) : <EmptyState icon={<ReceiptText />} title={all.length ? "مفيش فواتير بالفلاتر دي" : "مفيش فواتير مبيعات لسه"} />}
      {add ? <InvoiceDialog fin={fin} onClose={() => setAdd(false)} onSaved={(d) => { setAdd(false); setShow(d); }} /> : null}
      {show ? (() => { const cur = docs.find((x) => x.id === show.id) ?? show; const left = returnable(cur, all).some((q) => q > 0); const live = can && cur.status !== "cancelled";
        return <DocView fin={fin} doc={cur} onClose={() => setShow(null)} onEntry={() => openEntry(staffSaleOf(cur).entryId)}
          onReturn={live && left ? () => setRet({ doc: cur, cancel: false }) : undefined} onCancel={live && left ? () => setRet({ doc: cur, cancel: true }) : undefined} />; })() : null}
      {ret ? <ReturnDialog fin={fin} doc={ret.doc} cancel={ret.cancel} all={all} onClose={() => setRet(null)} onSaved={() => { setRet(null); setShow(null); }} /> : null}
      {entry ? <EntryView key={entry.id} fin={fin} entry={fin.entries.find((x) => x.id === entry.id) ?? entry} onClose={() => setEntry(null)} onOpen={setEntry} /> : null}
    </div>
  );
}

function ReturnDialog({ fin, doc, cancel, all, onClose, onSaved }: { fin: Fin; doc: FinDoc; cancel: boolean; all: FinDoc[]; onClose: () => void; onSaved: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const items = useLive("stockItems").data;
  const menu = useLive("menuItems").data;
  const x = staffSaleOf(doc);
  const p = partyOf(x);
  const left = useMemo(() => returnable(doc, all), [doc, all]);
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  const [qty, setQty] = useState<string[]>(() => left.map((q) => (cancel ? String(q) : "")));
  const [d, setD] = useState({ date: today(), refund: (onAccount(x) ? "credit" : "cash") as "credit" | "cash", moneyId: x.moneyId ?? money[0]?.id ?? "", note: "" });
  const [busy, setBusy] = useState(false);
  const lines = qty.map((q, index) => ({ index, qty: Number(q) || 0 })).filter((l) => l.qty > 0);
  const m = returnMoney(x, lines);
  const over = lines.some((l) => l.qty > left[l.index] + 1e-6);
  const problem = !lines.length ? "اكتب الكمية المرتجعة" : over ? "الكمية أكبر من الباقي في الفاتورة" : d.refund === "cash" && !d.moneyId ? "اختر الخزينة" : "";
  const nameOf = (i: number) => { const l = x.lines[i]; return l.menuId ? menu.find((y) => y.id === l.menuId)?.name.ar ?? "صنف بيع" : items.find((y) => y.id === l.itemId)?.name.ar ?? "—"; };
  const unitOf = (i: number) => { const l = x.lines[i]; if (l.menuId) return "قطعة"; const it = items.find((y) => y.id === l.itemId); return it ? lineUnit(it).label : ""; };
  const save = async () => {
    setBusy(true);
    try {
      const r = await returnStaffSale(db, { ofId: doc.id, date: d.date, refund: d.refund, moneyId: d.refund === "cash" ? d.moneyId : null, lines, note: d.note, cancel }, actor);
      toast({ tone: "success", title: cancel ? `اتلغت الفاتورة ${doc.code}` : `تم تسجيل المرتجع ${r.code}` });
      onSaved();
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e), duration: 9000 }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={cancel ? `إلغاء فاتورة مبيعات ${doc.code}` : `مرتجع من فاتورة مبيعات ${doc.code}`}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        {problem ? <span className="me-auto text-[13px] font-semibold text-danger">{problem}</span> : <span className="me-auto text-[14px]">{cancel ? "هيرجع" : "المرتجع"} <b className="num" dir="ltr">{fmt(m.total)}</b> ج.م {d.refund === "credit" ? `على حساب ال${PARTY_LABEL[p]}` : "من الخزينة"}</span>}
        <Button variant="ghost" onClick={onClose}>رجوع</Button><Button variant={cancel ? "danger" : "primary"} loading={busy} disabled={!!problem} onClick={save}>{cancel ? "إلغاء الفاتورة" : "حفظ المرتجع"}</Button>
      </div>}>
      <div className="grid gap-3 text-[14px]">
        <p className="text-muted">{cancel ? "الإلغاء بيرجع كل الأصناف الباقية للمخزن بتكلفتها، وبيعكس القيد على نفس الحسابات، والفاتورة بتبقى ملغاة." : "اكتب الكمية اللي راجعة من كل صنف. الأصناف بترجع للمخزن بتكلفتها اللي طلعت بيها."} ال{PARTY_LABEL[p]}: <b>{doc.name}</b></p>
        <div className="grid gap-1.5">
          {x.lines.map((l, i) => (
            <div key={i} className="grid items-center gap-2 border-b border-line/60 pb-1.5 sm:grid-cols-[minmax(0,1fr)_110px_120px]">
              <div className="min-w-0"><b className="block truncate">{nameOf(i)}</b><span className="text-[12px] text-muted">في الفاتورة <span className="num" dir="ltr">{l.qty}</span> {unitOf(i)} · الباقي <span className="num" dir="ltr">{left[i]}</span> · السعر <span className="num" dir="ltr">{fmt(l.price)}</span></span></div>
              <Input aria-label="الكمية المرتجعة" className="h-10 text-center text-[14px]" dir="ltr" inputMode="decimal" placeholder="0" disabled={cancel || !left[i]} value={qty[i]} onChange={(e) => setQty(qty.map((q, j) => (j === i ? e.target.value : q)))} />
              <div className="num text-end font-semibold" dir="ltr">{fmt(Math.round((Number(qty[i]) || 0) * l.price), "—")}</div>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
          {cancel ? null : <div className="grid gap-1.5"><span className="text-[13px] font-semibold text-ink-2">رد المبلغ</span><Segmented label="رد المبلغ" block value={d.refund} onChange={(refund) => setD({ ...d, refund })} options={[{ value: "credit", label: `على حساب ال${PARTY_LABEL[p]}` }, { value: "cash", label: "نقدي من الخزينة" }]} /></div>}
          {!cancel && d.refund === "cash" ? <Select label="من خزينة أو بنك" value={d.moneyId} onChange={(e) => setD({ ...d, moneyId: e.target.value })} options={[{ value: "", label: "اختر" }, ...money.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]})` }))]} /> : null}
        </div>
        {m.vat ? <span className="text-[13px] text-muted">منها ضريبة <b className="num" dir="ltr">{fmt(m.vat)}</b></span> : null}
        <Textarea label="ملاحظة" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
      </div>
    </Dialog>
  );
}

type Row = { key: number; menuId?: string; itemId: string; locationId: string; qty: string; price: string; vat: string };
type Pick_ = { menu?: string; id: string; name: string; tag: string; sku?: string | null };
let seq = 0;
const blank = (p: Partial<Row> = {}): Row => ({ key: ++seq, itemId: "", locationId: "", qty: "1", price: "", vat: "", ...p });

function InvoiceDialog({ fin, onClose, onSaved }: { fin: Fin; onClose: () => void; onSaved: (d: FinDoc) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const items = useLive("stockItems").data;
  const locs = useLive("storageLocations").data;
  const levels = useLive("stockLevels").data;
  const parties = useParties();
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i] as [string, StockItem])), [items]);
  // أصناف البيع (Saqr 2026-12-20): من المنيو، وبتطلع من المخزن بالوصفة
  const menu = useLive("menuItems").data;
  const recipes = useLive("recipes").data;
  const modifiers = useLive("modifiers").data;
  const menuById = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  const ctx = useMemo(() => explodeContext(menu, items, recipes, modifiers), [menu, items, recipes, modifiers]);
  /** a menu item's cost by its recipe at the average cost of the branch's stock */
  const menuCost = (menuId: string) => {
    let c = 0;
    for (const [itemId, qty] of explodeLine({ itemId: menuId, qty: 1, modifiers: [] }, ctx)) {
      const lv = levels.filter((l) => l.itemId === itemId && (!d.branchId || l.branchId === d.branchId) && l.qty > 0);
      const q = lv.reduce((s, l) => s + l.qty, 0), v = lv.reduce((s, l) => s + l.value, 0);
      if (q > 0) c += (v / q) * qty; else { const it = itemById.get(itemId); if (it) c += it.lastCost * qty; }
    }
    return Math.round(c);
  };
  const revenue = useMemo(() => fin.ix.ordered().filter((a) => a.type === "revenue" && a.postable && a.active), [fin.ix]);
  const [d, setD] = useState({ party: "customer" as SaleParty, partyId: "", date: today(), payment: "credit" as "credit" | "cash", moneyId: money[0]?.id ?? "", revenueId: revenue.find((a) => a.code.startsWith("42"))?.id ?? revenue[0]?.id ?? "", discount: "", note: "", branchId: fin.branchId ?? "" });
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const moneyHint = useBalanceHint(fin, d.payment === "cash" ? d.moneyId : null);
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const levelOf = (itemId: string, locationId: string) => levels.find((l) => l.itemId === itemId && l.locationId === locationId);
  /** cost of one line unit in a warehouse: the warehouse's average */
  const unitCost = (itemId: string, locationId: string) => {
    const it = itemById.get(itemId), lv = levelOf(itemId, locationId);
    if (!it || !lv || !(lv.qty > 0)) return null;
    return Math.round((lv.value / lv.qty) * lineUnit(it).factor);
  };
  const have = (itemId: string, locationId: string) => { const it = itemById.get(itemId), lv = levelOf(itemId, locationId); return it && lv ? lv.qty / lineUnit(it).factor : 0; };
  /** the warehouse that holds the most of the item */
  const autoLoc = (it: StockItem, prev: string) => { const best = levels.filter((l) => l.itemId === it.id && l.qty > 0).sort((a, b) => b.qty - a.qty)[0]; return best?.locationId ?? prev; };
  const locOptions = useMemo(() => [{ value: "", label: "اختر المخزن" }, ...locs.filter((l) => l.active).map((l) => ({ value: l.id, label: l.name.ar }))], [locs]);

  const input: StaffSaleInput = { party: d.party, employeeId: d.partyId, date: d.date, payment: d.payment, moneyId: d.payment === "cash" ? d.moneyId : null, revenueId: d.revenueId, note: d.note, discount: fromText(d.discount), branchId: d.branchId || null, lines: rows.filter((r) => r.itemId || r.menuId).map((r) => ({ ...(r.menuId ? { menuId: r.menuId } : {}), itemId: r.itemId, locationId: r.locationId, qty: Number(r.qty) || 0, price: fromText(r.price), vatBp: Math.round((Number(r.vat) || 0) * 100) })) };
  const t = saleTotals(input.lines, input.discount);
  const cost = input.lines.reduce((s, l) => s + Math.round((l.menuId ? menuCost(l.menuId) : unitCost(l.itemId, l.locationId) ?? 0) * l.qty), 0);
  const problem = staffSaleProblem(input) || input.lines.map((l) => (!l.menuId && l.qty > have(l.itemId, l.locationId) + 1e-6 ? `الكمية المتوفرة من ${itemById.get(l.itemId)?.name.ar ?? ""} في المخزن أقل من المطلوب` : "")).find(Boolean) || "";

  // المستفيد: بحث بالاسم أو التليفون
  const [pq, setPq] = useState("");
  const [pOpen, setPOpen] = useState(false);
  const who = parties[d.party].find((x) => x.id === d.partyId);
  const pMatches = useMemo(() => { const k = pq.trim().toLowerCase(); const all = parties[d.party]; return (k ? all.filter((x) => x.name.toLowerCase().includes(k) || x.sub.includes(k)) : all).slice(0, 30); }, [parties, d.party, pq]);
  const partyBal = useMemo(() => {
    if (!d.partyId) return null;
    const link = d.party === "customer" ? "customer" : d.party === "supplier" ? "supplier" : "employee";
    const acc = fin.accounts.find((a) => a.linkType === link && a.linkId === d.partyId);
    if (!acc) return 0;
    let b = 0;
    for (const e of fin.entries) if (e.status === "posted") for (const l of e.lines) if (l.account === acc.id) b += l.debit - l.credit;
    return b;
  }, [d.party, d.partyId, fin.accounts, fin.entries]);

  // الأصناف: نفس بحث فاتورة الشراء
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const matches = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    const hit = (n: { ar: string; en?: string | null }, code?: string | null) => n.ar.toLowerCase().includes(k) || (n.en ?? "").toLowerCase().includes(k) || (code ?? "").toLowerCase().includes(k);
    const m: Pick_[] = menu.filter((x) => x.active !== false && hit(x.name)).map((x) => ({ menu: x.id, id: x.id, name: x.name.ar, tag: "صنف بيع" }));
    const s: Pick_[] = items.filter((i) => i.active !== false && hit(i.name, i.sku)).map((i) => ({ id: i.id, name: i.name.ar, tag: i.kind === "prep" ? "مصنع" : "خام", sku: i.sku }));
    return [...m, ...s].slice(0, 12);
  }, [items, menu, q]);
  const nav = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const focusCell = (key: number, col: string) => setTimeout(() => nav.current?.querySelector<HTMLElement>(`[data-cell="${key}-${col}"] input, [data-cell="${key}-${col}"] select`)?.focus(), 30);
  const addMenu = (id: string) => {
    const was = rows.find((r) => r.menuId === id);
    setQ(""); setHi(0);
    if (was) return focusCell(was.key, "qty");
    const m = menuById.get(id);
    const r = blank({ menuId: id, price: toText(m?.price) });
    setRows((rs) => [...rs, r]);
    focusCell(r.key, "qty");
  };
  const pick = (p: Pick_) => (p.menu ? addMenu(p.menu) : itemById.get(p.id) && addItem(itemById.get(p.id)!));
  const addItem = (it: StockItem) => {
    const was = rows.find((r) => !r.menuId && r.itemId === it.id);
    setQ(""); setHi(0);
    if (was) return focusCell(was.key, "qty");
    const r = blank({ itemId: it.id, locationId: autoLoc(it, rows[rows.length - 1]?.locationId ?? "") });
    setRows((rs) => [...rs, r]);
    focusCell(r.key, "qty");
  };
  const fields = () => [...(nav.current?.querySelectorAll<HTMLElement>("input:not([data-nonav]), select") ?? [])].filter((x) => x.offsetParent !== null && !(x as HTMLInputElement).disabled);
  const save = async () => {
    if (problem || busy) return;
    setBusy(true);
    try {
      const doc = await postStaffSale(db, input, actor);
      toast({ tone: "success", title: `تم تسجيل فاتورة المبيعات ${doc.code}` });
      onSaved(doc);
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e), duration: 9000 }); } finally { setBusy(false); }
  };
  useSectionKeys(nav, () => (problem ? toast({ tone: "error", title: problem }) : void save()));
  const onKeys = (e: React.KeyboardEvent) => {
    if (gridArrow(e, nav.current)) return;
    if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement;
    if (el.dataset.nonav != null || el.tagName === "TEXTAREA" || !/^(INPUT|SELECT)$/.test(el.tagName)) return;
    e.preventDefault();
    const row = el.closest<HTMLElement>("[data-row]");
    const cells = row ? fields().filter((x) => row.contains(x)) : [];
    if (row && row.dataset.row === String(rows[rows.length - 1]?.key) && cells[cells.length - 1] === el) { search.current?.focus(); return; }
    const all = fields(), i = all.indexOf(el);
    all[i + 1]?.focus();
  };
  const head = (n: string, title: string) => <div className="flex items-center gap-2 text-[14.5px] font-bold"><span className="grid size-6 place-items-center rounded-full bg-brass text-[12px] text-bg num">{n}</span>{title}</div>;
  const label = PARTY_LABEL[d.party];
  return (
    <Dialog open onClose={onClose} size="2xl" title="فاتورة مبيعات">
      <div ref={nav} onKeyDown={onKeys} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          <section data-sec="1" className="grid gap-3">
            {head("1", "المستفيد والفاتورة")}
            <Segmented label="المستفيد" block value={d.party} onChange={(p) => { setD({ ...d, party: p, partyId: "" }); setPq(""); }} options={PARTIES.map((p) => ({ value: p, label: PARTY_LABEL[p] }))} />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">
              <div className="relative grid gap-1.5">
                <span className="text-[13px] font-semibold text-ink-2">ال{label}</span>
                <input value={who && !pOpen ? `${who.name}${who.sub ? ` · ${who.sub}` : ""}` : pq} data-nonav placeholder={parties[d.party].length ? `اكتب اسم ال${label}${d.party === "customer" ? " أو تليفونه" : ""}` : `مفيش ${d.party === "customer" ? "زبائن" : d.party === "supplier" ? "موردين" : "موظفين"} متسجلين`} aria-label={`ال${label}`}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14.5px] outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                  onFocus={() => { setPOpen(true); setPq(""); }} onBlur={() => setTimeout(() => setPOpen(false), 150)}
                  onChange={(e) => { setPq(e.target.value); setPOpen(true); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && pMatches[0]) { e.preventDefault(); setD({ ...d, partyId: pMatches[0].id }); setPOpen(false); search.current?.focus(); } }} />
                {pOpen && pMatches.length ? (
                  <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-xl border border-line bg-surface shadow-xl">
                    {pMatches.map((x) => <button key={x.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setD({ ...d, partyId: x.id }); setPOpen(false); }} className={cn("flex w-full items-center gap-2 px-3 py-2 text-start text-[14px] hover:bg-surface-2", x.id === d.partyId && "bg-brass-soft")}><b className="min-w-0 flex-1 truncate">{x.name}</b>{x.sub ? <span className="num text-[12px] text-muted" dir="ltr">{x.sub}</span> : null}</button>)}
                  </div>
                ) : null}
              </div>
              <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
              <BranchSelect fin={fin} label="الفرع" className="w-full" all={null} value={d.branchId} onChange={(v) => setD({ ...d, branchId: v })} />
            </div>
          </section>

          <section data-sec="2" className="grid gap-2 border-t border-line pt-4">
            {head("2", "الأصناف")}
            <div>
              <div className="line-table lt-joined grid gap-1.5" style={{ "--lt-min": "724px" } as React.CSSProperties}>
                <div className="lt-head hidden grid-cols-[24px_minmax(120px,1.5fr)_minmax(100px,1fr)_96px_70px_96px_56px_86px_28px] gap-2 px-1 text-[12px] font-semibold text-muted md:grid">
                  <span className="text-center">#</span><span>الصنف</span><span>المخزن</span><span>الكمية</span><span>التكلفة</span><span>سعر البيع</span><span>ضريبة %</span><span className="text-end">الإجمالي</span><span />
                </div>
                {rows.map((r, i) => {
                  const item = r.menuId ? undefined : itemById.get(r.itemId);
                  const mi = r.menuId ? menuById.get(r.menuId) : undefined;
                  const unit = item ? lineUnit(item).label : mi ? "قطعة" : "";
                  const uc = r.menuId ? menuCost(r.menuId) : r.itemId && r.locationId ? unitCost(r.itemId, r.locationId) : null;
                  const price = fromText(r.price);
                  const short = !r.menuId && r.itemId && r.locationId && (Number(r.qty) || 0) > have(r.itemId, r.locationId) + 1e-6;
                  return (
                    <div key={r.key} data-row={r.key} className="grid items-center gap-2 rounded-xl border border-line/70 p-2 md:grid-cols-[24px_minmax(120px,1.5fr)_minmax(100px,1fr)_96px_70px_96px_56px_86px_28px] md:rounded-none md:border-0 md:border-b md:px-1">
                      <span className="lt-n">{i + 1}</span>
                      {mi ? <>
                        <div className="min-w-0"><b className="block truncate text-[14px]">{mi.name.ar}</b><span className="text-[11.5px] text-brass-text">صنف بيع</span></div>
                        <span className="text-[12.5px] text-muted">بالوصفة من مخازن الفرع</span>
                      </> : <>
                      <div className="min-w-0"><b className="block truncate text-[14px]">{item?.name.ar ?? "—"}</b><span className={cn("text-[11.5px]", short ? "font-semibold text-danger" : "text-muted")}>{item?.kind === "prep" ? "مصنع · " : ""}المتوفر <span className="num" dir="ltr">{r.locationId ? Math.round(have(r.itemId, r.locationId) * 100) / 100 : "—"}</span> {unit}</span></div>
                      <div data-cell={`${r.key}-loc`}><Select aria-label="المخزن" className="h-10 text-[14px]" title={locs.find((l) => l.id === r.locationId)?.name.ar} value={r.locationId} onChange={(e) => set(r.key, { locationId: e.target.value })} options={locOptions} /></div>
                      </>}
                      <div data-cell={`${r.key}-qty`} className="flex items-center gap-1">
                        <Input aria-label="الكمية" dir="ltr" inputMode="decimal" className="h-10 min-w-0 text-center text-[14px]" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} />
                        {unit ? <span className="shrink-0 text-[11.5px] text-muted">{unit}</span> : null}
                      </div>
                      <div className="num text-[13px] text-muted" dir="ltr" title="تكلفة الوحدة في المخزن">{uc == null ? "—" : fmt(uc)}</div>
                      <div className="grid min-w-0 gap-0.5">
                        <Input aria-label="سعر البيع" className="h-10 text-[14px]" placeholder="السعر" dir="ltr" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} />
                        {uc != null && price ? <span className={cn("text-[11px] num", price < uc ? "text-danger" : "text-ok")} dir="ltr">{price < uc ? "خسارة" : "ربح"} {fmt(Math.abs(price - uc))}</span> : null}
                      </div>
                      <Input aria-label="ضريبة %" className="h-10 text-[14px]" dir="ltr" inputMode="decimal" placeholder="0" value={r.vat} onChange={(e) => set(r.key, { vat: e.target.value })} />
                      <div className="num text-end text-[14px] font-semibold" dir="ltr">{fmt(Math.round((Number(r.qty) || 0) * price), "—")}</div>
                      <Button size="sm" variant="ghost" icon={<X />} aria-label="حذف السطر" tabIndex={-1} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} />
                    </div>
                  );
                })}
              </div>
            <div className="lt-add relative">
              <input ref={search} value={q} data-nonav data-sec-focus placeholder="اكتب اسم الصنف أو الكود وادوس Enter يتضاف سطر …" aria-label="بحث عن صنف"
                className="h-12 w-full rounded-xl border border-brass/50 bg-surface px-3 text-[14.5px] outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                onChange={(e) => { setQ(e.target.value); setHi(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length - 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                  else if (e.key === "Escape" && q) { e.preventDefault(); e.stopPropagation(); setQ(""); }
                  else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const it = matches[hi]; if (it) pick(it); }
                }} />
              {matches.length ? (
                <div className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-72 overflow-auto rounded-xl border border-line bg-surface shadow-xl">
                  {matches.map((p, i) => { const it = p.menu ? null : itemById.get(p.id); const lv = it ? levels.filter((l) => l.itemId === it.id).reduce((s, l) => s + l.qty, 0) / lineUnit(it).factor : 0; const mp = p.menu ? menuById.get(p.menu)?.price : null; return (
                    <button key={`${p.menu ? "m" : "s"}${p.id}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className={cn("flex w-full items-center gap-2 px-3 py-2 text-start text-[14px]", i === hi ? "bg-brass-soft" : "hover:bg-surface-2")}>
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", p.menu ? "bg-brass-soft text-brass-text" : p.tag === "مصنع" ? "bg-ok/15 text-ok" : "bg-surface-2 text-muted")}>{p.tag}</span>
                      <b className="min-w-0 flex-1 truncate">{p.name}</b>{p.sku ? <span className="num text-[12px] text-muted" dir="ltr">{p.sku}</span> : null}
                      <span className="text-[12px] text-muted">{it ? <>المتوفر <span className="num" dir="ltr">{Math.round(lv * 100) / 100}</span> {lineUnit(it).label}</> : mp ? <>سعر المنيو <span className="num" dir="ltr">{fmt(mp)}</span></> : null}</span>
                    </button>); })}
                </div>
              ) : null}
            </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-brass-text">
              <button type="button" onClick={() => setRows(rows.map((r) => ({ ...r, vat: "14" })))}>ضريبة 14% على الكل</button>
              <span className="ms-auto font-normal text-muted"><kbd className="rounded border border-line px-1 text-[11px]">Enter</kbd> للخانة اللي بعدها · <kbd className="rounded border border-line px-1 text-[11px]">Ctrl+Enter</kbd> القسم اللي بعده · <kbd className="rounded border border-line px-1 text-[11px]">Ctrl+S</kbd> حفظ</span>
            </div>
            <Textarea label="ملاحظات" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
          </section>
        </div>

        <aside data-sec="3" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 lg:sticky lg:top-0 lg:self-start">
          {head("3", "الدفع والإجمالي")}
          {who && partyBal != null ? <div className="flex flex-wrap gap-1.5 text-[12px]"><span className="rounded-full bg-surface px-2.5 py-1">رصيد ال{label} <b className="num" dir="ltr">{fmt(partyBal)}</b> {partyBal > 0 ? "مدين" : partyBal < 0 ? "دائن" : ""}</span></div> : null}
          <Segmented label="الدفع" block value={d.payment} onChange={(p) => setD({ ...d, payment: p })} options={[{ value: "credit", label: `آجل على ال${label}` }, { value: "cash", label: "نقدي" }]} />
          {d.payment === "cash" ? <Select label="إلى خزينة أو بنك" value={d.moneyId} hint={moneyHint} onChange={(e) => setD({ ...d, moneyId: e.target.value })} options={[{ value: "", label: "اختر" }, ...money.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]})` }))]} />
            : <span className="text-[12px] text-muted">{d.party === "supplier" ? "هيتخصم من اللي علينا للمورد" : d.party === "employee" ? "هيتسجل على حساب الموظف (يتخصم من المرتب)" : "هيتسجل على حساب الزبون تحت العملاء"}</span>}
          <AccountSelect fin={fin} label="حساب الإيراد" value={d.revenueId} onChange={(v) => setD({ ...d, revenueId: v })} filter={(a) => a.type === "revenue"} />
          <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-3 text-[14px]">
            <div className="flex justify-between"><span className="text-muted">التكلفة</span><span className="num text-muted" dir="ltr">{fmt(cost)}</span></div>
            <div className="flex justify-between"><span className="text-muted">قيمة البيع</span><span className="num" dir="ltr">{fmt(t.gross)}</span></div>
            <div className="flex items-center justify-between gap-2"><span className="text-muted">خصم</span><Input aria-label="خصم على الفاتورة" dir="ltr" inputMode="decimal" placeholder="0" className="w-28" value={d.discount} onChange={(e) => setD({ ...d, discount: e.target.value })} /></div>
            <div className="flex justify-between"><span className="text-muted">ضريبة القيمة المضافة</span><span className="num" dir="ltr">{fmt(t.vat)}</span></div>
            <div className="flex justify-between border-t border-line pt-2 text-[17px] font-bold"><span>الإجمالي</span><span className="num" dir="ltr">{fmt(t.total)}</span></div>
            {t.net && cost ? <div className="flex justify-between text-[12.5px]"><span className="text-muted">الربح</span><span className={cn("num font-semibold", t.net - cost < 0 ? "text-danger" : "text-ok")} dir="ltr">{fmt(t.net - cost)}</span></div> : null}
          </div>
          {problem ? <span className="text-[13px] font-semibold text-danger">{problem}</span> : null}
          <Button loading={busy} disabled={!!problem} onClick={save}>حفظ وترحيل <kbd className="ms-2 rounded border border-current/30 px-1 text-[11px] opacity-70">Ctrl+S</kbd></Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </aside>
      </div>
    </Dialog>
  );
}

function DocView({ fin, doc, onClose, onEntry, onReturn, onCancel }: { fin: Fin; doc: FinDoc; onClose: () => void; onEntry: () => void; onReturn?: () => void; onCancel?: () => void }) {
  const items = useLive("stockItems").data;
  const locs = useLive("storageLocations").data;
  const x = staffSaleOf(doc);
  const p = partyOf(x);
  const t = saleTotals(x.lines, x.discount ?? 0);
  const title = `فاتورة مبيعات ${doc.code}`;
  const pay = onAccount(x) ? `آجل على ال${PARTY_LABEL[p]}` : fin.byId.get(x.moneyId ?? "")?.name.ar ?? "نقدي";
  const menu = useLive("menuItems").data;
  const rows = x.lines.map((l) => { if (l.menuId) { const m = menu.find((i) => i.id === l.menuId); const v = Math.round(l.qty * l.price); return { name: m?.name.ar ?? "صنف بيع", where: "بالوصفة", qty: `${l.qty} قطعة`, price: l.price, value: v, vat: Math.round((v * (l.vatBp ?? 0)) / 10000) }; } const it = items.find((i) => i.id === l.itemId); const v = Math.round(l.qty * l.price); return { name: it?.name.ar ?? "—", where: locs.find((w) => w.id === l.locationId)?.name.ar ?? "", qty: `${Math.round(l.qty * 1000) / 1000} ${it ? lineUnit(it).label : ""}`, price: l.price, value: v, vat: Math.round((v * (l.vatBp ?? 0)) / 10000) }; });
  const print = () => printDoc(title, `<h1>${esc(title)}</h1>
    <div class="row"><span>ال${PARTY_LABEL[p]}: <b>${esc(doc.name)}</b></span><span>التاريخ: <b>${esc(fmtDay(doc.date ?? ""))}</b></span><span>الدفع: <b>${esc(pay)}</b></span></div>
    <table style="width:100%;border-collapse:collapse;margin-top:8px"><tr>${["الصنف", "المخزن", "الكمية", "السعر", "القيمة", "الضريبة"].map((h) => `<th style="border:1px solid #999;padding:4px 8px;text-align:right;background:#eee">${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${[r.name, r.where, r.qty, fmt(r.price), fmt(r.value), fmt(r.vat, "")].map((c) => `<td style="border:1px solid #999;padding:4px 8px">${esc(c)}</td>`).join("")}</tr>`).join("")}</table>
    <div class="row" style="justify-content:flex-end">${t.discount ? `<span>خصم: <b>${fmt(t.discount)}</b></span>` : ""}<span>الضريبة: <b>${fmt(t.vat)}</b></span><span>الإجمالي: <b>${fmt(x.total)} ج.م</b></span></div>
    ${x.note ? `<div class="box">${esc(x.note)}</div>` : ""}<div class="sign"><span>المستلم</span><span>المحاسب</span><span>المدير</span></div>`);
  return (
    <Dialog open onClose={onClose} size="lg" title={title} footer={<div className="flex flex-wrap justify-end gap-2">{onCancel ? <Button variant="outline" className="text-danger" icon={<Ban />} onClick={onCancel}>إلغاء الفاتورة</Button> : null}{onReturn ? <Button variant="outline" icon={<Undo2 />} onClick={onReturn}>مرتجع</Button> : null}<PrintButton onClick={print} />{x.entryId ? <Button variant="secondary" onClick={onEntry}>القيد المحاسبي</Button> : null}<Button variant="ghost" onClick={onClose}>إغلاق</Button></div>}>
      <div className="grid gap-3 text-[14px]">
        <div className="flex flex-wrap gap-x-5 gap-y-1"><span>ال{PARTY_LABEL[p]}: <b>{doc.name}</b></span><span>التاريخ: <b>{fmtDay(doc.date ?? "")}</b></span><span>الدفع: <b>{pay}</b></span>{x.by ? <span className="text-muted">بواسطة {x.by}</span> : null}</div>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px]">
          <thead><tr className="text-[12.5px] text-muted">{["الصنف", "المخزن", "الكمية", "السعر", "القيمة"].map((h) => <th key={h} className="border-b border-line px-2 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/60"><td className="px-2 py-1.5">{r.name}</td><td className="px-2 py-1.5 text-muted">{r.where}</td><td className="px-2 py-1.5">{r.qty}</td><td className="num px-2 py-1.5" dir="ltr">{fmt(r.price)}</td><td className="num px-2 py-1.5" dir="ltr">{fmt(r.value)}</td></tr>)}</tbody>
        </table></div>
        <div className="grid justify-end gap-1 text-end">
          <span className="text-muted">التكلفة <b className="num" dir="ltr">{fmt(x.cost)}</b></span>
          {t.discount ? <span>خصم <b className="num" dir="ltr">{fmt(t.discount)}</b></span> : null}
          {t.vat ? <span>الضريبة <b className="num" dir="ltr">{fmt(t.vat)}</b></span> : null}
          <span className="text-[17px] font-bold">الإجمالي <span className="num" dir="ltr">{fmt(x.total)}</span></span>
        </div>
        {x.note ? <p className="rounded-xl bg-surface-2 px-3 py-2">{x.note}</p> : null}
      </div>
    </Dialog>
  );
}
