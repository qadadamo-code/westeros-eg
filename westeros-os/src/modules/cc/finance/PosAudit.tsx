/**
 * تدقيق البيع والورديات: every till shift with its Z figures, the drawer count and whether it reached the accounts;
 * and what needs a second look: discounts, lines cancelled after they went to the kitchen, and returns.
 */
import { useMemo, useState } from "react";
import { AlertTriangle, BadgePercent, BookOpen, ReceiptText, CircleDollarSign, RefreshCw, Scale, Undo2, XCircle } from "lucide-react";
import type { Shift } from "@/data/types";
import { useDb, useLive } from "@/data/hooks";
import { closesForDevice, dayCloseOf } from "@/modules/pos/workDays";
import { Badge, Button, Card, EmptyState, Segmented, Select, Table, type Column } from "@/ui";
import { ExportButton } from "../ui";
import type { ZReportU } from "@/modules/pos/sale";
import { cairoDay } from "./journal";
import { useActor } from "./perms";
import { CREDIT_SRC, POS_FROM, postedShiftEntries, SALE_DAY_SRC, SALE_SRC } from "./posSync";
import { SALES_DAY, salesOf } from "./sales";
import { useFilter, Tiles } from "./Summaries";
import { fmt, GroupTitle } from "./ui";
import { runShiftSync, useShiftSyncState } from "./useStockSync";
import { useFinance } from "./useFinance";
import { EntryView } from "./Journal";
import { deviceOf, useDevices } from "../devices/model";

const time = (iso: string | null) => (iso ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");
const inF = (day: string, branchId: string | null, f: { from: string | null; to: string | null; branchId: string | null }) => (!f.from || day >= f.from) && (!f.to || day <= f.to) && (!f.branchId || branchId === f.branchId);

interface Row { s: Shift; z: ZReportU | null; docId: string | null; entryId: string | null }
interface Check { id: string; kind: "discount" | "void" | "return" | "prebill"; at: string; ref: string; what: string; amount: number; reason: string; by: string }

export default function PosAudit() {
  const fin = useFinance();
  const db = useDb();
  const actor = useActor();
  const { f, bar } = useFilter(fin);
  const [tab, setTab] = useState<"shifts" | "checks">("shifts");
  const sync = useShiftSyncState();
  const [busy, setBusy] = useState(false);
  const shifts = useLive("shifts").data;
  const docs = useLive("finDocs", { where: { kind: SALES_DAY } }).data;
  const saleEntries = useLive("finEntries", { where: { sourceType: [SALE_SRC, CREDIT_SRC, SALE_DAY_SRC] }, ...(f.from ? { gte: { date: f.from } } : {}) }).data;
  const members = useLive("memberships").data;
  const checks = useLive("checks").data;
  const items = useLive("orderItems", { where: { status: "void" } }).data;
  // فواتير اتطبعلها شيك مبدئي واتقفلت على أقل منه (Saqr 2026-12-23): الصنف اللي ما دخلش المطبخ بيتشال من غير سبب
  const prebills = useLive("auditLog", { where: { action: "check.prebill" }, ...(f.from ? { gte: { createdAt: `${f.from}T00:00:00` } } : {}) }).data;
  const receipts = useLive("receipts", { where: { kind: "RC" } }).data;
  const dayCloses = useLive("staffRequests", { where: { kind: "dayclose" } }).data;
  const who = (id: string | null) => (id ? members.find((m) => m.id === id)?.name ?? "—" : "—");
  // فلتر اسم الجهاز وصاحب الوردية (Saqr 2026-12-14)
  const regs = useDevices();
  const devName = (code: string) => { const r = regs.find((x) => (deviceOf(x).code ?? "").toUpperCase() === code.toUpperCase()); return r ? `${deviceOf(r).name} (${code})` : code; };
  const [dev, setDev] = useState("");
  const [emp, setEmp] = useState("");
  const [st, setSt] = useState("");
  // القيد بيفتح هنا من غير ما يروح لشاشة القيود (Saqr 2026-12-23)
  const [entryId, setEntryId] = useState<string | null>(null);
  const entry = entryId ? fin.entries.find((e) => e.id === entryId) ?? null : null;
  const [ck, setCk] = useState("");
  const [cb, setCb] = useState("");
  const filtered = !!(dev || emp);
  const since = f.from ? { gte: { issuedAt: `${f.from}T00:00:00` } } : {};
  const sales = useLive("receipts", { where: { kind: "SC" }, ...since }, { enabled: filtered }).data;
  const orders = useLive("orders", f.from ? { gte: { openedAt: `${f.from}T00:00:00` } } : {}, { enabled: filtered && items.length > 0 }).data;
  const inPeriod = useMemo(() => shifts.filter((s) => inF(cairoDay(s.openedAt), s.branchId, f)), [shifts, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const devices = useMemo(() => [...new Set(inPeriod.map((s) => s.device).filter(Boolean))].sort(), [inPeriod]);
  const people = useMemo(() => [...new Set(inPeriod.map((s) => s.openedBy).filter((x): x is string => !!x))].map((id) => ({ value: id, label: who(id) })).sort((a, b) => a.label.localeCompare(b.label, "ar")), [inPeriod, members]); // eslint-disable-line react-hooks/exhaustive-deps
  const shiftOk = (s: Shift) => (!dev || s.device === dev) && (!emp || s.openedBy === emp);
  const okShifts = useMemo(() => new Set(inPeriod.filter(shiftOk).map((s) => s.id)), [inPeriod, dev, emp]); // eslint-disable-line react-hooks/exhaustive-deps
  const checkShift = useMemo(() => new Map(sales.filter((r) => r.shiftId).map((r) => [r.checkId, r.shiftId as string])), [sales]);
  const orderCheck = useMemo(() => new Map(orders.map((o) => [o.id, o.checkId])), [orders]);
  const okCheck = (checkId: string | null | undefined) => !filtered || (!!checkId && okShifts.has(checkShift.get(checkId) ?? ""));

  const rows = useMemo<Row[]>(() => {
    const byShift = new Map(docs.filter((d) => d.status === "posted").map((d) => [salesOf(d).shiftId, d]));
    // فواتير البيع بقيد لكل فاتورة بعد إقفال اليوم (Saqr 2026-12-09)
    const perBill = postedShiftEntries(saleEntries);
    return shifts
      .filter((s) => inF(cairoDay(s.openedAt), s.branchId, f) && shiftOk(s))
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .map((s) => { const d = byShift.get(s.id); const e = perBill.get(s.id) ?? null; return { s, z: (s.zReport as unknown as ZReportU | null) ?? null, docId: d?.id ?? e, entryId: d ? salesOf(d).entryId : e }; });
  }, [shifts, docs, saleEntries, f, dev, emp]); // eslint-disable-line react-hooks/exhaustive-deps

  const review = useMemo<Check[]>(() => {
    const out: Check[] = [];
    for (const c of checks) if (c.discount && c.status !== "void" && inF(cairoDay(c.closedAt ?? c.openedAt), c.branchId, f) && okCheck(c.id))
      out.push({ id: `d${c.id}`, kind: "discount", at: c.closedAt ?? c.openedAt, ref: c.receiptNo ?? "شيك مفتوح", what: c.discount.kind === "percent" ? `خصم ${c.discount.rate / 100}%` : "خصم مبلغ", amount: c.discountTotal, reason: c.discountReason ?? "", by: c.discountApprovedBy ? `بموافقة ${who(c.discountApprovedBy)}` : "" });
    for (const i of items) { const at = i.updatedAt ?? i.createdAt; if (inF(cairoDay(at), null, { ...f, branchId: null }) && okCheck(orderCheck.get(i.orderId)))
      out.push({ id: `v${i.id}`, kind: "void", at, ref: i.firedAt ? "بعد الإرسال للمطبخ" : "قبل الإرسال", what: `${i.qty} × ${i.name.ar}`, amount: Math.round(i.qty * i.unitPrice), reason: i.voidReason ?? "", by: who(i.voidedBy) }); }
    const shown = new Map<string, { total: number; by: string | null; at: string }>();
    for (const p of prebills) { const t = Number((p.data as { total?: number }).total ?? 0); const was = p.entityId ? shown.get(p.entityId) : undefined; if (p.entityId && (!was || t > was.total)) shown.set(p.entityId, { total: t, by: p.actorId, at: p.createdAt }); }
    for (const c of checks) { const pb = shown.get(c.id); if (pb && c.status === "paid" && c.total < pb.total && inF(cairoDay(c.closedAt ?? c.openedAt), c.branchId, f) && okCheck(c.id))
      out.push({ id: `p${c.id}`, kind: "prebill", at: c.closedAt ?? c.openedAt, ref: c.receiptNo ?? "—", what: `شيك مبدئي ${fmt(pb.total as never)} ← اتقفلت على ${fmt(c.total as never)}`, amount: pb.total - c.total, reason: "", by: who(pb.by) }); }
    for (const r of receipts) if (inF(cairoDay(r.issuedAt), r.branchId, f) && (!filtered || okShifts.has(r.shiftId ?? "")))
      out.push({ id: `r${r.id}`, kind: "return", at: r.issuedAt, ref: r.receiptNo, what: r.bill.lines.map((l) => `${l.qty} × ${l.name.ar}`).join("، "), amount: r.bill.payable, reason: "", by: who(r.issuedBy) });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [checks, items, receipts, prebills, f, members, filtered, okShifts, checkShift, orderCheck]); // eslint-disable-line react-hooks/exhaustive-deps

  const closed = rows.filter((r) => r.z);
  const sum = (g: (z: ZReportU) => number) => closed.reduce((s, r) => s + g(r.z!), 0);
  const diff = sum((z) => z.cash.difference ?? 0);
  // مستنية الترحيل بجد = يومها اتقفل وهي لسه ما اترحلتش. وردية في اليوم المفتوح بتترحل مع إقفال اليوم، فمش تنبيه (Saqr 2026-12-19)
  const dayClosed = (s: Row["s"]) => !!s.closedAt && closesForDevice(dayCloses.filter((r) => r.branchId === s.branchId), s.device).some((r) => dayCloseOf(r).toAt >= s.closedAt!);
  // وردية من غير ولا فاتورة ما لهاش قيد مبيعات أصلاً، فمش «مستنية» (Saqr 2026-12-23)
  const empty = (r: Row) => !!r.z && !r.z.sales.count && !r.z.returns.count;
  const waiting = closed.filter((r) => !r.docId && !empty(r) && cairoDay(r.s.openedAt) >= POS_FROM && dayClosed(r.s)).length;

  // فلاتر القايمتين (Saqr 2026-12-23)
  const stateOf = (r: Row): "open" | "posted" | "waiting" | "later" | "none" => r.s.status === "open" ? "open" : r.docId ? "posted" : cairoDay(r.s.openedAt) < POS_FROM || empty(r) ? "none" : dayClosed(r.s) ? "waiting" : "later";
  const shownRows = rows.filter((r) => !st || stateOf(r) === st);
  const byList = [...new Set(review.map((c) => c.by).filter((x) => x && x !== "—"))].sort((a, b) => a.localeCompare(b, "ar"));
  const shownReview = review.filter((c) => (!ck || c.kind === ck) && (!cb || c.by === cb));
  const KIND = { discount: { label: "خصم", tone: "warn" as const, icon: <BadgePercent /> }, void: { label: "إلغاء صنف", tone: "danger" as const, icon: <XCircle /> }, return: { label: "مرتجع", tone: "neutral" as const, icon: <Undo2 /> }, prebill: { label: "أقل من الشيك المبدئي", tone: "danger" as const, icon: <ReceiptText /> } };

  const cols: Column<Row>[] = [
    { key: "z", header: "الوردية", cell: (r) => <div><div className="flex items-center gap-2 font-semibold"><span>{devName(r.s.device)}</span>{r.s.zNumber ? <span className="num text-[12.5px] text-muted" dir="ltr">Z{r.s.zNumber}</span> : null}</div><div className="num text-[12px] text-muted">{time(r.s.openedAt)} ← {time(r.s.closedAt)}</div></div> },
    { key: "who", header: "الكاشير", hideOnMobile: true, cell: (r) => who(r.s.openedBy) },
    { key: "sales", header: "المبيعات", align: "end", cell: (r) => r.z ? <div><div className="num font-semibold" dir="ltr">{fmt(r.z.sales.total)}</div><div className="text-[12px] text-muted"><span className="num">{r.z.sales.count}</span> فاتورة</div></div> : <span className="text-muted">—</span> },
    { key: "disc", header: "الخصومات", align: "end", hideOnMobile: true, cell: (r) => <span className="num" dir="ltr">{r.z ? fmt(r.z.sales.discount, "—") : "—"}</span> },
    { key: "ret", header: "المرتجعات", align: "end", hideOnMobile: true, cell: (r) => <span className="num" dir="ltr">{r.z ? fmt(r.z.returns.total, "—") : "—"}</span> },
    { key: "cash", header: "الدرج: المتوقع / المعدود", align: "end", hideOnMobile: true, cell: (r) => r.z ? <span className="num" dir="ltr">{fmt(r.z.cash.expected)} / {r.z.cash.counted == null ? "—" : fmt(r.z.cash.counted)}</span> : "—" },
    { key: "diff", header: "عجز / زيادة", align: "end", cell: (r) => { const d = r.z?.cash.difference ?? 0; return r.z ? <span className={`num font-semibold ${d < 0 ? "text-danger" : d > 0 ? "text-ok" : "text-muted"}`} dir="ltr">{fmt(d, "—")}</span> : "—"; } },
    { key: "st", header: "الحسابات", cell: (r) => r.s.status === "open" ? <Badge size="sm" tone="primary">مفتوحة</Badge>
      : r.entryId && fin.entries.some((e) => e.id === r.entryId) ? <button type="button" onClick={(ev) => { ev.stopPropagation(); setEntryId(r.entryId); }} className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[12.5px] font-semibold text-ok hover:brightness-95"><BookOpen className="size-3.5" />اترحلت</button>
      : r.docId ? <Badge size="sm" tone="ok">اترحلت</Badge>
      : cairoDay(r.s.openedAt) < POS_FROM ? <Badge size="sm" tone="neutral">قبل الربط</Badge> : empty(r) ? <Badge size="sm" tone="neutral">ما فيها مبيعات</Badge> : dayClosed(r.s) ? <Badge size="sm" tone="warn">مستنية الترحيل</Badge> : <Badge size="sm" tone="neutral">بتترحل مع إقفال اليوم</Badge> },
  ];
  const ccols: Column<Check>[] = [
    { key: "k", header: "النوع", cell: (c) => <Badge size="sm" tone={KIND[c.kind].tone}>{KIND[c.kind].label}</Badge> },
    { key: "at", header: "الوقت", cell: (c) => <span className="num text-muted">{time(c.at)}</span> },
    { key: "ref", header: "الفاتورة", hideOnMobile: true, cell: (c) => <span className="num">{c.ref}</span> },
    { key: "what", header: "التفاصيل", cell: (c) => <div className="max-w-[320px]"><div className="truncate">{c.what}</div>{c.reason ? <div className="truncate text-[12px] text-muted">السبب: {c.reason}</div> : null}</div> },
    { key: "amt", header: "القيمة", align: "end", cell: (c) => <span className="num font-semibold" dir="ltr">{fmt(c.amount, "—")}</span> },
    { key: "by", header: "بواسطة", hideOnMobile: true, cell: (c) => <span className="text-muted">{c.by || "—"}</span> },
  ];

  const post = async () => {
    setBusy(true);
    try { await runShiftSync(db, actor); } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-5">
      {bar}
      <div className="flex flex-wrap items-end gap-3">
        <Select label="الجهاز" className="w-48" value={dev} onChange={(e) => setDev(e.target.value)} options={[{ value: "", label: "كل الأجهزة" }, ...devices.map((d) => ({ value: d, label: devName(d) }))]} />
        <Select label="صاحب الوردية" className="w-56" value={emp} onChange={(e) => setEmp(e.target.value)} options={[{ value: "", label: "كل الموظفين" }, ...people]} />
        {filtered ? <Button variant="ghost" size="sm" onClick={() => { setDev(""); setEmp(""); }}>امسح الفلتر</Button> : null}
      </div>
      <Tiles title="الفترة" tiles={[
        { label: "صافي مبيعات الكاشير", value: fmt(sum((z) => z.sales.total) - sum((z) => z.returns.total)), sub: `${closed.length} وردية مقفولة`, icon: <CircleDollarSign /> },
        { label: "الخصومات", value: fmt(sum((z) => z.sales.discount)), icon: <BadgePercent />, tone: "warn" },
        { label: "المرتجعات", value: fmt(sum((z) => z.returns.total)), sub: `${sum((z) => z.returns.count)} مرتجع`, icon: <Undo2 /> },
        { label: diff < 0 ? "عجز الدرج" : "زيادة الدرج", value: fmt(diff), icon: <Scale />, tone: diff < 0 ? "danger" : diff > 0 ? "ok" : undefined },
      ]} />

      {waiting || sync.problems.length ? (
        <Card className="grid gap-2 border-warn/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warn" />{waiting ? `${waiting} وردية مستنية الترحيل للحسابات` : "فيه ورديات ما اترحلتش"}</div>
            <Button size="sm" variant="secondary" icon={<RefreshCw />} loading={busy} onClick={post}>رحّل الورديات دلوقتي</Button>
          </div>
          {sync.problems.map((p) => <p key={p} className="text-[13px] text-muted">{p}</p>)}
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="العرض" value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: "shifts", label: "الورديات" }, { value: "checks", label: `الخصومات والإلغاءات والمرتجعات (${review.length})` }]} />
        {tab === "shifts"
          ? <ExportButton size="sm" file="ورديات الكاشير" head={["الجهاز", "رقم Z", "فتحت", "قفلت", "الكاشير", "المبيعات", "عدد الفواتير", "الخصومات", "المرتجعات", "المتوقع في الدرج", "المعدود", "عجز / زيادة", "الحسابات"]}
              rows={() => shownRows.map((r) => [r.s.device, r.s.zNumber ?? "", time(r.s.openedAt), time(r.s.closedAt), who(r.s.openedBy), (r.z?.sales.total ?? 0) / 100000, r.z?.sales.count ?? 0, (r.z?.sales.discount ?? 0) / 100000, (r.z?.returns.total ?? 0) / 100000, (r.z?.cash.expected ?? 0) / 100000, r.z?.cash.counted == null ? "" : r.z.cash.counted / 100000, (r.z?.cash.difference ?? 0) / 100000, r.s.status === "open" ? "مفتوحة" : r.docId ? "اترحلت" : "مستنية"])} />
          : <ExportButton size="sm" file="تدقيق البيع" head={["النوع", "الوقت", "الفاتورة", "التفاصيل", "السبب", "القيمة", "بواسطة"]}
              rows={() => shownReview.map((c) => [KIND[c.kind].label, time(c.at), c.ref, c.what, c.reason, c.amount / 100000, c.by])} />}
      </div>

      {tab === "shifts" ? (
        rows.length ? <>
          <div className="flex flex-wrap items-end gap-3"><Select label="حالة الترحيل" className="w-56" value={st} onChange={(e) => setSt(e.target.value)} options={[{ value: "", label: `الكل (${rows.length})` }, ...([["waiting", "مستنية الترحيل"], ["posted", "اترحلت"], ["later", "بتترحل مع إقفال اليوم"], ["open", "مفتوحة"], ["none", "ما فيها مبيعات / قبل الربط"]] as const).map(([v, l]) => ({ value: v, label: `${l} (${rows.filter((r) => stateOf(r) === v).length})` }))]} /></div>
          {shownRows.length ? <Card className="overflow-hidden"><Table columns={cols} rows={shownRows} rowKey={(r) => r.s.id} /></Card> : <Card className="p-4 text-[13.5px] text-muted">ما فيه ورديات بالحالة دي.</Card>}
        </>
          : <Card><EmptyState compact icon={<Scale />} title="لا توجد ورديات في الفترة دي" body="الوردية بتتفتح من الكاشير، ولما تتقفل بتترحل للحسابات لوحدها." /></Card>
      ) : (
        <>
          <GroupTitle>كل خصم وإلغاء ومرتجع في الفترة</GroupTitle>
          {review.length ? <div className="flex flex-wrap items-end gap-3">
            <Select label="النوع" className="w-56" value={ck} onChange={(e) => setCk(e.target.value)} options={[{ value: "", label: `الكل (${review.length})` }, ...(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => ({ value: k, label: `${KIND[k].label} (${review.filter((c) => c.kind === k).length})` }))]} />
            <Select label="بواسطة" className="w-56" value={cb} onChange={(e) => setCb(e.target.value)} options={[{ value: "", label: "كل الموظفين" }, ...byList.map((b) => ({ value: b, label: b }))]} />
            {ck || cb ? <Button variant="ghost" size="sm" onClick={() => { setCk(""); setCb(""); }}>امسح الفلتر</Button> : null}
          </div> : null}
          {review.length ? <Card className="overflow-hidden"><Table columns={ccols} rows={shownReview} rowKey={(c) => c.id} /></Card>
            : <Card><EmptyState compact icon={<BadgePercent />} title="لا يوجد خصم أو إلغاء أو مرتجع في الفترة دي" /></Card>}
        </>
      )}
      {entry ? <EntryView fin={fin} entry={entry} onClose={() => setEntryId(null)} /> : null}
    </div>
  );
}
