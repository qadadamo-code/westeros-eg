/**
 * المخازن ← هينتهي قريب (Saqr 2026-12-12, suggestion 1): per warehouse, what expires today, tomorrow and within 3
 * days, worked out from the batch dates; the lot to take first is marked «اصرف الأول».
 */
import { useMemo, useState } from "react";
import { AlarmClock, ArrowDownToLine, CalendarX2, Trash2, CheckCircle2, Clock, Hourglass, Warehouse as WarehouseIcon } from "lucide-react";
import { useLive } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, EmptyState, Select, Skeleton } from "@/ui";
import { cn } from "@/lib/cn";
import { fmtDay, lineUnit, num, toLine } from "../lib";
import { useCc, type Cc } from "../useCc";
import { whName } from "./Moves";
import { WasteDialog } from "./Waste";
import { useArea } from "../useAccess";
import { addDays, daysLeft, EXPIRY_STATE, expiryState, firstOut, lotsLeft, lotsOf, type ExpiryState, type Lot } from "./expiry";

export const todayCairo = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/** what is left of every batch in every warehouse, live */
export function useLots(cc: Cc) {
  const requests = useLive("stockRequests").data;
  const batches = useLive("mfgBatches", { orderBy: [{ field: "madeAt", dir: "desc" }], limit: 1500 });
  const lots = useMemo(() => lotsLeft(lotsOf(batches.data, requests, cc.itemById, cc.levels), cc.levels), [batches.data, requests, cc.itemById, cc.levels]);
  return { lots, loading: batches.loading };
}

const ORDER: ExpiryState[] = ["expired", "today", "tomorrow", "soon"];
const ICON: Record<ExpiryState, JSX.Element> = { expired: <CalendarX2 />, today: <AlarmClock />, tomorrow: <Clock />, soon: <Hourglass />, ok: <CheckCircle2 /> };

export default function Expiry() {
  const cc = useCc();
  const { lots, loading } = useLots(cc);
  const today = todayCairo();
  const [wh, setWh] = useState("");
  const [only, setOnly] = useState<ExpiryState | "">("");
  const area = useArea();
  const [waste, setWaste] = useState<Lot | null>(null);
  const rows = useMemo(() => {
    const view = new Set(cc.viewWarehouses.map((l) => l.id));
    return lots
      .filter((l) => view.has(l.locationId) && (!wh || l.locationId === wh) && l.expires)
      .map((l) => ({ ...l, state: expiryState(l.expires, today) }))
      .filter((l) => l.state !== "ok")
      .sort((a, b) => (a.expires ?? "").localeCompare(b.expires ?? ""));
  }, [lots, cc.viewWarehouses, wh, today]);
  const count = (s: ExpiryState) => rows.filter((r) => r.state === s).length;
  const shown = only ? rows.filter((r) => r.state === only) : rows;
  const byWh = useMemo(() => {
    const m = new Map<string, typeof shown>();
    for (const r of shown) m.set(r.locationId, [...(m.get(r.locationId) ?? []), r]);
    return [...m.entries()];
  }, [shown]);
  if (loading) return <Skeleton className="h-96" rounded="rounded-[20px]" />;
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ORDER.map((s) => (
          <button key={s} type="button" onClick={() => setOnly((v) => (v === s ? "" : s))} aria-pressed={only === s}
            className={cn("sf-card flex items-center gap-3 rounded-[22px] border p-4 text-start transition-all hover:-translate-y-0.5", only === s ? "border-2" : "border-line")}
            style={only === s ? { borderColor: EXPIRY_STATE[s].color } : undefined}>
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl text-white [&_svg]:size-5" style={{ background: EXPIRY_STATE[s].color }}>{ICON[s]}</span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-muted">{EXPIRY_STATE[s].label}</span>
              <span className="num block text-[26px] font-bold leading-tight">{count(s)}</span>
            </span>
          </button>
        ))}
      </div>
      <Card>
        <CardHeader icon={<AlarmClock />} title="هينتهي قريب" subtitle="محسوب من تواريخ التشغيلات والخامات. «اصرف الأول» = التشغيلة اللي لازم تطلع قبل غيرها من نفس الصنف."
          action={<div className="w-36 sm:w-56"><Select aria-label="المخزن" value={wh} onChange={(e) => setWh(e.target.value)} options={[{ value: "", label: "كل المخازن" }, ...cc.viewWarehouses.map((l) => ({ value: l.id, label: whName(cc, l) }))]} /></div>} />
        <div className="grid gap-4 px-5 pb-5">
          {byWh.length ? byWh.map(([locId, list]) => {
            const loc = cc.locations.find((l) => l.id === locId);
            return (
              <section key={locId} className="grid gap-2">
                <h4 className="flex items-center gap-2 text-[14px] font-bold"><WarehouseIcon className="size-4 text-brass-text" />{loc ? whName(cc, loc) : "—"}<span className="num text-[12.5px] font-normal text-muted">· {list.length}</span></h4>
                <ul className="grid gap-2">
                  {list.map((r) => <LotRow key={r.key} cc={cc} lot={r} state={r.state} today={today} first={firstOut(lots, r.itemId, r.locationId)?.key === r.key} onWaste={area.add && r.state === "expired" ? () => setWaste(r) : undefined} />)}
                </ul>
              </section>
            );
          }) : (
            <EmptyState compact icon={<CheckCircle2 />} title={only ? `مفيش حاجة «${EXPIRY_STATE[only].label}»` : "مفيش حاجة هتنتهي في الـ 3 أيام الجاية"} body="أي تشغيلة أو خامة قربت تنتهي هتظهر هنا بلونها." />
          )}
        </div>
      </Card>
      {/* «سجّل هالك» على الصنف المنتهي (Saqr 2026-12-28): الهالك بيفتح جاهز بالصنف والكمية والسبب */}
      {waste ? (() => {
        const item = cc.itemById.get(waste.itemId);
        return <WasteDialog cc={cc} locationId={waste.locationId} onClose={() => setWaste(null)} preset={{ itemId: waste.itemId, qty: item ? toLine(waste.left, item) : waste.left, reason: "expired" }} />;
      })() : null}
    </div>
  );
}

function LotRow({ cc, lot, state, today, first, onWaste }: { cc: Cc; lot: Lot; state: ExpiryState; today: string; first: boolean; onWaste?: () => void }) {
  const item = cc.itemById.get(lot.itemId);
  const d = lot.expires ? daysLeft(lot.expires, today) : null;
  const left = d == null ? "" : d < 0 ? `انتهى من ${-d} يوم` : d === 0 ? "آخر يوم النهارده" : d === 1 ? "باقي يوم" : `باقي ${d} أيام`;
  return (
    // على الموبايل (Saqr 2026-12-26): الاسم والشارات فوق، وتحتهم الكمية والتاريخ، من غير ما الكلام يركب على بعضه
    <li className="relative grid gap-1.5 overflow-hidden rounded-2xl border border-line bg-surface py-2.5 pe-3 ps-5">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1.5" style={{ background: EXPIRY_STATE[state].color }} />
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold">{item?.name.ar ?? "—"}</span>
          <span className="block truncate text-[12px] text-muted">{lot.batchId ? "تشغيلة" : "خامة"} <bdi className="num">{lot.number}</bdi> · دخل <span className="num">{fmtDay(lot.at.slice(0, 10))}</span></span>
        </span>
        <span className="flex shrink-0 flex-wrap justify-end gap-1">
          <Badge tone={EXPIRY_STATE[state].tone}>{EXPIRY_STATE[state].label}</Badge>
          {first ? <Badge tone="brass" icon={<ArrowDownToLine />}>اصرف الأول</Badge> : null}
        </span>
      </span>
      <span className="flex items-end justify-between gap-3 border-t border-line pt-1.5">
        <span className="num text-[15px] font-bold">{item ? `${num(toLine(lot.left, item))} ${lineUnit(item).label}` : num(lot.left)}</span>
        <span className="text-end leading-tight">
          <span className="num block text-[13px] font-semibold">{fmtDay(lot.expires)}</span>
          <span className="block text-[12px] text-muted">{left}</span>
        </span>
      </span>
      {onWaste ? <Button size="sm" variant="danger-soft" className="justify-self-start" icon={<Trash2 />} onClick={onWaste}>سجّل هالك</Button> : null}
    </li>
  );
}

/** a line in a send / issue screen: «ابعت تشغيلة رقم كذا الأول» */
export function FirstOutHint({ cc, lots, itemId, locationId }: { cc: Cc; lots: Lot[]; itemId: string; locationId: string | null | undefined }) {
  if (!locationId) return null;
  const f = firstOut(lots, itemId, locationId);
  if (!f || !f.batchId) return null;
  const s = expiryState(f.expires, todayCairo());
  const item = cc.itemById.get(itemId);
  return (
    <span className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold" style={{ color: EXPIRY_STATE[s === "ok" ? "soon" : s].color }}>
      <ArrowDownToLine className="size-3.5" />ابعت تشغيلة {f.number} الأول{f.expires ? ` (تنتهي ${fmtDay(f.expires)})` : ""}{item ? ` · فيها ${num(toLine(f.left, item))}` : ""}
    </span>
  );
}

export const soonWindow = (today: string) => addDays(today, 3);
