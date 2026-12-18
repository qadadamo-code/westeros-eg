/** إقفال اليوم (Saqr 2026-12-05): الزرار في شاشة الوردية، رسالة التأكيد، التقرير النهائي وطباعته، وآخر الأيام المقفولة. */
import { useState } from "react";
import { CalendarCheck, Lock, Printer, Undo2 } from "lucide-react";
import { useApproval } from "@/auth/approval";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { formatStamp } from "@/lib/receipt/model";
import { printNode } from "@/lib/receipt";
import { Badge, Button, Card, CardHeader, Dialog, useToast } from "@/ui";
import { listsOf } from "@/modules/cc/lib";
import { memberCan } from "@/modules/cc/perms";
import { printOf } from "@/modules/cc/print/setup";
import { queueNodePrint, viaStation } from "@/modules/cc/print/station";
import { closeDay, DayCloseError, openChecksOf } from "../dayClose";
import { notifyKitchenReview, useKitchenReview } from "@/modules/kitchen/ReviewAlerts";
import { addDay, fixedRange } from "@/lib/workDay";
import { dayCloseOf, isDeviceOf, openDayStart, useDayCloses, type DayCloseData } from "../workDays";
import { deviceCode } from "../sale";
import { useStaffNames } from "../usePos";
import { ZReportView } from "./ZReportView";
import { zMethodNames } from "@/modules/cc/finance/payMethods";
import { major, UNITS_PER_MAJOR, type Units } from "@/lib/money";
import { useDevices } from "@/modules/cc/devices/model";
import { boxOf } from "../safeMoves";
import { useSafeMoveFlow } from "./SafeParts";
import { partnerDebt } from "@/modules/cc/partners/debt";
import { debtLevel, partnersOf, settlesLater } from "@/modules/cc/partners/model";

/** ترحيل إقفال اليوم لكل جهاز رئيسي (Saqr 2026-12-08): المعدود في آخر وردية، واللي يفضل في الصندوق (افتراضي من اعدادات الجهاز) */
type BoxPlan = { row: StaffRequest; name: string; counted: Units; kept: string };

const dayLabel = (day: string) => day.split("-").reverse().join("/");

/** the printed day report */
export function DayReportView({ d, restaurant, names, hideCash, categoryName, methodNames }: { d: DayCloseData; methodNames?: { name: string; cash: boolean }[]; restaurant: { ar: string; en: string }; names: Map<string, { name: string }>; hideCash?: boolean; categoryName: (id: string) => string }) {
  const r = d.report;
  return (
    <ZReportView z={r} kind="Z" zNumber={null} restaurant={restaurant} cashier={null} lang="ar" categoryName={categoryName} hideCash={hideCash} methodNames={methodNames} title={`تقرير إقفال اليوم ${dayLabel(d.day)}${d.device ? ` · ${d.device}` : ""}${d.auto ? " (تلقائي)" : ""}`}>
      {r.shifts?.length ? (
        <>
          <h2>الورديات</h2>
          {r.shifts.map((s) => (
            <div key={s.id} className="row">
              <span>
                {s.device} Z{s.zNumber ?? ""} · {s.by ? (names.get(s.by)?.name ?? "") : ""}
              </span>
              {hideCash || s.difference == null ? <span className="n">{formatStamp(s.closedAt ?? s.openedAt).slice(-5)}</span> : <span className="n">{formatMoney(s.difference, { lang: "ar", bare: true, signed: true })}</span>}
            </div>
          ))}
        </>
      ) : null}
      {r.openShifts ? <div className="row"><span>ورديات كانت مفتوحة</span><span className="n">{r.openShifts}</span></div> : null}
      {r.carried?.count ? <div className="row"><span>فواتير مفتوحة اترحلت ({r.carried.count})</span><span className="n">{formatMoney(r.carried.total, { lang: "ar", bare: true })}</span></div> : null}
      {r.top?.length ? (
        <>
          <h2>الأكتر بيعاً</h2>
          {r.top.map((t) => (
            <div key={t.name} className="row">
              <span>
                {t.qty}× {t.name}
              </span>
              <span className="n">{formatMoney(t.net, { lang: "ar", bare: true })}</span>
            </div>
          ))}
        </>
      ) : null}
    </ZReportView>
  );
}

/** «إقفال اليوم» on the shift screen: the button, the confirm, the report, and the last closed days */
/** the day-close flow (button action + its dialogs), shared by the shift screen panel and the cashier's lock button */
function useDayCloseFlow(branchId: string | null, categoryName: (id: string) => string) {
  const db = useDb();
  const { toast } = useToast();
  const { restaurant, staff } = useSession();
  const names = useStaffNames();
  const approve = useApproval();
  const mfgSettings = useLive("mfgSettings").data[0] ?? null;
  const lists = listsOf(mfgSettings);
  const setup = printOf(lists, branchId);
  const seeCash = memberCan(staff, lists, "pos.expected");
  const finSettings = useLive("finSettings").data[0];
  // كل جهاز كاشير بيقفل يومه ووردياته لوحده (Saqr 2026-12-11)
  const device = deviceCode();
  const closes = useDayCloses(branchId, device);
  const openDay = openDayStart(closes);
  const openShifts = useLive("shifts", { where: { status: "open", device, ...(branchId ? { branchId } : {}) } }, { enabled: !!branchId }).data;
  const [ask, setAsk] = useState<null | { open: number; total: number; shorts: { name: string; amount: number; z: number | null }[]; companies?: { name: string; count: number; total: number; debt: number; max: number; level: "ok" | "near" | "over" }[] }>(null);
  const [busy, setBusy] = useState(false);
  const kitchen = useKitchenReview(!!branchId);
  const repo = useRepo();
  const members = useLive("memberships").data;
  // إلغاء آخر إقفال (Saqr 2026-12-16: يوم اتقفل بالغلط يرجع مفتوح زي ما كان)
  const [undo, setUndo] = useState<StaffRequest | null>(null);
  const [menu, setMenu] = useState(false);
  const doUndo = async () => {
    if (!undo) return;
    setBusy(true);
    try {
      const d = dayCloseOf(undo);
      await db.remove("staffRequests", undo.id);
      void db.audit("day.reopen", "staffRequests", undo.id, { day: d.day, fromAt: d.fromAt, toAt: d.toAt, device: d.device ?? null, auto: d.auto }).catch(() => undefined);
      toast({ tone: "success", title: `يوم ${dayLabel(d.day)} رجع مفتوح`, description: `مفتوح من ${formatStamp(d.fromAt)} وبيكمّل لحد الإقفال الجاي` });
      setUndo(null);
    } catch (e) {
      toast({ tone: "error", title: "ما قدرناش نلغي الإقفال", description: e instanceof Error ? e.message : "" });
    } finally {
      setBusy(false);
    }
  };
  const [view, setView] = useState<DayCloseData | null>(null);
  // يقدر يقفل باسم اليوم اللي قبله لو ما اتقفلش
  const prevDay = addDay(openDay.day, -1);
  const canPrev = !closes.some((r) => dayCloseOf(r).day >= prevDay);
  const [pick, setPick] = useState<string | null>(null);
  const devices = useDevices();
  const safeFlow = useSafeMoveFlow();
  const [plans, setPlans] = useState<BoxPlan[]>([]);
  const loadPlans = async () => {
    const mains = devices.filter((r) => r.status === "active" && r.branchId === branchId && boxOf(r)?.deviceKind === "main" && boxOf(r)?.code && isDeviceOf(boxOf(r)!.code, device));
    const out: BoxPlan[] = [];
    for (const r of mains) {
      const d = boxOf(r)!;
      const [last] = await db.list("shifts", { where: { device: d.code!, status: "closed", ...(branchId ? { branchId } : {}) }, orderBy: [{ field: "closedAt", dir: "desc" }], limit: 1 });
      if (!last || last.countedCash == null || (lastToAt && (last.closedAt ?? "") < lastToAt)) continue;
      const counted = last.countedCash;
      const kept = Math.min(counted, d.keepInBox ?? 0);
      out.push({ row: r, name: d.name, counted, kept: String(kept / UNITS_PER_MAJOR) });
    }
    setPlans(out);
  };
  const closeAs = pick && (pick === openDay.day || (pick === prevDay && canPrev)) ? pick : openDay.day;
  const lastTo = closes.length ? dayCloseOf(closes[0]).toAt : null;
  const lastToAt = lastTo;
  const closeFrom = closeAs === openDay.day ? openDay.fromAt : (lastTo ?? fixedRange(closeAs).from);

  // الزرار ظاهر للكل، ومن غير صلاحية «إقفال اليوم» بيفتح بالرقم السري للمدير (Saqr 2026-12-06)
  const start = async () => {
    if (!branchId) return;
    // Saqr 2026-12-16: بصلاحية «إقفال اليوم» في الأدوار، وغير كده الرقم السري لمدير عنده الصلاحية دي (مش أي مدير)
    if (!(await approve({ kind: "day.close" }, "إقفال اليوم"))) return;
    // Saqr 2026-12-16: ترجيع يوم العمل جوه زرار إقفال اليوم: اختيار بين إقفال اليوم المفتوح وترجيع آخر يوم اتقفل
    setPick(null);
    if (closes[0]) return setMenu(true);
    await go();
  };
  const go = async () => {
    if (!branchId) return;
    if (openShifts.length) return toast({ tone: "error", title: "اقفل وردية الجهاز ده الأول", description: `${openShifts.length} وردية مفتوحة على ${device}` });
    // Saqr 2026-12-18: تقرير طلبات المطبخ المحتاجة مراجعة ما بيظهرش للكاشير؛ بيوصل للمدير على جهازه (إشعار وصوت) بعد الإقفال
    await proceed();
  };
  const proceed = async () => {
    if (!branchId) return;
    // Saqr 2026-12-16: الفواتير المفتوحة في الفرع كله (اللي ظاهرة في «فواتير مفتوحة»)، والإقفال ممنوع وفيه فاتورة مفتوحة
    // إلا لو اتقفل المنع من اعدادات الأجهزة
    const open = await openChecksOf(db, branchId, null);
    if (setup.dayBlockOpen !== false && open.length) return toast({ tone: "error", title: `فيه ${open.length} فاتورة مفتوحة`, description: "اقفل (أو الغي) كل الفواتير المفتوحة الأول، وبعدين اقفل اليوم." });
    await loadPlans().catch(() => setPlans([]));
    // عجز ورديات اليوم على حساب صاحب كل وردية (Saqr 2026-12-11)
    const done = (await db.list("shifts", { where: { device, status: "closed", branchId } })).filter((x) => (x.closedAt ?? "") >= openDay.fromAt && (x.difference ?? 0) < 0);
    const shorts = done.map((x) => ({ name: x.openedBy ? (names.get(x.openedBy)?.name ?? "") : "", amount: -(x.difference ?? 0), z: x.zNumber }));
    // فواتير شركات التوصيل اللي لسه ما اتحصّلتش (Saqr 2026-12-11)
    const companies: NonNullable<typeof ask>["companies"] = [];
    try {
      const fin = (await db.list("finSettings"))[0];
      for (const p of partnersOf(fin?.data as never).filter((x) => x.active && x.kind === "fleet" && settlesLater(x) && x.payMethodIds?.length)) {
        const d = await partnerDebt(db, p);
        if (d.debt > 0 || d.unposted.count) companies.push({ name: p.name, count: d.unposted.count, total: d.unposted.total, debt: d.debt, max: p.maxDebt ?? 0, level: debtLevel(p, d.debt) });
      }
    } catch { /* the accounts are not set up yet */ }
    setAsk({ open: open.length, total: open.reduce((a, c) => a + Math.max(0, c.total - c.paid), 0), shorts, companies });
  };
  const confirm = async () => {
    if (!branchId) return;
    setBusy(true);
    try {
      const row = await closeDay(db, { branchId, closes, blockOpen: setup.dayBlockOpen !== false, day: closeAs, device });
      setAsk(null);
      // الترحيل للخزينة بعد الإقفال: صندوق الجهاز ده بس
      const moves = plans.map((p) => ({ p, kept: Math.min(p.counted, major(Number(p.kept) || 0)) })).map((x) => ({ ...x, amount: (x.p.counted - x.kept) as Units })).filter((x) => x.amount > 0);
      if (moves.length) {
        const who = await approve({ kind: "safe.move" }, `ترحيل إقفال يوم ${dayLabel(dayCloseOf(row).day)} للخزينة`);
        if (who) for (const [i, m] of moves.entries())
          await safeFlow({ dir: "toSafe", amount: m.amount, device: m.p.row, shift: null, source: "dayclose", day: dayCloseOf(row).day, counted: m.p.counted, kept: m.kept as Units, note: "", kick: i === 0, approver: { id: who.id, name: who.name } });
        else toast({ tone: "warn", title: "الترحيل للخزينة ما اتسجلش", description: "تقدر تسجله من زرار «ترحيل للخزينة» في الوردية الجاية أو من شاشة حركة الصناديق." });
      }
      if (kitchen?.groups.length && restaurant) void notifyKitchenReview(repo, restaurant.id, members, lists, kitchen).catch(() => undefined);
      setView(dayCloseOf(row));
      toast({ tone: "success", title: `اتقفل يوم ${dayLabel(dayCloseOf(row).day)} للجهاز ${device}`, description: "يوم الجهاز الجديد بدأ من دلوقتي." });
    } catch (e) {
      toast({ tone: "error", title: e instanceof DayCloseError ? e.message : "تعذر إقفال اليوم", description: e instanceof DayCloseError ? undefined : String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const printer = viaStation(setup, setup.receiptPrinterId);
  const print = (d: DayCloseData) => {
    if (!restaurant) return;
    const node = <DayReportView d={d} restaurant={restaurant.name} names={names} hideCash={!seeCash} categoryName={categoryName} methodNames={zMethodNames((finSettings?.data ?? {}) as never, branchId)} />;
    if (!printer) return void printNode(node, "80");
    void queueNodePrint(db, printer, node, staff?.id ?? null).then(
      () => toast({ title: `التقرير اتبعت للطباعة على ${printer.name}`, tone: "success", duration: 1800 }),
      () => printNode(node, printer.paper ?? "80"),
    );
  };

  const dialogs = (
    <>
      <Dialog open={menu} onClose={() => setMenu(false)} size="sm" title="إقفال اليوم" description={`يوم الشغل ${dayLabel(openDay.day)} مفتوح من ${formatStamp(openDay.fromAt)}`}>
        <div className="grid gap-2">
          {/* Saqr 2026-12-18: يوم ما اتقفلش قبل اليوم المفتوح بيطلع زرار لوحده (الشغل كله يتحسب عليه) */}
          {canPrev ? (
            <Button size="lg" variant="danger" icon={<CalendarCheck className="size-5" />} onClick={() => { setMenu(false); setPick(prevDay); void go(); }}>اقفل يوم {dayLabel(prevDay)}</Button>
          ) : null}
          <Button size="lg" variant={canPrev ? "outline" : "danger"} icon={<CalendarCheck className="size-5" />} onClick={() => { setMenu(false); setPick(openDay.day); void go(); }}>اقفل يوم {dayLabel(openDay.day)}</Button>
          {closes[0] ? (
            <Button size="lg" variant="outline" icon={<Undo2 className="size-5" />} onClick={() => { setMenu(false); setUndo(closes[0]); }}>
              رجّع يوم {dayLabel(dayCloseOf(closes[0]).day)} مفتوح
            </Button>
          ) : null}
          {closes[0] ? <p className="text-center text-[12.5px] text-muted">آخر إقفال: {formatStamp(dayCloseOf(closes[0]).toAt)}{dayCloseOf(closes[0]).auto ? " (تلقائي)" : ""}{closes[0].createdBy ? ` · ${names.get(closes[0].createdBy)?.name ?? ""}` : ""}</p> : null}
        </div>
      </Dialog>
      <Dialog open={!!undo} onClose={() => (busy ? undefined : setUndo(null))} size="sm" title={undo ? `إلغاء إقفال يوم ${dayLabel(dayCloseOf(undo).day)}؟` : ""}
        description="اليوم يرجع مفتوح من نفس وقت بدايته، وفواتيره وورديّاته بتتحسب عليه لحد ما يتقفل تاني. تقرير الإقفال ده بيتشال (ومتسجّل في السجل)."
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setUndo(null)}>رجوع</Button><Button variant="danger" loading={busy} onClick={() => void doUndo()}>ألغِ الإقفال</Button></div>}>
        <p className="text-[13px] text-muted">لو اترحّل كاش للخزينة مع الإقفال ده، الترحيل بيفضل زي ما هو.</p>
      </Dialog>
      <Dialog open={!!ask} onClose={() => (busy ? undefined : setAsk(null))} size="sm" title={`إقفال يوم ${dayLabel(closeAs)} للجهاز ${device}؟`}
        description={`فواتير الجهاز ${device} من ${formatStamp(closeFrom)} لحد دلوقتي بتتحسب على يوم ${dayLabel(closeAs)}، ويومه الجديد بيبدأ من لحظة الإقفال. الأجهزة التانية ليها إقفالها.`}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setAsk(null)}>رجوع</Button><Button variant="danger" loading={busy} icon={<CalendarCheck className="size-4" />} onClick={() => void confirm()}>اقفل اليوم</Button></div>}>
        {canPrev ? (
          <div className="mb-3">
            <p className="mb-1.5 text-[13px] text-muted">الشغل الحالي يتحسب على يوم:</p>
            <div className="flex gap-2">
              {[openDay.day, prevDay].map((d) => (
                <Button key={d} size="sm" variant={closeAs === d ? "primary" : "outline"} onClick={() => setPick(d)}>{dayLabel(d)}</Button>
              ))}
            </div>
          </div>
        ) : null}
        {plans.length ? (
          <div className="mb-3 grid gap-2 rounded-xl bg-surface-2 p-3">
            <p className="text-[13px] font-semibold">الترحيل للخزينة</p>
            {plans.map((p, i) => {
              const kept = Math.min(p.counted, major(Number(p.kept) || 0));
              return (
                <div key={p.row.id} className="grid grid-cols-[1fr_auto] items-center gap-2 text-[13px]">
                  <span><b>{p.name}</b> · المعدود {formatMoney(p.counted, { lang: "ar" })}<br /><span className="text-muted">يترحّل {formatMoney(p.counted - kept, { lang: "ar" })}</span></span>
                  <label className="grid gap-0.5 text-[12px] text-muted">يفضل في الصندوق
                    <input type="number" inputMode="decimal" dir="ltr" className="num w-28 rounded-lg border border-line bg-surface px-2 py-1 text-ink" value={p.kept}
                      onChange={(e) => setPlans((xs) => xs.map((x, j) => (j === i ? { ...x, kept: e.target.value } : x)))} />
                  </label>
                </div>
              );
            })}
          </div>
        ) : null}
        {ask?.shorts.length ? (
          <div className="mb-3 grid gap-1 rounded-xl border border-danger/40 bg-danger-soft p-3 text-[13px]">
            <b className="text-danger">عجز في الصندوق بيترحّل على حساب الموظف صاحب الوردية:</b>
            {ask.shorts.map((x, i) => <span key={i}>Z{x.z ?? ""} · {x.name || "صاحب الوردية"}: <b className="num">{formatMoney(x.amount as Units, { lang: "ar" })}</b></span>)}
          </div>
        ) : null}
        {ask?.companies?.length ? (
          <div className="mb-3 grid gap-1 rounded-xl border border-warn/40 bg-warn-soft p-3 text-[13px]">
            <b className="text-warn">فلوس مع شركات التوصيل لسه ما اتحصّلتش:</b>
            {ask.companies.map((x, i) => (
              <span key={i} className={x.level === "over" ? "font-semibold text-danger" : ""}>
                {x.name}: {x.count ? <>{x.count} فاتورة لسه ما اترحّلتش (<b className="num">{formatMoney(x.total as Units, { lang: "ar" })}</b>) · </> : null}الرصيد عليهم <b className="num">{formatMoney(x.debt as Units, { lang: "ar" })}</b>
                {x.max ? <> من حد <span className="num">{formatMoney(x.max as Units, { lang: "ar" })}</span>{x.level === "over" ? " (عدّى الحد)" : x.level === "near" ? " (قرب من الحد)" : ""}</> : null}
              </span>
            ))}
          </div>
        ) : null}
        {ask?.open ? <p className="text-[14px]">فيه {ask.open} فاتورة مفتوحة ({formatMoney(ask.total, { lang: "ar" })}) هتترحل لليوم الجديد.</p> : <p className="text-[14px] text-muted">مفيش فواتير مفتوحة.</p>}
      </Dialog>
      <Dialog open={!!view} onClose={() => setView(null)} size="md" title={view ? `تقرير إقفال يوم ${dayLabel(view.day)}${view.device ? ` · ${view.device}` : ""}` : ""}
        footer={<Button size="lg" icon={<Printer className="size-5" />} onClick={() => view && print(view)}>اطبع</Button>}>
        <div className="rounded-2xl bg-surface-3 p-4">
          <div className="mx-auto w-fit shadow-sf-lg">{view && restaurant ? <DayReportView d={view} restaurant={restaurant.name} names={names} hideCash={!seeCash} categoryName={categoryName} methodNames={zMethodNames((finSettings?.data ?? {}) as never, branchId)} /> : null}</div>
        </div>
      </Dialog>
    </>
  );
  return { start, dialogs, closes, openDay, names, setView, device };
}

/** زرار إقفال اليوم على شكل قفل في شاشة الكاشير جنب الوردية (Saqr 2026-12-06) */
export function DayCloseLock({ branchId, categoryName = (id) => id }: { branchId: string | null; categoryName?: (id: string) => string }) {
  const f = useDayCloseFlow(branchId, categoryName);
  if (!branchId) return null;
  return (
    <>
      <button type="button" title="إقفال اليوم" aria-label="إقفال اليوم" onClick={() => void f.start()} className="hidden size-9 place-items-center rounded-full border border-danger/50 bg-danger-soft text-danger hover:bg-danger hover:text-white sm:grid">
        <Lock className="size-4" />
      </button>
      {f.dialogs}
    </>
  );
}

export function DayClosePanel({ branchId, categoryName }: { branchId: string | null; categoryName: (id: string) => string }) {
  const { start, dialogs, closes, openDay, names, setView, device } = useDayCloseFlow(branchId, categoryName);
  if (!branchId) return null;
  return (
    <>
      <Card>
        <CardHeader
          title={`إقفال اليوم · ${device}`}
          subtitle={`يوم الشغل ${dayLabel(openDay.day)} للجهاز ده مفتوح من ${formatStamp(openDay.fromAt)}`}
          action={<Button variant="danger" icon={<CalendarCheck className="size-4" />} onClick={() => void start()}>إقفال اليوم</Button>}
        />
        {closes.length ? (
          <ul className="divide-y divide-line">
            {closes.slice(0, 7).map((r: StaffRequest) => {
              const d = dayCloseOf(r);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-3"><CalendarCheck className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{dayLabel(d.day)}{d.device ? <span className="ms-1 text-muted">· {d.device}</span> : null}{d.auto ? <Badge size="sm" className="ms-2">تلقائي</Badge> : null}</span>
                    <span className="block text-[12.5px] text-muted">{formatStamp(d.fromAt)} ← {formatStamp(d.toAt)}{r.createdBy ? ` · ${names.get(r.createdBy)?.name ?? ""}` : ""}</span>
                  </span>
                  <span className="num font-semibold">{formatMoney(d.report.sales.total, { lang: "ar" })}</span>
                  <Button size="sm" variant="ghost" icon={<Printer className="size-4" />} onClick={() => setView(d)}>اعرض</Button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </Card>
      {dialogs}
    </>
  );
}

