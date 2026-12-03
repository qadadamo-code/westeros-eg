/**
 * شاشة مشرف المندوبين (Saqr 2026-12-02): خريطة فيها الفرع والمندوبين والزباين، الطلبات من وقت ما تدخل المطبخ بمرحلتها ووقتها
 * والمتأخر بالأحمر حسب اعدادات التشغيل > التوصيل، تعيين المندوب، حالة المندوبين، وتقرير لكل مندوب.
 */
import { lazy, Suspense, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, Bike, Map as MapIcon, Phone, Users } from "lucide-react";
import { useDb } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { Badge, Card, CardHeader, EmptyState, Segmented, Select, Skeleton, Tabs, useToast } from "@/ui";
import type { MapPin } from "@/modules/delivery/map/DeliveryMap";
import { driverOf } from "../finance/delivery";
import { customerPoint, driverReport, LATE_LABEL } from "./rules";
import { locOf, STAGE_LABEL, useDispatch } from "./useDispatch";
import { assignDriver } from "./ops";
import { useMay } from "../useAccess";
import { DriverActions, DriversAdminLayer, NewDriverButton, useDriversAdmin } from "./DriversAdmin";

const DeliveryMap = lazy(() => import("@/modules/delivery/map/DeliveryMap"));
const money = (u: number) => formatMoney(u as Units, { lang: "ar" });

export default function SupervisorPage() {
  const [tab, setTab] = useState<"live" | "drivers" | "report">("live");
  const [days, setDays] = useState<"1" | "7" | "30">("1");
  const d = useDispatch(tab === "report" ? Number(days) : 1);
  const db = useDb();
  const { toast } = useToast();
  const { rows, drivers, locations, rules, shop, now } = d;
  const live = rows.filter((r) => r.stage !== "new" && r.stage !== "delivered").sort((a, b) => Number(!!b.late) - Number(!!a.late) || a.o.openedAt.localeCompare(b.o.openedAt));
  const ago = (iso: string) => Math.floor((now - Date.parse(iso)) / 60_000);
  const [sel, setSel] = useState<string | null>(null);
  const may = useMay();
  const canEdit = may("dispatch", "edit");
  const admin = useDriversAdmin();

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

  const assign = async (o: (typeof rows)[number]["o"], id: string) => {
    try {
      await assignDriver(db, o, id || null);
    } catch (e) {
      toast({ tone: "error", title: "تعذر التعيين", description: String((e as Error)?.message ?? e) });
    }
  };
  const lateCount = live.filter((r) => r.late).length;

  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold">مشرف المندوبين</h1>
        {lateCount ? <Badge tone="danger" icon={<AlertTriangle />}>{lateCount} متأخر</Badge> : null}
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
                  </span>
                </div>
                <div className="text-[13px] text-ink-2">{[r.o.delivery?.address, r.o.delivery?.area].filter(Boolean).join(" · ") || "—"} · <span className="num">{money(r.due)}</span></div>
                <Select aria-label="المندوب" value={r.o.driverId ?? ""} disabled={r.stage === "road"} onChange={(e) => void assign(r.o, e.target.value)} options={[{ value: "", label: "من غير مندوب" }, ...drivers.map((x) => ({ value: x.id, label: x.name }))]} />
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
              <Card key={x.id} className="grid gap-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{x.name}</span>
                  {canEdit ? <DriverActions d={x} admin={admin} /> : null}
                  <Badge tone={!dd.memberId ? "neutral" : m == null ? "danger" : m >= rules.staleGpsMin ? "warn" : "ok"} dot>{!dd.memberId ? "مش مربوط بحساب دخول" : m == null ? "الموقع ما اتبعتش" : m >= rules.staleGpsMin ? `آخر موقع من ${m} د` : "الموقع شغال"}</Badge>
                </div>
                <div className="text-[13px] text-ink-2">{theirs.length ? theirs.map((r) => `#${r.o.number} ${STAGE_LABEL[r.stage]}`).join(" · ") : "فاضي"}</div>
                {dd.phone ? <a href={`tel:${dd.phone}`} className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-primary"><Phone className="size-4" /><span dir="ltr">{dd.phone}</span></a> : null}
              </Card>
            );
          }) : <Card className="sm:col-span-2 lg:col-span-3"><EmptyState compact icon={<Users />} title="مفيش مندوبين" body={canEdit ? "ضيفهم من زرار «مندوب جديد»." : "ضيفهم من اعدادات التشغيل > التوصيل."} /></Card>}
        </div>
        {canEdit ? <DriversAdminLayer admin={admin} /> : null}
        </div>
      ) : (
        <Card>
          <CardHeader icon={<BarChart3 />} title="تقرير المندوبين" subtitle={`متوسط وقت الطريق من الاستلام للتسليم، والمتأخر بعد ${rules.lateRoadMin} دقيقة`} />
          <div className="px-5 pb-2"><Segmented label="الفترة" value={days} onChange={setDays} options={[{ value: "1", label: "النهارده" }, { value: "7", label: "7 أيام" }, { value: "30", label: "30 يوم" }]} /></div>
          <div className="overflow-x-auto px-5 pb-5">
            <table className="w-full text-[14px]">
              <thead className="text-muted"><tr><th className="py-2 text-start">المندوب</th><th className="text-start">الطلبات</th><th className="text-start">اتسلم</th><th className="text-start">متوسط الطريق</th><th className="text-start">متأخر</th></tr></thead>
              <tbody>
                {drivers.map((x) => {
                  const r = driverReport(rows.map((y) => y.o), x.id, rules);
                  return <tr key={x.id} className="border-t border-line"><td className="py-2 font-semibold">{x.name}</td><td className="num">{r.orders}</td><td className="num">{r.delivered}</td><td className="num">{r.avgRoad != null ? `${r.avgRoad} د` : "—"}</td><td className={cn("num", r.late && "font-bold text-danger")}>{r.late}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
