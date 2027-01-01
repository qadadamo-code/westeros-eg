/**
 * المخازن ← الهالك (Saqr 2026-12-12, suggestion 3): «سجّل هالك» in three taps (the item, how much, why, a photo if
 * wanted) and the month's waste by reason, by item and by who recorded it.
 */
import { useMemo, useState } from "react";
import { itemHit } from "@/lib/codes";
import { AlertOctagon, Camera, CircleSlash, Clock3, Flame, PackageX, Plus, RotateCcw, Search, Trash2, TrendingUp, Undo2, User, Wallet, X } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { StockMove, WasteReason } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, Input, Select, StatTile, useToast } from "@/ui";
import { applyMoves } from "@/modules/inventory/stock";
import { readImage, wasteLabel } from "@/modules/inventory/bits";
import { uuid } from "@/lib/id";
import { fmtAt, lineUnit, num, toBaseQty, toLine } from "../lib";
import { useArea } from "../useAccess";
import { useCc, type Cc } from "../useCc";
import { DonutCard, ListCard, money } from "../summary/kit";
import { whName } from "./Moves";
import { todayCairo } from "./Expiry";

/** the reasons a person picks, each with its colour and picture */
export const REASONS: { id: WasteReason; label: string; icon: JSX.Element; color: string }[] = [
  { id: "expired", label: "انتهت صلاحيته", icon: <Clock3 />, color: "#c92a2a" },
  { id: "spoiled", label: "باظ / معطوب", icon: <PackageX />, color: "#862e9c" },
  { id: "burnt", label: "اتحرق", icon: <Flame />, color: "#e8590c" },
  { id: "dropped", label: "وقع", icon: <CircleSlash />, color: "#1971c2" },
  { id: "overproduction", label: "زيادة إنتاج", icon: <TrendingUp />, color: "#d4a72c" },
  { id: "returned_by_guest", label: "زبون رجّعه", icon: <Undo2 />, color: "#2b8a3e" },
  { id: "other", label: "سبب تاني", icon: <AlertOctagon />, color: "#495057" },
];
const colorOf = (r: WasteReason | null) => REASONS.find((x) => x.id === r)?.color ?? "#868e96";

const monthOf = (d: string) => d.slice(0, 7);
const monthStart = (m: string) => `${m}-01T00:00:00`;
const nextMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; };

export default function Waste() {
  const cc = useCc();
  const area = useArea();
  const [month, setMonth] = useState(() => monthOf(todayCairo()));
  const [add, setAdd] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const live = useLive("stockMoves", { where: { kind: "waste" }, gte: { at: new Date(monthStart(month)).toISOString() }, lte: { at: new Date(monthStart(nextMonth(month))).toISOString() }, orderBy: [{ field: "at", dir: "desc" }], limit: 2000 });
  const rows = useMemo(() => { const br = new Map(cc.locations.map((l) => [l.id, l.branchId])); return live.data.filter((m) => cc.inView(br.get(m.locationId))); }, [live.data, cc]);
  const value = (m: StockMove) => Math.abs(m.value);
  const total = rows.reduce((a, m) => a + value(m), 0);
  const group = (key: (m: StockMove) => string, label: (k: string) => string) => {
    const g = new Map<string, number>();
    for (const m of rows) g.set(key(m), (g.get(key(m)) ?? 0) + value(m));
    return [...g.entries()].map(([k, v]) => ({ key: k, label: label(k), value: v })).sort((a, b) => b.value - a.value);
  };
  const byReason = group((m) => m.reason ?? "other", (k) => wasteLabel(k as WasteReason, "ar"));
  const byItem = group((m) => m.itemId, (k) => cc.itemById.get(k)?.name.ar ?? "—");
  const byWho = group((m) => m.by ?? "", (k) => cc.memberById.get(k)?.name ?? "—");
  const months = useMemo(() => { const out: string[] = []; let m = monthOf(todayCairo()); for (let i = 0; i < 12; i++) { out.push(m); const [y, mo] = m.split("-").map(Number); m = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; } return out; }, []);
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-44"><Select aria-label="الشهر" value={month} onChange={(e) => setMonth(e.target.value)} options={months.map((m) => ({ value: m, label: m.split("-").reverse().join("/") }))} /></div>
        {area.add ? <Button size="lg" variant="danger" icon={<Trash2 />} onClick={() => setAdd(true)}>سجّل هالك</Button> : null}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="danger" icon={<Wallet />} label="قيمة الهالك" help="مجموع قيمة كل حركات الإتلاف في الفترة. قيمة كل حركة = الكمية × تكلفة الخامة وقتها (متوسط التكلفة)." value={<span className="num">{money(total)}</span>} sub={`${rows.length} مرة`} />
        <StatTile index={1} tone="warn" icon={<AlertOctagon />} label="أكتر سبب" help="السبب اللي مجموع قيمة الهالك بتاعه أعلى في الفترة." value={byReason[0]?.label ?? "—"} sub={byReason[0] ? money(byReason[0].value) : ""} />
        <StatTile index={2} tone="brass" icon={<PackageX />} label="أكتر صنف" help="الصنف اللي مجموع قيمة هالكه أعلى في الفترة." value={<span className="truncate">{byItem[0]?.label ?? "—"}</span>} sub={byItem[0] ? money(byItem[0].value) : ""} />
        <StatTile index={3} tone="info" icon={<User />} label="أكتر حد سجّل" help="الموظف اللي سجل هالك بأعلى قيمة في الفترة." value={<span className="truncate">{byWho[0]?.label ?? "—"}</span>} sub={byWho[0] ? money(byWho[0].value) : ""} />
      </div>
      <div className="sf-masonry">
        <DonutCard icon={<AlertOctagon />} title="الهالك حسب السبب" rows={byReason} format={money} empty="مفيش هالك الشهر ده." />
        <ListCard icon={<PackageX />} title="الهالك حسب الصنف" rows={byItem.slice(0, 10).map((r) => ({ ...r, tone: "var(--sf-danger)" }))} format={money} empty="مفيش هالك الشهر ده." />
        <ListCard icon={<User />} title="الهالك حسب الموظف" subtitle="اللي سجّل الهالك (الشيف أو أمين المخزن)" rows={byWho.slice(0, 10)} format={money} empty="مفيش هالك الشهر ده." />
        <Card>
          <CardHeader icon={<RotateCcw />} title="آخر الهالك" />
          <ul className="grid gap-1.5 px-5 pb-5">
            {rows.slice(0, 12).map((m) => {
              const it = cc.itemById.get(m.itemId);
              return (
                <li key={m.id} className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface py-2 pe-3 ps-4">
                  <span aria-hidden className="absolute inset-y-0 start-0 w-1" style={{ background: colorOf(m.reason) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{it?.name.ar ?? "—"} <span className="num font-normal text-muted">· {it ? `${num(toLine(Math.abs(m.qty), it))} ${lineUnit(it).label}` : num(Math.abs(m.qty))}</span></span>
                    <span className="block truncate text-[12px] text-muted">{wasteLabel(m.reason, "ar")} · {cc.memberById.get(m.by ?? "")?.name ?? "—"} · <span className="num">{fmtAt(m.at)}</span>{m.note ? ` · ${m.note}` : ""}</span>
                  </span>
                  {m.photo ? <button type="button" aria-label="الصورة" onClick={() => setPhoto(m.photo)} className="size-10 shrink-0 overflow-hidden rounded-lg border border-line"><img src={m.photo} alt="" className="size-full object-cover" /></button> : null}
                  <span className="num text-[13.5px] font-bold text-danger">{money(value(m))}</span>
                </li>
              );
            })}
            {rows.length ? null : <EmptyState compact icon={<Trash2 />} title="مفيش هالك الشهر ده" body="سجّل أي حاجة اتحرقت أو انتهت أو وقعت من زرار «سجّل هالك»." />}
          </ul>
        </Card>
      </div>
      {add ? <WasteDialog cc={cc} onClose={() => setAdd(false)} /> : null}
      {photo ? <Dialog open onClose={() => setPhoto(null)} title="صورة الهالك"><img src={photo} alt="" className="w-full rounded-xl" /></Dialog> : null}
    </div>
  );
}

/** سجّل هالك: the item, how much, why (big coloured buttons) and a photo if wanted */
export function WasteDialog({ cc, onClose, locationId, preset }: { cc: Cc; onClose: () => void; locationId?: string; preset?: { itemId: string; qty: number; reason: WasteReason } }) {
  const db = useDb();
  const { toast } = useToast();
  const [where, setWhere] = useState(locationId ?? cc.viewWarehouses[0]?.id ?? "");
  const [itemId, setItemId] = useState(preset?.itemId ?? "");
  const [q, setQ] = useState("");
  const [qty, setQty] = useState(preset ? String(Math.round(preset.qty * 1000) / 1000) : "");
  const [reason, setReason] = useState<WasteReason | "">(preset?.reason ?? "");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loc = cc.warehouses.find((l) => l.id === where);
  const stocked = useMemo(() => cc.all.filter((i) => i.active && cc.onHand(i.id, where) > 0), [cc, where]);
  const shown = stocked.filter((i) => !q.trim() || i.name.ar.includes(q.trim()) || i.sku.includes(q.trim()) || itemHit(q, i)).slice(0, 40);
  const item = cc.itemById.get(itemId);
  const have = item ? toLine(cc.onHand(item.id, where), item) : 0;
  const n = Number(qty);
  const problem = !item ? "اختار الصنف" : !(n > 0) ? "اكتب الكمية" : n > have + 1e-6 ? `المتوفر ${num(have)} ${lineUnit(item).label} بس` : !reason ? "اختار السبب" : reason === "other" && !note.trim() ? "اكتب السبب" : "";
  const save = async () => {
    if (!loc || !item || problem) return;
    setBusy(true);
    try {
      const groupId = uuid();
      await applyMoves(db, [{ itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "waste", qty: -toBaseQty(n, item), reason: reason as WasteReason, note: note.trim(), photo, groupId, refType: "waste", refId: groupId }]);
      toast({ tone: "success", title: "اتسجل الهالك", description: `${item.name.ar} · ${num(n)} ${lineUnit(item).label}` });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title="سجّل هالك"
      footer={<div className="flex items-center justify-end gap-2">{problem ? <span className="me-auto text-[13px] text-muted">{problem}</span> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="danger" loading={busy} disabled={!!problem} icon={<Trash2 />} onClick={save}>تسجيل</Button></div>}>
      <div className="grid gap-4">
        {locationId ? null : <Select label="المخزن" value={where} onChange={(e) => (setWhere(e.target.value), setItemId(""))} options={cc.viewWarehouses.map((l) => ({ value: l.id, label: whName(cc, l) }))} />}
        <Step n={1} title="الصنف">
          {item ? (
            <div className="flex items-center gap-2 rounded-xl border-2 border-brass bg-brass/10 px-3 py-2">
              <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-bold">{item.name.ar}</span><span className="num block text-[12px] text-muted">المتوفر {num(have)} {lineUnit(item).label}</span></span>
              <Button size="sm" variant="ghost" icon={<X />} onClick={() => setItemId("")}>غيّر</Button>
            </div>
          ) : (
            <div className="grid gap-2">
              <Input icon={<Search />} placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {shown.map((i) => <button key={i.id} type="button" onClick={() => setItemId(i.id)} className="min-h-10 rounded-xl border border-line bg-surface px-3 text-[13.5px] font-semibold hover:border-brass hover:bg-brass/10">{i.name.ar}</button>)}
                {shown.length ? null : <p className="text-[13px] text-muted">{q.trim() ? "مفيش صنف في المخزن ده بالاسم ده." : "مفيش رصيد في المخزن ده."}</p>}
              </div>
            </div>
          )}
        </Step>
        <Step n={2} title="الكمية">
          <div className="flex items-center gap-2">
            <Input aria-label="الكمية" inputMode="decimal" dir="ltr" wrapClassName="w-36" className="num text-center text-[18px] font-bold" value={qty} onChange={(e) => setQty(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} />
            <span className="text-[14px] text-muted">{item ? lineUnit(item).label : ""}</span>
          </div>
        </Step>
        <Step n={3} title="السبب">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {REASONS.map((r) => (
              <button key={r.id} type="button" aria-pressed={reason === r.id} onClick={() => setReason(r.id)}
                className={cn("grid min-h-20 place-items-center gap-1 rounded-2xl border-2 p-2 text-[13px] font-bold transition-all [&_svg]:size-6", reason === r.id ? "text-white shadow-sf-sm" : "border-line bg-surface hover:-translate-y-0.5")}
                style={reason === r.id ? { background: r.color, borderColor: r.color } : { color: r.color }}>
                {r.icon}<span className={reason === r.id ? "text-white" : "text-ink"}>{r.label}</span>
              </button>
            ))}
          </div>
          <Input aria-label="ملاحظة" placeholder={reason === "other" ? "اكتب السبب" : "ملاحظة (اختياري)"} value={note} onChange={(e) => setNote(e.target.value)} />
          <label className="flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-[13.5px] font-semibold hover:bg-surface-2">
            {photo ? <img src={photo} alt="" className="size-10 rounded-lg object-cover" /> : <Camera className="size-5 text-muted" />}
            {photo ? "غيّر الصورة" : "صورة (اختياري)"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await readImage(f)); }} />
          </label>
        </Step>
        {item ? <Badge tone="info" icon={<Plus />}>الهالك بيتخصم من المخزن وبيتسجل باسمك</Badge> : null}
      </div>
    </Dialog>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <h4 className="flex items-center gap-2 text-[14.5px] font-bold"><span className="num grid size-6 place-items-center rounded-full bg-ink text-[12px] text-surface">{n}</span>{title}</h4>
      {children}
    </section>
  );
}
