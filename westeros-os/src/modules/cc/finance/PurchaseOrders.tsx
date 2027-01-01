/** الحسابات ← المشتريات ← عروض الأسعار وأوامر الشراء (Saqr 2027-01-01). المنطق في ./orders.ts */
import { useMemo, useRef, useState } from "react";
import { ClipboardList, FileText, Paperclip, Pencil, Plus, Trash2, Wallet, X } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import type { StockItem } from "@/data/inventoryTypes";
import { readImage } from "@/modules/inventory/bits";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, Input, Select, Textarea, useToast } from "@/ui";
import { fmtDay, lineUnit, requestOpen } from "../lib";
import { useActor } from "./perms";
import { fmt, fromText, toText, today } from "./ui";
import { delivered, depositTotal, ORDER, orderInvoices, orderOf, orderTotal, QUOTE, QUOTE_STATE, quoteOf, quoteState, remaining, saveOrder, saveQuote, type OrderLine, type QuoteLine } from "./orders";
import { PURCHASE } from "./purchases";

const err = (e: unknown) => String((e as Error)?.message ?? e);
const th = "border-b border-line px-3 py-2.5 text-start font-semibold";

function useRaw() {
  const items = useLive("stockItems").data;
  return useMemo(() => {
    const list = items.filter((i) => i.active !== false).sort((a, b) => a.name.ar.localeCompare(b.name.ar, "ar"));
    return { list, byId: new Map(items.map((i) => [i.id, i] as [string, StockItem])), options: [{ value: "", label: "اختر الخامة" }, ...list.map((i) => ({ value: i.id, label: `${i.name.ar}${i.sku ? ` · ${i.sku}` : ""}` }))] };
  }, [items]);
}

/* ------------------------------------------------------------------ عروض الأسعار */

export function Quotes({ suppliers, can, onOrder }: { suppliers: FinDoc[]; can: boolean; onOrder: (q: FinDoc) => void }) {
  const docs = useLive("finDocs", { where: { kind: QUOTE } }).data;
  const raw = useRaw();
  const [edit, setEdit] = useState<FinDoc | "new" | null>(null);
  const day = today();
  const rows = useMemo(() => [...docs].sort((a, b) => Number(b.code) - Number(a.code)), [docs]);
  // المقارنة: أرخص عرض ساري لكل خامة
  const best = useMemo(() => {
    const m = new Map<string, { price: number; doc: FinDoc; n: number }>();
    for (const d of docs) {
      if (quoteState(d, day) !== "open") continue;
      for (const l of quoteOf(d).lines) { const c = m.get(l.itemId); if (!c || l.price < c.price) m.set(l.itemId, { price: l.price, doc: d, n: (c?.n ?? 0) + 1 }); else c.n += 1; }
    }
    return [...m.entries()].map(([itemId, x]) => ({ itemId, ...x })).sort((a, b) => (raw.byId.get(a.itemId)?.name.ar ?? "").localeCompare(raw.byId.get(b.itemId)?.name.ar ?? "", "ar"));
  }, [docs, day, raw.byId]);
  const [cmp, setCmp] = useState<string | null>(null);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-muted">سجل عرض السعر اللي وصلك من المورد: الخامات وسعر الوحدة ولحد إمتى صالح. بتقارن بين الموردين لكل خامة، وبتحوّل العرض لأمر شراء بكبسة.</p>
        {can ? <Button icon={<Plus />} onClick={() => setEdit("new")}>عرض سعر جديد</Button> : null}
      </div>
      {rows.length ? <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
        <thead><tr className="text-[12.5px] text-muted">{["رقم", "التاريخ", "المورد", "الخامات", "صالح لحد", "الحالة", ""].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((d) => { const q = quoteOf(d), st = quoteState(d, day); return (
          <tr key={d.id} className="border-t border-line/60">
            <td className="num px-3 py-2 font-semibold">{d.code}</td><td className="px-3 py-2">{fmtDay(d.date ?? "")}</td><td className="px-3 py-2">{d.name}</td>
            <td className="px-3 py-2 text-[13px]">{q.lines.map((l) => `${raw.byId.get(l.itemId)?.name.ar ?? "خامة"} ${fmt(l.price)}`).join("، ")}</td>
            <td className="px-3 py-2">{fmtDay(q.validUntil)}</td>
            <td className="px-3 py-2"><Badge size="sm" tone={QUOTE_STATE[st].tone}>{QUOTE_STATE[st].ar}</Badge></td>
            <td className="px-3 py-2"><div className="flex flex-wrap justify-end gap-1">
              {q.attachments.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[12.5px]"><Paperclip className="size-3.5" />صورة</a>)}
              {can && st === "open" ? <Button size="sm" variant="soft" icon={<ClipboardList />} onClick={() => onOrder(d)}>أمر شراء</Button> : null}
              {can && (st === "open" || st === "expired") ? <Button size="sm" variant="ghost" icon={<Pencil />} aria-label="تعديل" onClick={() => setEdit(d)} /> : null}
            </div></td>
          </tr>); })}</tbody>
      </table></div></Card> : <Card><EmptyState compact icon={<FileText />} title="لا توجد عروض أسعار" body="أول ما يوصلك عرض سعر من مورد، سجله هون عشان تقارن وتختار الأرخص." /></Card>}
      {best.length ? <Card className="overflow-hidden">
        <div className="border-b border-line px-3 py-2.5 text-[14px] font-bold">مقارنة العروض السارية: أرخص سعر لكل خامة</div>
        <div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
          <thead><tr className="text-[12.5px] text-muted">{["الخامة", "أرخص سعر", "المورد", "عدد العروض", ""].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
          <tbody>{best.map((b) => <tr key={b.itemId} className="border-t border-line/60">
            <td className="px-3 py-2 font-semibold">{raw.byId.get(b.itemId)?.name.ar ?? "خامة"}</td>
            <td className="num px-3 py-2 font-semibold text-ok" dir="ltr">{fmt(b.price)} / {raw.byId.get(b.itemId) ? lineUnit(raw.byId.get(b.itemId)!).label : ""}</td>
            <td className="px-3 py-2">{b.doc.name} (عرض {b.doc.code})</td><td className="num px-3 py-2">{b.n}</td>
            <td className="px-3 py-2 text-end">{b.n > 1 ? <Button size="sm" variant="ghost" onClick={() => setCmp(b.itemId)}>كل العروض</Button> : null}</td>
          </tr>)}</tbody>
        </table></div>
      </Card> : null}
      {cmp ? <Dialog open onClose={() => setCmp(null)} title={`عروض ${raw.byId.get(cmp)?.name.ar ?? ""}`}>
        <div className="grid gap-2">{docs.filter((d) => quoteState(d, day) === "open").flatMap((d) => quoteOf(d).lines.filter((l) => l.itemId === cmp).map((l) => ({ d, l }))).sort((a, b) => a.l.price - b.l.price).map(({ d, l }, i) => (
          <div key={d.id} className={cn("flex items-center justify-between rounded-xl border px-3 py-2", i === 0 ? "border-ok/50 bg-ok/5" : "border-line")}><span>{d.name} <span className="text-muted">(عرض {d.code}، لحد {fmtDay(quoteOf(d).validUntil)})</span></span><b className="num" dir="ltr">{fmt(l.price)}</b></div>))}</div>
      </Dialog> : null}
      {edit ? <QuoteDialog row={edit === "new" ? null : edit} suppliers={suppliers} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function QuoteDialog({ row, suppliers, onClose }: { row: FinDoc | null; suppliers: FinDoc[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const raw = useRaw();
  const q = row ? quoteOf(row) : null;
  const requests = useLive("stockRequests").data.filter((r) => r.kind === "purchase" && (requestOpen(r) || r.id === q?.requestId));
  const [d, setD] = useState({ supplierId: q?.supplierId ?? "", validUntil: q?.validUntil ?? "", note: q?.note ?? "", requestId: q?.requestId ?? "" });
  const [lines, setLines] = useState<{ itemId: string; price: string; qty: string }[]>(() => q?.lines.map((l) => ({ itemId: l.itemId, price: toText(l.price), qty: l.qty ? String(l.qty) : "" })) ?? [{ itemId: "", price: "", qty: "" }]);
  const [files, setFiles] = useState(q?.attachments ?? []);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const fromRequest = (id: string) => { setD({ ...d, requestId: id }); const r = requests.find((x) => x.id === id); if (r && lines.every((l) => !l.itemId)) setLines(r.lines.map((l) => ({ itemId: l.itemId, price: "", qty: String(l.qty) }))); };
  const save = async () => {
    setBusy(true);
    try {
      await saveQuote(db, row, { supplierId: d.supplierId, validUntil: d.validUntil, note: d.note.trim(), requestId: d.requestId || null, attachments: files, lines: lines.map((l): QuoteLine => ({ itemId: l.itemId, price: fromText(l.price), qty: Number(l.qty) || null })) }, actor.name);
      toast({ tone: "success", title: row ? "تم حفظ عرض السعر" : "تم تسجيل عرض السعر" });
      onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="xl" title={row ? `تعديل عرض السعر ${row.code}` : "عرض سعر جديد"}
      footer={<div className="flex justify-end gap-2">{row && row.status === "open" ? <Button variant="ghost" className="me-auto text-danger" onClick={async () => { await db.update("finDocs", row.id, { status: "rejected" }); onClose(); }}>رفض العرض</Button> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="المورد" value={d.supplierId} onChange={(e) => setD({ ...d, supplierId: e.target.value })} options={[{ value: "", label: "اختر المورد" }, ...suppliers.filter((s) => s.status === "active" || s.id === d.supplierId).map((s) => ({ value: s.id, label: s.name }))]} />
          <Input label="العرض صالح لحد" type="date" dir="ltr" value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} />
          <Select label="طلب الشراء (اختياري)" value={d.requestId} onChange={(e) => fromRequest(e.target.value)} options={[{ value: "", label: "بدون" }, ...requests.map((r) => ({ value: r.id, label: `طلب رقم ${r.number}` }))]} />
        </div>
        <div className="grid gap-2">
          {lines.map((l, i) => { const it = raw.byId.get(l.itemId); return (
            <div key={i} className="grid grid-cols-[1fr_130px_110px_auto] items-end gap-2">
              <Select label={i ? undefined : "الخامة"} value={l.itemId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, itemId: e.target.value } : x)))} options={raw.options} />
              <Input label={i ? undefined : "سعر الوحدة"} hint={it ? `لكل ${lineUnit(it).label}` : undefined} dir="ltr" inputMode="decimal" value={l.price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
              <Input label={i ? undefined : "الكمية (اختياري)"} dir="ltr" inputMode="decimal" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
              <Button variant="ghost" icon={<Trash2 />} aria-label="حذف" onClick={() => setLines(lines.filter((_, j) => j !== i))} />
            </div>); })}
          <Button variant="outline" size="sm" icon={<Plus />} className="justify-self-start" onClick={() => setLines([...lines, { itemId: "", price: "", qty: "" }])}>خامة</Button>
        </div>
        <Textarea label="ملاحظات" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
        <div className="flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 4 * 1024 * 1024) return toast({ tone: "error", title: "الملف أكبر من 4 ميجا" }); setFiles([...files, { name: f.name, url: await readImage(f, 1400) }]); }} />
          <Button variant="outline" size="sm" icon={<Paperclip />} onClick={() => file.current?.click()}>إرفاق صورة العرض</Button>
          {files.map((f, i) => <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[13px]"><Paperclip className="size-3.5" />{f.name}<button type="button" aria-label="حذف المرفق" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="size-3.5" /></button></span>)}
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ أوامر الشراء */

export function Orders({ suppliers, can, docs, draft, onDraftDone, onDeposit, onInvoice, onOpenDoc }: {
  suppliers: FinDoc[]; can: boolean; docs: FinDoc[];
  /** عرض سعر بيتحول لأمر شراء */ draft: FinDoc | null; onDraftDone: () => void;
  onDeposit: (o: FinDoc) => void; onInvoice: (o: FinDoc) => void; onOpenDoc: (d: FinDoc) => void;
}) {
  const db = useDb();
  const raw = useRaw();
  const [edit, setEdit] = useState<FinDoc | "new" | null>(null);
  const [show, setShow] = useState<string | null>(null);
  const orders = useMemo(() => docs.filter((d) => d.kind === ORDER).sort((a, b) => Number(b.code) - Number(a.code)), [docs]);
  const purchases = useMemo(() => docs.filter((d) => d.kind === PURCHASE), [docs]);
  const current = show ? orders.find((o) => o.id === show) ?? null : null;
  const STATUS: Record<string, { ar: string; tone: "ok" | "brass" | "neutral" }> = { open: { ar: "مفتوح", tone: "brass" }, done: { ar: "وصل كامل", tone: "ok" }, cancelled: { ar: "ملغي", tone: "neutral" } };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-muted">أمر الشراء فيه الكميات ومواعيد التوريد. العربون سند صرف للمورد (دفعة مقدمة، ما بيدخل المخزن)، وكل توريد بيوصل بتسجل فاتورته على الأمر وبتنخصم من رصيد المورد.</p>
        {can ? <Button icon={<Plus />} onClick={() => setEdit("new")}>أمر شراء جديد</Button> : null}
      </div>
      {orders.length ? <Card className="overflow-hidden"><div className="overflow-x-auto thin-scrollbar"><table className="w-full text-[14px]">
        <thead><tr className="text-[12.5px] text-muted">{["رقم", "التاريخ", "المورد", "القيمة", "العربون", "وصل", "الحالة"].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
        <tbody>{orders.map((d) => { const o = orderOf(d); const r = remaining(o, delivered(d.id, purchases)); const pct = Math.round((r.reduce((a, l) => a + Math.min(l.got, l.qty), 0) / Math.max(1e-9, r.reduce((a, l) => a + l.qty, 0))) * 100); return (
          <tr key={d.id} className="cursor-pointer border-t border-line/60 hover:bg-surface-2" onClick={() => setShow(d.id)}>
            <td className="num px-3 py-2 font-semibold">{d.code}</td><td className="px-3 py-2">{fmtDay(d.date ?? "")}</td><td className="px-3 py-2">{d.name}</td>
            <td className="num px-3 py-2" dir="ltr">{fmt(orderTotal(o))}</td><td className="num px-3 py-2" dir="ltr">{fmt(depositTotal(o), "—")}</td>
            <td className="num px-3 py-2">{pct}%</td><td className="px-3 py-2"><Badge size="sm" tone={STATUS[d.status]?.tone ?? "neutral"}>{STATUS[d.status]?.ar ?? d.status}</Badge></td>
          </tr>); })}</tbody>
      </table></div></Card> : <Card><EmptyState compact icon={<ClipboardList />} title="لا توجد أوامر شراء" body="اعمل أمر شراء من عرض سعر أو جديد، وسجل العربون والتوريدات عليه." /></Card>}
      {edit || draft ? <OrderDialog row={edit && edit !== "new" ? edit : null} quote={draft} suppliers={suppliers} onClose={() => { setEdit(null); onDraftDone(); }} /> : null}
      {current ? (() => { const o = orderOf(current); const r = remaining(o, delivered(current.id, purchases)); const invs = orderInvoices(current.id, purchases); const left = r.some((l) => l.left > 0); return (
        <Dialog open onClose={() => setShow(null)} size="xl" title={`أمر شراء ${current.code}: ${current.name}`}
          footer={<div className="flex flex-wrap justify-end gap-2">
            {can && current.status === "open" ? <Button variant="ghost" className="me-auto" onClick={async () => { if (!invs.length) { await db.update("finDocs", current.id, { status: "cancelled" }); setShow(null); } }} disabled={!!invs.length}>إلغاء الأمر</Button> : null}
            {can && current.status === "open" && !invs.length ? <Button variant="ghost" icon={<Pencil />} onClick={() => { setShow(null); setEdit(current); }}>تعديل</Button> : null}
            {can && current.status === "open" ? <Button variant="soft" icon={<Wallet />} onClick={() => onDeposit(current)}>عربون (سند صرف)</Button> : null}
            {can && current.status === "open" && left ? <Button icon={<FileText />} onClick={() => { setShow(null); onInvoice(current); }}>تسجيل توريد (فاتورة)</Button> : null}
          </div>}>
          <div className="grid gap-4">
            <table className="w-full text-[14px]"><thead><tr className="text-[12.5px] text-muted">{["الخامة", "المطلوب", "وصل", "الباقي", "السعر", "ميعاد التوريد"].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
              <tbody>{r.map((l) => <tr key={l.itemId} className="border-t border-line/60"><td className="px-3 py-2 font-semibold">{raw.byId.get(l.itemId)?.name.ar ?? "خامة"}</td><td className="num px-3 py-2">{l.qty}</td><td className="num px-3 py-2">{l.got}</td><td className={cn("num px-3 py-2 font-semibold", l.left > 0 ? "text-warn" : "text-ok")}>{l.left}</td><td className="num px-3 py-2" dir="ltr">{fmt(l.price)}</td><td className={cn("px-3 py-2", l.left > 0 && l.due && l.due < today() && "font-semibold text-danger")}>{l.due ? fmtDay(l.due) : "—"}</td></tr>)}</tbody></table>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-line p-3"><div className="text-[12.5px] text-muted">قيمة الأمر</div><div className="num text-[18px] font-bold" dir="ltr">{fmt(orderTotal(o))}</div></div>
              <div className="rounded-xl border border-line p-3"><div className="text-[12.5px] text-muted">العربون المدفوع</div><div className="num text-[18px] font-bold" dir="ltr">{fmt(depositTotal(o), "0")}</div></div>
              <div className="rounded-xl border border-line p-3"><div className="text-[12.5px] text-muted">فواتير التوريد</div><div className="num text-[18px] font-bold" dir="ltr">{fmt(invs.reduce((a, x) => a + ((x.data as { total?: number }).total ?? 0), 0), "0")}</div></div>
            </div>
            {invs.length ? <div className="flex flex-wrap gap-2">{invs.map((x) => <Button key={x.id} size="sm" variant="outline" onClick={() => onOpenDoc(x)}>فاتورة {x.code} · {fmtDay(x.date ?? "")}</Button>)}</div> : null}
            {o.note ? <p className="text-[13px] text-muted">{o.note}</p> : null}
          </div>
        </Dialog>); })() : null}
    </div>
  );
}

function OrderDialog({ row, quote, suppliers, onClose }: { row: FinDoc | null; quote: FinDoc | null; suppliers: FinDoc[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const actor = useActor();
  const raw = useRaw();
  const locs = useLive("storageLocations").data.filter((l) => l.active);
  const o = row ? orderOf(row) : null, q = quote ? quoteOf(quote) : null;
  const home = (itemId: string) => raw.byId.get(itemId)?.defaultLocationIds.find((id) => locs.some((l) => l.id === id)) ?? "";
  const [d, setD] = useState({ supplierId: o?.supplierId ?? q?.supplierId ?? "", note: o?.note ?? q?.note ?? "", branchId: row?.branchId ?? "" });
  const [lines, setLines] = useState<{ itemId: string; qty: string; price: string; locationId: string; due: string }[]>(() =>
    o ? o.lines.map((l) => ({ itemId: l.itemId, qty: String(l.qty), price: toText(l.price), locationId: l.locationId, due: l.due }))
      : q ? q.lines.map((l) => ({ itemId: l.itemId, qty: l.qty ? String(l.qty) : "", price: toText(l.price), locationId: home(l.itemId), due: "" }))
        : [{ itemId: "", qty: "", price: "", locationId: "", due: "" }]);
  const [busy, setBusy] = useState(false);
  const total = lines.reduce((a, l) => a + Math.round((Number(l.qty) || 0) * fromText(l.price)), 0);
  const save = async () => {
    setBusy(true);
    try {
      const loc = locs.find((l) => l.id === lines[0]?.locationId);
      await saveOrder(db, row, { supplierId: d.supplierId, quoteId: o?.quoteId ?? quote?.id ?? null, requestId: o?.requestId ?? q?.requestId ?? null, note: d.note.trim(), lines: lines.map((l): OrderLine => ({ itemId: l.itemId, qty: Number(l.qty) || 0, price: fromText(l.price), locationId: l.locationId, due: l.due })) }, actor.name, loc?.branchId ?? null);
      toast({ tone: "success", title: row ? "تم حفظ أمر الشراء" : "تم تسجيل أمر الشراء", description: row ? undefined : "سجل العربون من كارت الأمر لو في" });
      onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="2xl" title={row ? `تعديل أمر الشراء ${row.code}` : quote ? `أمر شراء من عرض السعر ${quote.code}` : "أمر شراء جديد"}
      footer={<div className="flex items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">قيمة الأمر <b className="num" dir="ltr">{fmt(total)}</b></span><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-4">
        <Select label="المورد" value={d.supplierId} onChange={(e) => setD({ ...d, supplierId: e.target.value })} options={[{ value: "", label: "اختر المورد" }, ...suppliers.filter((s) => s.status === "active" || s.id === d.supplierId).map((s) => ({ value: s.id, label: s.name }))]} />
        <div className="grid gap-2">
          {lines.map((l, i) => { const it = raw.byId.get(l.itemId); const set = (p: Partial<typeof l>) => setLines(lines.map((x, j) => (j === i ? { ...x, ...p } : x))); return (
            <div key={i} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-line/60 p-2 md:grid-cols-[1.4fr_90px_110px_1fr_140px_auto] md:border-0 md:p-0">
              <Select label={i ? undefined : "الخامة"} value={l.itemId} onChange={(e) => set({ itemId: e.target.value, locationId: l.locationId || home(e.target.value) })} options={raw.options} />
              <Input label={i ? undefined : "الكمية"} hint={it ? lineUnit(it).label : undefined} dir="ltr" inputMode="decimal" value={l.qty} onChange={(e) => set({ qty: e.target.value })} />
              <Input label={i ? undefined : "سعر الوحدة"} dir="ltr" inputMode="decimal" value={l.price} onChange={(e) => set({ price: e.target.value })} />
              <Select label={i ? undefined : "المخزن"} value={l.locationId} onChange={(e) => set({ locationId: e.target.value })} options={[{ value: "", label: "اختر المخزن" }, ...locs.map((x) => ({ value: x.id, label: x.name.ar }))]} />
              <Input label={i ? undefined : "ميعاد التوريد"} type="date" dir="ltr" value={l.due} onChange={(e) => set({ due: e.target.value })} />
              <Button variant="ghost" icon={<Trash2 />} aria-label="حذف" onClick={() => setLines(lines.filter((_, j) => j !== i))} />
            </div>); })}
          <Button variant="outline" size="sm" icon={<Plus />} className="justify-self-start" onClick={() => setLines([...lines, { itemId: "", qty: "", price: "", locationId: "", due: "" }])}>خامة</Button>
        </div>
        <Textarea label="ملاحظات" rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
      </div>
    </Dialog>
  );
}
