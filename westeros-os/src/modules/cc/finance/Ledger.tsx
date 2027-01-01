/**
 * كشف حساب: one account's lines over a period with the running balance; a parent account shows everything under it.
 * Saqr 2026-12-14: grouping (يومي / كل 10 أيام / شهري / كل 6 شهور / سنوي), a (+) on every row that opens the entry's
 * lines or the invoice's items, «افتح كل التفاصيل», and «طباعة المعروض» that prints exactly what is open on screen,
 * with the company logo, the balance in words and signatures.
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronsDownUp, ChevronsUpDown, FileText, Minus, Plus, Printer } from "lucide-react";
import type { FinAccount, FinDoc, FinEntry } from "@/data/financeTypes";
import type { Receipt } from "@/data/types";
import { METHOD_LABEL } from "@/lib/receipt/model";
import { CREDIT_SRC, SALE_SRC } from "./posSync";
import { useLive } from "@/data/hooks";
import { Button, Card, EmptyState, Segmented, Select, StatTile } from "@/ui";
import { ExportButton } from "../ui";
import { fmtDay, lineUnit } from "../lib";
import { EntryView, SOURCE_LABEL } from "./Journal";
import { entryRef, KIND_LABEL, statement } from "./journal";
import { PURCHASE, PURCHASE_RETURN, purchaseOf, purchaseTotals } from "./purchases";
import { tafqeet } from "./treasury";
import { isDebit, typeInfo } from "./tree";
import { AccountSelect, Amount, BranchSelect, esc, fmt, periodLabel, periodOf, PeriodPicker, printDoc, signBox, type Period, Toolbar } from "./ui";
import { useFinance, type Fin } from "./useFinance";

type Group = "none" | "day" | "10d" | "month" | "6m" | "year";
const GROUPS: { value: Group; label: string }[] = [
  { value: "none", label: "بدون" }, { value: "day", label: "يومي" }, { value: "10d", label: "كل 10 أيام" },
  { value: "month", label: "شهري" }, { value: "6m", label: "كل 6 شهور" }, { value: "year", label: "سنوي" },
];
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** the bucket a day falls in, and how it reads */
export function bucketOf(d: string, g: Group): { key: string; label: string } {
  const y = d.slice(0, 4), m = Number(d.slice(5, 7)), day = Number(d.slice(8, 10));
  const mon = `${MONTHS[m - 1]} ${y}`;
  if (g === "day") return { key: d, label: fmtDay(d) };
  if (g === "10d") {
    const part = day <= 10 ? 1 : day <= 20 ? 2 : 3;
    const last = new Date(Date.UTC(Number(y), m, 0)).getUTCDate();
    return { key: `${d.slice(0, 7)}-${part}`, label: `${part === 1 ? "1–10" : part === 2 ? "11–20" : `21–${last}`} ${mon}` };
  }
  if (g === "month") return { key: d.slice(0, 7), label: mon };
  if (g === "6m") return m <= 6 ? { key: `${y}-1`, label: `يناير – يونيو ${y}` } : { key: `${y}-2`, label: `يوليو – ديسمبر ${y}` };
  return { key: y, label: `سنة ${y}` };
}

const groupKey = (acc: string) => `westeros.ledgerGroup.${acc}`;
const readGroup = (acc: string): Group => { try { const v = localStorage.getItem(groupKey(acc)); return GROUPS.some((g) => g.value === v) ? (v as Group) : "none"; } catch { return "none"; } };

type Row = ReturnType<typeof statement>["rows"][number] & { key: string };
interface Bucket { key: string; label: string; rows: Row[]; debit: number; credit: number; balance: number; counts: string }

/** the balance with its side, never a minus: 1,250.00 مدين */
function sideOf(acc: Pick<FinAccount, "type">, n: number) {
  if (!n) return "";
  return (n > 0) === isDebit(acc.type) ? "مدين" : "دائن";
}
function Bal({ acc, value }: { acc: Pick<FinAccount, "type">; value: number }) {
  return <span className="whitespace-nowrap"><span className="num" dir="ltr">{fmt(Math.abs(value))}</span>{value ? <span className="ms-1 text-[11.5px] font-normal text-muted">{sideOf(acc, value) === "مدين" ? "م" : "د"}</span> : null}</span>;
}

/** `account`/`onAccount` given: the statement shows inside a window (from the chart) instead of reading the address. */
export default function Ledger({ account, onAccount }: { account?: string; onAccount?: (id: string) => void } = {}) {
  const fin = useFinance();
  const docs = useLive("finDocs").data;
  const items = useLive("stockItems").data;
  const locs = useLive("storageLocations").data;
  const [params, setParams] = useSearchParams();
  const id = account ?? params.get("account") ?? "";
  const pick = (v: string) => (onAccount ? onAccount(v) : setParams(v ? { account: v } : {}, { replace: true }));
  const [period, setPeriod] = useState<Period>(() => (params.get("from") || params.get("to") ? { preset: "custom", from: params.get("from"), to: params.get("to") } : periodOf("year", fin.settings.yearStartMonth)));
  const [branch, setBranch] = useState(params.get("branch") ?? "");
  const [centre, setCentre] = useState("");
  const [group, setGroupState] = useState<Group>(() => readGroup(id));
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [allOpen, setAllOpen] = useState(false);
  const [view, setView] = useState<FinEntry | null>(null);
  useEffect(() => { setGroupState(readGroup(id)); setOpen(new Set()); setAllOpen(false); }, [id]);
  const setGroup = (g: Group) => { setGroupState(g); setOpen(new Set()); try { localStorage.setItem(groupKey(id), g); } catch { /* private mode */ } };
  const acc = fin.byId.get(id);
  // a parent: its statement is the statement of all the leaves under it
  const s = useMemo(() => {
    if (!acc) return null;
    const ids = new Set([acc.id, ...fin.ix.descendants(acc.code).map((d) => d.id)]);
    const v: FinEntry[] = ids.size === 1 ? fin.entries : fin.entries.map((e) => ({ ...e, lines: e.lines.map((l) => (ids.has(l.account) ? { ...l, memo: l.memo ?? fin.byId.get(l.account)?.name.ar, account: acc.id } : l)) }));
    const st = statement(acc, v, { from: period.from, to: period.to, branchId: branch || null, centreId: centre || null });
    return { ...st, rows: st.rows.map((r, i) => ({ ...r, key: `${r.entry.id}-${i}` })) };
  }, [acc, fin.entries, fin.ix, fin.byId, period, branch, centre]);
  const kind = (e: FinEntry) => (e.sourceType && SOURCE_LABEL[e.sourceType]) || KIND_LABEL[e.kind];
  const text = (r: Row) => (r.line.memo ? `${r.entry.memo}${r.entry.memo ? " · " : ""}${r.line.memo}` : r.entry.memo);
  const buckets = useMemo<Bucket[]>(() => {
    if (!s || group === "none") return [];
    const out: Bucket[] = [];
    for (const r of s.rows) {
      const b = bucketOf(r.entry.date, group);
      let cur = out[out.length - 1];
      if (!cur || cur.key !== b.key) { cur = { ...b, rows: [], debit: 0, credit: 0, balance: 0, counts: "" }; out.push(cur); }
      cur.rows.push(r); cur.debit += r.debit; cur.credit += r.credit; cur.balance = r.balance;
    }
    for (const b of out) {
      const n = new Map<string, number>();
      for (const r of b.rows) { const k = kind(r.entry); n.set(k, (n.get(k) ?? 0) + 1); }
      b.counts = [...n].map(([k, c]) => `${c} ${k}`).join(" · ");
    }
    return out;
  }, [s, group]); // eslint-disable-line react-hooks/exhaustive-deps
  const docOf = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  // فاتورة الكاشير على حساب موظف أو زبون (Saqr 2026-12-22): القيد إجمالي، والتوسعة بتفتح أصناف الفاتورة والرسوم والدفع
  const receiptIds = useMemo(() => [...new Set((s?.rows ?? []).filter((r) => (r.entry.sourceType === CREDIT_SRC || r.entry.sourceType === SALE_SRC) && r.entry.sourceId).map((r) => r.entry.sourceId!))], [s]);
  const receipts = useLive("receipts", { where: { id: receiptIds } }, { enabled: receiptIds.length > 0 }).data;
  const receiptOf = useMemo(() => new Map(receipts.map((r) => [r.id, r])), [receipts]);
  const isOpen = (k: string) => allOpen || open.has(k);
  const toggle = (k: string) => {
    if (allOpen) { setAllOpen(false); const all = new Set<string>(); for (const b of buckets) all.add(`g:${b.key}`); for (const r of s?.rows ?? []) all.add(`e:${r.key}`); all.delete(k); setOpen(all); return; }
    setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };

  /** what one entry holds: the invoice's items, or the entry's lines */
  const details = (e: FinEntry): Detail => {
    const doc = e.sourceId && (e.sourceType === PURCHASE || e.sourceType === PURCHASE_RETURN) ? docOf.get(e.sourceId) : undefined;
    if (doc) return docDetail(fin, doc, items, locs);
    const rc = e.sourceId && (e.sourceType === CREDIT_SRC || e.sourceType === SALE_SRC) ? receiptOf.get(e.sourceId) : undefined;
    if (rc) return receiptDetail(rc);
    return { kind: "lines", lines: e.lines.map((l) => ({ name: `${fin.byId.get(l.account)?.code ?? ""} ${fin.byId.get(l.account)?.name.ar ?? "—"}`, memo: l.memo ?? "", debit: l.debit, credit: l.credit })), note: "" };
  };

  const head = ["التاريخ", "رقم القيد", "النوع", "البيان", "مدين", "دائن", "الرصيد"];

  const print = () => {
    if (!s || !acc) return;
    const side = (n: number) => `${fmt(Math.abs(n))} ${sideOf(acc, n)}`;
    const entryRows = (rows: Row[]) => rows.map((r) => {
      const main = `<tr><td>${fmtDay(r.entry.date)}</td><td dir="ltr">${esc(entryRef(r.entry))}</td><td>${esc(kind(r.entry))}</td><td>${esc(text(r) || "—")}</td><td class="n">${r.debit ? fmt(r.debit) : ""}</td><td class="n">${r.credit ? fmt(r.credit) : ""}</td><td class="n">${side(r.balance)}</td></tr>`;
      return main + (isOpen(`e:${r.key}`) ? `<tr class="det"><td></td><td colspan="6">${detailHtml(details(r.entry))}</td></tr>` : "");
    }).join("");
    const body = group === "none" ? entryRows(s.rows) : buckets.map((b) => `<tr class="grp"><td colspan="4">${esc(b.label)} <small>(${esc(b.counts)})</small></td><td class="n">${fmt(b.debit, "")}</td><td class="n">${fmt(b.credit, "")}</td><td class="n">${side(b.balance)}</td></tr>${isOpen(`g:${b.key}`) ? entryRows(b.rows) : ""}`).join("");
    const groupName = GROUPS.find((g) => g.value === group)?.label ?? "";
    printDoc(`كشف حساب ${acc.name.ar}`, `
      <h1>كشف حساب</h1>
      <div class="row"><span><b>${esc(acc.name.ar)}</b> · كود ${esc(acc.code)}</span><span>${esc(periodLabel(period))}${branch ? ` · ${esc(fin.branchName(branch))}` : ""}${group !== "none" ? ` · التجميع: ${esc(groupName)}` : ""}</span></div>
      <div class="kpi"><div><small>رصيد افتتاحي</small><b>${side(s.opening)}</b></div><div><small>إجمالي المدين</small><b>${fmt(s.debit)}</b></div><div><small>إجمالي الدائن</small><b>${fmt(s.credit)}</b></div><div><small>الرصيد الختامي</small><b>${side(s.closing)}</b></div></div>
      <table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>
        <tr class="grp"><td colspan="6">رصيد افتتاحي</td><td class="n">${side(s.opening)}</td></tr>
        ${body || `<tr><td colspan="7" style="text-align:center;color:#666">لا توجد حركات في هذه الفترة</td></tr>`}
      </tbody><tfoot><tr><td colspan="4">الإجمالي والرصيد الختامي</td><td class="n">${fmt(s.debit)}</td><td class="n">${fmt(s.credit)}</td><td class="n">${side(s.closing)}</td></tr></tfoot></table>
      <p class="words">الرصيد الختامي ${sideOf(acc, s.closing) ? `(${sideOf(acc, s.closing)})` : ""}: ${esc(tafqeet(s.closing))}</p>
      <div class="sign">${signBox("المحاسب")}${signBox("المدير المالي")}<span>توقيع ${acc.code.startsWith("2") ? "المورد" : "صاحب الحساب"} بالمطابقة</span></div>`, {
      page: "A4",
      css: `body{font-size:11.5px}h1{margin:0 0 6px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #999;padding:3px 6px;text-align:right;vertical-align:top}th{background:#eee}.n{text-align:left;white-space:nowrap}
        .grp td{background:#f3f3f3;font-weight:700}.grp small{font-weight:400;color:#555}tfoot td{font-weight:700;background:#eaeaea}.det td{border-top:0;font-size:10px;color:#333}
        .det table{margin:2px 0}.det th,.det td{border:1px solid #ccc;padding:1px 5px;font-size:10px}.det p{margin:2px 0}
        .kpi{display:flex;gap:6px;margin:8px 0}.kpi div{flex:1;border:1px solid #000;border-radius:4px;padding:4px 8px}.kpi small{display:block;color:#555}.kpi b{font-size:13px}
        .words{margin-top:10px;border:1px dashed #000;padding:6px 10px;font-weight:700}`,
    });
  };

  const entryRow = (r: Row, nested: boolean) => {
    const k = `e:${r.key}`;
    const o = isOpen(k);
    return (
      <Fragment key={r.key}>
        <tr className={`border-t border-line/60 ${nested ? "bg-surface-2/40" : ""}`}>
          <td className="w-10 px-2 py-2"><PlusBtn open={o} onClick={() => toggle(k)} label="تفاصيل القيد" /></td>
          <td className="num px-3 py-2 whitespace-nowrap">{fmtDay(r.entry.date)}</td>
          <td className="px-3 py-2"><button type="button" className="num font-semibold text-primary hover:underline" dir="ltr" onClick={() => setView(r.entry)}>{entryRef(r.entry)}</button></td>
          <td className="px-3 py-2 text-muted whitespace-nowrap">{kind(r.entry)}</td>
          <td className="px-3 py-2">{text(r) || "—"}</td>
          <td className="px-3 py-2 text-end"><Amount value={r.debit} zero="" /></td>
          <td className="px-3 py-2 text-end"><Amount value={r.credit} zero="" /></td>
          <td className="px-3 py-2 text-end font-semibold"><Bal acc={acc!} value={r.balance} /></td>
        </tr>
        {o ? <tr className="bg-surface-2/60"><td /><td colSpan={7} className="px-3 pb-3 pt-1"><DetailView d={details(r.entry)} /></td></tr> : null}
      </Fragment>
    );
  };

  return (
    <div className="grid gap-4">
      <Toolbar more={<>{s && acc ? <ExportButton file={`كشف-حساب-${acc.code}`} head={head} rows={() => [[period.from ?? "", "", "", "رصيد افتتاحي", "", "", Math.round(s.opening / 1000) / 100], ...s.rows.map((r) => [r.entry.date, entryRef(r.entry), kind(r.entry), text(r), Math.round(r.debit / 1000) / 100, Math.round(r.credit / 1000) / 100, Math.round(r.balance / 1000) / 100])]} /> : null}</>}
        actions={s && acc ? <Button variant="secondary" icon={<Printer />} onClick={print}>طباعة المعروض</Button> : null}>
        <AccountSelect fin={fin} label="الحساب" leaf={false} noOpen className="w-72" value={id} onChange={pick} />
        <PeriodPicker value={period} onChange={setPeriod} startMonth={fin.settings.yearStartMonth} />
        <BranchSelect fin={fin} value={branch} onChange={setBranch} />
        {fin.centres.length ? <BranchSelectLike label="مركز التكلفة" value={centre} onChange={setCentre} options={fin.centres.map((c) => ({ value: c.id, label: c.name.ar }))} /> : null}
      </Toolbar>
      {!acc || !s ? <Card className="p-6"><EmptyState icon={<FileText />} title="اختر حساب لعرض كشفه" body="اختر أي حساب من القائمة، أو اضغط على الحساب من شجرة الحسابات." /></Card> : (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <StatTile label="رصيد افتتاحي" help="رصيد الحساب قبل أول يوم في الفترة: مجموع المدين − مجموع الدائن لكل القيود اللي قبلها." value={<Bal acc={acc} value={s.opening} />} />
            <StatTile label="إجمالي المدين" help="مجموع المدين في قيود الحساب خلال الفترة." value={<Amount value={s.debit} zero="0.00" />} />
            <StatTile label="إجمالي الدائن" help="مجموع الدائن في قيود الحساب خلال الفترة." value={<Amount value={s.credit} zero="0.00" />} />
            <StatTile label="الرصيد الختامي" help="الرصيد الافتتاحي + إجمالي المدين − إجمالي الدائن (وبيتعرض حسب طبيعة الحساب مدين أو دائن)." value={<Bal acc={acc} value={s.closing} />} sub={`${typeInfo(acc.type).ar}${s.closing ? ` · ${sideOf(acc, s.closing)}` : ""}`} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented label="التجميع" size="sm" value={group} onChange={setGroup} options={GROUPS} />
            <Button variant="ghost" size="sm" icon={allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />} onClick={() => { setAllOpen((v) => !v); setOpen(new Set()); }} disabled={!s.rows.length}>
              {allOpen ? "اقفل كل التفاصيل" : "افتح كل التفاصيل"}
            </Button>
          </div>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto thin-scrollbar">
              <table className="w-full text-[14px]">
                <thead><tr className="text-[12.5px] text-muted"><th className="w-10 border-b border-line" />{head.map((h, i) => <th key={h} className={`border-b border-line px-3 py-2.5 font-semibold ${i > 3 ? "text-end" : "text-start"}`}>{h}</th>)}</tr></thead>
                <tbody>
                  <tr className="bg-surface-2"><td /><td className="px-3 py-2 font-semibold" colSpan={6}>رصيد افتتاحي</td><td className="px-3 py-2 text-end font-semibold"><Bal acc={acc} value={s.opening} /></td></tr>
                  {group === "none" ? s.rows.map((r) => entryRow(r, false)) : buckets.map((b) => {
                    const k = `g:${b.key}`;
                    const o = isOpen(k);
                    return (
                      <Fragment key={k}>
                        <tr className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => toggle(k)}>
                          <td className="w-10 px-2 py-2.5"><PlusBtn open={o} onClick={() => toggle(k)} label="افتح الفترة" /></td>
                          <td className="px-3 py-2.5 font-bold whitespace-nowrap" colSpan={2}>{b.label}</td>
                          <td className="px-3 py-2.5 text-[12.5px] text-muted" colSpan={2}>{b.counts}</td>
                          <td className="px-3 py-2.5 text-end font-semibold"><Amount value={b.debit} zero="" /></td>
                          <td className="px-3 py-2.5 text-end font-semibold"><Amount value={b.credit} zero="" /></td>
                          <td className="px-3 py-2.5 text-end font-bold"><Bal acc={acc} value={b.balance} /></td>
                        </tr>
                        {o ? b.rows.map((r) => entryRow(r, true)) : null}
                      </Fragment>
                    );
                  })}
                  {!s.rows.length ? <tr><td colSpan={8} className="px-3 py-8 text-center text-muted">لا توجد حركات في هذه الفترة</td></tr> : null}
                  <tr className="border-t border-line bg-surface-2 font-bold"><td /><td className="px-3 py-2" colSpan={4}>الإجمالي والرصيد الختامي</td><td className="px-3 py-2 text-end"><Amount value={s.debit} zero="0.00" /></td><td className="px-3 py-2 text-end"><Amount value={s.credit} zero="0.00" /></td><td className="px-3 py-2 text-end"><Bal acc={acc} value={s.closing} /></td></tr>
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      {view ? <EntryView fin={fin} entry={view} onClose={() => setView(null)} /> : null}
    </div>
  );
}

function PlusBtn({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" aria-label={label} aria-expanded={open} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`grid size-7 place-items-center rounded-lg border transition ${open ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted hover:border-primary hover:text-primary"}`}>
      {open ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
    </button>
  );
}

type Detail =
  | { kind: "lines"; lines: { name: string; memo: string; debit: number; credit: number }[]; note: string }
  | { kind: "items"; title: string; rows: { name: string; where: string; qty: string; price: number; total: number }[]; foot: string[]; /** the second column's title (المخزن for a purchase) */ whereHead?: string };

const MODE_LABEL: Record<Receipt["bill"]["mode"], string> = { "dine-in": "صالة", takeaway: "تيك أواي", delivery: "توصيل" };
/** a cashier receipt: its items with their options, then the charges and how it was paid */
function receiptDetail(r: Receipt): Detail {
  const b = r.bill;
  const rows = b.lines.map((l) => ({
    name: l.name.ar,
    where: [l.modifiers.map((m) => m.ar).join("، "), l.notes].filter(Boolean).join(" · "),
    qty: String(l.qty), price: l.unitPrice, total: l.total,
  }));
  const foot = [
    `المجموع ${fmt(b.gross)}`,
    b.discount ? `خصم ${fmt(b.discount)}` : "",
    b.service ? `خدمة ${fmt(b.service)}` : "",
    b.vat ? `ضريبة ${fmt(b.vat)}` : "",
    b.deliveryFee ? `رسوم توصيل ${fmt(b.deliveryFee + (b.deliveryVat ?? 0))}` : "",
    b.rounding ? `تقريب ${fmt(b.rounding)}` : "",
    `الإجمالي ${fmt(b.payable || b.total)}`,
    r.payments.length ? `الدفع: ${r.payments.map((p) => `${(p.label ?? "").trim() || METHOD_LABEL[p.method]?.ar || p.method} ${fmt(p.amount)}`).join(" + ")}` : "",
  ].filter(Boolean);
  return { kind: "items", title: `${r.kind === "RC" ? "مرتجع" : "فاتورة"} ${r.receiptNo} · ${MODE_LABEL[b.mode] ?? ""}`, rows, foot, whereHead: "الإضافات" };
}

function docDetail(fin: Fin, doc: FinDoc, items: { id: string; name: { ar: string }; kind: string; baseUnit: unknown; packs: unknown }[], locs: { id: string; name: { ar: string } }[]): Detail {
  const p = purchaseOf(doc);
  const t = purchaseTotals(p.lines, p.discount);
  const rows = p.lines.map((l, i) => {
    const item = items.find((x) => x.id === l.itemId);
    return {
      name: l.type === "item" ? item?.name.ar ?? "—" : `${fin.byId.get(l.accountId ?? "")?.name.ar ?? "—"}${l.memo ? `: ${l.memo}` : ""}`,
      where: l.type === "item" ? locs.find((x) => x.id === l.locationId)?.name.ar ?? "" : "",
      qty: l.type === "item" ? `${l.qty} ${item ? lineUnit(item as never).label : ""}` : "",
      price: l.price, total: t.nets[i] + t.vats[i],
    };
  });
  const foot = [
    p.discount ? `خصم ${fmt(p.discount)}` : "",
    p.vat ? `ضريبة ${fmt(p.vat)}` : "",
    `الإجمالي ${fmt(p.total)}`,
    p.payment === "credit" ? `آجل${p.due ? ` · يستحق ${fmtDay(p.due)}` : ""}` : "نقدي",
    p.invoiceNo ? `فاتورة المورد ${p.invoiceNo}` : "",
    p.by ? `سجلها ${p.by}` : "",
  ].filter(Boolean);
  return { kind: "items", title: `${doc.kind === PURCHASE_RETURN ? "مرتجع" : "فاتورة شراء"} ${doc.code}`, rows, foot };
}

function DetailView({ d }: { d: Detail }) {
  if (d.kind === "items") return (
    <div className="rounded-xl border border-line bg-surface p-2.5">
      <div className="mb-1.5 text-[12.5px] font-semibold">{d.title}</div>
      <table className="w-full text-[12.5px]">
        <thead><tr className="text-muted">{["الصنف", d.whereHead ?? "المخزن", "الكمية", "السعر", "الإجمالي"].map((h, i) => <th key={h} className={`px-2 py-1 font-medium ${i > 2 ? "text-end" : "text-start"}`}>{h}</th>)}</tr></thead>
        <tbody>{d.rows.map((r, i) => <tr key={i} className="border-t border-line/50"><td className="px-2 py-1">{r.name}</td><td className="px-2 py-1 text-muted">{r.where || "—"}</td><td className="num px-2 py-1" dir="ltr">{r.qty || "—"}</td><td className="num px-2 py-1 text-end" dir="ltr">{fmt(r.price)}</td><td className="num px-2 py-1 text-end font-semibold" dir="ltr">{fmt(r.total)}</td></tr>)}</tbody>
      </table>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">{d.foot.map((f) => <span key={f}>{f}</span>)}</div>
    </div>
  );
  return (
    <div className="rounded-xl border border-line bg-surface p-2.5">
      <table className="w-full text-[12.5px]">
        <thead><tr className="text-muted"><th className="px-2 py-1 text-start font-medium">الحساب</th><th className="px-2 py-1 text-start font-medium">البيان</th><th className="px-2 py-1 text-end font-medium">مدين</th><th className="px-2 py-1 text-end font-medium">دائن</th></tr></thead>
        <tbody>{d.lines.map((l, i) => <tr key={i} className="border-t border-line/50"><td className="px-2 py-1">{l.name}</td><td className="px-2 py-1 text-muted">{l.memo || "—"}</td><td className="num px-2 py-1 text-end" dir="ltr">{fmt(l.debit, "")}</td><td className="num px-2 py-1 text-end" dir="ltr">{fmt(l.credit, "")}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function detailHtml(d: Detail): string {
  if (d.kind === "items") return `<p><b>${esc(d.title)}</b></p><table><tr><th>الصنف</th><th>${esc(d.whereHead ?? "المخزن")}</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>${d.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.where || "—")}</td><td dir="ltr">${esc(r.qty || "—")}</td><td class="n">${fmt(r.price)}</td><td class="n">${fmt(r.total)}</td></tr>`).join("")}</table><p>${d.foot.map(esc).join(" · ")}</p>`;
  return `<table><tr><th>الحساب</th><th>البيان</th><th>مدين</th><th>دائن</th></tr>${d.lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.memo || "—")}</td><td class="n">${fmt(l.debit, "")}</td><td class="n">${fmt(l.credit, "")}</td></tr>`).join("")}</table>`;
}

function BranchSelectLike({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return <Select label={label} className="w-44" value={value} onChange={(e) => onChange(e.target.value)} options={[{ value: "", label: "الكل" }, ...options]} />;
}
