/**
 * رحلات التوريد — شاشة سواق التوريد (Saqr 2026-12-28): the trips assigned to me. Before leaving I count the load (and
 * photograph it when asked), then the location is shared while on the road, and the branch types the code shown here.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, MapPin, PackageCheck, Truck } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo, useScope } from "@/data/hooks";
import type { StockRequest } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, EmptyState, Input, useToast } from "@/ui";
import { useRiderGps } from "@/modules/delivery/useRiderGps";
import { haversineKm } from "@/modules/delivery/geo";
import { fmtAt, num, requestOpen } from "../lib";
import { memberCan } from "../perms";
import { useCc } from "../useCc";
import { uploadTaskPhoto } from "../tasks/photo";
import { loadTrip, markStop, STAGE_LABEL, transportOf, tripStage } from "./transport";

const GPS_TEXT = { off: "الموقع مقفول", waiting: "بيدور على الموقع…", sharing: "موقعك واصل للإدارة", denied: "اسمح للموقع من إعدادات الموبايل", unavailable: "الموقع مش متاح" } as const;

export default function Trips() {
  const cc = useCc();
  const db = useDb();
  const { staff } = useSession();
  const cfg = transportOf(cc.lists);
  const all = useLive("stockRequests", { where: { kind: "supply" }, orderBy: [{ field: "at", dir: "desc" }], limit: 1000 }).data;
  const mine = useMemo(() => all.filter((r) => r.trip?.driverId === staff?.id && requestOpen(r)), [all, staff?.id]);
  const done = useMemo(() => all.filter((r) => r.trip?.driverId === staff?.id && tripStage(r) === "handed").slice(0, 10), [all, staff?.id]);
  const road = mine.filter((r) => tripStage(r) === "road");
  // the location is shared while a load is on the road
  const { state, last } = useRiderGps(db, staff?.id ?? null, cfg.gps && road.length > 0, true);
  // واقف: no move of 60 m for stopMin minutes marks the trips; moving again clears it
  const anchor = useRef<{ lat: number; lng: number; at: number } | null>(null);
  useEffect(() => {
    if (!last || !road.length) { anchor.current = null; return; }
    const a = anchor.current;
    if (!a || haversineKm(a, last) * 1000 > 60) {
      anchor.current = { lat: last.lat, lng: last.lng, at: last.at };
      for (const r of road) if (r.trip?.stopSince) void markStop(db, r, null).catch(() => undefined);
      return;
    }
    if (last.at - a.at >= cfg.stopMin * 60_000) for (const r of road) if (!r.trip?.stopSince) void markStop(db, r, new Date(a.at).toISOString()).catch(() => undefined);
  }, [last, road, db, cfg.stopMin]);
  if (!memberCan(staff, cc.lists, "supply.drive") && staff?.role !== "owner") {
    return <EmptyState icon={<Truck />} title="الشاشة دي لسواقين التوريد" body="الإدارة تفعّل «سواق توريد» على دورك من المستخدمين ← الأدوار" />;
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">رحلاتي</h2>
        {cfg.gps && road.length ? <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold", state === "sharing" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}><MapPin className="size-4" />{GPS_TEXT[state]}</span> : null}
      </div>
      {!cc.lists.supplyTransport?.on ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">رقابة السواق مقفولة من اعدادات التشغيل ← المخازن ← التوريد والنقل.</p> : null}
      {mine.length ? mine.map((r) => <TripItem key={r.id} r={r} />) : <EmptyState icon={<Truck />} title="مفيش رحلات دلوقتي" body="أول ما أمين المخزن يبعت طلب توريد عليك هيظهر هنا" />}
      {done.length ? (
        <Card className="p-3">
          <h3 className="mb-2 text-[14px] font-bold text-muted">آخر رحلات اتسلّمت</h3>
          <ul className="grid gap-1 text-[13.5px]">{done.map((r) => <li key={r.id} className="flex justify-between gap-2"><span>طلب {r.number} · {cc.branchName(r.branchId ?? "")}</span><span className="num text-muted">{r.trip?.handedAt ? fmtAt(r.trip.handedAt) : ""}</span></li>)}</ul>
        </Card>
      ) : null}
    </div>
  );
}

function TripItem({ r }: { r: StockRequest }) {
  const cc = useCc();
  const db = useDb();
  const repo = useRepo();
  const { restaurantId } = useScope();
  const { staff } = useSession();
  const { toast } = useToast();
  const cfg = transportOf(cc.lists);
  const stage = tripStage(r);
  const lines = r.lines.filter((l) => (l.sentQty ?? 0) > 0 && l.receivedQty == null);
  const [count, setCount] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const from = [...new Set(lines.map((l) => l.locationId).filter(Boolean))].map((id) => cc.locations.find((x) => x.id === id)?.name.ar).filter(Boolean).join("، ");
  const pick = async (f: File | undefined) => {
    if (!f || !restaurantId) return;
    const res = await uploadTaskPhoto(repo, restaurantId, f);
    if ("error" in res) toast({ tone: "error", title: res.error }); else setPhoto(res.photo);
  };
  const load = async () => {
    setBusy(true);
    try {
      await loadTrip(db, r, staff, Object.fromEntries(lines.map((l) => [l.itemId, count[l.itemId] === undefined || count[l.itemId] === "" ? NaN : Number(count[l.itemId])])), photo, cfg);
      toast({ tone: "success", title: "اتسجلت الحمولة. طريق السلامة" });
    } catch (e) {
      toast({ tone: "error", title: "ما اتسجلتش", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[16px] font-bold">طلب توريد {r.number}</span>
        {stage ? <Badge tone={stage === "road" ? "brass" : "info"}>{STAGE_LABEL[stage]}</Badge> : null}
        <span className="ms-auto text-[13px] text-muted">من {from || "—"} ← <b className="text-ink">{cc.branchName(r.branchId ?? "")}</b></span>
      </div>
      {stage === "load" ? (
        <>
          <ul className="grid gap-2">
            {lines.map((l) => (
              <li key={l.itemId} className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-3 py-2">
                <span className="min-w-0 flex-1"><b>{l.name.ar}</b><span className="block text-[12.5px] text-muted">{cfg.countAtLoad ? "عدّ واكتب اللي استلمته" : `المرسل ${num(l.sentQty ?? 0)} ${l.unit}`}</span></span>
                {cfg.countAtLoad ? <Input aria-label={`عدد ${l.name.ar}`} inputMode="decimal" dir="ltr" wrapClassName="w-28" placeholder={l.unit} value={count[l.itemId] ?? ""} onChange={(e) => setCount((p) => ({ ...p, [l.itemId]: e.target.value.replace(/[^\d.]/g, "") }))} /> : null}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13.5px] font-semibold", photo ? "border-ok bg-ok-soft text-ok" : "border-line")}>
              <Camera className="size-4" />{photo ? "اتصورت ✓" : cfg.loadPhoto ? "صوّر الحمولة (إجباري)" : "صوّر الحمولة"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <Button className="ms-auto" icon={<PackageCheck />} loading={busy} disabled={(cfg.loadPhoto && !photo) || (cfg.countAtLoad && lines.some((l) => !count[l.itemId]))} onClick={load}>استلمت الحمولة</Button>
          </div>
        </>
      ) : (
        <>
          <ul className="grid gap-1 text-[14px]">{lines.map((l) => <li key={l.itemId} className="flex justify-between"><span>{l.name.ar}</span><span className="num">{num(r.trip?.loaded?.[l.itemId] ?? l.sentQty ?? 0)} {l.unit}</span></li>)}</ul>
          {cfg.code ? (
            <div className="grid place-items-center gap-1 rounded-2xl bg-ink py-4 text-surface">
              <span className="text-[13px] opacity-80">كود التسليم: اديه للفرع وقت الاستلام</span>
              <span className="num text-[40px] font-bold tracking-[0.4em]" dir="ltr">{r.trip?.code}</span>
            </div>
          ) : <p className="inline-flex items-center gap-2 text-[13.5px] text-muted"><CheckCircle2 className="size-4" />الفرع هيأكد الاستلام من عنده</p>}
        </>
      )}
    </Card>
  );
}
