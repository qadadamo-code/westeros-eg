/** المخازن والفروع ← الملخص: stock value, movements, requests and what runs low. */
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeftRight, FileWarning, CalendarClock, Boxes, Building2, PieChart, ShoppingCart, Truck, Wallet, Warehouse } from "lucide-react";
import { useLive } from "@/data/hooks";
import { BarChart, Card, CardHeader, Segmented, StatTile } from "@/ui";
import { num, REQUEST_STATUS, requestOpen, toLine } from "../lib";
import { useCc } from "../useCc";
import { DonutCard, HeatCard, ListCard, Masonry, money, periods, ReportHero, SPAN_OPTIONS, useStockFigures, weekHeat, type Span } from "../summary/kit";
import { KIND_LABEL } from "./Moves";

export default function StoresSummary() {
  const cc = useCc();
  const f = useStockFigures(cc);
  const requests = useLive("stockRequests").data.filter((r) => cc.inView(r.branchId ?? cc.locations.find((l) => l.id === (r.branchLocationId ?? r.toLocationId))?.branchId));
  // كل حركات الفترات المعروضة (مش آخر 3000 سطر: البيع كان ياكلها) (Saqr 2027-01-01 22:09)
  const [span, setSpan] = useState<Span>("day");
  const since = useMemo(() => periods(span)[0].from, [span]);
  const monthFrom = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
  const movesAll = useLive("stockMoves", { gte: { at: `${since < monthFrom ? since : monthFrom}T00:00:00.000Z` }, orderBy: [{ field: "at", dir: "desc" }] }).data;
  const moves = useMemo(() => { const br = new Map(cc.locations.map((l) => [l.id, l.branchId])); return movesAll.filter((m) => cc.inView(br.get(m.locationId))); }, [movesAll, cc]);
  const flow = useMemo(
    () =>
      periods(span).map((p) => {
        const inP = moves.filter((m) => { const d = m.at.slice(0, 10); return d >= p.from && d <= p.to; });
        const inV = inP.filter((m) => m.qty > 0).reduce((a, m) => a + Math.abs(m.value), 0);
        const outV = inP.filter((m) => m.qty < 0).reduce((a, m) => a + Math.abs(m.value), 0);
        return { key: p.key, label: p.label, value: inP.length, tip: `${inP.length} حركة · دخول ${money(inV)} · خروج ${money(outV)}` };
      }),
    [moves, span],
  );
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const kinds = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of moves) if (x.at >= monthAgo) m.set(x.kind, (m.get(x.kind) ?? 0) + 1);
    return [...m.entries()].map(([k, v]) => ({ key: k, label: KIND_LABEL[k as keyof typeof KIND_LABEL] ?? k, value: v }));
  }, [moves, monthAgo]);
  const open = (k: "purchase" | "supply") => requests.filter((r) => r.kind === k && requestOpen(r));
  const status = (k: "purchase" | "supply") => {
    const m = new Map<string, number>();
    for (const r of requests) if (r.kind === k && (requestOpen(r) || r.at >= monthAgo)) m.set(r.status, (m.get(r.status) ?? 0) + 1);
    return [...m.entries()].map(([s, v]) => ({ key: s, label: REQUEST_STATUS[s as keyof typeof REQUEST_STATUS]?.ar ?? s, value: v }));
  };
  const heat = useMemo(() => weekHeat(moves, (m) => m.at), [moves]);
  // استلام بدون ستيكر (Saqr 2026-12-18): per receiving branch and per employee who sent, last 90 days
  const noSticker = useMemo(() => {
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const byBranch = new Map<string, number>(), bySender = new Map<string, number>();
    for (const r of requests) {
      if (r.kind !== "supply" || (r.receivedAt ?? r.at) < since) continue;
      for (const l of r.lines) {
        if (!l.noSticker) continue;
        const b = r.branchId ? cc.branchName(r.branchId) : "—";
        byBranch.set(b, (byBranch.get(b) ?? 0) + 1);
        const s = l.sentByName || "—";
        bySender.set(s, (bySender.get(s) ?? 0) + 1);
      }
    }
    const rows = (m: Map<string, number>, p: string) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: p + k, label: k, value: v }));
    return { byBranch: rows(byBranch, "b:"), bySender: rows(bySender, "s:") };
  }, [requests, cc]);
  const daily = useMemo(() => periods("day").map((p) => moves.filter((m) => m.at.slice(0, 10) === p.from).length), [moves]);
  const healthy = cc.all.length ? Math.round(((cc.all.length - f.low.length) / cc.all.length) * 100) : 0;
  const late = requests.filter((r) => requestOpen(r) && r.dueDate && r.dueDate < new Date().toISOString().slice(0, 10)).length;
  return (
    <div className="grid gap-5">
      <ReportHero icon={<Wallet />} label="قيمة المخزون دلوقتي" value={<span className="num">{money(f.total)}</span>} spark={daily}
        chips={[{ label: "خامات", value: money(f.rawValue) }, { label: "مصنعات", value: money(f.madeValue) }, { label: "خامات رصيدها صفر", value: f.empty }]}
        gauge={{ value: healthy, label: "أصناف فوق الحد الأدنى", sub: `${f.low.length} صنف تحت الحد` }} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<Wallet />} label="قيمة المخزون" help="مجموع (رصيد كل صنف في كل مخزن × متوسط تكلفته). الخامات والمصنعات محسوبين كل واحد لوحده تحت." value={<span className="num">{money(f.total)}</span>} sub={`خامات ${money(f.rawValue)} · مصنعات ${money(f.madeValue)}`} />
        <StatTile index={1} icon={<Warehouse />} label="المخازن" value={<span className="num">{cc.viewWarehouses.length}</span>} sub={<span><Building2 className="inline size-3.5" /> الفروع: {cc.branches.filter((b) => cc.inView(b.id)).length}</span>} />
        <StatTile index={2} tone={f.low.length ? "danger" : "ok"} icon={<AlertTriangle />} label="أصناف تحت الحد الأدنى" help="عدد الأصناف اللي رصيدها في المخزن أقل من الحد الأدنى المتسجل ليها." value={<span className="num">{f.low.length}</span>} sub={`خامات رصيدها صفر: ${f.empty}`} />
        <StatTile index={3} tone="info" icon={<Truck />} label="طلبات توريد مفتوحة" value={<span className="num">{open("supply").length}</span>} sub={<span><ShoppingCart className="inline size-3.5" /> طلبات شراء مفتوحة: {open("purchase").length}{late ? ` · متأخرة: ${late}` : ""}</span>} />
      </div>
      <Card>
        <CardHeader icon={<ArrowLeftRight />} title="الحركات المخزنية" subtitle="عدد الحركات، وقيمة الدخول والخروج عند الوقوف على العمود"
          action={<Segmented<Span> label="الفترة" size="sm" value={span} onChange={setSpan} options={SPAN_OPTIONS} />} />
        <div className="px-5 pb-5"><BarChart data={flow} ariaLabel="الحركات المخزنية" highlight={flow[flow.length - 1]?.key} empty="مفيش حركات في الفترة دي." /></div>
      </Card>
      <Masonry>
        <HeatCard icon={<CalendarClock />} title="أوقات الحركة في المخازن" subtitle="عدد الحركات حسب اليوم والوقت، آخر 4 أسابيع" values={heat} format={(v) => `${v} حركة`} empty="مفيش حركات في آخر 4 أسابيع." />
        <DonutCard icon={<PieChart />} title="قيمة المخزون حسب المخزن" rows={f.byLoc} format={money} empty="لا يوجد رصيد في المخازن بعد." />
        <DonutCard icon={<Building2 />} title="قيمة المخزون حسب الفرع" rows={f.byBranch} format={money} empty="لا يوجد رصيد في المخازن بعد." />
        <ListCard icon={<Boxes />} title="أعلى الأصناف قيمة في المخزن" rows={f.topItems} format={(v) => money(v)} empty="لا يوجد رصيد في المخازن بعد." />
        <DonutCard icon={<ArrowLeftRight />} title="أنواع الحركات" subtitle="آخر 30 يوم" rows={kinds} empty="لا توجد حركات في آخر 30 يوم." />
        <DonutCard icon={<Truck />} title="حالات طلبات التوريد" subtitle="المفتوحة، واللي اتعملت في آخر 30 يوم" rows={status("supply")} empty="لا توجد طلبات توريد." />
        <DonutCard icon={<ShoppingCart />} title="حالات طلبات الشراء" subtitle="المفتوحة، واللي اتعملت في آخر 30 يوم" rows={status("purchase")} empty="لا توجد طلبات شراء." />
        <ListCard icon={<FileWarning />} title="استلام بدون ستيكر حسب الفرع" subtitle="منتجات مصنعة اتستلمت بموافقة مدير من غير ستيكر، آخر 90 يوم" rows={noSticker.byBranch} format={(v) => `${v} مرة`} empty="كل الاستلام كان بالستيكر." />
        <ListCard icon={<FileWarning />} title="استلام بدون ستيكر حسب اللي بعت" subtitle="مين بعت المنتج اللي وصل من غير ستيكر، آخر 90 يوم" rows={noSticker.bySender} format={(v) => `${v} مرة`} empty="كل الاستلام كان بالستيكر." />
        <ListCard icon={<AlertTriangle />} title="أصناف تحت الحد الأدنى" subtitle="الرصيد الحالي في كل المخازن مقارنة بحد إعادة الطلب"
          rows={f.low.slice(0, 15).map((i) => ({ key: i.id, label: i.name.ar, value: toLine(f.qtyByItem.get(i.id) ?? 0, i), tone: "var(--sf-danger)" }))}
          format={(v) => <span className="num">{num(v)}</span>} empty="مفيش أصناف تحت الحد الأدنى." />
      </Masonry>
    </div>
  );
}
