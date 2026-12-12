/**
 * اعدادات التشغيل ← التوصيل ← حدود المناطق (Saqr 2026-12-12): نرسم حدود كل منطقة توصيل على الخريطة (شكل حر أو دايرة)،
 * وموقع الأونلاين بيعرف منطقة الزبون من اللوكيشن بتاعه وعليها الرسوم والوقت وأقل طلب.
 * بيحفظ الشكل بس (geometry) على المنطقة نفسها؛ الأسعار والأسماء من جدول «مناطق التوصيل».
 */
import { useMemo, useRef, useState } from "react";
import { Circle, Crosshair, Hexagon, Save, Trash2, Undo2 } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { DeliveryZoneRow, LatLng, ZoneGeometry } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Input, Segmented, useToast } from "@/ui";
import { areaKm2, inGeometry } from "@/modules/delivery/geo";
import { deliverySettings } from "@/modules/delivery/settings";
import { DeliveryMap, type MapHandle } from "@/modules/delivery/map/DeliveryMap";

const COLORS = ["#0d5a53", "#c2412d", "#2f6f9f", "#a8700c", "#6b4fa0", "#1d7f4a", "#9a3b6b", "#b5527a", "#3d7d8c"];
const colorOf = (z: DeliveryZoneRow, i: number) => (z.color && z.color !== "#0d5a53" ? z.color : COLORS[i % COLORS.length]);
const fmtFee = (u: number) => `${Math.round(u / 1000) / 100}`;

export function ZonesMap({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const zones = useLive("deliveryZones", { orderBy: [{ field: "sort" }] }).data;
  const settings = useLive("settings").data[0];
  const origin = deliverySettings(settings).origin;
  const [selId, setSelId] = useState<string | null>(null);
  const [geo, setGeo] = useState<ZoneGeometry | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<"polygon" | "ring" | "test">("polygon");
  const [test, setTest] = useState<{ p: LatLng; names: string[] } | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const mapRef = useRef<MapHandle>(null);

  const sel = zones.find((z) => z.id === selId) ?? null;
  const drawn = zones.filter((z) => z.geometry).length;
  const choose = (z: DeliveryZoneRow) => {
    if (dirty && !window.confirm("فيه رسم مش محفوظ، تسيبه؟")) return;
    setSelId(z.id);
    setGeo(z.geometry);
    setDirty(false);
    if (z.geometry && tool !== "test") setTool(z.geometry.kind);
    if (z.geometry) setTimeout(() => mapRef.current?.fit(), 50);
  };
  const change = (g: ZoneGeometry | null) => { setGeo(g); setDirty(true); };
  const points = geo?.kind === "polygon" ? geo.points : [];

  const pick = (p: LatLng) => {
    if (tool === "test") {
      const hit = zones.filter((z) => z.active && inGeometry(p, z.geometry)).map((z) => z.name.ar);
      setTest({ p, names: hit });
      return;
    }
    if (!sel || readOnly) return;
    if (tool === "ring") change({ kind: "ring", center: p, radiusKm: geo?.kind === "ring" ? geo.radiusKm : 1 });
    else change({ kind: "polygon", points: [...points, p] });
  };
  const movePoint = (i: number, p: LatLng) => change({ kind: "polygon", points: points.map((x, k) => (k === i ? p : x)) });

  const shapes = useMemo(() => {
    const others = zones
      .map((z, i) => ({ z, i }))
      .filter(({ z }) => z.geometry && z.id !== selId)
      .map(({ z, i }) => ({ id: z.id, geometry: z.geometry!, color: colorOf(z, i), label: z.name.ar, dim: !z.active || !!sel }));
    const mine = sel && geo && (geo.kind === "ring" || geo.points.length > 2) ? [{ id: sel.id, geometry: geo, color: colorOf(sel, zones.indexOf(sel)), label: sel.name.ar, dim: false }] : [];
    return [...others, ...mine];
  }, [zones, sel, selId, geo]);

  const valid = !geo || (geo.kind === "ring" ? geo.radiusKm > 0 : geo.points.length >= 3);
  const save = async () => {
    if (!sel || !valid) return;
    setBusy(true);
    try {
      await db.update("deliveryZones", sel.id, { geometry: geo });
      await db.audit("delivery.zone_shape", "deliveryZones", sel.id, { kind: geo?.kind ?? null });
      setDirty(false);
      toast({ tone: "success", title: geo ? `حدود ${sel.name.ar} اتحفظت` : `اتشالت حدود ${sel.name.ar}` });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const shown = zones.filter((z) => !q.trim() || z.name.ar.includes(q.trim()));
  const pins = [{ id: "kitchen", kind: "kitchen" as const, lat: origin.lat, lng: origin.lng, label: "المطعم" }, ...(test ? [{ id: "test", kind: "door" as const, lat: test.p.lat, lng: test.p.lng, label: "موقع تجربة" }] : [])];

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="grid content-start gap-2 p-3">
        <p className="text-[13px] text-muted">اختار المنطقة وارسم حدودها على الخريطة. موقع الأونلاين بيعرف منطقة الزبون من اللوكيشن بتاعه وبيحسب الرسوم لوحده. المناطق اللي من غير حدود بتفضل في القائمة يختار منها الزبون بإيده.</p>
        <div className="flex items-center gap-2">
          <Badge tone={drawn === zones.length && zones.length ? "ok" : "neutral"}>{`${drawn} من ${zones.length} مرسومة`}</Badge>
        </div>
        <Input label="بحث" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="grid max-h-[60vh] gap-1 overflow-y-auto">
          {shown.map((z) => (
            <li key={z.id}>
              <button type="button" onClick={() => choose(z)} className={cn("flex w-full items-center gap-2.5 rounded-xl border bg-surface px-2.5 py-2 text-start", selId === z.id ? "border-primary ring-2 ring-primary/20" : "border-line hover:border-line-strong", !z.active && "opacity-60")}>
                <span className="size-3 shrink-0 rounded-full" style={{ background: colorOf(z, zones.indexOf(z)) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{z.name.ar}</span>
                  <span className="block text-[11.5px] text-muted">{z.geometry ? (z.geometry.kind === "ring" ? `دايرة ${z.geometry.radiusKm.toFixed(1)} كم` : `${z.geometry.points.length} نقطة`) + ` · ${areaKm2(z.geometry).toFixed(1)} كم²` : "من غير حدود"}</span>
                </span>
                <span className="num text-[12.5px] font-bold">{fmtFee(z.fee)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!zones.length ? <p className="text-[13px] text-muted">ضيف المناطق الأول من «مناطق التوصيل».</p> : null}
      </Card>

      <div className="order-first grid content-start gap-2 xl:order-none">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-2">
          <Segmented
            size="sm"
            label="الأداة"
            value={tool}
            onChange={(t) => {
              setTool(t);
              if (t !== "test") setTest(null);
              if (t !== "test" && geo && geo.kind !== t) change(null);
            }}
            options={[
              { value: "polygon", label: "شكل حر", icon: <Hexagon /> },
              { value: "ring", label: "دايرة", icon: <Circle /> },
              { value: "test", label: "جرّب موقع", icon: <Crosshair /> },
            ]}
          />
          {tool === "test" ? (
            <span className="text-[13px] font-semibold">{test ? (test.names.length ? `المنطقة: ${test.names.join(" + ")}${test.names.length > 1 ? " (متداخلة)" : ""}` : "الموقع ده برا كل المناطق") : "اضغط على أي مكان في الخريطة تعرف منطقته"}</span>
          ) : !sel ? (
            <span className="text-[13px] text-muted">اختار منطقة من القائمة الأول</span>
          ) : tool === "polygon" ? (
            <>
              <span className="text-[12.5px] text-muted">{`${sel.name.ar}: اضغط على الخريطة تحط نقطة، واسحب النقط تعدّلها`}</span>
              <Button size="sm" variant="ghost" icon={<Undo2 />} disabled={!points.length || readOnly} onClick={() => change(points.length > 1 ? { kind: "polygon", points: points.slice(0, -1) } : null)}>تراجع</Button>
            </>
          ) : (
            <>
              <span className="text-[12.5px] text-muted">{`${sel.name.ar}: اضغط تحدد المركز`}</span>
              {geo?.kind === "ring" ? (
                <label className="flex items-center gap-2 text-[13px] font-semibold">
                  <input type="range" min={0.3} max={8} step={0.1} value={geo.radiusKm} disabled={readOnly} onChange={(e) => change({ ...geo, radiusKm: Number(e.target.value) })} className="w-36 accent-[var(--sf-primary)]" />
                  <span className="num w-16">{geo.radiusKm.toFixed(1)} كم</span>
                </label>
              ) : null}
            </>
          )}
          <span className="ms-auto flex gap-1.5">
            {sel && tool !== "test" && !readOnly ? (
              <>
                <Button size="sm" variant="ghost" className="text-danger" icon={<Trash2 />} disabled={!geo} onClick={() => change(null)}>امسح الرسم</Button>
                <Button size="sm" icon={<Save />} disabled={!dirty || !valid} loading={busy} onClick={save}>احفظ</Button>
              </>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => mapRef.current?.fit()}>اعرض الكل</Button>
          </span>
        </div>
        <DeliveryMap
          ref={mapRef}
          className="h-[460px] rounded-[22px] border border-line shadow-sf-sm xl:h-[min(72vh,700px)]"
          ariaLabel="خريطة حدود مناطق التوصيل"
          shapes={shapes}
          pins={pins}
          editPoints={tool === "polygon" && sel && !readOnly ? points : []}
          onEditPoint={movePoint}
          onPick={tool === "test" || (sel && !readOnly) ? pick : undefined}
          onShapeSelect={(id) => {
            if (tool === "test") return;
            const z = zones.find((x) => x.id === id);
            if (z) choose(z);
          }}
          center={origin}
          zoom={13}
          fitKey={drawn}
        />
      </div>
    </div>
  );
}
