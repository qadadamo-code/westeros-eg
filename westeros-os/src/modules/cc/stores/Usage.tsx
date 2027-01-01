/**
 * المخازن ← المفروض والفعلي (Saqr 2026-12-12, suggestion 8): a weekly report per item of what should have been used
 * (sales × menu recipes + manufacturing batches) against what was actually used (the same + recorded waste + what the
 * counts found missing), ranked by the biggest loss. Colours: green ≤2%, amber ≤5%, red above.
 */
import { useMemo, useState } from "react";
import { ChevronDown, ClipboardCheck, Factory, Info, Scale, ShoppingBag, Trash2, TrendingDown, Wallet } from "lucide-react";
import { useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Badge, Card, CardHeader, EmptyState, Select, StatTile } from "@/ui";
import { lineUnit, num, toLine } from "../lib";
import { useCc } from "../useCc";
import { money } from "../summary/kit";
import { todayCairo } from "./Expiry";
import { addDaysIso, lossLevel, usageLines, weekStart, type LossLevel, type UsageLine } from "./usage";

const LEVEL: Record<LossLevel, { label: string; tone: "ok" | "warn" | "danger" | "info"; color: string }> = {
  ok: { label: "طبيعي", tone: "ok", color: "var(--sf-ok)" },
  warn: { label: "محتاج نظرة", tone: "warn", color: "var(--sf-warn)" },
  bad: { label: "فاقد كبير", tone: "danger", color: "var(--sf-danger)" },
  gain: { label: "زيادة", tone: "info", color: "var(--sf-info)" },
};
const KINDS = ["sale", "sale_reversal", "production_out", "waste", "staff_meal", "count_adjust"];
const dm = (d: string) => d.split("-").slice(1).reverse().join("/");

export default function Usage() {
  const cc = useCc();
  const thisWeek = weekStart(todayCairo());
  const weeks = useMemo(() => Array.from({ length: 10 }, (_, i) => addDaysIso(thisWeek, -7 * i)), [thisWeek]);
  const [week, setWeek] = useState(thisWeek);
  const [filter, setFilter] = useState<"all" | LossLevel>("all");
  const [open, setOpen] = useState<string | null>(null);
  const end = addDaysIso(week, 7);
  const live = useLive("stockMoves", { where: { kind: KINDS }, gte: { at: new Date(`${week}T00:00:00+02:00`).toISOString() }, lte: { at: new Date(`${end}T00:00:00+02:00`).toISOString() }, limit: 30000 });
  const lines = useMemo(() => {
    const br = new Map(cc.locations.map((l) => [l.id, l.branchId]));
    return usageLines(live.data.filter((m) => cc.inView(br.get(m.locationId))));
  }, [live.data, cc]);
  const shown = filter === "all" ? lines : lines.filter((r) => lossLevel(r) === filter);
  const should = lines.reduce((a, r) => a + r.shouldValue, 0);
  const waste = lines.reduce((a, r) => a + r.wasteValue, 0);
  const missing = lines.reduce((a, r) => a + r.missingValue, 0);
  const pct = should > 0 ? Math.round(((waste + missing) / should) * 1000) / 10 : 0;
  const counts = (l: LossLevel) => lines.filter((r) => lossLevel(r) === l).length;
  const maxLoss = Math.max(1, ...lines.map((r) => Math.abs(r.lossValue)));
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-56"><Select aria-label="الأسبوع" value={week} onChange={(e) => setWeek(e.target.value)} options={weeks.map((w, i) => ({ value: w, label: `${i === 0 ? "الأسبوع ده" : i === 1 ? "الأسبوع اللي فات" : "أسبوع"} · ${dm(w)} - ${dm(addDaysIso(w, 6))}` }))} /></div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "bad", "warn", "ok", "gain"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition", filter === f ? "border-[var(--sf-brass)] bg-[var(--sf-brass)]/15 text-ink" : "border-line text-ink-3 hover:text-ink")}>
              {f === "all" ? `الكل · ${lines.length}` : `${LEVEL[f].label} · ${counts(f)}`}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<Scale />} label="المفروض يتصرف" help="قيمة الخامات اللي كان لازم تخرج في الأسبوع: المبيعات × مكونات الوصفات + مكونات التشغيلات." value={<span className="num">{money(should)}</span>} sub="مبيعات × الوصفات + التصنيع" />
        <StatTile index={1} tone="warn" icon={<Trash2 />} label="هالك متسجل" help="قيمة حركات الإتلاف المتسجلة في الأسبوع (سببها معروف)." value={<span className="num">{money(waste)}</span>} sub="معروف سببه" />
        <StatTile index={2} tone="danger" icon={<TrendingDown />} label="عجز الجرد" help="قيمة الفرق بالناقص بين رصيد السيستم والجرد الفعلي في الأسبوع (مش معروف راح فين)." value={<span className="num">{money(missing)}</span>} sub="مش معروف راح فين" />
        <StatTile index={3} tone={pct <= 2 ? "ok" : pct <= 5 ? "warn" : "danger"} icon={<Wallet />} label="نسبة الفاقد" help="(الهالك المتسجل + عجز الجرد) ÷ المفروض يتصرف × 100." value={<span className="num">{pct}%</span>} sub="من المفروض" />
      </div>
      <Card>
        <CardHeader icon={<ClipboardCheck />} title="الأصناف مرتبة بأكبر فاقد" subtitle="دوس على أي صنف تشوف التفاصيل" />
        {shown.length === 0 ? (
          <div className="px-5 pb-5"><EmptyState icon={<Scale />} title={live.loading ? "بيحمّل…" : "مفيش حركة الأسبوع ده"} body="لما يتباع أكل أو تتعمل تشغيلة أو يتعمل جرد، الأرقام هتظهر هنا." /></div>
        ) : (
          <ul className="grid gap-2 px-5 pb-5">
            {shown.map((r) => <Row key={r.itemId} r={r} max={maxLoss} open={open === r.itemId} onToggle={() => setOpen(open === r.itemId ? null : r.itemId)} />)}
          </ul>
        )}
      </Card>
      <p className="flex items-start gap-2 text-[12.5px] text-ink-3"><Info className="mt-0.5 size-4 shrink-0" />الفعلي = المفروض + الهالك المتسجل + العجز اللي طلع في الجرد. لو الصنف ماتعملهوش جرد الأسبوع ده، العجز بيبقى صفر لحد ما يتجرد، فاعمل جرد سريع للأصناف المهمة كل يوم.</p>
    </div>
  );
}

function Row({ r, max, open, onToggle }: { r: UsageLine; max: number; open: boolean; onToggle: () => void }) {
  const cc = useCc();
  const item = cc.itemById.get(r.itemId);
  const lv = LEVEL[lossLevel(r)];
  const q = (n: number) => (item ? `${num(toLine(n, item))} ${lineUnit(item).label}` : num(n));
  return (
    <li className="relative overflow-hidden rounded-xl border border-line bg-surface">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1" style={{ background: lv.color }} />
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-3 pe-3 ps-4 text-start">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-bold text-ink">{item?.name.ar ?? "—"}</span>
            <Badge size="sm" tone={lv.tone}>{lv.label}</Badge>
            {!r.counted ? <Badge size="sm" tone="neutral">ماتجردش</Badge> : null}
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line/60"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, (Math.abs(r.lossValue) / max) * 100)}%`, background: lv.color }} /></span>
          <span className="mt-1 flex flex-wrap gap-x-4 text-[12px] text-ink-3">
            <span>المفروض <b className="num text-ink-2">{q(r.should)}</b></span>
            <span>الفعلي <b className="num text-ink-2">{q(r.actual)}</b></span>
          </span>
        </span>
        <span className="text-end">
          <span className="num block font-extrabold" style={{ color: lv.color }}>{money(r.lossValue)}</span>
          <span className="num text-[12px] text-ink-3">{r.lossPct == null ? "—" : `${r.lossPct}%`}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-ink-3 transition", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="grid grid-cols-2 gap-2 border-t border-line px-4 py-3 sm:grid-cols-4">
          <Part icon={<ShoppingBag />} label="اتباع (حسب الوصفات)" value={q(r.sold)} color="var(--sf-brass)" />
          <Part icon={<Factory />} label="دخل تشغيلات التصنيع" value={q(r.made)} color="var(--sf-brass)" />
          <Part icon={<Trash2 />} label="هالك متسجل" value={`${q(r.waste)} · ${money(r.wasteValue)}`} color="var(--sf-warn)" />
          <Part icon={<TrendingDown />} label={r.missing < 0 ? "زيادة في الجرد" : "عجز الجرد"} value={r.counted ? `${q(Math.abs(r.missing))} · ${money(Math.abs(r.missingValue))}` : "ماتجردش"} color={r.missing < 0 ? "var(--sf-info)" : "var(--sf-danger)"} />
        </div>
      ) : null}
    </li>
  );
}

function Part({ icon, label, value, color }: { icon: JSX.Element; label: string; value: string; color: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-[var(--sf-surface-2,transparent)] p-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg [&>svg]:size-4" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>{icon}</span>
      <span className="min-w-0"><span className="block text-[11.5px] text-ink-3">{label}</span><span className="num block text-[13px] font-bold text-ink">{value}</span></span>
    </div>
  );
}
