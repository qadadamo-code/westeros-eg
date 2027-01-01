/**
 * متابعة النقل (Saqr 2026-12-28): the supply drivers on the map, every open trip with its stage and time, and the
 * alerts: past the trip time, stopped too long, location silent.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Truck } from "lucide-react";
import { useLive } from "@/data/hooks";
import type { MapPin } from "@/modules/delivery/map/DeliveryMap";
import { cn } from "@/lib/cn";
import { Badge, Card, EmptyState, Skeleton } from "@/ui";
import { fmtAt, num, requestOpen } from "../lib";
import { useCc } from "../useCc";
import { STAGE_LABEL, transportOf, tripAlerts, tripStage } from "./transport";

const DeliveryMap = lazy(() => import("@/modules/delivery/map/DeliveryMap"));

export default function Transport() {
  const cc = useCc();
  const cfg = transportOf(cc.lists);
  const all = useLive("stockRequests", { where: { kind: "supply" }, orderBy: [{ field: "at", dir: "desc" }], limit: 1000 }).data;
  const locs = useLive("driverLocations").data;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const trips = useMemo(() => all.filter((r) => r.trip && requestOpen(r) && tripStage(r) !== "handed"), [all]);
  const fixOf = (driverId: string) => locs.find((l) => l.driverId === driverId) ?? null;
  const [sel, setSel] = useState<string | null>(null);
  const pins: MapPin[] = trips.filter((r) => tripStage(r) === "road").flatMap((r) => {
    const f = fixOf(r.trip!.driverId);
    if (!f) return [];
    const alerts = tripAlerts(r, cfg, f.at, now);
    return [{ id: r.id, lat: f.lat, lng: f.lng, kind: "rider" as const, label: `${r.trip!.driverName} · طلب ${r.number}`, tone: alerts.length ? "danger" as const : "brass" as const, heading: f.heading, stale: now - new Date(f.at).getTime() > 5 * 60_000 }];
  });
  if (!cfg.on) return <EmptyState icon={<Truck />} title="رقابة السواق مقفولة" body="شغّلها من التشغيل ← اعدادات التشغيل ← المخازن ← التوريد والنقل" />;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <Card className="overflow-hidden">
        {pins.length ? (
          <Suspense fallback={<Skeleton className="h-[420px]" />}>
            <DeliveryMap className="h-[420px] lg:h-[calc(100vh-260px)]" ariaLabel="خريطة سواقين التوريد" pins={pins} selectedId={sel} onSelect={setSel} fitKey={pins.length} />
          </Suspense>
        ) : <EmptyState icon={<Truck />} title="مفيش سواق في الطريق دلوقتي" body={cfg.gps ? "أول ما سواق يستلم حمولة موقعه هيظهر هنا" : "تتبع الموقع مقفول من الإعدادات"} />}
      </Card>
      <div className="grid content-start gap-2">
        <h2 className="text-[16px] font-bold">الرحلات المفتوحة <span className="num text-muted">({trips.length})</span></h2>
        {trips.length ? trips.map((r) => {
          const t = r.trip!, stage = tripStage(r)!;
          const f = fixOf(t.driverId);
          const alerts = tripAlerts(r, cfg, f?.at ?? null, now);
          const mins = t.loadedAt ? Math.floor((now - new Date(t.loadedAt).getTime()) / 60_000) : null;
          return (
            <button key={r.id} type="button" onClick={() => setSel(r.id)} className={cn("grid gap-1.5 rounded-2xl border p-3 text-start transition-colors", sel === r.id ? "border-brass bg-brass/10" : "border-line bg-surface hover:bg-surface-2", alerts.length && "border-danger/50")}>
              <span className="flex flex-wrap items-center gap-2">
                <b>{t.driverName}</b>
                <Badge tone={stage === "road" ? "brass" : "info"} size="sm">{STAGE_LABEL[stage]}</Badge>
                {mins != null ? <span className="num ms-auto text-[12.5px] text-muted">{num(mins)} دقيقة</span> : null}
              </span>
              <span className="text-[13px] text-muted">طلب {r.number} ← {cc.branchName(r.branchId ?? "")} · اتعيّن {fmtAt(t.assignedAt)}</span>
              {alerts.map((a) => <span key={a.kind} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-danger"><AlertTriangle className="size-4" />{a.text}</span>)}
            </button>
          );
        }) : <p className="text-[13.5px] text-muted">مفيش رحلات مفتوحة.</p>}
      </div>
    </div>
  );
}
