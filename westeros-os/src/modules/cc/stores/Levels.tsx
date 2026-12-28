/**
 * المخازن ← حدود المخزون (Saqr 2026-12-12, suggestion 4): الحد الأدنى والكمية المثالية لكل صنف في كل فرع, with the
 * branch's stock against them in colour. Under the minimum = red alert; the auto supply request fills up to the ideal.
 */
import { useEffect, useMemo, useState } from "react";
import { itemCode, itemHit } from "@/lib/codes";
import { AlertTriangle, CheckCircle2, Gauge, PackageMinus, Search, Target } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { StockItem } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Card, CardHeader, EmptyState, Input, Segmented, Select, StatTile, useToast } from "@/ui";
import { lineUnit, num, toBaseQty, toLine } from "../lib";
import { useArea } from "../useAccess";
import { useCc, type Cc } from "../useCc";
import { DraftScope, useDraftGuard, useDrafts } from "../Drafts";
import { branchQty, levelsFor, levelState, type LevelState } from "./levels";

export const LEVEL_STATE: Record<LevelState, { label: string; tone: "danger" | "warn" | "ok" | "neutral"; color: string }> = {
  empty: { label: "خلص", tone: "danger", color: "var(--sf-danger)" },
  below_min: { label: "تحت الحد الأدنى", tone: "danger", color: "var(--sf-danger)" },
  below_par: { label: "أقل من المثالي", tone: "warn", color: "var(--sf-warn)" },
  ok: { label: "كفاية", tone: "ok", color: "var(--sf-ok)" },
  unset: { label: "مش متحدد", tone: "neutral", color: "var(--sf-line-strong)" },
};

type Kind = "all" | "raw" | "prep";
type Show = "all" | "low" | "unset";

/** الحدود بتتحفظ بـ«حفظ التعديلات» زي اعدادات التشغيل (Saqr 2026-12-28) */
export default function Levels() {
  return <DraftScope tables={["stockItems"]}><Body /></DraftScope>;
}

function Body() {
  const cc = useCc();
  const area = useArea();
  const branches = cc.branches.filter((b) => cc.inView(b.id));
  const guard = useDraftGuard();
  const [branchId, setBranchNow] = useState(() => (branches.find((b) => b.id === cc.branchId) ?? branches[0])?.id ?? "");
  const setBranch = (b: string) => guard(() => setBranchNow(b));
  const [kind, setKind] = useState<Kind>("all");
  const [show, setShow] = useState<Show>("all");
  const [q, setQ] = useState("");
  const qty = useMemo(() => branchQty(cc.levels, cc.locations, branchId), [cc.levels, cc.locations, branchId]);
  const rows = useMemo(() => cc.all.filter((i) => i.active && (kind === "all" || i.kind === kind)).map((i) => {
    const lv = levelsFor(i, branchId);
    const have = qty.get(i.id) ?? 0;
    return { item: i, have, lv, state: levelState(have, lv) };
  }), [cc.all, kind, branchId, qty]);
  const count = (s: LevelState[]) => rows.filter((r) => s.includes(r.state)).length;
  const shown = rows.filter((r) => (show === "all" || (show === "low" ? ["empty", "below_min", "below_par"].includes(r.state) && r.state !== "unset" : r.state === "unset"))
    && (!q.trim() || r.item.name.ar.includes(q.trim()) || r.item.sku.includes(q.trim()) || itemHit(q, r.item)))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.item.name.ar.localeCompare(b.item.name.ar, "ar"));
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="danger" icon={<AlertTriangle />} label="تحت الحد الأدنى" value={<span className="num">{count(["below_min", "empty"])}</span>} sub="لازم يتطلب دلوقتي" />
        <StatTile index={1} tone="warn" icon={<PackageMinus />} label="أقل من الكمية المثالية" value={<span className="num">{count(["below_par"])}</span>} sub="هيتطلب في التوريد الجاي" />
        <StatTile index={2} tone="ok" icon={<CheckCircle2 />} label="كفاية" value={<span className="num">{count(["ok"])}</span>} />
        <StatTile index={3} icon={<Gauge />} label="من غير حدود" value={<span className="num">{count(["unset"])}</span>} sub="حدد لها حد أدنى وكمية مثالية" />
      </div>
      <Card>
        <CardHeader icon={<Target />} title="حدود المخزون لكل فرع" subtitle="الحد الأدنى: لو الرصيد نزل تحته يظهر تنبيه أحمر. الكمية المثالية: اللي الفرع محتاجه على الرف، وطلب التوريد التلقائي بيكمّل لحدها."
          action={<div className="w-52"><Select aria-label="الفرع" value={branchId} onChange={(e) => setBranch(e.target.value)} options={branches.map((b) => ({ value: b.id, label: b.name.ar }))} /></div>} />
        <div className="grid gap-3 px-5 pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <Input icon={<Search />} wrapClassName="w-full sm:w-72" placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
            <Segmented<Kind> label="النوع" size="sm" value={kind} onChange={setKind} options={[{ value: "all", label: "الكل" }, { value: "raw", label: "خامات" }, { value: "prep", label: "مصنعات" }]} />
            <Segmented<Show> label="عرض" size="sm" value={show} onChange={setShow} options={[{ value: "all", label: "الكل" }, { value: "low", label: "الناقص بس" }, { value: "unset", label: "من غير حدود" }]} />
          </div>
          {shown.length ? (
            <ul className="grid gap-1.5">
              {shown.slice(0, 300).map((r) => <LevelRow key={`${branchId}:${r.item.id}`} cc={cc} item={r.item} branchId={branchId} have={r.have} state={r.state} editable={area.edit || area.add} />)}
            </ul>
          ) : <EmptyState compact icon={<CheckCircle2 />} title="مفيش أصناف هنا" />}
        </div>
      </Card>
    </div>
  );
}
const ORDER: LevelState[] = ["empty", "below_min", "below_par", "ok", "unset"];

function LevelRow({ cc, item, branchId, have, state, editable }: { cc: Cc; item: StockItem; branchId: string; have: number; state: LevelState; editable: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const lv = levelsFor(item, branchId);
  const [min, setMin] = useState(lv.min ? String(toLine(lv.min, item)) : "");
  const [par, setPar] = useState(lv.par ? String(toLine(lv.par, item)) : "");
  // بعد «حفظ التعديلات» أو «إلغاء» الخانات بترجع للمحفوظ
  const dirty = !!useDrafts()?.dirty;
  useEffect(() => {
    if (dirty) return;
    setMin(lv.min ? String(toLine(lv.min, item)) : "");
    setPar(lv.par ? String(toLine(lv.par, item)) : "");
  }, [dirty, lv.min, lv.par]); // eslint-disable-line react-hooks/exhaustive-deps
  const unit = lineUnit(item).label;
  const top = Math.max(lv.par, lv.min, have, 1);
  const save = async () => {
    const nMin = toBaseQty(Number(min) || 0, item);
    const nPar = toBaseQty(Number(par) || 0, item);
    if (nPar > 0 && nMin > nPar) { toast({ tone: "error", title: "الحد الأدنى لازم يبقى أقل من الكمية المثالية" }); return; }
    try {
      await db.update("stockItems", item.id, { branchLevels: { ...(item.branchLevels ?? {}), [branchId]: { min: nMin, par: nPar, max: lv.max ?? 0 } } });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    }
  };
  return (
    <li className="relative grid items-center gap-x-4 gap-y-2 overflow-hidden rounded-2xl border border-line bg-surface py-2.5 pe-3 ps-5 sm:grid-cols-[1fr_200px_auto]">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1.5" style={{ background: LEVEL_STATE[state].color }} />
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-bold">{item.name.ar}</span>
        <span className="num block text-[12px] text-muted">{itemCode(item)} · {item.kind === "raw" ? "خامة" : "مصنع"}</span>
      </span>
      <span className="grid gap-1">
        <span className="flex items-center justify-between text-[12.5px]"><span className="num font-bold">{num(toLine(have, item))} {unit}</span><Badge size="sm" tone={LEVEL_STATE[state].tone}>{LEVEL_STATE[state].label}</Badge></span>
        <span className="relative h-2 overflow-hidden rounded-full bg-surface-2">
          <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${Math.min(100, (Math.max(0, have) / top) * 100)}%`, background: LEVEL_STATE[state].color }} />
          {lv.min > 0 ? <span aria-hidden className="absolute inset-y-0 w-0.5 bg-danger" style={{ insetInlineStart: `${(lv.min / top) * 100}%` }} /> : null}
        </span>
      </span>
      <span className={cn("flex items-center gap-2", !editable && "pointer-events-none opacity-70")}>
        <LabeledNum label="الحد الأدنى" value={min} onChange={setMin} onBlur={save} />
        <LabeledNum label="المثالي" value={par} onChange={setPar} onBlur={save} />
        <span className="w-12 text-[12px] text-muted">{unit}</span>
      </span>
    </li>
  );
}

function LabeledNum({ label, value, onChange, onBlur }: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void }) {
  return (
    <label className="grid gap-0.5 text-[11.5px] font-semibold text-muted">
      {label}
      <input inputMode="decimal" dir="ltr" placeholder="—" value={value} onBlur={onBlur} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        onChange={(e) => onChange(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
        className="num h-10 w-20 rounded-xl border border-line bg-surface text-center text-[15px] font-bold text-ink outline-none focus:border-brass focus:ring-2 focus:ring-brass/30" />
    </label>
  );
}
