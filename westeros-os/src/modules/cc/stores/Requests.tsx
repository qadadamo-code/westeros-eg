/**
 * طلب توريد: the list of requests; a new request (the branch is the employee's workplace unless their role may pick it);
 * the responsible employee's screen (status, quantity sent, raw material stickers); and the receipt by scanning.
 */
import { FirstOutHint, useLots } from "./Expiry";
import { onlyLinked, useLinkedStores } from "../finance/linkedStores";
import { useArea } from "../useAccess";
import { SourceEntry } from "../finance/SourceEntry";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Ban, CalendarClock, CheckCircle2, CheckCheck, FileWarning, PackageCheck, Play, Plus, Printer, Send, Sparkles, Timer, Truck, Wand2, XCircle } from "lucide-react";
import { useSession } from "@/auth/session";
import { useApproval } from "@/auth/approval";
import { LabelDialog } from "@/modules/production/LabelDialog";
import { useDb, useLive } from "@/data/hooks";
import type { MfgBatch, StockRequest } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, Input, Select, Switch, Table, useToast, type Column } from "@/ui";
import { labelSizes, saveLabelSize, savedLabelSize } from "@/modules/production/Label";
import { fmtAt, fmtDay, fromLocal, lineUnit, nowLocal, num, requestOpen, storeTypeName, toLine } from "../lib";
import { isManagement, memberCan } from "../perms";
import { Scanner } from "../Scanner";
import { whName } from "./Moves";
import { ReadOnly, StockLines, type QtyLine } from "../ui";
import { useCc, type Cc } from "../useCc";
import { suggestSupply, useLastBought } from "./levels";
import { todayCairo } from "./Expiry";
import { KIND_LABEL, SHORT_BY, cancelRequest, inTransit, lineKind, matchScan, mineLine, pendingFor, progressOf, sourcesOf, parseSticker, receiveLines, sendLines, setRequestStatus, supplyStatus, waitingOn, waitingToReceive, waitingToSend, type LineKind } from "./supply";
import { printSupplyStickers, SupplyLabel, supplyStickers, type SupplySticker } from "./SupplyLabel";
import { assignDriver, markHanded, newTrip, splitShort, STAGE_LABEL, supplyDrivers, transportOf, tripStage } from "./transport";

/** موعد التوريد: the day after the request's date */
const nextDay = (local: string) => {
  const d = new Date(`${local.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const msg = (e: unknown) => String((e as Error).message ?? e);

/** the branch that asked: by the branch, or (older requests) by the branch warehouse */
const askedBy = (cc: Cc, r: StockRequest) => (r.branchId ? cc.branchName(r.branchId) : cc.locations.find((l) => l.id === r.branchLocationId)?.name.ar ?? "—");
const kindsOf = (cc: Cc, r: StockRequest) => [...new Set(r.lines.map((l) => lineKind(l, cc.itemById)))];

export default function Requests() {
  const cc = useCc();
  const { can, staff } = useSession();
  const area = useArea();
  const all = useLive("stockRequests", { orderBy: [{ field: "at", dir: "desc" }] }).data;
  // الفرع المعروض: the requests of the branches in view, the ones they supply, and all of them for a central kitchen in view (it supplies everyone)
  const rows = useMemo(() => {
    const br = new Map(cc.locations.map((l) => [l.id, l.branchId]));
    const central = cc.branches.some((b) => b.isCentral && cc.inView(b.id) && cc.viewBranch === b.id);
    return all.filter((r) => r.kind === "supply" && (central || cc.inView(r.branchId ?? br.get(r.branchLocationId ?? "")) || (!!r.toLocationId && cc.inView(br.get(r.toLocationId)))));
  }, [all, cc]);
  // تبويبات القائمة (Saqr 2026-12-28): what waits for me, in transit, postponed, closed, all
  const today = todayCairo();
  const mineIds = useMemo(() => {
    const p = pendingFor(cc.staff, cc.lists, rows, { locations: cc.locations, levels: cc.levels });
    return new Set([...p.toSend, ...p.toReceive].map((r) => r.id));
  }, [cc, rows]);
  const TABS = [
    { id: "mine", label: "محتاج مني", test: (r: StockRequest) => mineIds.has(r.id) },
    { id: "open", label: "المفتوحة", test: (r: StockRequest) => requestOpen(r) },
    { id: "road", label: "في الطريق", test: (r: StockRequest) => requestOpen(r) && r.lines.some(waitingToReceive) },
    { id: "later", label: "مؤجل", test: (r: StockRequest) => requestOpen(r) && r.status === "postponed" && !!r.dueDate && r.dueDate > today },
    { id: "closed", label: "مقفول", test: (r: StockRequest) => !requestOpen(r) },
    { id: "all", label: "الكل", test: () => true },
  ] as const;
  const [tab, setTab] = useState<(typeof TABS)[number]["id"] | null>(null);
  const tabId = tab ?? (mineIds.size ? "mine" : "open");
  const shown = useMemo(() => rows.filter(TABS.find((t) => t.id === tabId)!.test), [rows, tabId, mineIds, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const [add, setAdd] = useState<false | { branch?: string; lines?: QtyLine[]; note?: string }>(false);
  const [autoSet, setAutoSet] = useState(false);
  const [show, setShow] = useState<string | null>(null);
  // طلب التوريد التلقائي: from its time, each branch of the employee with it on gets a ready draft (once a day: until a request is sent)
  const lastType = useLastBought(cc.raws);
  const drafts = useMemo(() => {
    const now = new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" });
    const today = todayCairo();
    const mineB = staff?.role === "owner" ? cc.branches.map((b) => b.id) : staff?.branchIds ?? [];
    return Object.entries(cc.lists.autoSupply ?? {}).filter(([b, a]) => a.on && a.time <= now && mineB.includes(b) && cc.inView(b)
      && !all.some((r) => r.kind === "supply" && r.branchId === b && new Date(r.at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }) === today))
      .map(([b]) => ({ branch: b, lines: suggestSupply([...cc.made, ...cc.raws, ...cc.bases], cc.levels, cc.locations, b, lastType).map((x) => ({ itemId: x.itemId, qty: x.qty })) }))
      .filter((d) => d.lines.length);
  }, [cc, all, staff, lastType]);
  const [act, setAct] = useState<{ id: string; mode: "handle" | "receive"; scan?: string } | null>(null);
  const [params, setParams] = useSearchParams();
  const { toast: newToast } = useToast();
  // نواقص تصنيع صنف (Saqr 2026-12-21): ?new=1&lines=itemId:qty,… opens a new request with those lines
  useEffect(() => {
    if (params.get("new") !== "1") return;
    const lines = (params.get("lines") ?? "").split(",").map((x) => x.split(":")).filter(([id, q]) => id && Number(q) > 0 && cc.itemById.has(id)).map(([id, q]) => ({ itemId: id, qty: Number(q) }));
    if (!cc.itemById.size) return;
    if (can("inventory.count") && area.add) setAdd({ lines, note: params.get("note") ?? "" });
    else newToast({ tone: "warn", title: "مالكش صلاحية تعمل طلب توريد", description: "اطلب من الإدارة صلاحية «إضافة» في طلب التوريد" });
    setParams({}, { replace: true });
  }, [params.toString(), cc.itemById.size]); // eslint-disable-line react-hooks/exhaustive-deps
  // a scanned supply sticker or a notification opens the request
  useEffect(() => {
    const open = params.get("open");
    const r = params.get("r");
    if (!rows.length || (!open && !r)) return;
    if (open && rows.some((x) => x.id === open)) setShow(open);
    if (r) {
      const req = rows.find((x) => x.number === Number(r));
      if (req) {
        const mine = req.keeperId === staff?.id || staff?.role === "owner";
        if (mine && req.lines.some(waitingToReceive)) setAct({ id: req.id, mode: "receive", scan: `?${params.toString()}` });
        else setShow(req.id);
      }
    }
    setParams({}, { replace: true });
  }, [rows.length, params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns: Column<StockRequest>[] = [
    { key: "n", header: "رقم الطلب", cell: (r) => <span className="num text-muted">{r.number}</span> },
    { key: "at", header: "التاريخ والوقت", hideOnMobile: true, cell: (r) => <span className="num whitespace-nowrap text-[13px]">{fmtAt(r.at)}</span> },
    { key: "due", header: "موعد التوريد", cell: (r) => <span className="num">{fmtDay(r.dueDate)}</span> },
    { key: "br", header: "اسم الفرع", cell: (r) => <span className="font-semibold">{askedBy(cc, r)}</span> },
    { key: "k", header: "النوع", hideOnMobile: true, cell: (r) => <span className="flex flex-wrap gap-1">{kindsOf(cc, r).map((k) => <Badge key={k} tone="neutral" size="sm">{KIND_LABEL[k]}</Badge>)}</span> },
    { key: "c", header: "المنتجات", align: "end", hideOnMobile: true, cell: (r) => <span className="num">{r.lines.length}</span> },
    { key: "p", header: "الموظف", hideOnMobile: true, cell: (r) => r.keeperName || "—" },
    { key: "s", header: "الحالة", cell: (r) => { const st = supplyStatus(r, today); return <Badge tone={st.tone} size="sm">{st.ar}</Badge>; } },
    { key: "w", header: "مستني", hideOnMobile: true, cell: (r) => {
      const w = waitingOn(r, today), p = progressOf(r);
      return w ? <span className="block text-[12.5px]"><span className="font-semibold">{w}</span><span className="num block text-muted">اتبعت {p.sent}/{p.lines} · اتستلم {p.got}/{p.lines}</span></span> : <span className="text-muted">—</span>;
    } },
  ];
  const current = show ? rows.find((r) => r.id === show) ?? null : null;
  const acting = act ? rows.find((r) => r.id === act.id) ?? null : null;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">قائمة طلبات التوريد</h2>
        <div className="flex flex-wrap gap-2">
          {isManagement(cc.staff) ? <Button variant="outline" icon={<Timer />} onClick={() => setAutoSet(true)}>إعدادات التوريد</Button> : null}
          {can("inventory.count") && area.add ? <Button icon={<Plus />} onClick={() => setAdd({})}>طلب توريد جديد</Button> : null}
        </div>
      </div>
      {can("inventory.count") && area.add ? drafts.map((d) => (
        <div key={d.branch} className="flex flex-wrap items-center gap-3 rounded-2xl border border-brass/40 bg-brass/10 px-4 py-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brass text-white"><Sparkles className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">مسودة التوريد التلقائي لـ {cc.branchName(d.branch)} جاهزة</span>
            <span className="block text-[13px] text-muted"><span className="num">{d.lines.length}</span> صنف أقل من الكمية المثالية. راجع الكميات وابعت.</span>
          </span>
          <Button icon={<Send />} onClick={() => setAdd({ branch: d.branch, lines: d.lines, note: "طلب توريد تلقائي" })}>راجع وابعت</Button>
        </div>
      )) : null}
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const n = rows.filter(t.test).length;
          return <Button key={t.id} size="sm" variant={tabId === t.id ? "soft" : "ghost"} onClick={() => setTab(t.id)}>{t.label}{t.id !== "all" && t.id !== "closed" ? <span className={cn("num ms-1 rounded-full px-1.5 text-[11.5px]", t.id === "mine" && n ? "bg-danger text-white" : "bg-surface-2")}>{n}</span> : null}</Button>;
        })}
      </div>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={shown} rowKey={(r) => r.id} onRowClick={(r) => setShow(r.id)} empty={<EmptyState compact icon={<Truck />} title={tabId === "mine" ? "مفيش حاجة مستنياك" : "لا توجد طلبات هنا"} />} />
      </Card>
      {add ? <RequestDialog cc={cc} number={Math.max(0, ...all.filter((r) => r.kind === "supply").map((r) => r.number)) + 1} initial={add} onClose={() => setAdd(false)} /> : null}
      {autoSet ? <AutoSupplyDialog cc={cc} onClose={() => setAutoSet(false)} /> : null}
      {current ? <RequestView cc={cc} row={current} onClose={() => setShow(null)} onAct={(mode) => { setShow(null); setAct({ id: current.id, mode }); }} /> : null}
      {acting && act?.mode === "handle" ? <HandleDialog cc={cc} row={acting} onClose={() => setAct(null)} /> : null}
      {acting && act?.mode === "receive" ? <ReceiveDialog cc={cc} row={acting} firstScan={act.scan} onClose={() => setAct(null)} /> : null}
    </div>
  );
}

function RequestDialog({ cc, number, initial, onClose }: { cc: Cc; number: number; initial?: { branch?: string; lines?: QtyLine[]; note?: string }; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [at, setAt] = useState(nowLocal);
  // موعد التوريد follows the request's date until it is typed
  const [dueTyped, setDueTyped] = useState<string | null>(null);
  const due = dueTyped ?? nextDay(at);
  // the branch: chosen only with the permission, else the employee's workplace
  const pick = memberCan(cc.staff, cc.lists, "supply.branch");
  const own = cc.staff?.branchIds[0] ?? (cc.branches.length === 1 ? cc.branches[0].id : "");
  const [chosen, setChosen] = useState(initial?.branch ?? (own || ((cc.branches.find((b) => !b.isDefault) ?? cc.branches[0])?.id ?? "")));
  const branch = pick || initial?.branch ? chosen : own;
  const [lines, setLines] = useState<QtyLine[]>(initial?.lines ?? []);
  const lastType = useLastBought(cc.raws);
  const suggest = () => {
    const s = suggestSupply([...items, ...cc.bases], cc.levels, cc.locations, branch, lastType);
    if (!s.length) { toast({ tone: "warn", title: "كل الأصناف عند الكمية المثالية", description: "أو لسه ما اتحددتش حدود المخزون للفرع ده" }); return; }
    setLines(s.map((x) => ({ itemId: x.itemId, qty: x.qty })));
  };
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => [...cc.made, ...cc.raws].filter((i) => i.active), [cc.made, cc.raws]);
  // what the warehouses outside the asking branch hold now
  const available = (id: string) => {
    const outside = new Set(cc.warehouses.filter((l) => l.branchId !== branch).map((l) => l.id));
    // one branch only: its own warehouses supply each other
    return cc.levels.reduce((a, l) => (l.itemId === id && (!outside.size || outside.has(l.locationId)) ? a + l.qty : a), 0);
  };
  const good = lines.filter((l) => l.qty > 0);
  const valid = good.length > 0 && !!due && !!branch;
  const save = async () => {
    setBusy(true);
    try {
      await db.insert("stockRequests", {
        kind: "supply", number, at: fromLocal(at), dueDate: due, branchLocationId: null, branchId: branch,
        lines: good.map((l) => { const it = cc.itemById.get(l.itemId)!; return { itemId: l.itemId, name: it.name, qty: l.qty, unit: lineUnit(it).label, kind: it.kind === "raw" ? "raw" as const : "made" as const }; }),
        keeperId: cc.staff?.id ?? null, keeperName: cc.staff?.name ?? "", status: "new", note: initial?.note ?? "", toLocationId: null, receivedAt: null,
        sentAt: null, history: [{ at: new Date().toISOString(), by: cc.staff?.id ?? null, name: cc.staff?.name ?? "", action: "new" }],
      });
      toast({ tone: "success", title: "تم إرسال طلب التوريد", description: "وصل إشعار للموظفين المسؤولين حسب نوع المنتجات" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="xl" title="طلب توريد جديد"
      footer={<div className="flex items-center justify-end gap-2">{!branch ? <span className="me-auto text-[13px] text-danger">مكان عملك مش متحدد. اطلب من الإدارة تحدده من المستخدمين.</span> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!valid} onClick={save}>إرسال الطلب</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="التاريخ والوقت" type="datetime-local" dir="ltr" value={at} onChange={(e) => setAt(e.target.value)} />
          <Input label="موعد التوريد" hint="تلقائي: بعد يوم من تاريخ الطلب" type="date" dir="ltr" value={due} onChange={(e) => setDueTyped(e.target.value || null)} />
          {pick ? (
            <Select label="اسم الفرع" value={chosen} onChange={(e) => setChosen(e.target.value)} options={cc.branches.length ? cc.branches.map((b) => ({ value: b.id, label: b.name.ar })) : [{ value: "", label: "لا يوجد فرع" }]} />
          ) : (
            <ReadOnly label="اسم الفرع (مكان عملك)">{branch ? cc.branchName(branch) : "غير محدد"}</ReadOnly>
          )}
          <ReadOnly label="اسم الموظف">{cc.staff?.name ?? "—"}</ReadOnly>
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14.5px] font-bold">اختر المنتجات</h3>
            {branch ? <Button variant="secondary" size="sm" icon={<Wand2 />} onClick={suggest}>كمّل للكمية المثالية</Button> : null}
          </div>
          <StockLines items={items} itemById={cc.itemById} lines={lines} onChange={setLines} available={available} qtyLabel="الكمية المطلوب توريدها" placeholder="أضف منتج: اكتب الاسم أو الكود" />
        </div>
      </div>
    </Dialog>
  );
}

/** السواق ومرحلة الرحلة، وتغيير السواق قبل التحميل (الإدارة أو أمين المخزن) */
function TripCard({ cc, row }: { cc: Cc; row: StockRequest }) {
  const db = useDb();
  const { toast } = useToast();
  const t = row.trip!;
  const stage = tripStage(row);
  const may = !t.loadedAt && requestOpen(row) && (isManagement(cc.staff) || memberCan(cc.staff, cc.lists, "supply.handle"));
  const drivers = supplyDrivers(cc.members, cc.lists);
  const change = async (id: string) => {
    const d = drivers.find((x) => x.id === id);
    if (!d || id === t.driverId) return;
    try { await assignDriver(db, row, cc.staff, d); toast({ tone: "success", title: `السواق بقى ${d.name}` }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) }); }
  };
  const loadedShort = row.lines.filter((l) => t.loaded?.[l.itemId] != null && t.loaded[l.itemId] < (l.sentQty ?? 0) - 1e-6);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2/50 px-3 py-2.5 text-[13.5px]">
      <span className="grid size-9 place-items-center rounded-xl bg-brass/15 text-brass"><Truck className="size-5" /></span>
      {may ? <span className="w-52"><Select aria-label="السواق" value={t.driverId} onChange={(e) => void change(e.target.value)} options={drivers.map((d) => ({ value: d.id, label: `السواق: ${d.name}` }))} /></span> : <span>السواق: <b>{t.driverName}</b></span>}
      {stage ? <Badge tone={stage === "road" ? "brass" : stage === "handed" ? "ok" : "info"} size="sm">{STAGE_LABEL[stage]}</Badge> : null}
      {t.loadedAt ? <span className="text-muted">حمّل <span className="num">{fmtAt(t.loadedAt)}</span></span> : null}
      {t.handedAt ? <span className="text-muted">سلّم <span className="num">{fmtAt(t.handedAt)}</span>{t.handedTo ? ` لـ ${t.handedTo}` : ""}</span> : null}
      {loadedShort.length ? <span className="font-semibold text-warn">عدّ ناقص وقت التحميل: {loadedShort.map((l) => `${l.name.ar} ${num(t.loaded![l.itemId])}/${num(l.sentQty ?? 0)}`).join("، ")}</span> : null}
    </div>
  );
}

const ACTION: Record<string, string> = { branch: "تغيير الفرع", new: "طلب التوريد", in_progress: "بدأ التجهيز", postponed: "تأجيل", sent: "إرسال (طلع في الطريق)", received: "استلام", rejected: "رفض", cancelled: "إلغاء من الطالب", driver: "تغيير السواق", loaded: "السواق استلم الحمولة" };

function RequestView({ cc, row, onClose, onAct }: { cc: Cc; row: StockRequest; onClose: () => void; onAct: (mode: "handle" | "receive") => void }) {
  const db = useDb();
  const { toast } = useToast();
  const stores = { locations: cc.locations, levels: cc.levels };
  const mine = (l: StockRequest["lines"][number]) => mineLine(cc.staff, cc.lists, l, row, stores);
  const loc = (id: string | null | undefined) => cc.locations.find((x) => x.id === id)?.name.ar ?? "—";
  const canHandle = requestOpen(row) && row.lines.some((l) => waitingToSend(l) && mine(l));
  // تغيير الفرع بعد الطلب: management only, while nothing was sent
  const canMoveBranch = isManagement(cc.staff) && requestOpen(row) && row.lines.every(waitingToSend);
  const moveBranch = async (branchId: string) => {
    if (branchId === row.branchId) return;
    try {
      await db.update("stockRequests", row.id, { branchId, history: [...(row.history ?? []), { at: new Date().toISOString(), by: cc.staff?.id ?? null, name: cc.staff?.name ?? "", action: "branch", note: `${askedBy(cc, row)} ← ${cc.branchName(branchId)}` }] });
      toast({ tone: "success", title: `الطلب اتحول لفرع ${cc.branchName(branchId)}` });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    }
  };
  const canReceive = requestOpen(row) && (row.keeperId === cc.staff?.id || cc.staff?.role === "owner") && row.lines.some(waitingToReceive);
  const rawSent = row.lines.filter((l) => lineKind(l, cc.itemById) === "raw" && (l.sentQty ?? 0) > 0 && l.receivedQty == null);
  const [print, setPrint] = useState(false);
  // إلغاء الطلب: the employee who asked, while nothing was sent
  const canCancel = requestOpen(row) && row.keeperId === cc.staff?.id && row.lines.every(waitingToSend);
  const [cancelling, setCancelling] = useState(false);
  const cancel = async () => {
    setCancelling(true);
    try {
      await cancelRequest(db, row, cc.staff);
      toast({ tone: "success", title: "اتلغى الطلب" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الإلغاء", description: msg(e) });
    } finally {
      setCancelling(false);
    }
  };
  const st = supplyStatus(row);
  const th = "px-3 py-2 text-start font-semibold";
  return (
    <Dialog open onClose={onClose} size="xl" title={`طلب توريد رقم ${row.number}`} description={`${fmtAt(row.at)} · موعد التوريد ${fmtDay(row.dueDate)}`}
      footer={<div className="flex flex-wrap justify-end gap-2"><SourceEntry refId={row.id} />
        {rawSent.some((l) => mine(l) || l.sentBy === cc.staff?.id) ? <Button variant="outline" icon={<Printer />} onClick={() => setPrint(true)}>ملصق الخامات</Button> : null}
        {canCancel ? <Button variant="outline" icon={<Ban />} loading={cancelling} onClick={() => void cancel()}>إلغاء الطلب</Button> : null}
        {canHandle ? <Button icon={<Play />} onClick={() => onAct("handle")}>تجهيز وإرسال</Button> : null}
        {canReceive ? <Button icon={<PackageCheck />} onClick={() => onAct("receive")}>توثيق الاستلام</Button> : null}
        <Button variant="ghost" onClick={onClose}>إغلاق</Button></div>}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <Badge tone={st.tone}>{st.ar}</Badge>
          {waitingOn(row) ? <span className="text-muted">مستني: <b className="text-ink">{waitingOn(row)}</b></span> : null}
          {canMoveBranch ? (
            <span className="w-52"><Select aria-label="الفرع" value={row.branchId ?? ""} onChange={(e) => void moveBranch(e.target.value)} options={cc.branches.map((b) => ({ value: b.id, label: `الفرع: ${b.name.ar}` }))} /></span>
          ) : <span>الفرع: <b>{askedBy(cc, row)}</b></span>}
          <span>طالب التوريد: <b>{row.keeperName || "—"}</b></span>
        </div>
        {row.trip ? <TripCard cc={cc} row={row} /> : null}
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[620px] text-[14px]">
            <thead className="bg-surface-2 text-[12.5px] text-muted"><tr><th className={th}>المنتج</th><th className={th}>النوع</th><th className="px-3 py-2 text-end font-semibold">المطلوب</th><th className="px-3 py-2 text-end font-semibold">المرسل</th><th className="px-3 py-2 text-end font-semibold">المستلم</th><th className={th}>من مخزن</th><th className={th}>إلى مخزن</th></tr></thead>
            <tbody>
              {row.lines.map((l) => {
                const short = l.receivedQty != null && l.sentQty != null && l.receivedQty < l.sentQty;
                return (
                  <tr key={l.itemId} className="border-t border-line">
                    <td className="px-3 py-2 font-semibold">{l.name.ar}</td>
                    <td className="px-3 py-2 text-muted">{KIND_LABEL[lineKind(l, cc.itemById)]}</td>
                    <td className="num px-3 py-2 text-end">{num(l.qty)} <span className="text-muted">{l.unit}</span></td>
                    <td className="num px-3 py-2 text-end">{l.sentQty == null ? <span className="text-muted">—</span> : num(l.sentQty)}</td>
                    <td className={cn("num px-3 py-2 text-end", short && "font-bold text-danger")}>{l.receivedQty == null ? <span className="text-muted">—</span> : num(l.receivedQty)}{short && l.shortBy ? <span className="block text-[11.5px] font-semibold">فرق {num(l.shortQty ?? 0)} · {SHORT_BY[l.shortBy]}{l.shortNote ? ` · ${l.shortNote}` : ""}</span> : null}</td>
                    <td className="px-3 py-2 text-muted">{l.locationId ? loc(l.locationId) : "—"}</td>
                    <td className="px-3 py-2 text-muted">{l.toLocationId ? loc(l.toLocationId) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {row.history?.length ? (
          <ol className="grid gap-1 text-[13px]">
            {row.history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-2"><span className="num text-muted">{fmtAt(h.at)}</span><b>{ACTION[h.action] ?? h.action}</b><span>{h.name}</span>{h.note ? <span className="text-muted">· {h.note}</span> : null}</li>
            ))}
          </ol>
        ) : null}
      </div>
      {print ? <StickerDialog cc={cc} row={row} onClose={() => setPrint(false)} /> : null}
    </Dialog>
  );
}

/**
 * تنفيذ الطلب: the lines from the warehouses the employee keeps (امين المخزن, with the permission on their role): status, the warehouse each line
 * leaves from and the quantity sent. Nothing moves until the branch scans the stickers.
 */
function HandleDialog({ cc, row, onClose }: { cc: Cc; row: StockRequest; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const stores = { locations: cc.locations, levels: cc.levels };
  const mine = row.lines.filter((l) => waitingToSend(l) && mineLine(cc.staff, cc.lists, l, row, stores));
  const { lots } = useLots(cc);
  // where a line can leave from: warehouses outside the asking branch that hold it, the fullest first;
  // a warehouse keeper sends from the warehouses they keep (when the product's warehouses have keepers)
  const fromFor = (itemId: string) => {
    const all = cc.warehouses.filter((l) => l.branchId !== row.branchId && cc.onHand(itemId, l.id) > 0).sort((a, b) => cc.onHand(itemId, b.id) - cc.onHand(itemId, a.id));
    if (cc.staff?.role === "owner") return all;
    const kept = sourcesOf({ itemId }, row, stores).some((l) => l.keeperId);
    return kept ? all.filter((l) => l.keeperId === cc.staff?.id) : all;
  };
  const [from, setFrom] = useState<Record<string, string>>(() => Object.fromEntries(mine.map((l) => [l.itemId, fromFor(l.itemId)[0]?.id ?? ""])));
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(mine.map((l) => [l.itemId, String(l.qty)])));
  const [later, setLater] = useState(false);
  const [newDue, setNewDue] = useState(row.dueDate && row.dueDate > new Date().toISOString().slice(0, 10) ? row.dueDate : nextDay(nowLocal()));
  const [busy, setBusy] = useState(false);
  const [printFor, setPrintFor] = useState<StockRequest | null>(null);
  // رقابة السواق: the load leaves with a driver
  const tcfg = transportOf(cc.lists);
  const drivers = supplyDrivers(cc.members, cc.lists);
  const [driver, setDriver] = useState(row.trip?.driverId ?? drivers[0]?.id ?? "");
  const have = (itemId: string) => { const it = cc.itemById.get(itemId); return it && from[itemId] ? toLine(cc.onHand(itemId, from[itemId]), it) : 0; };
  const problem = mine.map((l) => {
    const q = Number(qty[l.itemId] || 0);
    if (!Number.isFinite(q) || q < 0) return `${l.name.ar}: اكتب رقم صحيح`;
    if (q > 0 && !from[l.itemId]) return `${l.name.ar}: مفيش رصيد في مخزن تاني`;
    if (q > have(l.itemId) + 1e-6) return `${l.name.ar}: المتوفر ${num(have(l.itemId))} بس`;
    return "";
  }).find(Boolean) ?? (tcfg.on && !row.trip && mine.some((l) => Number(qty[l.itemId] || 0) > 0) && !driver ? (drivers.length ? "اختار السواق" : "مفيش سواق توريد: فعّل «سواق توريد» على دور السواق") : "");
  const [refuse, setRefuse] = useState<string | null>(null);
  const status = async (s: "in_progress" | "postponed" | "rejected") => {
    setBusy(true);
    try {
      await setRequestStatus(db, row, cc.staff, s, s === "postponed" ? newDue : undefined, s === "rejected" ? refuse ?? "" : undefined);
      toast({ tone: "success", title: s === "postponed" ? `تم تأجيل الطلب إلى ${fmtDay(newDue)}` : s === "rejected" ? "اترفض الطلب" : "بدأ تجهيز الطلب" });
      if (s === "in_progress") return;
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      let next = await sendLines(db, row.id, cc.staff, Object.fromEntries(mine.map((l) => [l.itemId, { qty: Number(qty[l.itemId] || 0), locationId: from[l.itemId] || null }])));
      const d = drivers.find((x) => x.id === driver);
      if (tcfg.on && d && !next.trip && next.lines.some((l) => (l.sentQty ?? 0) > 0)) next = await db.update("stockRequests", next.id, { trip: newTrip(d, cc.staff) });
      toast({ tone: "success", title: "اتبعت وطلع في الطريق", description: "الكمية خرجت من مخزنك وهتدخل مخزن الفرع لما يأكد الاستلام" });
      const raws = next.lines.some((l) => lineKind(l, cc.itemById) === "raw" && (l.sentQty ?? 0) > 0 && l.receivedQty == null && mine.some((m) => m.itemId === l.itemId));
      if (raws) setPrintFor(next);
      else onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    } finally {
      setBusy(false);
    }
  };
  if (printFor) return <StickerDialog cc={cc} row={printFor} onlyItems={mine.map((l) => l.itemId)} onClose={onClose} />;
  const th = "px-3 py-2 text-start font-semibold";
  return (
    <Dialog open onClose={onClose} size="xl" title={`تنفيذ طلب التوريد رقم ${row.number}`} description={`${askedBy(cc, row)} · طالب التوريد ${row.keeperName || "—"} · موعد التوريد ${fmtDay(row.dueDate)}`}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{problem ? <span className="me-auto text-[13px] text-danger">{problem}</span> : null}<Button variant="ghost" onClick={onClose}>إغلاق</Button><Button loading={busy} disabled={!!problem || !mine.length} icon={<Send />} onClick={send}>اتبعت (طلع في الطريق)</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-2 rounded-2xl border border-line p-3">
          <p className="text-[14px] font-bold">حالة الطلب: <Badge tone={supplyStatus(row).tone}>{supplyStatus(row).ar}</Badge></p>
          <div className="flex flex-wrap items-end gap-2">
            {row.status !== "in_progress" ? <Button variant="outline" icon={<Play />} disabled={busy} onClick={() => void status("in_progress")}>ابدأ التجهيز</Button> : null}
            <Button variant={later ? "soft" : "outline"} icon={<CalendarClock />} disabled={busy} onClick={() => { setLater((v) => !v); setRefuse(null); }}>أجّل</Button>
            {!row.lines.some(inTransit) ? <Button variant={refuse != null ? "soft" : "outline"} icon={<XCircle />} disabled={busy} onClick={() => { setRefuse((v) => (v == null ? "" : null)); setLater(false); }}>ارفض</Button> : null}
            {refuse != null ? (
              <>
                <Input aria-label="سبب الرفض" wrapClassName="min-w-48 flex-1" placeholder="سبب الرفض (هيوصل للي طلب)" value={refuse} onChange={(e) => setRefuse(e.target.value)} />
                <Button variant="danger" disabled={busy || !refuse.trim()} onClick={() => void status("rejected")}>تأكيد الرفض</Button>
              </>
            ) : null}
            {later ? (
              <>
                <div className="w-44"><Input label="الموعد الجديد" type="date" dir="ltr" value={newDue} onChange={(e) => setNewDue(e.target.value)} /></div>
                <Button disabled={busy || !newDue} onClick={() => void status("postponed")}>تأكيد التأجيل</Button>
              </>
            ) : null}
          </div>
        </div>
        {tcfg.on && !row.trip ? (
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line p-3">
            <div className="w-64"><Select label="السواق" value={driver} onChange={(e) => setDriver(e.target.value)} options={drivers.length ? drivers.map((d) => ({ value: d.id, label: d.name })) : [{ value: "", label: "مفيش سواق توريد" }]} /></div>
            <p className="min-w-0 flex-1 text-[12.5px] text-muted">السواق هيشوف الرحلة على موبايله{tcfg.countAtLoad ? "، يعد الحمولة" : ""}{tcfg.gps ? "، ويشارك موقعه في الطريق" : ""}{tcfg.code ? "، ويدّي الفرع كود التسليم" : ""}.</p>
          </div>
        ) : row.trip ? <p className="text-[13.5px]">السواق: <b>{row.trip.driverName}</b></p> : null}
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[680px] text-[14px]">
            <thead className="bg-surface-2 text-[12.5px] text-muted"><tr><th className={th}>المنتج</th><th className="px-3 py-2 text-end font-semibold">المطلوب</th><th className={th}>يخرج من مخزن</th><th className="px-3 py-2 text-end font-semibold">المتوفر</th><th className={th}>الكمية المرسلة</th></tr></thead>
            <tbody>
              {mine.map((l) => {
                const f = fromFor(l.itemId);
                return (
                  <tr key={l.itemId} className="border-t border-line">
                    <td className="px-3 py-1.5"><span className="font-semibold">{l.name.ar}</span><span className="block text-[12px] text-muted">{KIND_LABEL[lineKind(l, cc.itemById)]}</span><FirstOutHint cc={cc} lots={lots} itemId={l.itemId} locationId={from[l.itemId]} /></td>
                    <td className="num px-3 py-1.5 text-end">{num(l.qty)} <span className="text-muted">{l.unit}</span></td>
                    <td className="px-3 py-1.5"><Select aria-label="يخرج من مخزن" value={from[l.itemId] ?? ""} onChange={(e) => setFrom((p) => ({ ...p, [l.itemId]: e.target.value }))} options={f.length ? f.map((o) => ({ value: o.id, label: whName(cc, o) })) : [{ value: "", label: "لا يوجد رصيد" }]} /></td>
                    <td className="num px-3 py-1.5 text-end">{num(have(l.itemId))}</td>
                    <td className="px-3 py-1.5"><div className="w-32"><Input aria-label="الكمية المرسلة" inputMode="decimal" dir="ltr" value={qty[l.itemId] ?? ""} onChange={(e) => setQty((p) => ({ ...p, [l.itemId]: e.target.value.replace(/[^\d.]/g, "") }))} /></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-muted">اكتب 0 لو المنتج مش هيتبعت. أول ما تدوس «اتبعت» الكمية بتخرج من مخزنك وتبقى «في الطريق»، فمتتبعتش مرتين، وبتدخل مخزن الفرع لما يأكد الاستلام.{mine.some((l) => lineKind(l, cc.itemById) === "raw") ? " بعد الإرسال هيظهر لك ملصق الخامات للطباعة، الزقه على الخامات قبل التوريد." : ""}</p>
      </div>
    </Dialog>
  );
}

/** ملصق الخامات: one sticker per storage unit sent, printed like the expiry sticker */
function StickerDialog({ cc, row, onlyItems, onClose }: { cc: Cc; row: StockRequest; onlyItems?: string[]; onClose: () => void }) {
  const settings = useLive("mfgSettings").data[0];
  const sizes = labelSizes(settings?.lists?.labelSizes);
  const [sizeId, setSizeId] = useState(() => savedLabelSize(sizes).id);
  const size = sizes.find((s) => s.id === sizeId) ?? savedLabelSize(sizes);
  const [busy, setBusy] = useState(false);
  const lines = row.lines.filter((l) => lineKind(l, cc.itemById) === "raw" && (l.sentQty ?? 0) > 0 && l.receivedQty == null && (!onlyItems || onlyItems.includes(l.itemId)));
  const sets: SupplySticker[][] = lines.map((l) => {
    const it = cc.itemById.get(l.itemId);
    return supplyStickers({ request: row.number, sku: it?.sku ?? l.itemId.slice(0, 8), name: l.name.ar, branch: askedBy(cc, row), unit: l.unit, sentAt: row.sentAt ?? new Date().toISOString(), storeType: it ? (cc.storeTypeOf(it) ? storeTypeName(cc.storeTypeOf(it)) : "") : "" }, l.sentQty ?? 0);
  });
  const count = sets.reduce((a, s) => a + s.length, 0);
  const print = async () => {
    setBusy(true);
    try {
      await printSupplyStickers(sets, size);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="md" title="ملصق الخامات" description="الزق ملصق على كل وحدة من الخامات قبل التوريد. الفرع هيمسحه عشان يأكد الاستلام."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إغلاق</Button><Button loading={busy} disabled={!count} icon={<Printer />} onClick={print}>طباعة {count} ملصق</Button></div>}>
      <div className="grid gap-3">
        <Select label="مقاس الستيكر" value={sizeId} onChange={(e) => { setSizeId(e.target.value); saveLabelSize(e.target.value); }} options={sizes.map((s) => ({ value: s.id, label: `${s.w} × ${s.h} مم` }))} />
        {sets[0]?.[0] ? <div className="grid place-items-center overflow-hidden rounded-xl border border-line bg-white p-3"><SupplyLabel s={sets[0][0]} size={size} index={1} of={sets[0].length} /></div> : <p className="text-[13px] text-muted">مفيش خامات مرسلة مستنية الاستلام.</p>}
        <ul className="grid gap-1 text-[13.5px]">{lines.map((l, i) => <li key={l.itemId} className="flex justify-between"><span>{l.name.ar}</span><span className="num text-muted">{sets[i].length} ملصق</span></li>)}</ul>
      </div>
    </Dialog>
  );
}

/**
 * توثيق الاستلام: the employee who asked scans each sticker (the expiry sticker of a manufactured product, the supply
 * sticker of a raw material), checks the quantity received, and picks the warehouse each product is stored in.
 */
function ReceiveDialog({ cc, row, firstScan, onClose }: { cc: Cc; row: StockRequest; firstScan?: string; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const batches = useLive("mfgBatches").data;
  const lines = row.lines.filter(waitingToReceive);
  const [scans, setScans] = useState<Record<string, string[]>>({});
  const [got, setGot] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [log, setLog] = useState<{ ok: boolean; text: string }[]>([]);
  const tiedOf = useLinkedStores();
  // الربط الخاص: the item's tied warehouse in this branch, else the ones that suit it
  const toFor = (itemId: string) => { const it = cc.itemById.get(itemId); return it ? onlyLinked(cc.warehouses.filter((l) => l.branchId === row.branchId && (cc.fits(l, it) || !!tiedOf(it)?.includes(l.id))), tiedOf(it)) : []; };
  const [to, setTo] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.itemId, toFor(l.itemId)[0]?.id ?? ""])));
  const [busy, setBusy] = useState(false);
  const [shortBy, setShortBy] = useState<Record<string, "driver" | "store" | "back">>({});
  const tcfg = transportOf(cc.lists);
  const trip = row.trip ?? null;
  const [code, setCode] = useState("");
  const approve = useApproval();
  // فرق الاستلام التلقائي: what the driver counted decides who carries it, unless picked by hand
  const byOf = (itemId: string) => {
    if (shortBy[itemId]) return shortBy[itemId];
    const l = lines.find((x) => x.itemId === itemId);
    return (trip && tcfg.autoSplit && l ? splitShort(l, qtyOf(itemId), trip)?.by : undefined) ?? "store";
  };
  const [shortNote, setShortNote] = useState<Record<string, string>>({});
  // ستيكر تالف: a manufactured product received from a batch picked by hand, approved with a manager's PIN
  const [noSt, setNoSt] = useState<Record<string, { batch: string; by: string; name: string }>>({});
  const [lost, setLost] = useState<string | null>(null);
  const [reprint, setReprint] = useState<MfgBatch[] | null>(null);
  const [printing, setPrinting] = useState<MfgBatch | null>(null);
  const ctx = useMemo(() => ({
    itemById: cc.itemById,
    productByItem: new Map(cc.prod.products.map((p) => [p.stockItemId, p])),
    batchByNumber: (n: string) => batches.find((b) => b.number === n),
  }), [cc.itemById, cc.prod.products, batches]);
  const onScan = (text: string) => {
    const hit = matchScan(row, scans, got, text, ctx);
    if ("error" in hit) {
      setLog((p) => [{ ok: false, text: hit.error }, ...p].slice(0, 6));
      return;
    }
    const line = lines.find((l) => l.itemId === hit.itemId)!;
    setScans((p) => ({ ...p, [hit.itemId]: [...(p[hit.itemId] ?? []), hit.key] }));
    setGot((p) => ({ ...p, [hit.itemId]: Math.round(((p[hit.itemId] ?? 0) + hit.qty) * 1000) / 1000 }));
    setTyped((p) => { const n = { ...p }; delete n[hit.itemId]; return n; });
    setLog((p) => [{ ok: true, text: `${line.name.ar}: +${num(hit.qty)} ${line.unit}` }, ...p].slice(0, 6));
  };
  // a sticker scanned with the phone camera opened this screen: count it
  useEffect(() => {
    if (firstScan && parseSticker(firstScan)) onScan(firstScan);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const qtyOf = (itemId: string) => (typed[itemId] != null ? Number(typed[itemId] || 0) : got[itemId] ?? 0);
  // مسح الملصقات اختياري (إعدادات التوريد): every line may be typed like a raw material
  const typedOk = cc.lists.supplyScan === "optional";
  const isRaw = (itemId: string) => { const l = lines.find((x) => x.itemId === itemId); return !!l && (typedOk || lineKind(l, cc.itemById) === "raw"); };
  /** استلمت كله: every line that may be typed gets the quantity sent */
  const allIn = () => setTyped((p) => ({ ...p, ...Object.fromEntries(lines.filter((l) => isRaw(l.itemId) && !(scans[l.itemId]?.length)).map((l) => [l.itemId, String(l.sentQty ?? 0)])) }));
  // a raw material counts once its quantity is typed by hand, or its supply sticker is scanned
  const ready = lines.filter((l) => (scans[l.itemId]?.length ?? 0) > 0 || ((isRaw(l.itemId) || !!noSt[l.itemId]) && Number(typed[l.itemId] || 0) > 0));
  const problem = !ready.length ? "امسح الملصقات، أو اكتب كمية الخامات المستلمة" : ready.map((l) => {
    const q = qtyOf(l.itemId);
    if (!(q > 0)) return `${l.name.ar}: اكتب الكمية المستلمة`;
    if (q > (l.sentQty ?? 0) + 1e-6) return `${l.name.ar}: أكبر من المرسل (${num(l.sentQty ?? 0)})`;
    if (!to[l.itemId]) return `${l.name.ar}: أضف مخزن مناسب لفرعك من خانة المخازن`;
    return "";
  }).find(Boolean) ?? (trip && tcfg.code && !trip.handedAt && code.trim() !== trip.code ? (code.trim() ? "كود التسليم غلط" : "اكتب كود التسليم اللي مع السواق") : "");
  const save = async () => {
    // فرق على السواق: needs «اعتماد فرق التوريد على السواق» or a PIN of someone with it
    const onDriver = ready.filter((l) => qtyOf(l.itemId) < (l.sentQty ?? 0) - 1e-6 && byOf(l.itemId) === "driver");
    if (onDriver.length && !memberCan(cc.staff, cc.lists, "supply.diff")) {
      const a = await approve({ kind: "supply.diff" }, `فرق توريد على السواق: ${onDriver.map((l) => l.name.ar).join("، ")}`);
      if (!a) return;
    }
    setBusy(true);
    try {
      const next0 = await receiveLines(db, row.id, cc.staff, Object.fromEntries(ready.map((l) => [l.itemId, { qty: qtyOf(l.itemId), toLocationId: to[l.itemId], scans: scans[l.itemId] ?? [], shortBy: byOf(l.itemId), shortNote: shortNote[l.itemId] || (byOf(l.itemId) === "driver" && trip ? trip.driverName : ""), noSticker: noSt[l.itemId] ?? null }])), { typed: typedOk });
      const next = trip && !trip.handedAt ? await markHanded(db, next0, cc.staff) : next0;
      toast({ tone: "success", title: "تم توثيق الاستلام", description: next.receivedAt ? "اتنقلت الكميات لمخازن الفرع" : "اتنقل اللي اتمسح. الباقي مستني الاستلام" });
      // a new expiry sticker for what came without one
      const again = [...new Set(ready.filter((l) => noSt[l.itemId] && !(scans[l.itemId]?.length)).map((l) => noSt[l.itemId].batch))].map((n) => batches.find((b) => b.number === n)).filter(Boolean) as MfgBatch[];
      if (again.length) setReprint(again);
      else onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    } finally {
      setBusy(false);
    }
  };
  const th = "px-3 py-2 text-start font-semibold";
  return (
    <Dialog open onClose={onClose} size="xl" title={`استلام طلب التوريد رقم ${row.number}`} description="المنتجات المصنعة: امسح ملصق الصلاحية. مواد الخام: امسح ملصق التوريد بالكاميرا أو اكتب الكمية بإيدك. وبعدها اختار المخزن"
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{problem ? <span className="me-auto text-[13px] text-danger">{problem}</span> : null}<Button variant="ghost" onClick={onClose}>إغلاق</Button><Button loading={busy} disabled={!!problem} icon={<CheckCircle2 />} onClick={save}>تأكيد الاستلام</Button></div>}>
      <div className="grid gap-4">
        {trip && tcfg.code && !trip.handedAt ? (
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-brass/40 bg-brass/10 p-3">
            <div className="w-40"><Input label="كود التسليم" inputMode="numeric" dir="ltr" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} /></div>
            <p className="min-w-0 flex-1 text-[13px]">اطلب من السواق <b>{trip.driverName}</b> الكود اللي ظاهر على موبايله.{trip.loaded ? " الفرق بيتقسم تلقائي حسب عدّ السواق وقت التحميل." : ""}</p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1"><Scanner onScan={onScan} /></div>
          {lines.some((l) => isRaw(l.itemId)) ? <Button variant="secondary" icon={<CheckCheck />} onClick={allIn}>{typedOk ? "استلمت كله" : "استلمت كل الخامات"}</Button> : null}
        </div>
        {log.length ? (
          <ul className="grid gap-1 text-[13.5px]">{log.map((x, i) => <li key={i} className={cn("rounded-lg px-3 py-1.5", x.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger", i > 0 && "opacity-70")}>{x.text}</li>)}</ul>
        ) : null}
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[680px] text-[14px]">
            <thead className="bg-surface-2 text-[12.5px] text-muted"><tr><th className={th}>المنتج</th><th className="px-3 py-2 text-end font-semibold">المرسل</th><th className="px-3 py-2 text-end font-semibold">الملصقات</th><th className={th}>الكمية المستلمة</th><th className={th}>يتخزن في</th></tr></thead>
            <tbody>
              {lines.map((l) => {
                const n = scans[l.itemId]?.length ?? 0;
                const raw = isRaw(l.itemId);
                const ns = !n ? noSt[l.itemId] : undefined;
                const on = n > 0 || ((raw || !!ns) && Number(typed[l.itemId] || 0) > 0);
                const t = toFor(l.itemId);
                return (
                  <Fragment key={l.itemId}>
                  <tr className={cn("border-t border-line", on && "bg-ok-soft/30")}>
                    <td className="px-3 py-1.5"><span className="font-semibold">{l.name.ar}</span><span className="block text-[12px] text-muted">{KIND_LABEL[lineKind(l, cc.itemById) as LineKind]} · {l.unit}</span></td>
                    <td className="num px-3 py-1.5 text-end">{num(l.sentQty ?? 0)}</td>
                    <td className="num px-3 py-1.5 text-end">{n || (ns ? <span className="text-[12px] font-semibold text-warn">بدون ستيكر · {ns.batch}</span> : raw ? (on ? <span className="text-[12px] font-semibold text-muted">يدوي</span> : 0) : (
                      <Button size="sm" variant="ghost" icon={<FileWarning />} onClick={() => setLost(l.itemId)}>ستيكر تالف</Button>
                    ))}</td>
                    <td className="px-3 py-1.5"><div className="w-28"><Input aria-label="الكمية المستلمة" inputMode="decimal" dir="ltr" disabled={!n && !raw && !ns} placeholder={!n && (raw || ns) ? "اكتب" : undefined} value={typed[l.itemId] ?? (n ? String(got[l.itemId] ?? 0) : "")} onChange={(e) => setTyped((p) => ({ ...p, [l.itemId]: e.target.value.replace(/[^\d.]/g, "") }))} /></div></td>
                    <td className="px-3 py-1.5"><Select aria-label="يتخزن في" value={to[l.itemId] ?? ""} onChange={(e) => setTo((p) => ({ ...p, [l.itemId]: e.target.value }))} options={t.length ? t.map((o) => ({ value: o.id, label: o.name.ar })) : [{ value: "", label: "لا يوجد مخزن مناسب" }]} /></td>
                  </tr>
                  {on && qtyOf(l.itemId) > 0 && qtyOf(l.itemId) < (l.sentQty ?? 0) - 1e-6 ? (
                    <tr className="bg-warn-soft/40">
                      <td colSpan={5} className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2 text-[13px]">
                          <span className="inline-flex items-center gap-1 font-bold text-warn"><AlertTriangle className="size-4" />فرق استلام {num((l.sentQty ?? 0) - qtyOf(l.itemId))} {l.unit}</span>
                          <span className="text-muted">الفرق</span>
                          <div className="w-52"><Select aria-label="الفرق على" value={byOf(l.itemId)} onChange={(e) => setShortBy((p) => ({ ...p, [l.itemId]: e.target.value as "driver" | "store" | "back" }))} options={(Object.keys(SHORT_BY) as ("driver" | "store" | "back")[]).map((k) => ({ value: k, label: SHORT_BY[k] }))} /></div>
                          <Input aria-label="ملاحظة الفرق" wrapClassName="min-w-40 flex-1" placeholder={byOf(l.itemId) === "driver" ? (trip?.driverName ?? "اسم السواق") : "ملاحظة (اختياري)"} value={shortNote[l.itemId] ?? ""} onChange={(e) => setShortNote((p) => ({ ...p, [l.itemId]: e.target.value }))} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-muted">المنتج المصنع اللي ماتمسحش ملصقه، والخامة اللي ماتمسحتش ولا اتكتبت كميتها، مش هيتنقلوا ويفضلوا مستنيين الاستلام. الكمية بتتنقل من المخزن اللي اتبعتت منه لمخزن فرعك بعد التأكيد.</p>
      </div>
      {lost ? (() => {
        const l = lines.find((x) => x.itemId === lost)!;
        return <NoStickerDialog itemId={lost} name={l.name.ar} unit={l.unit} sent={l.sentQty ?? 0} batches={batches} onClose={() => setLost(null)}
          onDone={(v) => { setNoSt((p) => ({ ...p, [lost]: { batch: v.batch, by: v.by, name: v.name } })); setTyped((p) => ({ ...p, [lost]: String(v.qty) })); setLost(null); }} />;
      })() : null}
      {reprint ? (
        <Dialog open onClose={onClose} size="sm" title="اطبع ستيكر صلاحية جديد" description="المنتجات اللي وصلت من غير ستيكر: اطبعلها ستيكر جديد من نفس التشغيلة والزقه عليها في المخزن"
          footer={<div className="flex justify-end"><Button variant="ghost" onClick={onClose}>خلصت</Button></div>}>
          <ul className="grid gap-2">{reprint.map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2"><span className="num min-w-0 flex-1 truncate font-semibold" dir="ltr">{b.number}</span><Button size="sm" icon={<Printer />} onClick={() => setPrinting(b)}>اطبع</Button></li>
          ))}</ul>
        </Dialog>
      ) : null}
      {printing ? <LabelDialog batch={printing} onClose={() => setPrinting(null)} /> : null}
    </Dialog>
  );
}

/** ستيكر تالف: pick the batch the product came from and the quantity; a manager with «اعتماد استلام بدون ستيكر» approves */
function NoStickerDialog({ itemId, name, unit, sent, batches, onClose, onDone }: { itemId: string; name: string; unit: string; sent: number; batches: MfgBatch[]; onClose: () => void; onDone: (v: { batch: string; qty: number; by: string; name: string }) => void }) {
  const approve = useApproval();
  const options = useMemo(() => batches.filter((b) => b.status !== "void" && b.outputs.some((o) => o.stockItemId === itemId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 40), [batches, itemId]);
  const [batch, setBatch] = useState(options[0]?.number ?? "");
  const [qty, setQty] = useState(String(sent || ""));
  const q = Number(qty || 0);
  const problem = !batch ? "مفيش تشغيلات للمنتج ده" : !(q > 0) ? "اكتب الكمية المستلمة" : q > sent + 1e-6 ? `أكبر من المرسل (${num(sent)})` : "";
  return (
    <Dialog open onClose={onClose} size="sm" title={`ستيكر ${name} تالف أو ضايع`} description="اختار التشغيلة اللي جه منها المنتج واكتب الكمية. الاستلام بيحتاج رقم سري لمدير عنده صلاحية «اعتماد استلام بدون ستيكر»، وبيتسجل في الطلب"
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{problem ? <span className="me-auto text-[13px] text-danger">{problem}</span> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button icon={<CheckCircle2 />} disabled={!!problem} onClick={async () => { const a = await approve({ kind: "supply.noSticker" }, `استلام ${name} بدون ستيكر`); if (a) onDone({ batch, qty: q, by: a.id, name: a.name ?? "" }); }}>اعتماد</Button></div>}>
      <div className="grid gap-3">
        <Select label="التشغيلة" value={batch} onChange={(e) => setBatch(e.target.value)} options={options.length ? options.map((b) => ({ value: b.number, label: `${b.number} · ${fmtDay(b.createdAt)}` })) : [{ value: "", label: "مفيش تشغيلات" }]} />
        <Input label={`الكمية المستلمة (${unit})`} inputMode="decimal" dir="ltr" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d.]/g, ""))} />
      </div>
    </Dialog>
  );
}

/** طلب التوريد التلقائي لكل فرع: on/off and the time the draft is ready */
function AutoSupplyDialog({ cc, onClose }: { cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [cfg, setCfg] = useState<Record<string, { on: boolean; time: string }>>(() => ({ ...(cc.lists.autoSupply ?? {}) }));
  const [scan, setScan] = useState(cc.lists.supplyScan !== "optional");
  const [busy, setBusy] = useState(false);
  const branches = cc.branches.filter((b) => !b.isCentral);
  const save = async () => {
    if (!cc.prod.settings) return;
    setBusy(true);
    try {
      await db.update("mfgSettings", cc.prod.settings.id, { lists: { ...cc.lists, autoSupply: cfg, supplyScan: scan ? "required" : "optional" } });
      toast({ tone: "success", title: "اتحفظ التوريد التلقائي" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: msg(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="md" title="إعدادات التوريد" description="كل يوم من الساعة اللي تحددها، النظام بيجهز لمدير الفرع مسودة طلب توريد من حدود المخزون (يكمّل كل صنف للكمية المثالية). المدير يراجع ويبعت بضغطة."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!cc.prod.settings} onClick={save}>حفظ</Button></div>}>
      <div className="mb-3 rounded-2xl border border-line px-3 py-2.5">
        <Switch checked={scan} onChange={setScan} label="مسح ملصقات المنتجات المصنعة إجباري وقت الاستلام" />
        <p className="mt-1 text-[12.5px] text-muted">{scan ? "الفرع لازم يمسح ستيكر كل منتج مصنع." : "الفرع يقدر يكتب الكميات بإيده أو يدوس «استلمت كله»."}</p>
      </div>
      <ul className="grid gap-2">
        {(branches.length ? branches : cc.branches).map((b) => {
          const c = cfg[b.id] ?? { on: false, time: "09:00" };
          return (
            <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-3 py-2.5">
              <span className="min-w-0 flex-1"><Switch checked={c.on} onChange={(on) => setCfg((p) => ({ ...p, [b.id]: { ...c, on } }))} label={b.name.ar} /></span>
              <Input aria-label={`ساعة ${b.name.ar}`} type="time" dir="ltr" wrapClassName="w-32" disabled={!c.on} value={c.time} onChange={(e) => setCfg((p) => ({ ...p, [b.id]: { ...c, time: e.target.value || "09:00" } }))} />
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
