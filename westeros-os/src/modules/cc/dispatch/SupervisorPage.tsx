/**
 * شاشة مشرف المندوبين (Saqr 2026-12-02): خريطة فيها الفرع والمندوبين والزباين، الطلبات من وقت ما تدخل المطبخ بمرحلتها ووقتها
 * والمتأخر بالأحمر حسب اعدادات التشغيل > التوصيل، تعيين المندوب، حالة المندوبين، وتقرير لكل مندوب.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BarChart3, Bike, Map as MapIcon, Phone, Users } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { Badge, Card, CardHeader, EmptyState, Segmented, Select, Skeleton, Tabs, useToast } from "@/ui";
import type { MapPin } from "@/modules/delivery/map/DeliveryMap";
import { driverOf, methodOfOrder, methodsOf, driverKeeps, feeBasis, takenAtTill } from "../finance/delivery";
import { customerPoint, driverReport, LATE_LABEL } from "./rules";
import { RoadAlarm } from "./RoadAlarm";
import { startOfDay } from "@/lib/time";
import { locOf, STAGE_LABEL, useDispatch } from "./useDispatch";
import { assignDriver, markDelivered, PROBLEMS, reportProblem, undoDelivered, undoPickUp } from "./ops";
import { applyAction } from "@/modules/kitchen/ops";
import { allowanceFor, allowanceOf, cashLevel, minsLeft, walletOf } from "./wallet";
import { AllowancePost } from "./AllowancePost";
import { TrackButton } from "./TrackButton";
import { suggestDriver, type SuggestDriver } from "./suggest";
import { DeliveryReports } from "./DeliveryReports";
import { say, setVoiceOn, unlockAudio, voiceOn } from "./voice";
import { useMay } from "../useAccess";
import DriverPush from "./DriverPush";
import { DriverActions, DriversAdminLayer, NewDriverButton, useDriversAdmin } from "./DriversAdmin";

const DeliveryMap = lazy(() => import("@/modules/delivery/map/DeliveryMap"));
const money = (u: number) => formatMoney(u as Units, { lang: "ar" });

export default function SupervisorPage() {
  const [tab, setTab] = useState<"live" | "drivers" | "report">("live");
  const [days, setDays] = useState<"1" | "7" | "30">("1");
  const d = useDispatch(tab === "report" ? Number(days) : 1);
  const db = useDb();
  const feedback = useLive("guestFeedback").data;
  const { toast } = useToast();
  const { rows, drivers, locations, rules, shop, now } = d;
  const live = rows.filter((r) => r.stage !== "new" && r.stage !== "delivered").sort((a, b) => Number(!!b.late) - Number(!!a.late) || a.o.openedAt.localeCompare(b.o.openedAt));
  const ago = (iso: string) => Math.floor((now - Date.parse(iso)) / 60_000);
  const [sel, setSel] = useState<string | null>(null);
  const may = useMay();
  const canEdit = may("dispatch", "edit");
  const [sure, setSure] = useState<string | null>(null);
  // Saqr 2026-12-27: طلبات من أيام فاتت لسه «في الطريق»: زر واحد يعلّمهم كلهم اتسلّموا (دوستين للتأكيد)
  const dayStart = startOfDay().toISOString();
  const stale = rows.filter((r) => r.stage === "road" && r.o.openedAt < dayStart);
  const [sureAll, setSureAll] = useState(false);
  const settleAll = async () => {
    if (!sureAll) return setSureAll(true);
    setSureAll(false);
    for (const r of stale) await markDelivered(db, r.o);
    toast({ tone: "success", title: `${stale.length} طلب اتسجلوا إنهم اتسلموا` });
  };
  const admin = useDriversAdmin();
  // تقرير المندوبين (Saqr 2026-12-03): الفواتير اللي مع المندوب ومش مدفوعة، والخدمة اللي أخدها من خزنة المطعم
  const methods = methodsOf(useLive("finSettings").data[0]?.data ?? {});

  const pins = useMemo<MapPin[]>(() => {
    const p: MapPin[] = [];
    if (shop) p.push({ id: "shop", ...shop, kind: "kitchen", label: d.branch?.name.ar ?? "الفرع" });
    for (const x of drivers) {
      const l = locOf(locations, driverOf(x).memberId);
      if (l) p.push({ id: `drv-${x.id}`, lat: l.lat, lng: l.lng, kind: "rider", label: x.name, heading: l.heading, stale: ago(l.at) >= rules.staleGpsMin, tone: "brass" });
    }
    for (const r of live) {
      const c = customerPoint(r.o);
      if (c) p.push({ id: r.o.id, ...c, kind: "order", text: String(r.o.number), tone: r.late ? "danger" : r.stage === "road" ? "info" : "primary" });
    }
    return p;
  }, [shop, drivers, locations, live, rules.staleGpsMin, now]); // eslint-disable-line react-hooks/exhaustive-deps

  const share = (o: Pick<(typeof rows)[number]["o"], "delivery" | "deliveryFee" | "branchId">) => { const m = methodOfOrder(methods, o); const f = feeBasis(o); return m && f ? driverKeeps(m, f) : 0; };
  const walletFor = (id: string) => walletOf(rows, id, share);
  const assign = async (o: (typeof rows)[number]["o"], id: string) => {
    // فوق حد الكاش (Saqr 2026-12-11): يورّد الأول قبل ما ياخد طلب جديد
    if (id && cashLevel(walletFor(id).cash, rules.maxCash ?? 0) === "over") return toast({ tone: "error", title: "المندوب ده معاه كاش فوق الحد", description: "يورّد للكاشير الأول، أو اختار مندوب تاني." });
    try {
      await assignDriver(db, o, id || null);
    } catch (e) {
      toast({ tone: "error", title: "تعذر التعيين", description: String((e as Error)?.message ?? e) });
    }
  };
  // التوزيع الذكي (Saqr 2026-12-11، مرحلة 3): اقتراح لكل طلب من غير مندوب، وتوزيع تلقائي لو المشرف شغّله على الجهاز ده
  const sdrivers = useMemo<SuggestDriver[]>(() => {
    const today = new Date().toDateString();
    return drivers.map((x) => {
      const l = locOf(locations, driverOf(x).memberId);
      const fresh = l && ago(l.at) < rules.staleGpsMin * 5;
      return { id: x.id, name: x.name, at: fresh ? { lat: l.lat, lng: l.lng } : null, over: cashLevel(walletFor(x.id).cash, rules.maxCash ?? 0) === "over", doneToday: rows.filter((r) => r.o.driverId === x.id && r.o.dispatch?.deliveredAt && new Date(r.o.dispatch.deliveredAt).toDateString() === today).length };
    });
  }, [drivers, locations, rows, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const sorders = useMemo(() => rows.map((r) => ({ id: r.o.id, driverId: r.o.driverId ?? null, stage: r.stage, door: customerPoint(r.o), number: r.o.number })), [rows]);
  const tip = (r: (typeof rows)[number]) => (r.o.driverId || r.stage === "road" ? null : suggestDriver(sorders.find((x) => x.id === r.o.id)!, sorders, sdrivers, shop));
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem("cc.dispatch.auto") === "1"; } catch { return false; } });
  const [voice, setVoice] = useState(voiceOn());
  const autoBusy = useRef(false);
  useEffect(() => {
    if (!auto || !canEdit || autoBusy.current) return;
    const r = live.find((x) => !x.o.driverId && x.stage !== "road");
    const t = r ? tip(r) : null;
    if (!r || !t) return;
    autoBusy.current = true;
    void assignDriver(db, r.o, t.driverId).finally(() => { autoBusy.current = false; });
  }, [auto, canEdit, live, sdrivers]); // eslint-disable-line react-hooks/exhaustive-deps
  // تنبيه صوتي لما طلب يتأخر أو مندوب يبلّغ مشكلة
  const heard = useRef<Set<string> | null>(null);
  useEffect(() => {
    const keys = live.flatMap((r) => [r.late ? `late:${r.o.id}:${r.late}` : "", r.o.dispatch?.problem ? `pr:${r.o.id}:${r.o.dispatch.problem.at}` : ""]).filter(Boolean);
    if (!heard.current) { heard.current = new Set(keys); return; }
    for (const k of keys) {
      if (heard.current.has(k)) continue;
      heard.current.add(k);
      const r = live.find((x) => k.includes(x.o.id));
      if (!r) continue;
      if (k.startsWith("late:")) say(`طلب ${r.o.number} ${r.late ? LATE_LABEL[r.late] : "متأخر"}`);
      else if (r.o.dispatch?.problem) say(`طلب ${r.o.number}: ${PROBLEMS[r.o.dispatch.problem.kind].label}`);
    }
  }, [live]);
  const lateCount = live.filter((r) => r.late).length;
  const problems = live.filter((r) => r.o.dispatch?.problem).length;
  const money2 = (x: typeof drivers[number]) => {
    const mine = rows.filter((r) => r.o.driverId === x.id);
    const unpaid = mine.filter((r) => r.c && r.due > 0);
    const taken = mine.reduce((a, r) => {
      const m = methodOfOrder(methods, r.o);
      return r.c && r.due === 0 && r.total > 0 && m && r.o.deliveryFee ? a + takenAtTill(m, r.o.deliveryFee) : a;
    }, 0);
    return { unpaid: unpaid.reduce((a, r) => a + r.due, 0), unpaidN: unpaid.length, taken };
  };

  return (
    <div className="grid gap-4 p-4">
      <RoadAlarm rows={live} rules={d.rules} now={d.now} role="supervisor" onOpen={setSel} />
      <DriverPush />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold">مشرف المندوبين</h1>
        <span className="flex flex-wrap items-center gap-1.5">
          {problems ? <Badge tone="warn" icon={<AlertTriangle />}>{problems} مشكلة</Badge> : null}
          {lateCount ? <Badge tone="danger" icon={<AlertTriangle />}>{lateCount} متأخر</Badge> : null}
          <button type="button" onClick={() => { const v = !voice; setVoice(v); setVoiceOn(v); if (v) { unlockAudio(); say("التنبيهات الصوتية شغالة", false); } }} className="rounded-full border border-line px-3 py-1 text-[13px] font-semibold">{voice ? "🔔 الصوت شغال" : "🔕 الصوت مقفول"}</button>
          {canEdit ? <button type="button" onClick={() => { const v = !auto; setAuto(v); try { localStorage.setItem("cc.dispatch.auto", v ? "1" : "0"); } catch { /* */ } }} className={cn("rounded-full border px-3 py-1 text-[13px] font-semibold", auto ? "border-ok bg-ok text-white" : "border-line")}>{auto ? "🤖 التوزيع التلقائي شغال" : "🤖 توزيع تلقائي"}</button> : null}
        </span>
      </div>
      {stale.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger bg-danger-soft px-3 py-2">
          <AlertTriangle className="size-5 text-danger" />
          <span className="flex-1 text-[14px] font-semibold">فيه <span className="num">{stale.length}</span> طلب من أيام فاتت لسه «في الطريق»: <span className="num">{stale.map((r) => `#${r.o.number}`).join("، ")}</span></span>
          <button type="button" onClick={() => void settleAll()} className={cn("rounded-xl px-3 py-1.5 text-[14px] font-bold", sureAll ? "bg-ok text-white" : "border border-ok text-ok")}>{sureAll ? "دوس تاني للتأكيد ✓" : "✅ علّمهم كلهم اتسلموا"}</button>
        </div>
      ) : null}
      {/* غرفة العمليات: كل مرحلة بلونها وعددها */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          { label: "في المطبخ", n: live.filter((r) => r.stage === "kitchen").length, cls: "bg-surface-2" },
          { label: "جاهز للاستلام", n: live.filter((r) => r.stage === "pass").length, cls: "bg-brass-soft text-brass-text" },
          { label: "في الطريق", n: live.filter((r) => r.stage === "road").length, cls: "bg-info/15 text-info" },
          { label: "من غير مندوب", n: live.filter((r) => !r.o.driverId).length, cls: "bg-warn-soft" },
          { label: "متأخر", n: lateCount, cls: lateCount ? "bg-danger text-white" : "bg-surface-2" },
        ].map((x) => <div key={x.label} className={cn("grid justify-items-center rounded-2xl px-2 py-2", x.cls)}><span className="num text-[26px] font-black leading-none">{x.n}</span><span className="text-[12.5px] font-semibold">{x.label}</span></div>)}
      </div>
      <Tabs label="مشرف المندوبين" value={tab} onChange={setTab} items={[{ value: "live", label: "الطلبات والخريطة", icon: <MapIcon />, count: live.length }, { value: "drivers", label: "المندوبين", icon: <Users />, count: drivers.length }, { value: "report", label: "التقرير", icon: <BarChart3 /> }]} />

      {tab === "live" ? (
        <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card className="overflow-hidden p-0">
            <Suspense fallback={<Skeleton className="h-[420px]" />}>
              <DeliveryMap className="h-[420px] lg:h-[calc(100vh-220px)]" ariaLabel="خريطة المندوبين والطلبات" pins={pins} selectedId={sel} onSelect={setSel} fitKey={pins.length} center={shop ?? undefined} />
            </Suspense>
            {!shop ? <p className="px-4 py-2 text-[12.5px] font-semibold text-danger">{d.branch?.mapUrl ? "لينك موقع الفرع مفيهوش الإحداثيات (غالباً لينك مختصر). في المخازن والفروع حط الإحداثيات بدله: في جوجل ماب اضغط مطولاً على مكان الفرع وانسخ الرقمين." : "حط موقع الفرع في المخازن والفروع علشان الفرع يظهر ويتحسب منه الاستلام."}</p> : null}
          </Card>
          <div className="grid gap-2">
            {live.length ? live.map((r) => (
              <Card key={r.o.id} onClick={() => setSel(r.o.id)} className={cn("grid gap-1.5 p-3", r.late && "border-danger bg-danger-soft", sel === r.o.id && "ring-2 ring-primary")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">#{r.o.number} <span className="font-normal text-muted">{r.cust}</span></span>
                  <span className="flex gap-1.5">
                    <Badge tone={r.stage === "pass" ? "brass" : r.stage === "road" ? "info" : "neutral"}>{STAGE_LABEL[r.stage]} · {r.mins} د</Badge>
                    {r.late ? <Badge tone="danger">{LATE_LABEL[r.late]}</Badge> : null}
                    {r.eta ? <Badge tone="neutral">⏱ يوصل بعد {minsLeft(r.eta, now)} د</Badge> : null}
                  </span>
                </div>
                {r.o.dispatch?.problem ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-warn-soft px-3 py-1.5 text-[14px] font-bold">
                    <span>{PROBLEMS[r.o.dispatch.problem.kind].icon} {PROBLEMS[r.o.dispatch.problem.kind].label} · من {ago(r.o.dispatch.problem.at)} د</span>
                    {r.phone ? <a href={`tel:${r.phone}`} onClick={(e) => e.stopPropagation()} className="rounded-lg border border-line bg-surface px-2 py-0.5 text-[13px]">اتصل بالزبون</a> : null}
                    <button type="button" onClick={(e) => { e.stopPropagation(); void reportProblem(db, r.o, null); }} className="rounded-lg bg-ok px-2 py-0.5 text-[13px] text-white">اتحلّت</button>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-[13px] text-ink-2"><span>{[r.o.delivery?.address, r.o.delivery?.area].filter(Boolean).join(" · ") || "—"}</span><TrackButton o={r.o} phone={r.phone} className="shrink-0 rounded-lg border border-line bg-surface px-2 py-0.5 text-[12.5px] font-semibold" /></div>
                <div className="flex flex-wrap gap-x-4 text-[13px] font-semibold"><span className="text-brass-text">التحصيل: <span className="num">{money(r.total)}</span></span><span>رسوم التوصيل: <span className="num">{money(r.o.deliveryFee ?? 0)}</span></span></div>
                {(() => { const t = tip(r); return t ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-primary-soft px-3 py-1.5 text-[13.5px]">
                    <span>💡 <b>{t.name}</b> · {t.why}</span>
                    {canEdit ? <button type="button" onClick={(e) => { e.stopPropagation(); void assign(r.o, t.driverId); }} className="rounded-lg bg-primary px-3 py-1 text-[13px] font-bold text-white">عيّن</button> : null}
                  </div>
                ) : null; })()}
                {/* الطلب اتسلم والمندوب ماداسش «سلّمت»: المشرف يقفله (Saqr 2026-12-11 21:13)، دوستين للتأكيد */}
                {canEdit && (r.stage === "road" || (r.stage === "pass" && r.o.driverId)) ? (
                  <button type="button" onClick={(e) => { e.stopPropagation(); if (sure !== r.o.id) return setSure(r.o.id); setSure(null); const o = r.o; void markDelivered(db, o).then(() => toast({ tone: "success", title: `#${o.number} اتسجل إنه اتسلم`, duration: 10_000, action: { label: "تراجع", onClick: () => void undoDelivered(db, o).then(() => toast({ title: `#${o.number} رجع في الطريق` })) } })); }}
                    className={cn("rounded-xl px-3 py-1.5 text-[14px] font-bold", sure === r.o.id ? "bg-ok text-white" : "border border-ok text-ok")}>{sure === r.o.id ? "دوس تاني للتأكيد: اتسلم ✓" : "✅ اتسلم للزبون"}</button>
                ) : null}
                {/* اتسلم للمندوب بالغلط (Saqr 2026-12-23): يرجع جاهز في المطعم، وبعدها يتغير المندوب */}
                {canEdit && r.stage === "road" ? (
                  <button type="button" onClick={async (e) => {
                    e.stopPropagation();
                    if (sure !== `back:${r.o.id}`) return setSure(`back:${r.o.id}`);
                    setSure(null);
                    await undoPickUp(db, r.o);
                    const served = (await db.list("orderItems", { where: { orderId: r.o.id } })).filter((i) => i.status === "served");
                    if (served.length) await applyAction(db, served, "recall");
                    toast({ tone: "success", title: `#${r.o.number} رجع للمطعم: لسه ما اتسلمش للمندوب` });
                  }} className={cn("rounded-xl px-3 py-1.5 text-[14px] font-bold", sure === `back:${r.o.id}` ? "bg-warn text-white" : "border border-warn text-warn")}>{sure === `back:${r.o.id}` ? "دوس تاني للتأكيد: رجّعه" : "↩ تراجع: لسه ما استلمش"}</button>
                ) : null}
                <Select aria-label="المندوب" value={r.o.driverId ?? ""} disabled={r.stage === "road"} onChange={(e) => void assign(r.o, e.target.value)} options={[{ value: "", label: "من غير مندوب" }, ...drivers.map((x) => { const lv = cashLevel(walletFor(x.id).cash, rules.maxCash ?? 0); return { value: x.id, label: `${x.name}${lv === "over" ? " (يورّد الأول)" : ""}` }; })]} />
              </Card>
            )) : <Card><EmptyState compact icon={<Bike />} title="مفيش طلبات توصيل في المطبخ أو في الطريق" body="الطلب بيظهر هنا أول ما يدخل المطبخ." /></Card>}
          </div>
        </div>
      ) : tab === "drivers" ? (
        <div className="grid gap-3">
        {canEdit ? <div><NewDriverButton admin={admin} /></div> : null}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {drivers.length ? drivers.map((x) => {
            const dd = driverOf(x);
            const l = locOf(locations, dd.memberId);
            const m = l ? ago(l.at) : null;
            const theirs = live.filter((r) => r.o.driverId === x.id);
            return (
              <Card key={x.id} className="grid gap-3 p-4">
                {/* بطاقة المندوب (Saqr 2026-12-04): الاسم واللقب والرقم واضحين */}
                <div className="flex items-start gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Bike className="size-6" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[18px] font-black leading-tight">{x.name}</div>
                    {dd.title ? <div className="mt-0.5 truncate text-[14.5px] font-semibold text-ink-2">{dd.title}</div> : null}
                  </div>
                  {canEdit ? <DriverActions d={x} admin={admin} /> : null}
                </div>
                {dd.phone ? (
                  <a href={`tel:${dd.phone}`} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-[19px] font-bold text-primary">
                    <Phone className="size-5" /><span className="num tracking-wide" dir="ltr">{dd.phone}</span>
                  </a>
                ) : <div className="flex h-12 items-center justify-center rounded-xl border border-dashed border-line text-[13.5px] text-muted">مفيش رقم متسجل</div>}
                {(() => {
                  const w = walletFor(x.id);
                  const lv = cashLevel(w.cash, rules.maxCash ?? 0);
                  return w.cash > 0 ? <div className={cn("flex justify-between rounded-xl px-3 py-1.5 text-[14px] font-bold", lv === "over" ? "bg-danger-soft text-danger" : lv === "near" ? "bg-warn-soft" : "bg-surface-2")}><span>💵 معاه كاش{lv === "over" ? " (فوق الحد)" : ""}</span><span className="num">{money(w.cash)}</span></div> : null;
                })()}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] text-ink-2">{theirs.length ? theirs.map((r) => `#${r.o.number} ${STAGE_LABEL[r.stage]}`).join(" · ") : "فاضي"}</span>
                  <Badge tone={!dd.memberId ? "neutral" : m == null ? "danger" : m >= rules.staleGpsMin ? "warn" : "ok"} dot>{!dd.memberId ? "مش مربوط بحساب دخول" : m == null ? "الموقع ما اتبعتش" : m >= rules.staleGpsMin ? `آخر موقع من ${m} د` : "الموقع شغال"}</Badge>
                </div>
              </Card>
            );
          }) : <Card className="sm:col-span-2 lg:col-span-3"><EmptyState compact icon={<Users />} title="مفيش مندوبين" body={[
            d.hidden.otherBranch ? `في ${d.hidden.otherBranch} مندوب متسجلين على فرع تاني، غيّر الفرع من فوق أو عدّل فرعهم.` : "",
            d.hidden.inactive ? `في ${d.hidden.inactive} مندوب موقوفين.` : "",
            d.hidden.notDriver ? `في ${d.hidden.notDriver} متسجلين كمشرف مش مندوب.` : "",
            canEdit ? "ضيفهم من زرار «مندوب جديد»." : "ضيفهم من اعدادات التشغيل > التوصيل.",
          ].filter(Boolean).join(" ")} /></Card>}
        </div>
        {canEdit ? <DriversAdminLayer admin={admin} /> : null}
        </div>
      ) : (
        <Card>
          <CardHeader icon={<BarChart3 />} title="تقرير المندوبين" subtitle={`متوسط وقت الطريق من الاستلام للتسليم، والمتأخر بعد ${rules.lateRoadMin} دقيقة`} />
          <div className="px-5 pb-2"><Segmented label="الفترة" value={days} onChange={setDays} options={[{ value: "1", label: "النهارده" }, { value: "7", label: "7 أيام" }, { value: "30", label: "30 يوم" }]} /></div>
          <div className="overflow-x-auto px-5 pb-5">
            <table className="w-full min-w-[760px] text-[14px]">
              <thead className="text-muted"><tr><th className="py-2 text-start">المندوب</th><th className="text-start">الطلبات</th><th className="text-start">اتسلم</th><th className="text-start">متوسط الطريق</th><th className="text-start">متأخر</th><th className="text-start">فواتير معه مش مدفوعة</th><th className="text-start">الخدمة المحصلة من المطعم</th><th className="text-start">بدل التوصيل</th><th className="text-start">تقييم الزبائن</th></tr></thead>
              <tbody>
                {drivers.map((x) => {
                  const r = driverReport(rows.map((y) => y.o), x.id, rules);
                  const m = money2(x);
                  return <tr key={x.id} className="border-t border-line"><td className="py-2 font-semibold">{x.name}</td><td className="num">{r.orders}</td><td className="num">{r.delivered}</td><td className="num">{r.avgRoad != null ? `${r.avgRoad} د` : "—"}</td><td className={cn("num", r.late && "font-bold text-danger")}>{r.late}</td><td className={cn("num", m.unpaid > 0 && "font-bold text-brass-text")}>{m.unpaid ? `${money(m.unpaid)} (${m.unpaidN})` : "—"}</td><td className="num">{m.taken ? money(m.taken) : "—"}</td><td className="num">{(() => { const a = allowanceFor(allowanceOf(driverOf(x).allowance), rows.filter((y) => y.o.driverId === x.id && y.o.dispatch?.deliveredAt).map((y) => ({ deliveredAt: y.o.dispatch!.deliveredAt!, to: customerPoint(y.o) })), shop); return a ? money(a) : "—"; })()}</td><td className="num">{(() => { const ids = new Set(rows.filter((y) => y.o.driverId === x.id).map((y) => y.o.id)); const fs = feedback.filter((f) => f.orderId && ids.has(f.orderId)); return fs.length ? `${(fs.reduce((a, f) => a + f.stars, 0) / fs.length).toFixed(1)} ★ (${fs.length})` : "—"; })()}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          {canEdit ? <div className="px-5 pb-5"><AllowancePost drivers={drivers} shop={shop} /></div> : null}
        </Card>
      )}
      {tab === "report" ? <DeliveryReports orders={rows.map((r) => r.o)} drivers={drivers} lateMin={rules.lateRoadMin + 20} feedback={feedback} /> : null}
    </div>
  );
}
