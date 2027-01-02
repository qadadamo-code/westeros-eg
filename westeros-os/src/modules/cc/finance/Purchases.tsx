/** المشتريات والموردون (بقوا 3 خانات Saqr 2026-12-16): الموردون وأرصدتهم، فواتير الشراء، المرتجعات، السداد، وأعمار الديون. */
import { postPayFee, usePayFee } from "./payFee";
import { KPI_HELP } from "./kpiHelp";
import { HelpLabel } from "@/ui";
import { fmtCode } from "@/lib/codes";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, BellRing, FileText, Receipt, PackageCheck, Wallet, Paperclip, Pencil, Plus, Search, Truck, Trash2, Undo2, X } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc, FinEntry } from "@/data/financeTypes";
import type { StockItem, StockRequest } from "@/data/inventoryTypes";
import { awaitingInvoice, awaitingInvoices, qtyDiffs, requestsFor } from "../stores/purchase";
import { buyStockOf, buyStockText } from "../stores/buyStock";
import { listsOf as mfgListsOf } from "../lib";
import { cn } from "@/lib/cn";
import { readImage } from "@/modules/inventory/bits";
import { Badge, Button, Card, Dialog, EmptyState, Input, Segmented, Select, Switch, Textarea, useToast } from "@/ui";
import { fmtDay, lineUnit } from "../lib";
import { ExportButton } from "../ui";
import { EntryView } from "./Journal";
import { useActor, useFinPerms } from "./perms";
import { useLinkedStores } from "./linkedStores";
import { AGE_BUCKETS, daysLate, supplierBook, paySplit, PURCHASE, PURCHASE_RETURN, purchaseOf, purchaseProblem, purchaseTotals, supplierOf, NO_CREDIT_WHY, type PurchaseLine } from "./purchases";
import { editPurchase, paySupplier, postPurchase, postReturn, saveSupplier, type PurchaseEdit } from "./purchaseOps";
import { warmJournal } from "./journalOps";
import { METHODS, MONEY_LABEL, moneyAccounts } from "./treasury";
import { BuyMethodSelect, BuyPayTiles, useBuyMethods } from "./PayMethods";
import { AccountSelect, gridArrow, useSectionKeys, useBalanceHint, BranchSelect, esc, fmt, fromText, SplitPays, splitsOf, type SplitRow, printDoc, PrintButton, printTable, toText, today, Toolbar } from "./ui";
import { baseOf, currencyName, currencyOf, currencySymbol, parseRate, rateOf, rateText } from "./currency";
import { useAmountCurrency } from "./AmountCurrency";
import { useFinance, type Fin } from "./useFinance";
import { drawerMoves, settleDrawerMove, type DrawerMoveRow } from "./drawerSettle";
import { ExpenseDialog } from "./Treasury";
import { useSession } from "@/auth/session";
import { useCc } from "../useCc";
import { useMay } from "../useAccess";
import { RawDialog } from "../catalog/RawMaterials";
import SupplierPrices from "./SupplierPrices";
import RequestsList from "../stores/Purchases";
import { SuppliersExcel } from "./SuppliersExcel";
import { Orders, Quotes } from "./PurchaseOrders";
import { addDeposit, delivered, orderOf, remaining } from "./orders";

/** أمر شراء بيتسجل عليه توريد (Saqr 2027-01-01) */
type OrderPick = { id: string; code: string; supplierId: string; lines: { itemId: string; qty: number; price: number; locationId: string }[] };

const err = (e: unknown) => String((e as Error)?.message ?? e);
type Tab = "received" | "drawer" | "suppliers" | "invoices" | "returns" | "ageing" | "prices" | "requests" | "diffs" | "quotes" | "orders";
/** Saqr 2026-12-16: المشتريات والمصاريف (فواتير + مرتجعات) / الموردين (الموردون + أعمار الديون + الأسعار) / مراجعات */
export type PurchasesView = "buy" | "suppliers" | "reviews";
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

function useSuppliers(fin: Fin, docs: FinDoc[]) {
  return useMemo(() => supplierBook(docs, fin.entries, today()), [docs, fin.entries]);
}

export default function Purchases({ view: part = "buy" }: { view?: PurchasesView }) {
  const fin = useFinance();
  const perms = useFinPerms();
  const can = perms.has("vouchers");
  const docs = useLive("finDocs").data;
  const [tabPicked, setTab] = useState<Tab | null>(null);
  const [supplier, setSupplier] = useState<FinDoc | "new" | null>(null);
  const [invoice, setInvoice] = useState<{ supplierId?: string; request?: StockRequest; drawer?: DrawerMoveRow; edit?: FinDoc; order?: OrderPick } | null>(null);
  const [draftOrder, setDraftOrder] = useState<FinDoc | null>(null);
  const [deposit, setDeposit] = useState<FinDoc | null>(null);
  const canEdit = perms.has("docs.edit");
  // مدفوعات بدون فاتورة/سند (Saqr 2026-12-10): صرف وإيداع درج الكاشير لحد ما يتسجل لهم مقابل
  const linkId = (key: string) => fin.accounts.find((a) => a.code === fin.settings.links[key])?.id ?? null;
  const pendingId = linkId("drawer.pending"), depositsId = linkId("drawer.in");
  const moves = useMemo(() => drawerMoves(fin.entries, docs, { pending: pendingId, deposits: depositsId }), [fin.entries, docs, pendingId, depositsId]);
  const openMoves = moves.filter((m) => !m.settled).length;
  const [voucher, setVoucher] = useState<DrawerMoveRow | null>(null);
  const [expense, setExpense] = useState<DrawerMoveRow | null>(null);
  // طلب شراء: what the warehouse keeper received and no purchase invoice entered yet
  const requests = useLive("stockRequests").data;
  const received = useMemo(() => awaitingInvoices(requests), [requests]);
  const buyMode = buyStockOf(mfgListsOf(useLive("mfgSettings").data[0] ?? null));
  // فاتورة بانتظار الاستلام (Saqr 2027-01-01): أصنافها لسا ما دخلت المخزن
  const waitingInv = useMemo(() => new Set(requests.flatMap((r) => r.lines.filter((l) => l.invoiceId && l.stocked === false || l.invoiceId && r.status === "sent" && l.receivedQty == null).map((l) => l.invoiceId!))), [requests]);
  // فروقات التوريد: كمية الفاتورة غير المستلمة لكل صنف
  const diffs = useMemo(() => {
    const byId = new Map(docs.map((x) => [x.id, x]));
    return qtyDiffs(requests, (id, item) => { const x = byId.get(id); if (!x || x.status === "cancelled") return null; const q = purchaseOf(x).lines.filter((l) => l.itemId === item).reduce((a, l) => a + l.qty, 0); return q || null; }, "2000-01-01")
      .filter((d) => d.invoiced != null && Math.abs(d.invoiced - (d.got ?? 0)) > 0.0005)
      .map((d) => ({ ...d, invoice: byId.get(d.invoiceId ?? "") ?? null }));
  }, [requests, docs]);
  const [ret, setRet] = useState<{ of?: FinDoc; supplierId?: string } | null>(null);
  const [pay, setPay] = useState<FinDoc | null>(null);
  const [show, setShow] = useState<FinDoc | null>(null);
  const [view, setView] = useState<FinEntry | null>(null);
  const suppliers = useSuppliers(fin, docs);
  // بحث + إخفاء الموردين برصيد صفر في قائمة الموردين (Saqr 2027-01-02)
  const [supQ, setSupQ] = useState("");
  const [hideZero, setHideZeroRaw] = useState(() => { try { return localStorage.getItem("westeros.fin.sup.hideZero") === "1"; } catch { return false; } });
  const setHideZero = (v: boolean) => { setHideZeroRaw(v); try { localStorage.setItem("westeros.fin.sup.hideZero", v ? "1" : "0"); } catch { /* ignore */ } };
  const supShown = useMemo(() => {
    const q = supQ.trim().toLowerCase();
    return suppliers.filter((s) => (!hideZero || Math.abs(s.open.balance) >= 0.005) && (!q || [s.doc.name, s.doc.code, fmtCode("supplier", s.doc.code), s.data.phone].some((v) => String(v ?? "").toLowerCase().includes(q))));
  }, [suppliers, supQ, hideZero]);
  const invoices = useMemo(() => docs.filter((d) => d.kind === PURCHASE).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || Number(b.code) - Number(a.code)), [docs]);
  const returns = useMemo(() => docs.filter((d) => d.kind === PURCHASE_RETURN).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || Number(b.code) - Number(a.code)), [docs]);
  const owed = suppliers.reduce((s, x) => s + x.open.balance, 0), overdue = suppliers.reduce((s, x) => s + x.overdue, 0), soon = suppliers.reduce((s, x) => s + x.soon, 0);
  const TABS: Record<PurchasesView, { value: Tab; label: string }[]> = {
    buy: [{ value: "invoices", label: "فواتير الشراء" }, { value: "requests", label: "طلبات الشراء" }, { value: "quotes", label: "عروض الأسعار" }, { value: "orders", label: "أوامر الشراء" }, { value: "returns", label: "المرتجعات" }],
    suppliers: [{ value: "suppliers", label: "الموردون" }, { value: "ageing", label: "أعمار الديون" }, { value: "prices", label: "أسعار الموردين" }],
    reviews: [{ value: "received", label: received.length ? `مستلم بدون فاتورة (${received.length})` : "مستلم بدون فاتورة" }, { value: "diffs", label: diffs.length ? `فروقات التوريد (${diffs.length})` : "فروقات التوريد" }, { value: "drawer", label: openMoves ? `مدفوعات بدون فاتورة/سند (${openMoves})` : "مدفوعات بدون فاتورة/سند" }],
  };
  const tabs = TABS[part];
  const tab: Tab = tabPicked && tabs.some((t) => t.value === tabPicked) ? tabPicked : part === "reviews" && !received.length && openMoves ? "drawer" : tabs[0].value;
  const openEntry = (id: string | null | undefined) => { const e = fin.entries.find((x) => x.id === id); if (e) setView(e); };
  return (
    <div className="grid gap-4">
      <Toolbar lead={<Segmented size="sm" className="max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:[&>button]:h-10" label="المشتريات" value={tab} onChange={setTab} options={tabs} />} actions={can ? <>{part === "buy" ? <><Button icon={<FileText />} onClick={() => setInvoice({})}>فاتورة شراء</Button><Button variant="secondary" icon={<Undo2 />} onClick={() => setRet({})}>مرتجع</Button></> : null}{part === "suppliers" ? <Button variant="outline" icon={<Plus />} onClick={() => setSupplier("new")}>مورد جديد</Button> : null}</> : null}
        more={part === "suppliers" && tab === "suppliers" ? <SuppliersExcel docs={docs} can={can} /> : undefined} />
      {part === "reviews" ? <ReviewsNote received={received.length} moves={openMoves} /> : null}
      {part === "suppliers" ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
        {[["مستحق للموردين", owed, ""], ["متأخر عن ميعاده", overdue, overdue ? "text-danger" : ""], ["يستحق خلال 7 أيام", soon, soon ? "text-brass" : ""]].map(([l, v, c]) => <Card key={l as string} className="p-3"><div className="text-[12.5px] text-muted"><HelpLabel help={KPI_HELP[String(l)]}>{l}</HelpLabel></div><div className={cn("num text-[18px] font-bold", c as string)} dir="ltr">{fmt(v as number)}</div></Card>)}
      </div> : null}

      {tab === "invoices" || tab === "requests" ? <p className="text-[12.5px] text-muted">{buyStockText(buyMode)}{waitingInv.size ? ` الفواتير الصفرا عليها ؟ لسا بانتظار توثيق الاستلام من مسؤول المخازن.` : ""}</p> : null}
      {tab === "diffs" ? (diffs.length ? <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
        <thead><tr className="text-[12.5px] text-muted">{["الصنف", "طلب الشراء", "الفاتورة", "بالفاتورة", "المستلم", "الفرق", ""].map((h, i) => <th key={i} className="border-b border-line px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
        <tbody>{diffs.map((x, i) => <tr key={i} className="border-t border-line/60">
          <td className="px-3 py-2 font-semibold">{x.name}</td><td className="num px-3 py-2">{x.request.number}</td>
          <td className="num px-3 py-2">{x.invoice ? <button className="text-brass underline" onClick={() => setShow(x.invoice!)}>{x.invoice.code}</button> : "—"}</td>
          <td className="num px-3 py-2" dir="ltr">{x.invoiced} {x.unit}</td><td className="num px-3 py-2" dir="ltr">{x.got} {x.unit}</td>
          <td className={cn("num px-3 py-2 font-semibold", (x.got ?? 0) < (x.invoiced ?? 0) ? "text-danger" : "text-ok")} dir="ltr">{Math.round(((x.got ?? 0) - (x.invoiced ?? 0)) * 1000) / 1000}</td>
          <td className="px-3 py-2 text-end">{canEdit && x.invoice && x.invoice.status === "posted" ? <Button size="sm" variant="soft" icon={<Pencil />} onClick={() => setInvoice({ edit: x.invoice! })}>تعديل فاتورة الشراء</Button> : null}</td>
        </tr>)}</tbody></table></div></Card>
        : <Card><EmptyState compact icon={<PackageCheck />} title="ما في فروقات توريد" body="لما الكمية اللي استلمها أمين المخزن تختلف عن فاتورة الشراء، الصنف بيظهر هون مع زر تعديل الفاتورة." /></Card>) : null}
      {tab === "received" ? <Received rows={received} can={can} onInvoice={(r) => setInvoice({ request: r })} /> : null}

      {tab === "drawer" ? <DrawerMoves fin={fin} rows={moves} can={can} onInvoice={(m) => setInvoice({ drawer: m })} onVoucher={setVoucher} onExpense={setExpense} onOpen={(m) => (m.settled?.by === "invoice" ? setShow(m.settled.doc) : m.settled ? setView(m.settled.entry) : setView(m.entry))} /> : null}

      {tab === "suppliers" ? (
        suppliers.length ? (<>
          <div className="flex flex-wrap items-end gap-3">
            <Input label="بحث عن مورد" className="w-64 max-sm:w-full" wrapClassName="max-sm:w-full" icon={<Search />} placeholder="اسم أو كود أو تليفون" value={supQ} onChange={(e) => setSupQ(e.target.value)} />
            <div className="pb-1"><Switch checked={hideZero} onChange={setHideZero} label="إخفاء الموردين برصيد صفر" /></div>
            <span className="pb-2 text-[12.5px] text-muted">{supShown.length === suppliers.length ? `${suppliers.length} مورد` : `${supShown.length} من ${suppliers.length} مورد`}</span>
          </div>
          {supShown.length ? <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["الكود", "المورد", "التليفون", "مدة السداد", "الرصيد المستحق", "متأخر", ""].map((h, i) => <th key={i} className={cn("border-b border-line px-3 py-2.5 font-semibold", i >= 4 && i < 6 ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
            <tbody>{supShown.map((s) => (
              <tr key={s.doc.id} className="border-t border-line/60">
                <td className="num whitespace-nowrap px-3 py-2 text-muted" dir="ltr">{fmtCode("supplier", s.doc.code)}</td>
                <td className="px-3 py-2 font-semibold">{s.doc.name}{s.doc.status !== "active" ? <Badge size="sm" tone="neutral" className="ms-2">موقوف</Badge> : null}</td>
                <td className="num px-3 py-2 text-muted" dir="ltr">{s.data.phone || "—"}</td>
                <td className="px-3 py-2">{s.data.credit === false ? "نقدي بس (لا يقبل آجل)" : s.data.termsDays ? `${s.data.termsDays} يوم` : "نقدي"}</td>
                <td className={cn("num px-3 py-2 text-end font-semibold", s.open.balance < 0 && "text-ok")} dir="ltr">{fmt(s.open.balance, "—")}</td>
                <td className={cn("num px-3 py-2 text-end", s.overdue && "text-danger")} dir="ltr">{fmt(s.overdue, "—")}</td>
                <td className="px-3 py-2"><div className="flex flex-wrap justify-end gap-1">
                  {can ? <><Button size="sm" variant="soft" onClick={() => setInvoice({ supplierId: s.doc.id })}>فاتورة</Button><Button size="sm" variant="soft" icon={<Banknote />} onClick={() => setPay(s.doc)}>سند صرف</Button></> : null}
                  <Statement fin={fin} s={s} />
                  {can ? <Button size="sm" variant="ghost" icon={<Pencil />} aria-label="تعديل" onClick={() => setSupplier(s.doc)} /> : null}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div></Card> : <Card><EmptyState compact icon={<Search />} title="ما في موردين مطابقين" body={hideZero ? "جرّب تمسح البحث أو تطفي «إخفاء الموردين برصيد صفر»." : "جرّب كلمة تانية أو امسح البحث."} /></Card>}
        </>) : <Card><EmptyState compact icon={<Truck />} title="لا يوجد موردون" body="أضف المورد مرة واحدة، وبعدها سجل فواتيره وسداده وشوف رصيده وكشف حسابه." /></Card>
      ) : null}

      {tab === "invoices" || tab === "returns" ? (
        (tab === "invoices" ? invoices : returns).length ? (
          <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["رقم", "التاريخ", "المورد", ...(tab === "invoices" ? ["فاتورة المورد", "الاستحقاق"] : []), "قبل الضريبة", "الضريبة", "الإجمالي", "الدفع"].map((h, i) => <th key={i} className="border-b border-line px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{(tab === "invoices" ? invoices : returns).map((d) => { const p = purchaseOf(d); return (
              <tr key={d.id} className={cn("cursor-pointer border-t border-line/60 hover:bg-surface-2", d.status === "cancelled" && "text-muted line-through decoration-line", tab === "invoices" && d.status !== "cancelled" && waitingInv.has(d.id) && "bg-warn/10")} onClick={() => setShow(d)} title={waitingInv.has(d.id) ? "بانتظار تأكيد الاستلام من مسؤول المخازن لتسجيل البضاعة في المخزن" : undefined}>
                <td className="num px-3 py-2 font-semibold" dir="ltr">{d.code}{tab === "invoices" && d.status !== "cancelled" && waitingInv.has(d.id) ? <Badge size="sm" tone="warn" className="ms-1.5">؟ بانتظار الاستلام</Badge> : null}</td><td className="px-3 py-2">{fmtDay(d.date ?? "")}</td><td className="px-3 py-2">{d.name}</td>
                {tab === "invoices" ? <><td className="num px-3 py-2 text-muted" dir="ltr">{p.invoiceNo || "—"}</td><td className="px-3 py-2">{p.payment === "credit" ? fmtDay(p.due) : "—"}</td></> : null}
                <td className="num px-3 py-2" dir="ltr">{fmt(p.net)}</td><td className="num px-3 py-2" dir="ltr">{fmt(p.vat, "—")}</td><td className="num px-3 py-2 font-semibold" dir="ltr">{fmt(p.total)}</td>
                <td className="px-3 py-2">{d.status === "cancelled" ? <Badge size="sm" tone="neutral">{(d.data as { editedTo?: string }).editedTo ? "اتعدلت" : "ملغية"}</Badge> : <span className="inline-flex flex-wrap gap-1"><Badge size="sm" tone={p.payment === "cash" ? "ok" : "brass"}>{p.payment === "cash" ? "نقدي" : "آجل"}</Badge>{(d.data as { edits?: unknown[] }).edits?.length ? <Badge size="sm" tone="warn">معدلة</Badge> : null}</span>}</td>
              </tr>); })}</tbody>
          </table></div></Card>
        ) : <Card><EmptyState compact icon={<FileText />} title={tab === "invoices" ? "لا توجد فواتير شراء" : "لا توجد مرتجعات"} body={tab === "invoices" ? "فاتورة الشراء تدخل البضاعة المخزن بسعرها، وتسجل الضريبة ورصيد المورد في قيد واحد." : "المرتجع يخرج البضاعة من المخزن ويخصم قيمتها من رصيد المورد."} /></Card>
      ) : null}

      {tab === "requests" ? <RequestsList finance={{ invoiceCode: (id) => docs.find((x) => x.id === id)?.code ?? null, onInvoice: can ? (r) => setInvoice({ request: r }) : undefined, onOpenInvoice: (id) => { const x = docs.find((y) => y.id === id); if (x) setShow(x); } }} /> : null}
      {tab === "quotes" ? <Quotes suppliers={suppliers.map((s) => s.doc)} can={can} onOrder={(q) => { setDraftOrder(q); setTab("orders"); }} /> : null}
      {tab === "orders" ? <Orders suppliers={suppliers.map((s) => s.doc)} can={can} docs={docs} draft={draftOrder} onDraftDone={() => setDraftOrder(null)} onDeposit={setDeposit} onOpenDoc={setShow}
        onInvoice={(o) => { const x = orderOf(o); const left = remaining(x, delivered(o.id, docs)).filter((l) => l.left > 0); setInvoice({ order: { id: o.id, code: o.code, supplierId: x.supplierId, lines: left.map((l) => ({ itemId: l.itemId, qty: l.left, price: l.price, locationId: l.locationId })) } }); }} /> : null}
      {tab === "ageing" ? <Ageing suppliers={suppliers} /> : null}
      {tab === "prices" ? <SupplierPrices /> : null}

      {supplier ? <SupplierDialog row={supplier === "new" ? null : supplier} onClose={() => setSupplier(null)} /> : null}
      {invoice ? <InvoiceDialog fin={fin} mode="invoice" suppliers={suppliers.map((s) => s.doc)} supplierId={invoice.supplierId} request={invoice.request} drawer={invoice.drawer && pendingId ? { ...invoice.drawer, pendingId } : undefined} edit={invoice.edit} order={invoice.order} onClose={() => setInvoice(null)} onSaved={(d) => { setInvoice(null); setShow(d); }} /> : null}
      {ret ? <InvoiceDialog fin={fin} mode="return" suppliers={suppliers.map((s) => s.doc)} supplierId={ret.supplierId} of={ret.of} onClose={() => setRet(null)} onSaved={(d) => { setRet(null); setShow(d); }} /> : null}
      {expense ? <ExpenseDialog fin={fin} drawer={expense} onClose={() => setExpense(null)} onSaved={(e) => { setExpense(null); setView(e); }} /> : null}
      {voucher ? <VoucherDialog fin={fin} row={voucher} onClose={() => setVoucher(null)} onSaved={(e) => { setVoucher(null); setView(e); }} /> : null}
      {pay ? <PayDialog fin={fin} supplier={suppliers.find((s) => s.doc.id === pay.id)!} onClose={() => setPay(null)} onSaved={(e) => { setPay(null); setView(e); }} /> : null}
      {deposit && suppliers.some((s) => s.doc.id === orderOf(deposit).supplierId) ? <PayDialog fin={fin} supplier={suppliers.find((s) => s.doc.id === orderOf(deposit).supplierId)!} order={deposit} onClose={() => setDeposit(null)} onSaved={(e) => { setDeposit(null); setView(e); }} /> : null}
      {show ? <DocView fin={fin} doc={show} onClose={() => setShow(null)} onEntry={() => openEntry(purchaseOf(show).entryId)} onEdit={canEdit && show.kind === PURCHASE && show.status === "posted" ? () => { setInvoice({ supplierId: purchaseOf(show).supplierId, edit: show }); setShow(null); } : undefined} onOpenDoc={(id) => { const x = docs.find((y) => y.id === id); if (x) setShow(x); }} onReturn={can && show.kind === PURCHASE && show.status === "posted" ? () => { setRet({ of: show, supplierId: purchaseOf(show).supplierId }); setShow(null); } : undefined} /> : null}
      {view ? <EntryView key={view.id} fin={fin} entry={fin.entries.find((x) => x.id === view.id) ?? view} onClose={() => setView(null)} onOpen={setView} /> : null}
    </div>
  );
}

type Sup = ReturnType<typeof useSuppliers>[number];
function Statement({ fin, s }: { fin: Fin; s: Sup }) {
  const nav = useNavigate();
  return s.data.accountId && fin.byId.has(s.data.accountId) ? <Button size="sm" variant="outline" onClick={() => nav(`/finance/reports/ledger?account=${s.data.accountId}`)}>كشف حساب</Button> : null;
}

function Ageing({ suppliers }: { suppliers: Sup[] }) {
  const rows = suppliers.filter((s) => s.open.balance);
  const head = ["المورد", ...AGE_BUCKETS, "الإجمالي"];
  const total = AGE_BUCKETS.map((_, i) => rows.reduce((s, r) => s + r.ages[i], 0));
  const due = suppliers.flatMap((s) => s.open.items.map((i) => ({ ...i, name: s.doc.name }))).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 40);
  const day = today();
  if (!rows.length) return <Card><EmptyState compact icon={<Truck />} title="لا توجد مبالغ مستحقة للموردين" /></Card>;
  return (
    <>
      <div className="flex justify-end gap-2">
        <ExportButton file="أعمار-ديون-الموردين" head={head} rows={() => rows.map((r) => [r.doc.name, ...r.ages.map((v) => v / 100000), r.open.balance / 100000])} />
        <PrintButton onClick={() => printTable("أعمار ديون الموردين", fmtDay(day), head, rows.map((r) => [r.doc.name, ...r.ages.map((v) => ({ text: fmt(v, "—"), align: "end" as const })), { text: fmt(r.open.balance), align: "end" as const, bold: true }]), ["الإجمالي", ...total.map((v) => ({ text: fmt(v), align: "end" as const, bold: true })), { text: fmt(rows.reduce((s, r) => s + r.open.balance, 0)), align: "end" as const, bold: true }])} />
      </div>
      <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
        <thead><tr className="text-[12.5px] text-muted">{head.map((h, i) => <th key={h} className={cn("border-b border-line px-3 py-2.5 font-semibold", i ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.doc.id} className="border-t border-line/60"><td className="px-3 py-2 font-semibold">{r.doc.name}</td>{r.ages.map((v, i) => <td key={i} className={cn("num px-3 py-2 text-end", i > 0 && v && "text-danger")} dir="ltr">{fmt(v, "—")}</td>)}<td className="num px-3 py-2 text-end font-bold" dir="ltr">{fmt(r.open.balance)}</td></tr>)}
          <tr className="border-t border-line bg-surface-2/60 font-bold"><td className="px-3 py-2">الإجمالي</td>{total.map((v, i) => <td key={i} className="num px-3 py-2 text-end" dir="ltr">{fmt(v)}</td>)}<td className="num px-3 py-2 text-end" dir="ltr">{fmt(rows.reduce((s, r) => s + r.open.balance, 0))}</td></tr>
        </tbody>
      </table></div></Card>
      <Card className="grid gap-1 p-4">
        <h3 className="text-[15px] font-bold">الفواتير المفتوحة حسب ميعاد الاستحقاق</h3>
        {due.map((i) => { const late = daysLate(i.due, day); return (
          <div key={i.entryId} className="flex flex-wrap items-center gap-x-3 border-t border-line/60 py-2 text-[14px]">
            <span className="min-w-0 flex-1 font-semibold">{i.name}</span><span className="num text-muted" dir="ltr">{i.ref}</span><span>{fmtDay(i.due)}</span>
            <Badge size="sm" tone={late > 0 ? "danger" : late >= -7 ? "warn" : "neutral"}>{late > 0 ? `متأخر ${late} يوم` : late === 0 ? "يستحق اليوم" : `بعد ${-late} يوم`}</Badge>
            <span className="num w-28 text-end font-semibold" dir="ltr">{fmt(i.open)}</span>
          </div>); })}
      </Card>
    </>
  );
}

/* ───────── مراجعات (Saqr 2026-12-16) ───────── */
function ReviewsNote({ received, moves }: { received: number; moves: number }) {
  const n = received + moves;
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border px-3 py-2.5 text-[13.5px]", n ? "border-amber-500/40 bg-amber-500/10" : "border-line bg-surface-2")}>
      <BellRing className={cn("mt-0.5 size-5 shrink-0", n ? "text-amber-500" : "text-muted")} />
      <div>{n ? <><b>{n} محتاجين مراجعة: </b>{[received ? `${received} استلام مستني فاتورة شراء` : "", moves ? `${moves} صرف أو إيداع درج مستني فاتورة أو سند` : ""].filter(Boolean).join("، ")}. سجّل الفاتورة أو السند عشان يختفوا من هنا.</> : "كل حاجة متراجعة: مفيش استلام ولا صرف مستني فاتورة أو سند."}</div>
    </div>
  );
}

/* ───────── مستلم بدون فاتورة ───────── */

function Received({ rows, can, onInvoice }: { rows: StockRequest[]; can: boolean; onInvoice: (r: StockRequest) => void }) {
  const locs = useLive("storageLocations").data;
  if (!rows.length) return <Card><EmptyState compact icon={<PackageCheck />} title="لا توجد كميات مستلمة بدون فاتورة" body="لما أمين المخزن يوثق استلام طلب شراء، الكميات تظهر هنا لحد ما تتسجل فاتورة الشراء، ومعاها تدخل المخزن." /></Card>;
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <Card key={r.id} className="grid gap-2 p-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
            <b>طلب شراء رقم <span className="num">{r.number}</span></b>
            <span className="text-muted">استلمه {r.history?.filter((h) => h.action === "received").at(-1)?.name || r.keeperName || "—"} يوم <span className="num">{fmtDay((r.receivedAt ?? "").slice(0, 10))}</span></span>
            <Badge size="sm" tone="warn" className="ms-auto">لم يدخل المخزن</Badge>
            {can ? <Button size="sm" icon={<FileText />} onClick={() => onInvoice(r)}>تسجيل فاتورة الشراء</Button> : null}
          </div>
          <div className="overflow-x-auto thin-scrollbar rounded-xl border border-line"><table className="w-full text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["الخامة", "الكمية المستلمة", "الوحدة", "يدخل مخزن"].map((h) => <th key={h} className="border-b border-line px-3 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{r.lines.filter(awaitingInvoice).map((l) => <tr key={l.itemId} className="border-t border-line/60"><td className="px-3 py-2 font-semibold">{l.name.ar}</td><td className="num px-3 py-2" dir="ltr">{l.receivedQty}</td><td className="px-3 py-2 text-muted">{l.unit}</td><td className="px-3 py-2 text-muted">{locs.find((x) => x.id === l.locationId)?.name.ar ?? "—"}</td></tr>)}</tbody>
          </table></div>
        </Card>
      ))}
    </div>
  );
}

/* ───────── مدفوعات بدون فاتورة/سند (Saqr 2026-12-10) ───────── */

function DrawerMoves({ fin, rows, can, onInvoice, onVoucher, onExpense, onOpen }: { fin: Fin; rows: DrawerMoveRow[]; can: boolean; onInvoice: (m: DrawerMoveRow) => void; onVoucher: (m: DrawerMoveRow) => void; onExpense: (m: DrawerMoveRow) => void; onOpen: (m: DrawerMoveRow) => void }) {
  const [state, setState] = useState<"open" | "done" | "all">("open");
  const moves = useLive("cashMovements").data;
  const members = useLive("memberships").data;
  const who = useMemo(() => { const names = new Map(members.map((m) => [m.id, m.name])); return new Map(moves.map((m) => [m.id, { name: names.get(m.actorId ?? "") ?? "", reason: m.reason }])); }, [moves, members]);
  const shown = rows.filter((r) => (fin.onlyBranches ? !r.branchId || fin.onlyBranches.includes(r.branchId) : true) && (state === "all" || (state === "open") === !r.settled));
  const sum = shown.reduce((s, r) => s + (r.kind === "out" ? r.amount : 0), 0), sumIn = shown.reduce((s, r) => s + (r.kind === "in" ? r.amount : 0), 0);
  const open = rows.filter((r) => !r.settled).length;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" label="الحالة" value={state} onChange={setState} options={[{ value: "open", label: open ? `معلقة (${open})` : "معلقة" }, { value: "done", label: "متسوية" }, { value: "all", label: "الكل" }]} />
        <span className="ms-auto text-[13px] text-muted">صرف <b className="num text-text" dir="ltr">{fmt(sum)}</b> · إيداع <b className="num text-text" dir="ltr">{fmt(sumIn)}</b></span>
      </div>
      {shown.length ? (
        <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
          <thead><tr className="text-[12.5px] text-muted">{["التاريخ", "النوع", "الجهاز والسبب", "الكاشير", "المبلغ", "الحالة", ""].map((h, i) => <th key={i} className={cn("border-b border-line px-3 py-2.5 font-semibold", i === 4 ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
          <tbody>{shown.map((r) => { const w = who.get(r.id); const s = r.settled; return (
            <tr key={r.id} className="border-t border-line/60">
              <td className="px-3 py-2 whitespace-nowrap">{fmtDay(r.date)}</td>
              <td className="px-3 py-2"><Badge size="sm" tone={r.kind === "out" ? "danger" : "ok"}>{r.kind === "out" ? "صرف" : "إيداع"}</Badge></td>
              <td className="px-3 py-2"><button type="button" className="text-start hover:underline" onClick={() => onOpen({ ...r, settled: null })}>{r.memo.replace(/^(صرف من|إيداع في) درج الكاشير /, "")}</button></td>
              <td className="px-3 py-2 text-muted">{w?.name || "—"}</td>
              <td className="num px-3 py-2 text-end font-semibold" dir="ltr">{fmt(r.amount)}</td>
              <td className="px-3 py-2">{s ? <button type="button" onClick={() => onOpen(r)}><Badge size="sm" tone="ok">{s.by === "invoice" ? `متسوية · فاتورة ${s.doc.code}` : `متسوية · ${r.kind === "out" ? (s.entry.meta?.voucherNo ? `فاتورة مصروف ${String(s.entry.meta.voucherNo)}` : "سند صرف") : "سند قبض"} ${s.entry.no}`}</Badge></button> : <Badge size="sm" tone="warn">معلقة</Badge>}</td>
              <td className="px-3 py-2"><div className="flex flex-wrap justify-end gap-1">{!s && can ? (r.kind === "out"
                ? <><Button size="sm" icon={<FileText />} onClick={() => onInvoice(r)}>فاتورة شراء</Button><Button size="sm" variant="soft" icon={<Receipt />} onClick={() => onExpense(r)}>فاتورة مصروف</Button><Button size="sm" variant="soft" icon={<Wallet />} onClick={() => onVoucher(r)}>سند صرف</Button></>
                : <Button size="sm" variant="soft" icon={<Wallet />} onClick={() => onVoucher(r)}>سند قبض</Button>) : null}</div></td>
            </tr>); })}</tbody>
        </table></div></Card>
      ) : <Card><EmptyState compact icon={<Wallet />} title={state === "open" ? "مفيش مدفوعات معلقة" : "مفيش حركات"} body="أي صرف أو إيداع من درج الكاشير بيظهر هنا بعد ما يترحّل للحسابات، ويفضل معلق لحد ما تسجل له فاتورة شراء أو سند بنفس المبلغ." /></Card>}
    </div>
  );
}

function VoucherDialog({ fin, row, onClose, onSaved }: { fin: Fin; row: DrawerMoveRow; onClose: () => void; onSaved: (e: FinEntry) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const out = row.kind === "out";
  const [d, setD] = useState({ accountId: "", date: today(), memo: row.memo, centreId: "" });
  const [busy, setBusy] = useState(false);
  const centres = fin.centres.filter((c) => c.active);
  const clearing = fin.accounts.find((a) => a.code === fin.settings.links[out ? "drawer.pending" : "drawer.in"])?.id;
  const filter = useMemo(() => (a: Fin["accounts"][number]) => a.id !== clearing, [clearing]);
  const save = async () => {
    setBusy(true);
    try { const e = await settleDrawerMove(db, row, { accountId: d.accountId, date: d.date, memo: d.memo, centreId: d.centreId || null }, actor); toast({ tone: "success", title: out ? "تم تسجيل سند الصرف" : "تم تسجيل سند القبض" }); onSaved(e); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e), duration: 9000 }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={out ? "سند صرف من درج الكاشير" : "سند قبض لإيداع في درج الكاشير"} footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!d.accountId || !d.date} onClick={save}>حفظ وترحيل</Button></div>}>
      <div className="grid gap-3">
        <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[14px]">{row.memo} · <b className="num" dir="ltr">{fmt(row.amount)}</b> ج.م <span className="text-muted">({fmtDay(row.date)})</span></div>
        <AccountSelect fin={fin} manualOnly label={out ? "اتصرفت على حساب" : "الفلوس جت من حساب"} placeholder="اختر الحساب" value={d.accountId} onChange={(v) => setD({ ...d, accountId: v })} filter={filter} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
          {out && centres.length ? <Select label="مركز التكلفة" value={d.centreId} onChange={(e) => setD({ ...d, centreId: e.target.value })} options={[{ value: "", label: "بدون مركز" }, ...centres.map((c) => ({ value: c.id, label: c.name.ar }))]} /> : null}
        </div>
        <Input label="البيان" value={d.memo} onChange={(e) => setD({ ...d, memo: e.target.value })} />
        <p className="text-[12.5px] text-muted">{out ? "القيد: مدين الحساب المختار، دائن «مدفوعات درج الكاشير تحت التسوية» بنفس المبلغ، والحركة تبقى متسوية." : "القيد: مدين «إيداعات درج الكاشير تحت التسوية»، دائن الحساب اللي جت منه الفلوس بنفس المبلغ، والحركة تبقى متسوية."}</p>
      </div>
    </Dialog>
  );
}

/* ───────── مورد ───────── */

function SupplierDialog({ row, onClose }: { row: FinDoc | null; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const x = row ? supplierOf(row) : null;
  const [d, setD] = useState({ name: row?.name ?? "", phone: x?.phone ?? "", contact: x?.contact ?? "", taxId: x?.taxId ?? "", address: x?.address ?? "", note: x?.note ?? "", terms: String(x?.termsDays ?? 0), withhold: x?.withholdBp ? String(x.withholdBp / 100) : "", credit: x ? x.credit !== false : true, active: row ? row.status === "active" : true });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await saveSupplier(db, row, { name: d.name, active: d.active, data: { phone: d.phone.trim(), contact: d.contact.trim(), taxId: d.taxId.trim(), address: d.address.trim(), note: d.note.trim(), termsDays: d.credit ? Math.max(0, Math.round(Number(d.terms) || 0)) : 0, credit: d.credit, withholdBp: Math.max(0, Math.round((Number(d.withhold) || 0) * 100)) } }); toast({ tone: "success", title: "تم الحفظ" }); onClose(); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={row ? "تعديل مورد" : "مورد جديد"} footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!d.name.trim()} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="اسم المورد" autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <Input label="التليفون" dir="ltr" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} />
        <Input label="اسم المسؤول" value={d.contact} onChange={(e) => setD({ ...d, contact: e.target.value })} />
        <Input label="الرقم الضريبي" dir="ltr" value={d.taxId} onChange={(e) => setD({ ...d, taxId: e.target.value })} />
        <div className="sm:col-span-2"><Switch checked={d.credit} onChange={(v) => setD({ ...d, credit: v })} label="يقبل آجل" description={d.credit ? "فواتيره ممكن تتسجل آجل على حسابه." : "نقدي بس: خانة الآجل في فواتير الشراء والمصروفات على حسابه تتقفل."} /></div>
        <Input label="مدة السداد (يوم)" disabled={!d.credit} dir="ltr" inputMode="numeric" value={d.credit ? d.terms : "0"} onChange={(e) => setD({ ...d, terms: e.target.value })} hint="صفر يعني نقدي. منها يتحسب ميعاد استحقاق الفاتورة." />
        <Input label="خصم من المنبع %" dir="ltr" inputMode="decimal" placeholder="بدون" value={d.withhold} onChange={(e) => setD({ ...d, withhold: e.target.value })} hint="1% للتوريدات و3% للخدمات، يخصم عند السداد." />
        <div className="sm:col-span-2"><Input label="العنوان" value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} /></div>
        <div className="sm:col-span-2"><Textarea label="ملاحظات" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></div>
        <div className="sm:col-span-2"><Switch checked={d.active} onChange={(v) => setD({ ...d, active: v })} label="شغال" description="المورد الموقوف لا يظهر في الفواتير الجديدة، وحسابه وحركاته تبقى." /></div>
      </div>
    </Dialog>
  );
}

/* ───────── فاتورة شراء / مرتجع ───────── */

type Row = { key: number; type: "item" | "account"; itemId: string; locationId: string; accountId: string; centreId: string; memo: string; qty: string; price: string; vat: string };
let seq = 0;
const blank = (type: "item" | "account" = "item", locationId = ""): Row => ({ key: ++seq, type, itemId: "", locationId, accountId: "", centreId: "", memo: "", qty: "", price: "", vat: "" });

function InvoiceDialog({ fin, mode, suppliers, supplierId, of, request, drawer, edit, order, onClose, onSaved }: { fin: Fin; mode: "invoice" | "return"; suppliers: FinDoc[]; supplierId?: string; of?: FinDoc; request?: StockRequest; drawer?: DrawerMoveRow & { pendingId: string }; /** تعديل فاتورة مسجلة (Saqr 2026-12-14) */ edit?: FinDoc; order?: OrderPick; onClose: () => void; onSaved: (d: FinDoc) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const items = useLive("stockItems").data;
  const locs = useLive("storageLocations").data;
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i] as [string, StockItem])), [items]);
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  // طرق الدفع بالشراء كأزرار، والكاش هو التلقائي (Saqr 2026-12-10)
  const buy = useBuyMethods(fin.settings, fin.accounts);
  const active = suppliers.filter((s) => s.status === "active" || s.id === supplierId);
  const ep = edit ? purchaseOf(edit) : null;
  useEffect(() => { warmJournal(db); }, [db]);
  const [d, setD] = useState(ep ? { supplierId: ep.supplierId, date: edit!.date ?? today(), invoiceNo: ep.invoiceNo, due: ep.payment === "credit" ? ep.due : "", payment: ep.payment, moneyId: ep.moneyId ?? buy.cash?.accountId ?? money[0]?.id ?? "", payMethod: buy.list.find((m) => m.accountId === ep.moneyId)?.name ?? buy.cash?.name ?? "", discount: ep.discount ? toText(ep.discount) : "", note: ep.note, branchId: edit!.branchId ?? "" } : { supplierId: order?.supplierId ?? supplierId ?? "", date: today(), invoiceNo: "", due: "", payment: (drawer ? "cash" : "credit") as "credit" | "cash", moneyId: drawer?.pendingId ?? buy.cash?.accountId ?? money[0]?.id ?? "", payMethod: drawer ? "" : buy.cash?.name ?? "", discount: "", note: order ? `أمر شراء رقم ${order.code}` : request ? `طلب شراء رقم ${request.number}` : drawer ? drawer.memo : "", branchId: fin.branchId ?? "" });
  const [rows, setRows] = useState<Row[]>(() => (ep ? ep.lines.map((l) => ({ ...blank(l.type), itemId: l.itemId ?? "", locationId: l.locationId ?? "", accountId: l.accountId ?? "", centreId: l.centreId ?? "", memo: l.memo ?? "", qty: String(l.qty), price: toText(l.price), vat: l.vatBp ? String(l.vatBp / 100) : "" })) : order ? order.lines.map((l) => ({ ...blank("item"), itemId: l.itemId, locationId: l.locationId, qty: String(l.qty), price: toText(l.price) })) : request ? request.lines.filter(awaitingInvoice).map((l) => ({ ...blank("item"), itemId: l.itemId, locationId: l.locationId ?? "", qty: String(l.receivedQty) })) : of ? purchaseOf(of).lines.filter((l) => l.type === "item").map((l) => ({ ...blank("item"), itemId: l.itemId ?? "", locationId: l.locationId ?? "", qty: String(l.qty), price: toText(l.price), vat: l.vatBp ? String(l.vatBp / 100) : "" })) : []));
  // الطريقة التلقائية (Saqr 2026-12-11 19:48): مفيش نقدي/آجل؛ خانة بقيمة الفاتورة كاملة، أقل منها = الباقي آجل
  const auto = mode === "invoice" && !drawer && buy.list.length > 0;
  const [paid, setPaid] = useState<{ moneyId: string; amount: number }[]>([]);
  // تعديل: اللي اتدفع بكل طريقة في الفاتورة الأصلية
  const initialPaid = useMemo(() => {
    if (!ep) return undefined;
    const m: Record<string, string> = {};
    const sp = ep.splits ?? [];
    for (const x of sp) m[x.moneyId] = toText(x.amount);
    if (ep.payment === "cash" && ep.moneyId) m[ep.moneyId] = toText(ep.total - sp.reduce((a, x) => a + x.amount, 0));
    // آجل: الطريقة الأساسية مفيهاش غير اللي اتدفع فعلا (غير كده هتاخد الباقي كله)
    const main = ep.moneyId ?? buy.cash?.accountId ?? money[0]?.id;
    if (ep.payment === "credit" && main && !(main in m)) m[main] = "0";
    return m;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [askCredit, setAskCredit] = useState(false);
  const [files, setFiles] = useState<{ name: string; url: string }[]>(() => ep?.attachments ?? []);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const supplier = suppliers.find((s) => s.id === d.supplierId);
  const terms = supplier ? supplierOf(supplier).termsDays : 0;
  const noCredit = mode === "invoice" && !!supplier && supplierOf(supplier).credit === false;
  // a cash-only supplier: the invoice switches to نقدي by itself
  useEffect(() => { if (noCredit && d.payment === "credit") setD((x) => ({ ...x, payment: "cash" })); }, [noCredit, d.payment]);
  const due = d.due || addDays(d.date, terms);
  // أول مصروف بفاتورة الشراء تلقائي على حساب 6207، ولو بدون مبلغ ما بيتسجل (Saqr 2027-01-02)
  const exp6207 = useMemo(() => (ep || mode !== "invoice" ? undefined : fin.ix.ordered().find((a) => a.code === "6207" && a.active && a.postable)), [fin.ix, ep, mode]);
  const expAdded = useRef(false);
  useEffect(() => {
    if (!exp6207 || expAdded.current) return;
    expAdded.current = true;
    setRows((rs) => (rs.some((r) => r.type === "account") ? rs : [...rs, { ...blank("account"), accountId: exp6207.id }]));
  }, [exp6207]);
  const lines: PurchaseLine[] = rows.map((r) => ({ type: r.type, ...(r.type === "item" ? { itemId: r.itemId, locationId: r.locationId } : { accountId: r.accountId, centreId: r.centreId || null, memo: r.memo.trim() }), qty: r.type === "account" ? 1 : Number(r.qty) || 0, price: fromText(r.price), vatBp: Math.round((Number(r.vat) || 0) * 100) }));
  const filled = lines.filter((l) => (l.type === "account" ? l.price > 0 : l.itemId || l.price));
  // طلب الشراء (Saqr 2027-01-01): فاتورة جديدة بأصناف طلب شراء مفتوح أو مستلم بتتربط بيه. الفاتورة قبل الاستلام مسموحة
  // (عربون لتاجر لحد التوريد، Saqr 09:16)، ولما الطلب المربوط يستلم ما بيستنى فاتورة تانية
  const allRequests = useLive("stockRequests").data;
  const [linked, setLinked] = useState<StockRequest | null>(request ?? null);
  const linkedNow = linked ? allRequests.find((r) => r.id === linked.id) ?? linked : null;
  const itemIds = filled.filter((l) => l.type === "item" && l.itemId).map((l) => l.itemId!);
  const fresh = mode === "invoice" && !edit && !drawer;
  const candidates = fresh && !linked ? requestsFor(allRequests, itemIds).slice(0, 3) : [];
  const qtyGaps = linkedNow ? filled.flatMap((l) => {
    const g = l.type === "item" ? linkedNow.lines.find((x) => x.itemId === l.itemId && awaitingInvoice(x)) : undefined;
    return g && Math.abs((g.receivedQty ?? 0) - l.qty) > 0.0005 ? [`${g.name.ar}: الفاتورة ${l.qty} والمستلم ${g.receivedQty} ${g.unit}`] : [];
  }) : [];
  const discount = fromText(d.discount);
  const t = purchaseTotals(filled, mode === "invoice" ? discount : 0);
  const [splits, setSplits] = useState<SplitRow[]>([]);
  const [extra, setExtra] = useState<{ moneyId: string; amount: number }[]>([]);
  const paidSum = paid.reduce((x, p) => x + p.amount, 0);
  const payment: "cash" | "credit" = auto ? (t.total > 0 && paidSum < t.total ? "credit" : "cash") : d.payment;
  // آجل جزئي: كل اللي اتدفع بالطرق توزيع، والباقي على المورد
  const paySplits = auto && payment === "credit" ? (paid.length ? paid.map((p) => ({ moneyId: p.moneyId, amount: p.amount })) : undefined) : mode === "invoice" && splits.length ? splitsOf(splits) : undefined;
  const moneyHint = useBalanceHint(fin, payment === "cash" ? d.moneyId : null);
  // العملة (Saqr 2026-12-10): الفاتورة بالعملة الأساسية؛ من خزينة بعملة تانية يظهر سعر التحويل وكام خرج بعملتها
  const multiCur = (fin.settings.currencies ?? []).length > 0;
  const baseCur = baseOf(fin.settings);
  const payCur = mode === "invoice" && payment === "cash" && !drawer ? currencyOf(fin.byId.get(d.moneyId), fin.settings) : baseCur;
  const foreignPay = payCur !== baseCur;
  const [payRateT, setPayRateT] = useState("");
  const [payRateFor, setPayRateFor] = useState("");
  if (foreignPay && payRateFor !== payCur) { setPayRateFor(payCur); setPayRateT(rateText(rateOf(payCur, fin.settings))); }
  const payRate = parseRate(payRateT);
  const problem = (foreignPay && !(payRate > 0) ? `اكتب سعر ${payCur}` : "") || (foreignPay && splits.length ? "التوزيع على أكتر من طريقة مش متاح مع خزينة بعملة تانية" : "")
    || (auto && noCredit && payment === "credit" && filled.length ? "المورد ده مش بيقبل الآجل: اكتب المبلغ المدفوع كامل" : "")
    || purchaseProblem({ supplierId: d.supplierId, date: d.date, payment, moneyId: d.moneyId, lines: filled, discount, noCredit, splits: paySplits }, fin.settings)
    || (drawer && filled.length && t.total !== drawer.amount ? `إجمالي الفاتورة (${fmt(t.total)}) لازم يساوي مبلغ الصرف من الدرج (${fmt(drawer.amount)})` : "");
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const itemOptions = useMemo(() => [{ value: "", label: "اختر الصنف" }, ...items.filter((i) => i.active !== false).sort((a, b) => a.name.ar.localeCompare(b.name.ar, "ar")).map((i) => ({ value: i.id, label: `${i.name.ar}${i.sku ? ` · ${i.sku}` : ""}` }))], [items]);
  const locOptions = useMemo(() => [{ value: "", label: "اختر المخزن" }, ...locs.filter((l) => l.active).map((l) => ({ value: l.id, label: l.name.ar }))], [locs]);
  // المخزن التلقائي (Saqr 12-09): the raw material's own warehouse comes first and stays editable; without one the
  // list shows the warehouses of its نوع التخزين
  const storeTypeOf = (it?: StockItem) => it?.spec?.storeType || "";
  // الربط الخاص: a raw material tied to a warehouse goes there only
  const tiedOf = useLinkedStores();
  const tiedLocs = (it?: StockItem) => { const t = tiedOf(it); return t ? locs.filter((l) => l.active && t.includes(l.id)) : null; };
  const homeOf = (it?: StockItem) => (it ? tiedLocs(it)?.[0]?.id ?? it.defaultLocationIds.find((id) => locs.some((l) => l.id === id && l.active)) ?? "" : "");
  const locOptionsFor = (it: StockItem | undefined, current: string) => {
    const tied = tiedLocs(it);
    if (tied?.length) return tied.map((l) => ({ value: l.id, label: `${l.name.ar} (مربوط)` }));
    const t = storeTypeOf(it), home = homeOf(it);
    if (!it || (!t && !home)) return locOptions;
    const fit = locs.filter((l) => l.active && (l.id === home || l.id === current || (t && l.type === t)));
    return fit.length ? [{ value: "", label: "اختر المخزن" }, ...fit.map((l) => ({ value: l.id, label: `${l.name.ar}${l.id === home ? " (تلقائي)" : ""}` }))] : locOptions;
  };
  const autoLoc = (it: StockItem | undefined, current: string) => {
    const home = homeOf(it);
    if (home) return home;
    const t = storeTypeOf(it);
    const fit = t ? locs.filter((l) => l.active && l.type === t) : [];
    return fit.length === 1 ? fit[0].id : fit.some((l) => l.id === current) ? current : t ? "" : current;
  };
  const centres = fin.centres.filter((c) => c.active);
  // آجل (Saqr 2026-12-11): مفيش مبلغ أو أقل من الفاتورة = رسالة توضح إنها هتتسجل آجل وتطلب تاريخ الاستحقاق
  const trySave = () => { if (problem || busy) return; if (auto && payment === "credit") setAskCredit(true); else void save(); };
  // عمولة الدفع (Saqr 2027-01-01): على اللي اندفع من الحساب الرئيسي للفاتورة
  const feeMoney = payment === "cash" ? d.moneyId : paySplits?.[0]?.moneyId ?? "";
  const feeBase = payment === "cash" ? t.total - (paySplits ?? []).reduce((a, x) => a + x.amount, 0) : paySplits?.[0]?.amount ?? 0;
  const pf = usePayFee(fin, feeMoney, feeBase, { off: !!edit || !!drawer || mode !== "invoice" || foreignPay });
  const save = async () => {
    setBusy(true);
    try {
      const common = { supplierId: d.supplierId, date: d.date, moneyId: payment === "cash" ? d.moneyId : null, note: d.note, branchId: d.branchId || null };
      const pv = { ...common, invoiceNo: d.invoiceNo, due, payment, splits: paySplits, lines: filled, discount, attachments: files, requestId: null, drawerMoveId: null, ...(foreignPay ? { payRate } : {}) };
      const doc = edit ? await editPurchase(db, edit.id, pv, actor, today()) : mode === "invoice" ? await postPurchase(db, { ...common, invoiceNo: d.invoiceNo, due, payment, splits: paySplits, lines: filled, discount, attachments: files, requestId: linked?.id ?? null, drawerMoveId: drawer?.id ?? null, orderId: order?.id ?? null, ...(foreignPay ? { payRate } : {}) }, actor) : await postReturn(db, { ...common, lines: filled, refund: d.payment, ofInvoice: of?.id ?? null }, actor);
      if (!edit && mode === "invoice" && pf.fee) await postPayFee(db, { date: d.date, moneyId: feeMoney, fee: pf.fee, feeId: pf.feeId, memo: `عمولة دفع فاتورة الشراء ${doc.code}`, sourceId: doc.id, branchId: d.branchId || null });
      // دفع أكتر من الفاتورة (Saqr 2026-12-11): الزيادة سند صرف على حساب المورد (دفعة مقدمة)
      const over = mode === "invoice" && payment === "cash" ? extra.filter((x) => x.amount > 0) : [];
      if (over.length && supplier) for (const x of over) await paySupplier(db, { supplierId: supplier.id, date: d.date, moneyId: x.moneyId, amount: x.amount as never, memo: `دفعة مقدمة للمورد ${supplier.name} مع فاتورة ${doc.code}`, branchId: d.branchId || null, method: buy.list.find((m) => m.accountId === x.moneyId)?.name ?? "" }, actor);
      toast({ tone: "success", title: edit ? (doc.id === edit.id ? `تم تعديل الفاتورة ${edit.code} وقيدها` : `تم تعديل الفاتورة ${edit.code}: الشهر مقفول، فاتسجلت الجديدة رقم ${doc.code} واتعكس قيد القديمة`) : mode === "invoice" ? `تم تسجيل فاتورة الشراء ${doc.code}${over.length ? " وسند صرف بالزيادة" : ""}` : `تم تسجيل المرتجع ${doc.code}` });
      onSaved(doc);
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e), duration: 9000 }); } finally { setBusy(false); }
  };
  // الشكل الجديد (Saqr 2026-12-10، شكل 2): المورد والأصناف على اليمين، والدفع والإجمالي ثابتين على الجنب
  const docsAll = useLive("finDocs").data;
  const lastPrice = useMemo(() => {
    const m = new Map<string, number>();
    const mine = docsAll.filter((x) => x.kind === PURCHASE && x.status !== "cancelled" && x.id !== edit?.id && purchaseOf(x).supplierId === d.supplierId).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || Number(b.code) - Number(a.code));
    for (const x of mine) for (const l of purchaseOf(x).lines) if (l.type === "item" && l.itemId && !m.has(l.itemId)) m.set(l.itemId, l.price);
    return m;
  }, [docsAll, d.supplierId, edit?.id]);
  // آخر سعر شراء من أي مورد (Saqr 2026-12-14): تحت خانة السعر
  const lastAny = useMemo(() => {
    const m = new Map<string, { price: number; date: string; supplier: string }>();
    const all = docsAll.filter((x) => x.kind === PURCHASE && x.status !== "cancelled" && x.id !== of?.id && x.id !== edit?.id).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || Number(b.code) - Number(a.code));
    for (const x of all) for (const l of purchaseOf(x).lines) if (l.type === "item" && l.itemId && !m.has(l.itemId)) m.set(l.itemId, { price: l.price, date: x.date ?? "", supplier: suppliers.find((sp) => sp.id === purchaseOf(x).supplierId)?.name ?? "" });
    return m;
  }, [docsAll, suppliers, of?.id, edit?.id]);
  const supBal = useMemo(() => {
    const acc = supplier ? supplierOf(supplier).accountId : null;
    if (!acc) return null;
    let b = 0;
    for (const e of fin.entries) if (e.status === "posted") for (const l of e.lines) if (l.account === acc) b += l.credit - l.debit;
    return b;
  }, [supplier, fin.entries]);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  // تعريف صنف جديد من جوه الفاتورة (Saqr 2026-12-14): كرت مادة الخام فوق الفاتورة، وبعد الحفظ بيتضاف سطر
  const [newRaw, setNewRaw] = useState(false);
  // صلاحية إضافة مواد الخام في الأدوار (Saqr 2026-12-14): نفس زر «إضافة» في المخازن ← مواد الخام
  const { can } = useSession();
  const may = useMay();
  const matches = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return items.filter((i) => i.active !== false && (i.name.ar.toLowerCase().includes(k) || (i.name.en ?? "").toLowerCase().includes(k) || (i.sku ?? "").toLowerCase().includes(k))).slice(0, 8);
  }, [items, q]);
  const nav = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const focusCell = (key: number, col: string) => setTimeout(() => nav.current?.querySelector<HTMLElement>(`[data-cell="${key}-${col}"] input, [data-cell="${key}-${col}"] select`)?.focus(), 30);
  const addItem = (it: StockItem) => {
    const was = rows.find((r) => r.type === "item" && r.itemId === it.id);
    setQ(""); setHi(0);
    if (was) return focusCell(was.key, "qty");
    const last = lastPrice.get(it.id);
    const r: Row = { ...blank("item"), itemId: it.id, locationId: autoLoc(it, rows[rows.length - 1]?.locationId ?? ""), price: last != null ? toText(last) : mode === "return" ? toText(Math.round(it.lastCost * lineUnit(it).factor)) : "" };
    setRows((rs) => { const k = rs.findIndex((x) => x.type === "account"); return k < 0 ? [...rs, r] : [...rs.slice(0, k), r, ...rs.slice(k)]; });
    focusCell(r.key, "qty");
  };
  const addAccount = () => { const r = blank("account"); setRows((rs) => [...rs, r]); focusCell(r.key, "acc"); };
  const fields = () => [...(nav.current?.querySelectorAll<HTMLElement>("input:not([type=file]):not([data-nonav]), select") ?? [])].filter((x) => x.offsetParent !== null && !(x as HTMLInputElement).disabled);
  useSectionKeys(nav, () => (problem ? toast({ tone: "error", title: problem }) : trySave()));
  const onKeys = (e: React.KeyboardEvent) => {
    if (gridArrow(e, nav.current)) return;
    if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement;
    if (el === search.current || el.tagName === "TEXTAREA" || el.tagName === "BUTTON" || !/^(INPUT|SELECT)$/.test(el.tagName)) return;
    e.preventDefault();
    // آخر خانة في آخر سطر: يرجع لخانة البحث عشان يضيف صنف جديد
    const row = el.closest<HTMLElement>("[data-row]");
    const lastItem = [...rows].reverse().find((x) => x.type === "item") ?? rows[rows.length - 1];
    const lastRow = row && (row.dataset.row === String(lastItem?.key) || row.dataset.row === String(rows[rows.length - 1]?.key));
    const cells = row ? fields().filter((x) => row.contains(x)) : [];
    if (lastRow && cells[cells.length - 1] === el) { search.current?.focus(); return; }
    const all = fields(), i = all.indexOf(el);
    all[i + 1]?.focus();
  };
  const head = (n: string, title: string) => <div className="flex items-center gap-2 text-[14.5px] font-bold"><span className="grid size-6 place-items-center rounded-full bg-brass text-[12px] text-bg num">{n}</span>{title}</div>;
  const title = edit ? `تعديل فاتورة شراء ${edit.code}` : mode === "invoice" ? (request ? `فاتورة شراء لطلب الشراء رقم ${request.number}` : drawer ? "فاتورة شراء لصرف من درج الكاشير" : "فاتورة شراء") : of ? `مرتجع من فاتورة ${of.code}` : "مرتجع مشتريات";
  return (
    <Dialog open onClose={onClose} size="2xl" title={title}>
      {newRaw ? <NewRaw onClose={() => setNewRaw(false)} onSaved={(it) => { setNewRaw(false); addItem(it); }} /> : null}
      <div ref={nav} onKeyDown={onKeys} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          <section data-sec="1" className="grid gap-3">
            {head("1", mode === "invoice" ? "المورد والفاتورة" : "المورد والمرتجع")}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
              <Select label="المورد" value={d.supplierId} onChange={(e) => setD({ ...d, supplierId: e.target.value, due: "" })} options={[{ value: "", label: "اختر المورد" }, ...active.map((s) => ({ value: s.id, label: s.name }))]} />
              {mode === "invoice" ? <Input label="رقم فاتورة المورد" dir="ltr" value={d.invoiceNo} onChange={(e) => setD({ ...d, invoiceNo: e.target.value })} /> : null}
              <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
              <BranchSelect fin={fin} label="الفرع" className="w-full" all={null} value={d.branchId} onChange={(v) => setD({ ...d, branchId: v })} />
            </div>
          </section>

          {candidates.length || (linkedNow && !request) || qtyGaps.length ? <section className="grid gap-2 rounded-xl border border-brass/40 bg-brass/5 p-3 text-[13.5px]">
            {candidates.length ? <><div className="font-semibold">في طلب شراء بنفس الأصناف، اربط الفاتورة بيه عشان ما تتسجلش مرتين:</div>
              <div className="flex flex-wrap gap-2">{candidates.map((r) => <Button key={r.id} size="sm" variant="soft" onClick={() => setLinked(r)}>طلب رقم {r.number} · {r.lines.some(awaitingInvoice) ? "مستلم" : "لسا ما استلم"}</Button>)}</div></> : null}
            {linkedNow && !request ? <div className="flex flex-wrap items-center justify-between gap-2"><span>مربوطة بطلب الشراء رقم <b className="num">{linkedNow.number}</b>{linkedNow.lines.some(awaitingInvoice) ? "" : " (لسا ما استلم: لما أمين المخزن يوثق الاستلام ما بتستنى فاتورة تانية)"}</span><Button size="sm" variant="ghost" onClick={() => setLinked(null)}>فك الربط</Button></div> : null}
            {qtyGaps.length ? <div className="text-warn"><b>فرق كمية عن استلام أمين المخزن:</b> {qtyGaps.join("، ")}</div> : null}
          </section> : null}

          <section data-sec="2" className="grid gap-2 border-t border-line pt-4">
            {head("2", "الأصناف")}
            <div>
              <div className="line-table lt-joined grid gap-1.5" style={{ "--lt-min": "660px" } as React.CSSProperties}>
                <div className="lt-head hidden grid-cols-[28px_minmax(0,1.5fr)_minmax(150px,1.2fr)_110px_110px_70px_100px_32px] gap-2 px-1 text-[12px] font-semibold text-muted md:grid">
                  <span className="text-center">#</span><span>الصنف</span><span>المخزن</span><span>الكمية</span><span>السعر</span><span>ضريبة %</span><span className="text-end">الإجمالي</span><span />
                </div>
                {rows.map((r, i) => {
                  const item = itemById.get(r.itemId);
                  const last = item ? lastPrice.get(item.id) : undefined;
                  const now = fromText(r.price);
                  const diff = last && now && last !== now ? Math.round(((now - last) / last) * 1000) / 10 : 0;
                  return (
                    <div key={r.key} data-row={r.key} className="grid items-center gap-2 rounded-xl border border-line/70 p-2 md:grid-cols-[28px_minmax(0,1.5fr)_minmax(150px,1.2fr)_110px_110px_70px_100px_32px] md:border-0 md:border-b md:rounded-none md:px-1">
                      <span className="lt-n">{i + 1}</span>
                      {r.type === "item" ? <>
                        <div className="min-w-0">
                          {item ? <><b className="block truncate text-[14px]">{item.name.ar}</b><span className="text-[11.5px] text-muted">{last != null ? <>آخر سعر <span className="num" dir="ltr">{fmt(last)}</span>{diff ? <span className={cn("ms-1 num", diff > 0 ? "text-danger" : "text-ok")} dir="ltr">{diff > 0 ? "+" : ""}{diff}%</span> : null}</> : item.sku || "أول مرة من المورد ده"}</span></>
                            : <Select aria-label="الصنف" className="h-10 text-[14px]" value={r.itemId} onChange={(e) => { const it = itemById.get(e.target.value); set(r.key, { itemId: e.target.value, locationId: it ? autoLoc(it, r.locationId) : r.locationId }); }} options={itemOptions} />}
                        </div>
                        <div data-cell={`${r.key}-loc`}><Select aria-label="المخزن" className="h-10 text-[14px]" title={locs.find((l) => l.id === r.locationId)?.name.ar} value={r.locationId} onChange={(e) => set(r.key, { locationId: e.target.value })} options={locOptionsFor(item, r.locationId)} /></div>
                        <div data-cell={`${r.key}-qty`} className="flex items-center gap-1">
                          <Input aria-label="الكمية" dir="ltr" inputMode="decimal" className="h-10 min-w-0 text-center text-[14px]" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} />
                          {item ? <span className="shrink-0 text-[11.5px] text-muted">{lineUnit(item).label}</span> : null}
                        </div>
                      </> : <>
                        <div data-cell={`${r.key}-acc`} className="min-w-0"><AccountSelect fin={fin} manualOnly noOpen placeholder="حساب مصروف أو أصل" value={r.accountId} onChange={(v) => set(r.key, { accountId: v })} filter={(a) => a.type === "expense" || a.type === "cogs" || a.kind === "fixed_asset"} /></div>
                        <Input aria-label="البيان" placeholder="البيان" value={r.memo} onChange={(e) => set(r.key, { memo: e.target.value })} />
                        {centres.length ? <Select aria-label="مركز التكلفة" className="h-10 text-[14px]" value={r.centreId} onChange={(e) => set(r.key, { centreId: e.target.value })} options={[{ value: "", label: "بدون مركز" }, ...centres.map((c) => ({ value: c.id, label: c.name.ar }))]} /> : <span />}
                      </>}
                      {r.type === "item" ? (
                        <div className="grid min-w-0 gap-0.5">
                          <Input aria-label="سعر الوحدة" className="h-10 text-[14px]" placeholder="السعر" dir="ltr" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} />
                          {(() => { const la = lastAny.get(r.itemId); return la ? <span className="truncate text-[11px] text-muted" title={`${la.supplier} · ${la.date}`}>آخر شراء <b className="num text-ink-2" dir="ltr">{fmt(la.price)}</b></span> : r.itemId ? <span className="text-[11px] text-muted">أول شراء</span> : null; })()}
                        </div>
                      ) : <Input aria-label="المبلغ" placeholder="المبلغ" dir="ltr" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} />}
                      <Input aria-label="ضريبة %" className="h-10 text-[14px]" dir="ltr" inputMode="decimal" placeholder="0" value={r.vat} onChange={(e) => set(r.key, { vat: e.target.value })} />
                      <div className="num text-end text-[14px] font-semibold" dir="ltr">{fmt(Math.round((r.type === "account" ? 1 : Number(r.qty) || 0) * fromText(r.price)), "—")}</div>
                      <button type="button" tabIndex={-1} aria-label="حذف السطر" title="حذف السطر" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-2 text-[13px] font-semibold text-danger hover:bg-danger/10 md:size-8 md:border-0 md:bg-transparent md:px-0"><Trash2 className="size-4" /><span className="md:hidden">حذف الصنف</span></button>
                    </div>
                  );
                })}
              </div>
            <div className="lt-add relative flex gap-2">
              <input ref={search} value={q} data-nonav data-sec-focus placeholder="اكتب اسم الصنف أو الكود وادوس Enter يتضاف سطر …" aria-label="بحث عن صنف"
                className="h-12 w-full rounded-xl border border-brass/50 bg-surface px-3 text-[14.5px] outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                onChange={(e) => { setQ(e.target.value); setHi(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length - 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                  else if (e.key === "Escape" && q) { e.preventDefault(); e.stopPropagation(); setQ(""); }
                  else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const it = matches[hi]; if (it) addItem(it); }
                }} />
              {can("inventory.manage") && may("catalog.raws", "add") ? <Button type="button" variant="secondary" className="h-12 shrink-0" icon={<Plus />} title="تعريف صنف جديد (مادة خام)" onClick={() => setNewRaw(true)}>صنف جديد</Button> : null}
              {matches.length ? (
                <div className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-72 overflow-auto rounded-xl border border-line bg-surface shadow-xl">
                  {matches.map((it, i) => { const last = lastPrice.get(it.id); return (
                    <button key={it.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => addItem(it)} className={cn("flex w-full items-center gap-2 px-3 py-2 text-start text-[14px]", i === hi ? "bg-brass-soft" : "hover:bg-surface-2")}>
                      <b className="min-w-0 flex-1 truncate">{it.name.ar}</b>{it.sku ? <span className="num text-[12px] text-muted" dir="ltr">{it.sku}</span> : null}
                      <span className="text-[12px] text-muted">{last != null ? <>آخر سعر <span className="num" dir="ltr">{fmt(last)}</span></> : lineUnit(it).label}</span>
                    </button>); })}
                </div>
              ) : null}
            </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-brass-text">
              <button type="button" onClick={() => { search.current?.focus(); search.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }}>+ إضافة صنف</button>
              {mode === "invoice" ? <button type="button" onClick={addAccount}>+ مصروف أو أصل على نفس الفاتورة</button> : null}
              <button type="button" onClick={() => setRows(rows.map((r) => ({ ...r, vat: "14" })))}>ضريبة 14% على الكل</button>
              <span className="ms-auto font-normal text-muted"><kbd className="rounded border border-line px-1 text-[11px]">Enter</kbd> للخانة اللي بعدها · <kbd className="rounded border border-line px-1 text-[11px]">Alt+C</kbd> حاسبة · <kbd className="rounded border border-line px-1 text-[11px]">Ctrl+Enter</kbd> القسم اللي بعده · <kbd className="rounded border border-line px-1 text-[11px]">Ctrl+S</kbd> حفظ</span>
            </div>
            <Textarea label="ملاحظات" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
            {mode === "invoice" ? (
              <div className="flex flex-wrap items-center gap-2">
                <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 2 * 1024 * 1024) return toast({ tone: "error", title: "الملف أكبر من 2 ميجا" }); setFiles([...files, { name: f.name, url: await readImage(f, 1200) }]); }} />
                <Button type="button" variant="outline" size="sm" icon={<Paperclip />} onClick={() => file.current?.click()}>إرفاق صورة الفاتورة</Button>
                {files.map((f, i) => <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[13px]"><Paperclip className="size-3.5" />{f.name}<button type="button" aria-label="حذف المرفق" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="size-3.5" /></button></span>)}
              </div>
            ) : null}
          </section>
        </div>

        <aside data-sec="3" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 lg:sticky lg:top-0 lg:self-start">
          {head("3", mode === "invoice" ? "الدفع والإجمالي" : "قيمة المرتجع والإجمالي")}
          {supplier ? <div className="flex flex-wrap gap-1.5 text-[12px]">
            {supBal != null ? <span className="rounded-full bg-surface px-2.5 py-1">رصيد المورد <b className="num" dir="ltr">{fmt(supBal)}</b></span> : null}
            <span className="rounded-full bg-surface px-2.5 py-1">{supplierOf(supplier).credit === false ? "نقدي بس" : terms ? `سداد ${terms} يوم` : "نقدي"}</span>
          </div> : null}
          {drawer ? <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[14px]">الدفع من درج الكاشير: <b className="num" dir="ltr">{fmt(drawer.amount)}</b> ج.م <span className="text-muted">({fmtDay(drawer.date)})</span></div> : <>
            {auto ? <BuyPayTiles initial={initialPaid} methods={buy} method={d.payMethod} moneyId={d.moneyId} onPick={(name, acc) => { setD({ ...d, payMethod: name, moneyId: acc }); setSplits(splits.filter((x) => x.moneyId !== acc)); }} splits={splits} onSplits={setSplits} total={t.total} hint={moneyHint} onExtra={supplier ? setExtra : undefined} onPaid={setPaid} creditText={noCredit ? "لازم يتدفع (المورد مش بيقبل آجل)" : "هيتسجل آجل على المورد"} /> : <>
            <Segmented label="الدفع" block value={d.payment} onChange={(p) => setD({ ...d, payment: p })} options={mode === "invoice" ? [{ value: "cash", label: "نقدي" }, { value: "credit", label: "آجل", disabled: noCredit, title: noCredit ? NO_CREDIT_WHY : undefined }] : [{ value: "credit", label: "تخصم من رصيد المورد" }, { value: "cash", label: "استلمناها نقدا" }]} />
            {noCredit ? <span className="text-[12px] font-semibold text-warning">{NO_CREDIT_WHY}</span> : null}
            {d.payment === "cash" && !(mode === "invoice" && buy.list.length) ? <>
              {mode === "invoice" ? <BuyMethodSelect settings={fin.settings} value={d.payMethod} onPick={(name, acc) => setD({ ...d, payMethod: name, moneyId: acc ?? d.moneyId })} /> : null}
              <Select label={mode === "invoice" ? "من خزينة أو بنك" : "إلى خزينة أو بنك"} value={d.moneyId} hint={moneyHint} onChange={(e) => setD({ ...d, moneyId: e.target.value })} options={[{ value: "", label: "اختر" }, ...money.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]})` }))]} />
            </> : null}
            {d.payment === "credit" && mode === "invoice" ? <Input label="تاريخ الاستحقاق" type="date" dir="ltr" value={due} onChange={(e) => setD({ ...d, due: e.target.value })} hint={terms ? `مدة السداد ${terms} يوم` : undefined} /> : null}
            {mode === "invoice" && !(d.payment === "cash" && buy.list.length) ? <SplitPays rows={splits} onChange={setSplits} total={t.total} mainLabel={d.payment === "cash" ? "من الخزينة المختارة" : "آجل على المورد"} accounts={money.filter((a) => d.payment !== "cash" || a.id !== d.moneyId)} /> : null}
            </>}
          </>}
          {multiCur && mode === "invoice" ? (
            <div className="grid gap-2 rounded-xl border border-brass/40 bg-brass-soft/30 p-3 text-[13px]">
              <div className="flex justify-between"><span className="text-muted">عملة الدفع</span><b>{currencyName(payCur)} ({payCur})</b></div>
              {foreignPay ? <>
                <Input label={`سعر الصرف: 1 ${payCur} = كام ${currencySymbol(baseCur)}`} dir="ltr" inputMode="decimal" value={payRateT} onChange={(e) => setPayRateT(e.target.value)} hint={rateOf(payCur, fin.settings) ? `آخر سعر: ${rateText(rateOf(payCur, fin.settings))}` : "أول مرة بهذه العملة"} />
                <div className="flex justify-between"><span className="text-muted">هيخرج من الخزينة ({payCur})</span><b className="num" dir="ltr">{payRate > 0 && t.total ? fmt(Math.round(t.total / payRate)) : "—"}</b></div>
              </> : <span className="text-[12px] text-muted">نفس عملة الحسابات، مفيش سعر تحويل</span>}
            </div>
          ) : null}
          <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-3 text-[14px]">
            <div className="flex justify-between"><span className="text-muted">قبل الضريبة</span><span className="num" dir="ltr">{fmt(t.net)}</span></div>
            {mode === "invoice" ? <div className="flex items-center justify-between gap-2"><span className="text-muted">خصم</span><Input aria-label="خصم على الفاتورة" dir="ltr" inputMode="decimal" placeholder="0" className="w-28" value={d.discount} onChange={(e) => setD({ ...d, discount: e.target.value })} /></div> : null}
            <div className="flex justify-between"><span className="text-muted">ضريبة القيمة المضافة</span><span className="num" dir="ltr">{fmt(t.vat)}</span></div>
            <div className="flex justify-between border-t border-line pt-2 text-[17px] font-bold"><span>الإجمالي</span><span className="num" dir="ltr">{fmt(t.total)}</span></div>
          </div>
          {problem ? <span className="text-[13px] font-semibold text-danger">{problem}</span> : null}
          <Button loading={busy} disabled={!!problem} onClick={trySave}>حفظ وترحيل <kbd className="ms-2 rounded border border-current/30 px-1 text-[11px] opacity-70">Ctrl+S</kbd></Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </aside>
      </div>
      <Dialog open={askCredit} onClose={() => setAskCredit(false)} title="تسجيل الفاتورة بالآجل" footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAskCredit(false)}>رجوع</Button><Button loading={busy} disabled={!due} onClick={() => { setAskCredit(false); void save(); }}>تسجيل بالآجل</Button></div>}>
        <div className="grid gap-3 text-[14px]">
          <p>{paidSum ? <>المدفوع <b className="num" dir="ltr">{fmt(paidSum)}</b>، والباقي <b className="num" dir="ltr">{fmt(t.total - paidSum)}</b> هيتسجل آجل على المورد <b>{supplier?.name}</b>.</> : <>مفيش مبلغ مدفوع، فالفاتورة كلها <b className="num" dir="ltr">{fmt(t.total)}</b> هتتسجل آجل على المورد <b>{supplier?.name}</b>.</>}</p>
          <Input label="تاريخ الاستحقاق" type="date" dir="ltr" value={due} onChange={(e) => setD({ ...d, due: e.target.value })} hint={terms ? `مدة السداد ${terms} يوم` : undefined} />
        </div>
      </Dialog>
    </Dialog>
  );
}

/* ───────── عرض فاتورة ───────── */

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });

function DocView({ fin, doc, onClose, onEntry, onReturn, onEdit, onOpenDoc }: { fin: Fin; doc: FinDoc; onClose: () => void; onEntry: () => void; onReturn?: () => void; onEdit?: () => void; onOpenDoc?: (id: string) => void }) {
  const ed = doc.data as { editedTo?: string; editOf?: string; editedBy?: string; edits?: PurchaseEdit[] };
  const [log, setLog] = useState(false);
  const items = useLive("stockItems").data;
  const locs = useLive("storageLocations").data;
  const p = purchaseOf(doc);
  const t = purchaseTotals(p.lines, p.discount);
  const isReturn = doc.kind === PURCHASE_RETURN;
  const title = `${isReturn ? "مرتجع مشتريات" : "فاتورة شراء"} ${doc.code}`;
  const rows = p.lines.map((l, i) => {
    const item = items.find((x) => x.id === l.itemId);
    return { name: l.type === "item" ? item?.name.ar ?? "—" : `${fin.byId.get(l.accountId ?? "")?.name.ar ?? "—"}${l.memo ? `: ${l.memo}` : ""}`, where: l.type === "item" ? locs.find((x) => x.id === l.locationId)?.name.ar ?? "" : "", qty: l.type === "item" ? `${l.qty} ${item ? lineUnit(item).label : ""}` : "", price: l.price, net: t.nets[i], vat: t.vats[i] };
  });
  const print = () => printDoc(title, `<h1>${esc(title)}</h1>
    <div class="row"><span>المورد: <b>${esc(doc.name)}</b></span><span>التاريخ: <b>${esc(fmtDay(doc.date ?? ""))}</b></span>${p.invoiceNo ? `<span>فاتورة المورد: <b>${esc(p.invoiceNo)}</b></span>` : ""}<span>الدفع: <b>${p.payment === "cash" ? "نقدي" : `آجل، يستحق ${esc(fmtDay(p.due))}`}</b></span></div>
    <table style="width:100%;border-collapse:collapse;margin-top:8px"><tr>${["البند", "المخزن", "الكمية", "السعر", "القيمة", "الضريبة"].map((h) => `<th style="border:1px solid #999;padding:4px 8px;text-align:right;background:#eee">${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${[r.name, r.where, r.qty, fmt(r.price), fmt(r.net), fmt(r.vat, "")].map((c) => `<td style="border:1px solid #999;padding:4px 8px">${esc(c)}</td>`).join("")}</tr>`).join("")}</table>
    <div class="row" style="justify-content:flex-end"><span>قبل الضريبة: <b>${fmt(p.net)}</b></span><span>الضريبة: <b>${fmt(p.vat)}</b></span><span>الإجمالي: <b>${fmt(p.total)} ج.م</b></span></div>
    ${p.note ? `<div class="box">${esc(p.note)}</div>` : ""}<div class="sign"><span>أمين المخزن</span><span>المحاسب</span><span>المدير</span></div>`);
  return (
    <Dialog open onClose={onClose} size="lg" title={title} footer={<div className="flex flex-wrap justify-end gap-2">{onEdit ? <Button variant="secondary" icon={<Pencil />} onClick={onEdit}>تعديل الفاتورة</Button> : null}{onReturn ? <Button variant="outline" icon={<Undo2 />} onClick={onReturn}>مرتجع من الفاتورة</Button> : null}<PrintButton onClick={print} />{p.entryId ? <Button variant="secondary" onClick={onEntry}>القيد المحاسبي</Button> : null}<Button variant="ghost" onClick={onClose}>إغلاق</Button></div>}>
      <div className="grid gap-3 text-[14px]">
        {doc.status === "cancelled" ? <div className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-[13.5px]">{ed.editedTo ? <>الفاتورة دي اتعدلت{ed.editedBy ? ` بواسطة ${ed.editedBy}` : ""} واتعكس قيدها. <button type="button" className="font-bold text-brass-text underline" onClick={() => onOpenDoc?.(ed.editedTo!)}>افتح الفاتورة الجديدة</button></> : "الفاتورة دي ملغية."}</div> : ed.editOf ? <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13.5px] text-muted">الفاتورة دي تعديل لفاتورة قديمة. <button type="button" className="font-bold text-brass-text underline" onClick={() => onOpenDoc?.(ed.editOf!)}>افتح القديمة</button></div> : null}
        {ed.edits?.length ? (
          <div className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-[13.5px]">
            <button type="button" className="flex w-full items-center gap-2 text-start font-semibold" onClick={() => setLog(!log)}>
              <Badge size="sm" tone="warn">معدلة</Badge><span className="flex-1">اتعدلت {ed.edits.length === 1 ? "مرة" : `${ed.edits.length} مرات`}، آخر تعديل {ed.edits[ed.edits.length - 1].by} {fmtWhen(ed.edits[ed.edits.length - 1].at)}</span><span className="text-brass-text underline">{log ? "اقفل السجل" : "سجل التعديلات"}</span>
            </button>
            {log ? <ol className="mt-2 grid gap-2">{[...ed.edits].reverse().map((x, i) => (
              <li key={i} className="rounded-lg bg-surface px-3 py-2">
                <div className="font-semibold">{x.by} · {fmtWhen(x.at)}</div>
                <div className="text-[12.5px] text-muted">قبل التعديل: {x.before.supplier} · {fmtDay(x.before.date ?? "")}{x.before.invoiceNo ? ` · فاتورة ${x.before.invoiceNo}` : ""} · {x.before.payment === "cash" ? "نقدي" : "آجل"} · الإجمالي <span className="num" dir="ltr">{fmt(x.before.total)}</span></div>
                <div className="text-[12.5px] text-muted">{x.before.lines.map((l) => `${l.name} ${l.qty} × ${fmt(l.price)}`).join(" ، ")}</div>
              </li>))}</ol> : null}
          </div>
        ) : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {[["المورد", doc.name], ["التاريخ", fmtDay(doc.date ?? "")], ["فاتورة المورد", p.invoiceNo || "—"], ["الدفع", `${p.payment === "cash" ? `نقدي: ${fin.byId.get(p.moneyId ?? "")?.name.ar ?? ""}` : isReturn ? "من رصيد المورد" : `آجل، يستحق ${fmtDay(p.due)}`}${p.splits?.length ? ` + ${p.splits.map((x) => `${fin.byId.get(x.moneyId)?.name.ar ?? ""} ${fmt(x.amount)}`).join(" + ")}` : ""}`], ["الفرع", fin.branchName(doc.branchId)], ["سجلها", p.by || "—"]].map(([k, v]) => <div key={k}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
        </dl>
        <div className="overflow-x-auto thin-scrollbar rounded-xl border border-line"><table className="w-full">
          <thead><tr className="text-[12.5px] text-muted">{["البند", "المخزن", "الكمية", "السعر", "القيمة", "الضريبة"].map((h) => <th key={h} className="border-b border-line px-3 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/60"><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 text-muted">{r.where || "—"}</td><td className="num px-3 py-2" dir="ltr">{r.qty || "—"}</td><td className="num px-3 py-2" dir="ltr">{fmt(r.price)}</td><td className="num px-3 py-2" dir="ltr">{fmt(r.net)}</td><td className="num px-3 py-2" dir="ltr">{fmt(r.vat, "—")}</td></tr>)}</tbody>
        </table></div>
        <div className="ms-auto grid w-full max-w-xs gap-1">
          {p.discount ? <div className="flex justify-between"><span className="text-muted">خصم الفاتورة</span><span className="num" dir="ltr">{fmt(p.discount)}</span></div> : null}
          <div className="flex justify-between"><span className="text-muted">قبل الضريبة</span><span className="num" dir="ltr">{fmt(p.net)}</span></div>
          <div className="flex justify-between"><span className="text-muted">الضريبة</span><span className="num" dir="ltr">{fmt(p.vat)}</span></div>
          <div className="flex justify-between border-t border-line pt-1 font-bold"><span>الإجمالي</span><span className="num" dir="ltr">{fmt(p.total)}</span></div>
        </div>
        {p.note ? <p className="rounded-xl border border-line px-3 py-2 text-muted">{p.note}</p> : null}
        {p.attachments?.length ? <div className="flex flex-wrap gap-2">{p.attachments.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[13px] hover:bg-surface-2"><Paperclip className="size-3.5" />{f.name}</a>)}</div> : null}
      </div>
    </Dialog>
  );
}

/* ───────── سداد لمورد ───────── */

function PayDialog({ fin, supplier, order, onClose, onSaved }: { fin: Fin; supplier: Sup; /** عربون أمر شراء */ order?: FinDoc; onClose: () => void; onSaved: (e: FinEntry) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  const [d, setD] = useState({ date: today(), moneyId: money[0]?.id ?? "", amount: "", withhold: supplier.data.withholdBp ? String(supplier.data.withholdBp / 100) : "", discount: "", memo: order ? `عربون أمر شراء رقم ${order.code}` : "", method: METHODS[0], ref: "", branchId: order?.branchId ?? fin.branchId ?? "" });
  const [busy, setBusy] = useState(false);
  const moneyHint = useBalanceHint(fin, d.moneyId);
  const ac = useAmountCurrency(fin, baseOf(fin.settings));
  const input = { supplierId: supplier.doc.id, date: d.date, moneyId: d.moneyId, amount: ac.convert(fromText(d.amount)), paidIn: ac.paidIn(fromText(d.amount)), withholdBp: Math.round((Number(d.withhold) || 0) * 100), discount: fromText(d.discount), memo: d.memo, method: d.method, ref: d.ref, branchId: d.branchId || null };
  // عمولة الدفع من الحساب (Saqr 2027-01-01)
  const pf = usePayFee(fin, d.moneyId, input.amount, { off: ac.on });
  if (pf.fee) Object.assign(input, { fee: pf.fee, feeId: pf.feeId });
  const s = paySplit(input);
  const balance = supplier.open.balance;
  const problem = !d.moneyId ? "اختر الخزينة أو البنك" : ac.problem && fromText(d.amount) > 0 ? ac.problem : !(input.amount > 0 || input.discount > 0) ? "اكتب المبلغ" : "";
  const save = async () => {
    setBusy(true);
    try { const e = await paySupplier(db, input, actor); if (order) await addDeposit(db, order.id, { entryId: e.id, amount: input.amount, date: input.date }); toast({ tone: "success", title: e.status === "pending" ? "السند في انتظار الاعتماد" : `تم ترحيل سند الصرف رقم ${e.meta.voucherNo}` }); onSaved(e); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e), duration: 9000 }); } finally { setBusy(false); }
  };
  /** the cash that clears the whole balance once the tax withheld is counted */
  const full = () => !ac.on && setD({ ...d, amount: toText(Math.round(((balance - input.discount) * (10_000 - input.withholdBp)) / 10_000)) });
  return (
    <Dialog open onClose={onClose} title={order ? `عربون أمر الشراء ${order.code}: ${supplier.doc.name}` : `سند صرف للمورد: ${supplier.doc.name}`}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{problem ? <span className="me-auto text-[13px] font-semibold text-danger">{problem}</span> : <span className="me-auto text-[13px] text-muted">{s.settled > Math.max(balance, 0) ? `يسدد من الرصيد ${fmt(Math.max(balance, 0))}، و${fmt(s.settled - Math.max(balance, 0))} دفعة مقدمة للمورد` : `يسدد من الرصيد ${fmt(s.settled)}، والباقي بعده ${fmt(balance - s.settled)}`}</span>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!!problem} onClick={save}>حفظ وترحيل</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line p-3 sm:col-span-2"><div className="text-[12.5px] text-muted">الرصيد المستحق للمورد</div><div className="num text-[20px] font-bold" dir="ltr">{fmt(balance)}</div>{supplier.overdue ? <div className="text-[13px] text-danger">منه متأخر {fmt(supplier.overdue)}</div> : null}</div>
        <Input label="التاريخ" type="date" dir="ltr" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
        <Select label="من خزينة أو بنك" value={d.moneyId} hint={moneyHint} onChange={(e) => setD({ ...d, moneyId: e.target.value })} options={[{ value: "", label: "اختر" }, ...money.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]})` }))]} />
        <Input label={`المبلغ المدفوع (${ac.sym(ac.cur)})`} dir="ltr" inputMode="decimal" autoFocus value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} hint={balance > 0 && !ac.on ? <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={full}>سدد الرصيد كله</button> : undefined} />
        {ac.select}
        {ac.box(fromText(d.amount))}
        {pf.field}
        <Input label="خصم من المنبع %" dir="ltr" inputMode="decimal" placeholder="بدون" value={d.withhold} onChange={(e) => setD({ ...d, withhold: e.target.value })} hint={s.withheld ? `يخصم ${fmt(s.withheld)} ويتسجل مستحق للضرائب` : undefined} />
        <Input label="خصم مكتسب من المورد (ج.م)" dir="ltr" inputMode="decimal" placeholder="0" value={d.discount} onChange={(e) => setD({ ...d, discount: e.target.value })} />
        <BuyMethodSelect settings={fin.settings} value={d.method} fallback={METHODS} onPick={(name, acc) => setD({ ...d, method: name, moneyId: acc ?? d.moneyId })} />
        <Input label="رقم مرجعي (شيك، تحويل)" dir="ltr" value={d.ref} onChange={(e) => setD({ ...d, ref: e.target.value })} />
        <BranchSelect fin={fin} label="الفرع" className="w-full" all={null} value={d.branchId} onChange={(v) => setD({ ...d, branchId: v })} />
        <div className="sm:col-span-2"><Textarea label="البيان" rows={2} value={d.memo} onChange={(e) => setD({ ...d, memo: e.target.value })} /></div>
      </div>
    </Dialog>
  );
}

/** كرت مادة خام جديدة فوق فاتورة الشراء */
function NewRaw({ onClose, onSaved }: { onClose: () => void; onSaved: (it: StockItem) => void }) {
  const cc = useCc();
  return <RawDialog item={null} cc={cc} cats={cc.lists.rawCategories} readOnly={false} onClose={onClose} onSaved={onSaved} />;
}
