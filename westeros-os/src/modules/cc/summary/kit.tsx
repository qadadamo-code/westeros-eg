/**
 * What the ملخص tabs share (2026-11-22: a summary tab in every main menu): periods, a donut chart, a figure list,
 * and the stock figures read from the warehouses.
 */
import { lowIn } from "../stores/levels";
import { useMemo, useRef, type ReactNode } from "react";
import type { MfgBatch } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { Card, CardHeader, Delta, HelpDot, Gauge, Heatmap, RankList, Ring, Sparkline, useCountUp, type BarDatum } from "@/ui";
import type { Cc } from "../useCc";

export type Span = "day" | "week" | "month";
export const SPAN_OPTIONS: { value: Span; label: string }[] = [
  { value: "day", label: "يومي" },
  { value: "week", label: "اسبوعي" },
  { value: "month", label: "شهري" },
];
export const dayOf = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
export const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });

/** the periods of a chart: the last 14 days, 8 weeks or 6 months, oldest first */
export function periods(span: Span, now = new Date()): { key: string; label: string; from: string; to: string }[] {
  const out: { key: string; label: string; from: string; to: string }[] = [];
  if (span === "day")
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push({ key: dayOf(d), label: `${d.getDate()}/${d.getMonth() + 1}`, from: dayOf(d), to: dayOf(d) });
    }
  else if (span === "week")
    for (let i = 7; i >= 0; i--) {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7);
      const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
      out.push({ key: dayOf(start), label: `${start.getDate()}/${start.getMonth() + 1}`, from: dayOf(start), to: dayOf(end) });
    }
  else
    for (let i = 5; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
      out.push({ key: dayOf(start), label: `${start.getMonth() + 1}/${start.getFullYear()}`, from: dayOf(start), to: dayOf(end) });
    }
  return out;
}

/** production per period: number of batches, with the production cost in the tip */
export function batchSeries(batches: MfgBatch[], span: Span, now = new Date()): BarDatum[] {
  return periods(span, now).map((p) => {
    const b = batches.filter((x) => x.day >= p.from && x.day <= p.to);
    return { key: p.key, label: p.label, value: b.length, tip: `${b.length} تشغيلة · ${money(b.reduce((a, x) => a + x.totalCost, 0))}` };
  });
}

/** a ring of shares with its legend (the report look: focusable slices, share in the middle); more than six fold into "أخرى" */
export function Donut({ rows, format, empty = "لا توجد بيانات بعد.", center }: { rows: { key: string; label: string; value: number }[]; format?: (v: number) => ReactNode; empty?: string; center?: ReactNode }) {
  return <Ring rows={rows} format={format} empty={empty} total={center} />;
}

/** a card with a title and a bar list (or a line saying there is nothing yet) */
export function ListCard({ icon, title, subtitle, rows, format, empty = "لا توجد بيانات بعد.", className }: { icon: ReactNode; title: string; subtitle?: string; rows: { key: string; label: ReactNode; value: number; tone?: string }[]; format?: (v: number) => ReactNode; empty?: string; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader icon={icon} title={title} subtitle={subtitle} />
      <div className="px-5 pb-5"><RankList rows={rows} format={format} empty={empty} /></div>
    </Card>
  );
}

/** a card holding a donut */
export function DonutCard({ icon, title, subtitle, ...rest }: { icon: ReactNode; title: string; subtitle?: string } & Parameters<typeof Donut>[0]) {
  return (
    <Card>
      <CardHeader icon={icon} title={title} subtitle={subtitle} />
      <div className="px-5 pb-5"><Donut {...rest} /></div>
    </Card>
  );
}

/** the stock figures: value on hand per warehouse, per branch, per raw category and per item; items under their reorder point */
export function useStockFigures(cc: Cc) {
  return useMemo(() => {
    const byLoc = new Map<string, number>();
    const byItem = new Map<string, number>();
    const qtyByItem = new Map<string, number>();
    const br = new Map(cc.locations.map((l) => [l.id, l.branchId]));
    for (const l of cc.levels) {
      if (!cc.inView(br.get(l.locationId))) continue;
      byLoc.set(l.locationId, (byLoc.get(l.locationId) ?? 0) + l.value);
      byItem.set(l.itemId, (byItem.get(l.itemId) ?? 0) + l.value);
      qtyByItem.set(l.itemId, (qtyByItem.get(l.itemId) ?? 0) + l.qty);
    }
    const total = [...byLoc.values()].reduce((a, v) => a + v, 0);
    const locName = (id: string) => cc.locations.find((l) => l.id === id)?.name.ar ?? "—";
    const byBranch = new Map<string, number>();
    for (const [loc, v] of byLoc) {
      const b = cc.locations.find((l) => l.id === loc)?.branchId ?? "";
      byBranch.set(b, (byBranch.get(b) ?? 0) + v);
    }
    const rawValue = cc.raws.reduce((a, i) => a + (byItem.get(i.id) ?? 0), 0);
    const madeValue = cc.made.reduce((a, i) => a + (byItem.get(i.id) ?? 0), 0);
    // حدود المخزون لكل فرع: an item is low when a branch in view holds less than that branch's minimum
    const lowIds = new Set<string>();
    for (const b of cc.branches) if (cc.inView(b.id)) for (const r of lowIn(cc.all, cc.levels, cc.locations, b.id)) lowIds.add(r.item.id);
    const low = cc.all.filter((i) => lowIds.has(i.id));
    const empty = cc.raws.filter((i) => i.active && (qtyByItem.get(i.id) ?? 0) <= 0).length;
    return {
      total,
      rawValue,
      madeValue,
      low,
      empty,
      byLoc: [...byLoc.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ key: id, label: locName(id), value: v })),
      byBranch: [...byBranch.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ key: id || "none", label: cc.branchName(id), value: v })),
      topItems: [...byItem.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, v]) => ({ key: id, label: cc.itemById.get(id)?.name.ar ?? "—", value: v })),
      qtyByItem,
    };
  }, [cc]);
}

/** % change from the previous figure (NaN when there is nothing to compare with) */
export const change = (cur: number, prev: number) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : NaN);

/** the Egyptian week starts on Saturday */
export const WEEK_DAYS = ["السبت", "الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة"];
export const DAYPARTS = ["بعد نص الليل", "الصبح", "الضهر", "العصر", "بالليل"];
const partOf = (h: number) => (h < 6 ? 0 : h < 12 ? 1 : h < 16 ? 2 : h < 20 ? 3 : 4);

/** count (or sum) of things per day part × weekday over the last `days` days */
export function weekHeat<T>(rows: T[], at: (r: T) => string | null | undefined, days = 28, value: (r: T) => number = () => 1): number[][] {
  const grid = DAYPARTS.map(() => WEEK_DAYS.map(() => 0));
  const since = Date.now() - days * 86_400_000;
  for (const r of rows) {
    const s = at(r);
    if (!s) continue;
    const t = new Date(s);
    if (Number.isNaN(t.getTime()) || t.getTime() < since) continue;
    const col = (t.getDay() + 1) % 7; // Sat=0
    grid[partOf(t.getHours())][col] += value(r);
  }
  return grid;
}

/**
 * The dark gold pane on top of every summary (the Corbel "callout", in Westeros black and gold): the figure that
 * matters most counting up, its change from the last period, a sparkline, side chips and a gauge.
 */
export function ReportHero({ label, value, delta, deltaLabel = "عن الفترة اللي فاتت", spark, chips, gauge, icon, help }: {
  label: ReactNode; value: ReactNode; /** طريقة الحساب */ help?: ReactNode; delta?: number; deltaLabel?: string; spark?: number[]; icon?: ReactNode;
  chips?: { label: ReactNode; value: ReactNode }[];
  gauge?: { value: number; label: ReactNode; sub?: ReactNode };
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCountUp(ref, [], 1100);
  return (
    <section className="sf-hero relative overflow-hidden rounded-[26px] p-5 sm:p-6">
      <div className={gauge ? "relative grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_300px]" : "relative"}>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold text-muted">
            {icon ? <span className="grid size-8 place-items-center rounded-xl bg-brass text-brass-ink [&_svg]:size-4">{icon}</span> : null}
            {label}{help ? <HelpDot text={help} className="ms-1.5" /> : null}
          </p>
          <div ref={ref} className="mt-3 truncate font-display text-[34px] font-semibold leading-none tracking-tight sm:text-[44px]">{value}</div>
          {delta !== undefined && Number.isFinite(delta) ? (
            <p className="mt-2.5 flex items-center gap-2 text-[12.5px] text-muted"><Delta value={delta} /> {deltaLabel}</p>
          ) : null}
          {spark && spark.some((v) => v > 0) ? <Sparkline values={spark} className="mt-4 h-14 w-full max-w-[520px]" /> : null}
          {chips?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {chips.map((c, i) => (
                <span key={i} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-3/60 px-3 py-1.5 text-[12.5px]">
                  <span className="text-muted">{c.label}</span>
                  <b className="num font-semibold">{c.value}</b>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {gauge ? <Gauge value={gauge.value} label={gauge.label} sub={gauge.sub} /> : null}
      </div>
    </section>
  );
}

/** cards packed in two columns without holes (a short card never leaves a gap beside a tall one) */
export function Masonry({ children }: { children: ReactNode }) {
  return <div className="gap-5 lg:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid [&>*:last-child]:mb-0">{children}</div>;
}

/** a card holding a heatmap of when things happen */
export function HeatCard({ icon, title, subtitle, values, format, empty }: { icon: ReactNode; title: string; subtitle?: string; values: number[][]; format?: (v: number) => string; empty?: string }) {
  return (
    <Card>
      <CardHeader icon={icon} title={title} subtitle={subtitle} />
      <div className="px-5 pb-5"><Heatmap rows={DAYPARTS} cols={WEEK_DAYS} values={values} format={format} empty={empty} /></div>
    </Card>
  );
}
