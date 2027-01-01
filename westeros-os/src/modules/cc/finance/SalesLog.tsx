/**
 * سجل المبيعات (Saqr 2027-01-01): كل عملية بيع في جدول واحد: فواتير الكاشير (SC) ومرتجعاتها (RC)
 * وفواتير البيع اليدوية (لموظف أو مورد أو زبون) ومرتجعاتها. فلاتر، اختيار أعمدة محفوظ على الجهاز،
 * تفاصيل الفاتورة، صف إجماليات، وتصدير إكسل للأعمدة الظاهرة أو لسطور الأصناف.
 */
import { DraftChecks } from "../catalog/tableTools";
import { useMemo, useState } from "react";
import { Columns3, FileSpreadsheet, Search } from "lucide-react";
import type { Check, Customer, Order, Receipt } from "@/data/types";
import type { FinDoc } from "@/data/financeTypes";
import { useLive } from "@/data/hooks";
import { METHOD_LABEL } from "@/lib/receipt/model";
import { useChannelName } from "@/modules/pos/channelName";
import { Badge, Button, Card, Dialog, EmptyState, Input, Popover, Select, Table, type Column } from "@/ui";
import { ExportButton } from "../ui";
import { deviceOf, useDevices } from "../devices/model";
import { cairoDay } from "./journal";
import { methodOfOrder, methodsOf } from "./delivery";
import { PARTY_LABEL, STAFF_SALE, STAFF_SALE_RETURN, staffSaleOf, type SaleReturnData } from "./staffSale";
import { useFilter } from "./Summaries";
import { fmt } from "./ui";
import { useFinance } from "./useFinance";

const MODE: Record<string, string> = { "dine-in": "صالة", dine_in: "صالة", takeaway: "تيك أواي", delivery: "توصيل" };
const PAY_STAFF: Record<string, string> = { employee: "على حساب الموظف", credit: "آجل", cash: "نقدي" };
const time = (iso: string) => new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", year: "2-digit", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const ar = (x: unknown) => (typeof x === "string" ? x : ((x as { ar?: string } | null)?.ar ?? ""));
const M = 100000;

type Src = "pos" | "inv";
type Status = "sale" | "return" | "cancelled";
interface Line { name: string; mods: string; qty: number; price: number; discount: number; total: number }
interface Row {
  id: string; at: string; day: string; no: string; src: Src; type: string; shiftId: string | null; shift: string;
  cashierId: string; cashier: string; customer: string; phone: string; count: number;
  gross: number; discount: number; vat: number; total: number; pay: string[]; status: Status; branchId: string | null;
  ofNo: string; discountReason: string; discountBy: string; lines: Line[];
  // أعمدة زيادة (Saqr 2027-01-01 12:03-12:07)
  branch: string; orderNo: string; service: number; delivery: number; deliveryFor: string; net: number; tip: number;
  closeAt: string | null; returnAt: string | null; address: string; note: string;
}

interface Col { key: string; label: string; num?: boolean; get: (r: Row) => string | number; cell?: (r: Row) => React.ReactNode }
const money = (r: Row, v: number) => <span className={r.status === "cancelled" ? "line-through opacity-60" : v < 0 ? "text-danger" : ""} dir="ltr">{fmt(v as never)}</span>;
const dateOf = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)) : "");
const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)) : "");
const strike = (r: Row, x: React.ReactNode) => <span className={r.status === "cancelled" ? "line-through opacity-60" : ""}>{x}</span>;
const amt = (key: "gross" | "discount" | "service" | "delivery" | "vat" | "total" | "net" | "tip", label: string, bold = false): Col => ({ key, label, num: true, get: (r) => r[key] / M, cell: (r) => (bold ? <b>{money(r, r[key])}</b> : money(r, r[key])) });
const COLS: Col[] = [
  { key: "date", label: "التاريخ", get: (r) => dateOf(r.at), cell: (r) => <span className="num" dir="ltr">{dateOf(r.at)}</span> },
  { key: "time", label: "الوقت", get: (r) => clock(r.at), cell: (r) => <span className="num" dir="ltr">{clock(r.at)}</span> },
  { key: "no", label: "رقم الفاتورة", get: (r) => r.no, cell: (r) => <span className={r.status === "cancelled" ? "line-through opacity-60" : ""} dir="ltr">{r.no}{r.ofNo ? <span className="block text-[11.5px] text-muted">← {r.ofNo}</span> : null}</span> },
  { key: "src", label: "المصدر", get: (r) => (r.src === "pos" ? "كاشير" : "فاتورة بيع") },
  { key: "type", label: "نوع الطلب", get: (r) => r.type },
  { key: "branch", label: "الفرع", get: (r) => r.branch },
  { key: "orderNo", label: "رقم الطلب", get: (r) => r.orderNo },
  { key: "shift", label: "الوردية", get: (r) => r.shift },
  { key: "cashier", label: "الكاشير", get: (r) => r.cashier },
  { key: "customer", label: "الزبون / المشتري", get: (r) => r.customer },
  { key: "phone", label: "رقم الزبون", get: (r) => r.phone, cell: (r) => <span className="num" dir="ltr">{r.phone || "—"}</span> },
  { key: "address", label: "عنوان التوصيل", get: (r) => r.address },
  { key: "count", label: "عدد الأصناف", num: true, get: (r) => r.count },
  amt("gross", "قبل الخصم"),
  amt("discount", "الخصم"),
  amt("service", "الخدمة"),
  amt("delivery", "رسوم التوصيل"),
  { key: "deliveryFor", label: "التوصيل لصالح", get: (r) => r.deliveryFor },
  amt("vat", "الضريبة"),
  amt("total", "الإجمالي", true),
  amt("net", "الصافي العائد", true),
  amt("tip", "البقشيش"),
  { key: "pay", label: "طريقة الدفع", get: (r) => r.pay.join("، ") },
  { key: "status", label: "الحالة", get: (r) => STATUS[r.status], cell: (r) => <Badge tone={r.status === "sale" ? "ok" : r.status === "return" ? "warn" : "danger"}>{STATUS[r.status]}</Badge> },
  { key: "closeAt", label: "وقت الإغلاق / الإلغاء", get: (r) => (r.closeAt ? `${dateOf(r.closeAt)} ${clock(r.closeAt)}` : ""), cell: (r) => <span className="num" dir="ltr">{r.closeAt ? `${dateOf(r.closeAt)} ${clock(r.closeAt)}` : "—"}</span> },
  { key: "returnAt", label: "وقت المرتجع", get: (r) => (r.returnAt ? `${dateOf(r.returnAt)} ${clock(r.returnAt)}` : ""), cell: (r) => <span className="num" dir="ltr">{r.returnAt ? `${dateOf(r.returnAt)} ${clock(r.returnAt)}` : "—"}</span> },
  { key: "note", label: "ملاحظات الفاتورة", get: (r) => r.note, cell: (r) => strike(r, <span className="line-clamp-2 max-w-64">{r.note || "—"}</span>) },
];
const STATUS: Record<Status, string> = { sale: "مباع", return: "مرتجع", cancelled: "ملغي" };
const COLS_KEY = "westeros.saleslog.cols2";
const DEFAULT_OFF = ["branch", "orderNo", "shift", "phone", "address", "service", "delivery", "deliveryFor", "vat", "tip", "closeAt", "returnAt", "note"];

function useCols() {
  const [off, setOff] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? "null"); return Array.isArray(v) ? v : DEFAULT_OFF; } catch { return DEFAULT_OFF; } });
  const toggle = (ks: string[]) => setOff((o) => { const n = [...o.filter((x) => !ks.includes(x)), ...ks.filter((k) => !o.includes(k))]; try { localStorage.setItem(COLS_KEY, JSON.stringify(n)); } catch { /* private mode */ } return n; });
  return { shown: COLS.filter((c) => !off.includes(c.key)), off, toggle };
}

export default function SalesLog() {
  const fin = useFinance();
  const { f, bar } = useFilter(fin);
  const since = f.from ? { gte: { issuedAt: `${f.from}T00:00:00` } } : {};
  const receipts = useLive("receipts", since as never).data as Receipt[];
  const back = f.from ? new Date(new Date(`${f.from}T00:00:00Z`).getTime() - 3 * 864e5).toISOString() : null;
  const checks = useLive("checks", back ? { gte: { openedAt: back } } as never : {}).data as Check[];
  const orders = useLive("orders", back ? { gte: { openedAt: back } } as never : {}).data as Order[];
  const sales = useLive("finDocs", { where: { kind: [STAFF_SALE, STAFF_SALE_RETURN] } } as never).data as FinDoc[];
  const customers = useLive("customers").data as Customer[];
  const members = useLive("memberships").data;
  const shifts = useLive("shifts", back ? { gte: { openedAt: back } } as never : {}).data;
  const menu = useLive("menuItems").data;
  const stock = useLive("stockItems").data;
  const regs = useDevices();
  const channelName = useChannelName();

  const rows = useMemo<Row[]>(() => {
    const who = new Map(members.map((m) => [m.id, m.name]));
    const cust = new Map(customers.map((c) => [c.id, c]));
    const chk = new Map(checks.map((c) => [c.id, c]));
    const ord = new Map(orders.filter((o) => o.checkId).map((o) => [o.checkId as string, o]));
    const shf = new Map(shifts.map((s) => [s.id, s]));
    const devName = (code: string) => { const r = regs.find((x) => (deviceOf(x).code ?? "").toUpperCase() === code.toUpperCase()); return r ? deviceOf(r).name : code; };
    const recNo = new Map(receipts.map((r) => [r.id, r.receiptNo]));
    const brName = new Map(fin.branches.map((b) => [b.id, ar(b.name)]));
    const retAt = new Map<string, string>();
    for (const r of receipts) if (r.kind === "RC" && r.refundOf && (!retAt.has(r.refundOf) || r.issuedAt < retAt.get(r.refundOf)!)) retAt.set(r.refundOf, r.issuedAt);
    const methods = methodsOf(fin.settings as never);
    const forWhom = (o: Order | undefined) => {
      const m = o ? methodOfOrder(methods, o) : undefined;
      if (!m) return "";
      const name = m.beneficiary === "restaurant" ? "المطعم" : m.beneficiary === "driver" ? `المندوب${o?.driverId && who.get(o.driverId) ? `: ${who.get(o.driverId)}` : ""}` : m.company || m.name;
      const pct = m.beneficiary === "restaurant" ? 100 : m.sharePct;
      return pct < 100 ? `${name} ${pct}% والباقي للمطعم` : name;
    };
    const itemName = (l: { menuId?: string; itemId: string }) => ar((l.menuId ? menu.find((m) => m.id === l.menuId) : undefined)?.name) || ar(stock.find((s) => s.id === l.itemId)?.name) || "—";
    const out: Row[] = [];
    for (const r of receipts) {
      const c = chk.get(r.checkId); const o = ord.get(r.checkId); const cu = c?.customerId ? cust.get(c.customerId) : undefined;
      const s = r.shiftId ? shf.get(r.shiftId) : undefined;
      const sg = r.kind === "RC" ? -1 : 1;
      out.push({
        id: r.id, at: r.issuedAt, day: cairoDay(r.issuedAt), no: r.receiptNo, src: "pos",
        type: (o ? channelName(o) : null) ?? MODE[r.bill.mode] ?? r.bill.mode,
        shiftId: r.shiftId, shift: s ? `${devName(s.device)} · Z${s.zNumber ?? "—"}` : devName(r.device),
        cashierId: r.issuedBy ?? "", cashier: r.issuedBy ? who.get(r.issuedBy) ?? "—" : "—",
        customer: cu ? (cu.name?.trim() || cu.phone) : o?.delivery ? (o.delivery as { name?: string }).name ?? "" : "", phone: cu?.phone ?? "",
        count: r.bill.lines.reduce((a, l) => a + l.qty, 0) * sg,
        gross: sg * r.bill.gross, discount: sg * r.bill.discount, vat: sg * (r.bill.vat + (r.bill.deliveryVat ?? 0)), total: sg * r.bill.payable,
        pay: r.payments.map((p) => p.label || METHOD_LABEL[p.method]?.ar || p.method),
        status: r.kind === "RC" ? "return" : "sale", branchId: r.branchId,
        ofNo: r.refundOf ? recNo.get(r.refundOf) ?? "" : "",
        discountReason: c?.discountReason ?? "", discountBy: c?.discountApprovedBy ? who.get(c.discountApprovedBy) ?? "" : "",
        branch: brName.get(r.branchId) ?? "", orderNo: o ? String(o.number) : "", service: sg * r.bill.service, delivery: sg * r.bill.deliveryFee,
        deliveryFor: r.bill.deliveryFee ? forWhom(o) : "", net: sg * r.bill.net, tip: sg * r.payments.reduce((a, p) => a + (p.tip || 0), 0),
        closeAt: r.kind === "RC" ? null : c?.closedAt ?? r.issuedAt, returnAt: r.kind === "RC" ? r.issuedAt : retAt.get(r.id) ?? null,
        address: o?.delivery ? [o.delivery.area, o.delivery.address].filter(Boolean).join(" - ") : "", note: [o?.note, c ? (c as { note?: string }).note : ""].filter(Boolean).join(" · "),
        lines: r.bill.lines.map((l) => ({ name: ar(l.name), mods: l.modifiers.map((m, i) => `${ar(m)}${l.modPrices?.[i] ? ` (+${fmt(l.modPrices[i])})` : ""}`).join("، "), qty: l.qty, price: l.unitPrice, discount: l.discountTotal, total: l.total })),
      });
    }
    const code = new Map(sales.map((d) => [d.id, d.code]));
    for (const d of sales) {
      const at = d.createdAt ?? `${d.date}T12:00:00`;
      if (d.kind === STAFF_SALE) {
        const x = staffSaleOf(d);
        const party = x.party ?? "employee";
        const gross = x.lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0);
        out.push({
          id: d.id, at, day: d.date ?? cairoDay(at), no: d.code ?? "—", src: "inv", type: `بيع ل${PARTY_LABEL[party]}`, shiftId: null, shift: "—",
          cashierId: `by:${x.by}`, cashier: x.by || "—", customer: d.name, phone: "", count: x.lines.reduce((a, l) => a + l.qty, 0),
          gross, discount: x.discount ?? 0, vat: x.vat ?? 0, total: x.total, pay: [PAY_STAFF[x.payment] ?? x.payment], status: d.status === "cancelled" ? "cancelled" : "sale",
          branchId: d.branchId ?? x.branchId ?? null, ofNo: "", discountReason: "", discountBy: "",
          branch: brName.get(d.branchId ?? x.branchId ?? "") ?? "", orderNo: "", service: 0, delivery: 0, deliveryFor: "", net: x.net ?? x.total - (x.vat ?? 0), tip: 0,
          closeAt: d.status === "cancelled" ? d.updatedAt ?? null : at, returnAt: sales.filter((y) => y.kind === STAFF_SALE_RETURN && y.status !== "cancelled" && (y.data as unknown as SaleReturnData).ofId === d.id).map((y) => y.createdAt).sort()[0] ?? null,
          address: "", note: x.note ?? "",
          lines: x.lines.map((l) => ({ name: itemName(l), mods: "", qty: l.qty, price: l.price, discount: 0, total: Math.round(l.qty * l.price) })),
        });
      } else {
        if (d.status === "cancelled") continue;
        const x = d.data as unknown as SaleReturnData;
        const of = sales.find((s) => s.id === x.ofId);
        const ol = of ? staffSaleOf(of).lines : [];
        const lines = x.lines.map((l) => { const s = ol[l.index]; return { name: s ? itemName(s) : "—", mods: "", qty: -l.qty, price: s?.price ?? 0, discount: 0, total: -Math.round(l.qty * (s?.price ?? 0)) }; });
        out.push({
          id: d.id, at, day: d.date ?? cairoDay(at), no: d.code ?? "—", src: "inv", type: `مرتجع بيع ل${PARTY_LABEL[x.party ?? "employee"]}`, shiftId: null, shift: "—",
          cashierId: `by:${x.by}`, cashier: x.by || "—", customer: d.name, phone: "", count: -x.lines.reduce((a, l) => a + l.qty, 0),
          gross: -(x.net ?? 0), discount: 0, vat: -(x.vat ?? 0), total: -x.total, pay: [x.refund === "cash" ? "رد نقدي" : "خصم من الحساب"], status: "return",
          branchId: d.branchId ?? null, ofNo: code.get(x.ofId) ?? "", discountReason: "", discountBy: "", lines,
          branch: brName.get(d.branchId ?? "") ?? "", orderNo: "", service: 0, delivery: 0, deliveryFor: "", net: -(x.net ?? 0), tip: 0, closeAt: null, returnAt: at, address: "", note: x.note ?? "",
        });
      }
    }
    // ترتيب رقم الطلب لكل يوم (Saqr 2027-01-01)
    return out.sort((a, b) => a.day.localeCompare(b.day) || (Number(a.orderNo) || 1e12) - (Number(b.orderNo) || 1e12) || a.at.localeCompare(b.at));
  }, [receipts, checks, orders, sales, customers, members, shifts, menu, stock, regs, channelName, fin.branches, fin.settings]);

  const inPeriod = useMemo(() => rows.filter((r) => (!f.from || r.day >= f.from) && (!f.to || r.day <= f.to) && (!f.branchId || !r.branchId || r.branchId === f.branchId)), [rows, f]);
  const [src, setSrc] = useState("");
  const [type, setType] = useState("");
  const [shift, setShift] = useState("");
  const [cashier, setCashier] = useState("");
  const [pay, setPay] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const opts = (vals: [string, string][]) => [...new Map(vals.filter(([k]) => k)).entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "ar"));
  const types = opts(inPeriod.map((r) => [r.type, r.type]));
  const shiftOpts = opts(inPeriod.filter((r) => r.shiftId).map((r) => [r.shiftId as string, r.shift]));
  const cashiers = opts(inPeriod.map((r) => [r.cashierId, r.cashier]));
  const pays = opts(inPeriod.flatMap((r) => r.pay.map((p) => [p, p] as [string, string])));
  const needle = q.trim().toLowerCase();
  const shown = inPeriod.filter((r) => (!src || r.src === src) && (!type || r.type === type) && (!shift || r.shiftId === shift) && (!cashier || r.cashierId === cashier) && (!pay || r.pay.includes(pay))
    && (!needle || r.no.toLowerCase().includes(needle) || r.customer.toLowerCase().includes(needle) || r.phone.includes(needle)));
  const counted = shown.filter((r) => r.status !== "cancelled");
  const sum = (k: "gross" | "discount" | "service" | "delivery" | "vat" | "total" | "net" | "tip" | "count") => counted.reduce((a, r) => a + r[k], 0);
  const any = !!(src || type || shift || cashier || pay || q);
  const { shown: cols, off, toggle } = useCols();

  const columns: Column<Row>[] = cols.map((c) => ({ key: c.key, header: c.label, align: c.num ? "end" : "start", cell: c.cell ?? ((r) => <span className={r.status === "cancelled" ? "line-through opacity-60" : ""}>{c.get(r) || "—"}</span>) }));
  const totals: Record<string, string> = { count: String(Math.round(sum("count") * 1000) / 1000), ...Object.fromEntries((["gross", "discount", "service", "delivery", "vat", "total", "net", "tip"] as const).map((k) => [k, fmt(sum(k) as never)])) };

  return (
    <div className="grid gap-5">
      {bar}
      <div className="flex flex-wrap items-end gap-3">
        <Input label="بحث" className="w-60" icon={<Search />} placeholder="رقم الفاتورة أو اسم/تليفون الزبون" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select label="المصدر" className="w-36" value={src} onChange={(e) => setSrc(e.target.value)} options={[{ value: "", label: "الكل" }, { value: "pos", label: "كاشير" }, { value: "inv", label: "فاتورة بيع" }]} />
        <Select label="نوع الطلب" className="w-44" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: "", label: "كل الأنواع" }, ...types]} />
        <Select label="الوردية" className="w-48" value={shift} onChange={(e) => setShift(e.target.value)} options={[{ value: "", label: "كل الورديات" }, ...shiftOpts]} />
        <Select label="الكاشير" className="w-44" value={cashier} onChange={(e) => setCashier(e.target.value)} options={[{ value: "", label: "الكل" }, ...cashiers]} />
        <Select label="طريقة الدفع" className="w-40" value={pay} onChange={(e) => setPay(e.target.value)} options={[{ value: "", label: "الكل" }, ...pays]} />
        {any ? <Button variant="ghost" size="sm" onClick={() => { setSrc(""); setType(""); setShift(""); setCashier(""); setPay(""); setQ(""); }}>امسح الفلتر</Button> : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13.5px] text-muted">{counted.length} عملية · الصافي <b className="num text-ink" dir="ltr">{totals.total}</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <Popover align="end" width="w-60" trigger={({ props }) => <Button {...props} size="sm" variant="secondary" icon={<Columns3 />}>الأعمدة</Button>}>
            <div className="grid gap-1 p-2">
              <DraftChecks items={COLS.map((c) => ({ key: c.key, label: c.label }))} isOn={(k) => !off.includes(k)} onCommit={toggle} render={(c, on, flip) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13.5px] hover:bg-white/5">
                  <input type="checkbox" className="accent-[var(--color-primary)]" checked={on} onChange={flip} />{c.label}
                </label>
              )} />
            </div>
          </Popover>
          <Popover align="end" width="w-72" trigger={({ props }) => <Button {...props} size="sm" variant="secondary" icon={<FileSpreadsheet />}>تصدير إكسل</Button>}>
            <div className="grid gap-3 p-3 text-[13px]">
              <div className="grid gap-1.5"><div className="font-semibold">الفواتير</div><p className="text-muted">صف لكل فاتورة بالأعمدة الظاهرة هلأ + صف الإجمالي</p>
          <ExportButton file="سجل المبيعات" head={cols.map((c) => c.label)} rows={() => [...shown.map((r) => cols.map((c) => c.get(r))), cols.map((c, i) => (i === 0 ? "الإجمالي" : c.num ? (c.key === "count" ? sum("count") : sum(c.key as "gross") / M) : ""))]} />
              </div>
              <div className="grid gap-1.5 border-t border-line pt-3"><div className="font-semibold">سطور الأصناف</div><p className="text-muted">صف لكل صنف بكل فاتورة (الكمية والسعر والإضافات)</p>
          <ExportButton file="سجل المبيعات - الأصناف" head={["التاريخ", "رقم الفاتورة", "المصدر", "نوع الطلب", "الزبون", "الصنف", "الإضافات", "الكمية", "سعر الوحدة", "الخصم", "الإجمالي", "الحالة"]}
            rows={() => shown.flatMap((r) => r.lines.map((l) => [time(r.at), r.no, r.src === "pos" ? "كاشير" : "فاتورة بيع", r.type, r.customer, l.name, l.mods, l.qty, l.price / M, l.discount / M, l.total / M, STATUS[r.status]]))} />
              </div>
            </div>
          </Popover>
        </div>
      </div>

      {shown.length ? (
        <Card className="overflow-hidden p-0">
          <Table dense columns={columns} rows={shown} rowKey={(r) => r.id} onRowClick={setOpen} />
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line bg-white/[0.03] px-4 py-3 text-[13.5px]">
            <b>الإجمالي ({counted.length})</b>
            {cols.filter((c) => c.num).map((c) => <span key={c.key}><span className="text-muted">{c.label}: </span><b className="num" dir="ltr">{totals[c.key]}</b></span>)}
            {shown.length > counted.length ? <span className="text-muted">الملغي مش محسوب</span> : null}
          </div>
        </Card>
      ) : <Card><EmptyState compact icon={<Search />} title="ما في مبيعات بهالفترة" body="غيّر الفترة أو امسح الفلتر." /></Card>}

      <Dialog open={!!open} onClose={() => setOpen(null)} size="lg" title={open ? `${open.status === "return" ? "مرتجع" : "فاتورة"} ${open.no}` : ""} description={open ? `${time(open.at)} · ${open.type}${open.ofNo ? ` · من فاتورة ${open.ofNo}` : ""}` : undefined}>
        {open ? (
          <div className="grid gap-4 text-[14px]">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[["المصدر", open.src === "pos" ? "كاشير" : "فاتورة بيع"], ["الوردية", open.shift], ["الكاشير", open.cashier], ["الزبون", open.customer || "—"], ["الحالة", STATUS[open.status]], ["الدفع", open.pay.join("، ")]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line px-3 py-2"><div className="text-[12px] text-muted">{k}</div><div className="font-medium">{v}</div></div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-[13.5px]">
                <thead><tr className="text-muted">{["الصنف", "الكمية", "السعر", "الخصم", "الإجمالي"].map((h, i) => <th key={h} className={`border-b border-line px-3 py-2 font-semibold ${i ? "text-end" : "text-start"}`}>{h}</th>)}</tr></thead>
                <tbody>{open.lines.map((l, i) => (
                  <tr key={i} className="border-b border-line/60 last:border-0">
                    <td className="px-3 py-2">{l.name}{l.mods ? <div className="text-[12px] text-muted">{l.mods}</div> : null}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{l.qty}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{fmt(l.price as never)}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{l.discount ? fmt(l.discount as never) : "—"}</td>
                    <td className="num px-3 py-2 text-end" dir="ltr">{fmt(l.total as never)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="grid gap-1 justify-self-end text-end">
              <div><span className="text-muted">قبل الخصم: </span><b className="num" dir="ltr">{fmt(open.gross as never)}</b></div>
              {open.discount ? <div><span className="text-muted">الخصم: </span><b className="num" dir="ltr">{fmt(open.discount as never)}</b>{open.discountReason ? <span className="text-muted"> · {open.discountReason}</span> : null}{open.discountBy ? <span className="text-muted"> · بموافقة {open.discountBy}</span> : null}</div> : null}
              {open.vat ? <div><span className="text-muted">الضريبة: </span><b className="num" dir="ltr">{fmt(open.vat as never)}</b></div> : null}
              <div className="text-[16px]"><span className="text-muted">الإجمالي: </span><b className="num" dir="ltr">{fmt(open.total as never)}</b></div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
