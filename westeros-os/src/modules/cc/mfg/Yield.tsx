/**
 * التصنيع ← اختبار العائد (Saqr 2026-12-12, suggestion 9): every chicken / meat batch is a yield test (net meat ÷
 * raw weight). Per raw material and supplier: the average, the last batches as bars, a red alert when the recent
 * yield drops, and a button for management to set the raw card's yield to the real average.
 */
import { useMemo } from "react";
import { AlertTriangle, Beef, CheckCircle2, Drumstick, Info, Percent, Truck } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, EmptyState, StatTile, useToast } from "@/ui";
import { useCc } from "../useCc";
import { isManagement } from "../perms";
import { batchYields, buysOf, suggestedCardYield, supplierYields, type SupplierYield } from "./yieldTest";

const pct = (bp: number) => `${Math.round(bp / 10) / 10}%`;

export default function Yield() {
  const cc = useCc();
  const db = useDb();
  const { toast } = useToast();
  const docs = useLive("finDocs", { where: { kind: ["purchase", "supplier"] } });
  const names = useMemo(() => new Map(docs.data.filter((d) => d.kind === "supplier").map((d) => [d.id, d.name])), [docs.data]);
  const rows = useMemo(() => batchYields(cc.prod.batches, buysOf(docs.data)), [cc.prod.batches, docs.data]);
  const groups = useMemo(() => supplierYields(rows), [rows]);
  const items = [...new Set(groups.map((g) => g.itemId))];
  const boss = isManagement(cc.staff);
  const dropping = groups.filter((g) => g.dropping);
  const avgAll = rows.length ? Math.round(rows.reduce((a, r) => a + r.yieldBp, 0) / rows.length) : 0;
  const setCard = async (itemId: string, bp: number) => {
    await db.update("stockItems", itemId, { yieldBp: bp });
    toast({ tone: "success", title: `اتحدّث عائد ${cc.itemById.get(itemId)?.name.ar ?? ""} لـ ${pct(bp)}` });
  };
  if (!rows.length) {
    return <Card><div className="p-5"><EmptyState icon={<Drumstick />} title="لسه مفيش تشغيلات فراخ أو لحمة" body="كل تشغيلة فراخ أو لحمة بتتوزن قبل وبعد، فبتبقى اختبار عائد لوحدها. أول ما تتعمل تشغيلات، العائد لكل مورد هيظهر هنا." /></div></Card>;
  }
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<Percent />} label="متوسط العائد" help="متوسط (الوزن الصافي ÷ وزن الخامة قبل التنضيف × 100) لكل تشغيلات الفراخ واللحمة." value={<span className="num">{pct(avgAll)}</span>} sub={`${rows.length} تشغيلة`} />
        <StatTile index={1} tone="info" icon={<Truck />} label="موردين" value={<span className="num">{new Set(groups.map((g) => g.supplierId)).size}</span>} sub={`${items.length} خامة`} />
        <StatTile index={2} tone={dropping.length ? "danger" : "ok"} icon={dropping.length ? <AlertTriangle /> : <CheckCircle2 />} label="عائد نازل" help="عدد الخامات (لكل مورد) اللي متوسط آخر 3 تشغيلات فيها أقل من متوسطها العام بـ 3 نقاط أو أكتر، بشرط 4 تشغيلات على الأقل." value={<span className="num">{dropping.length}</span>} sub={dropping.length ? "راجع المورد" : "كله تمام"} />
        <StatTile index={3} tone="neutral" icon={<Beef />} label="آخر تشغيلة" help="عائد آخر تشغيلة: الوزن الصافي ÷ وزن الخامة × 100." value={<span className="num">{pct(rows[rows.length - 1].yieldBp)}</span>} sub={cc.itemById.get(rows[rows.length - 1].itemId)?.name.ar ?? ""} />
      </div>
      {items.map((itemId) => {
        const item = cc.itemById.get(itemId);
        const card = item?.yieldBp ?? 10_000;
        const sug = suggestedCardYield(rows, itemId, card);
        return (
          <Card key={itemId}>
            <CardHeader icon={<Drumstick />} title={item?.name.ar ?? "—"} subtitle={`العائد في كارت الخام: ${card > 0 && card < 10_000 ? pct(card) : "مش متحدد"}`}
              action={sug != null && boss ? <Button size="sm" variant="primary" onClick={() => void setCard(itemId, sug)}>خلّي الكارت {pct(sug)}</Button> : sug != null ? <Badge tone="warn">المتوسط الحقيقي {pct(sug)}</Badge> : null} />
            <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
              {groups.filter((g) => g.itemId === itemId).map((g) => <SupplierCard key={g.supplierId ?? "-"} g={g} name={g.supplierId ? names.get(g.supplierId) ?? "مورد" : "مورد مش معروف"} />)}
            </div>
          </Card>
        );
      })}
      <p className="flex items-start gap-2 text-[12.5px] text-ink-3"><Info className="mt-0.5 size-4 shrink-0" />العائد = الوزن الصافي بعد التنضيف ÷ وزن الخام قبل التشغيل. المورد = صاحب آخر فاتورة شراء للخامة دي قبل يوم التشغيلة. لو حدّثت عائد كارت الخام، الوصفات اللي فيها الخامة دي مباشرة بتتحسب تكلفتها وخصمها من المخزن على العائد الجديد.</p>
    </div>
  );
}

function SupplierCard({ g, name }: { g: SupplierYield; name: string }) {
  const min = Math.min(...g.trend) - 300;
  const max = Math.max(...g.trend, min + 1);
  return (
    <div className={cn("rounded-xl border bg-surface p-4", g.dropping ? "border-[var(--sf-danger)]" : "border-line")}>
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0"><span className="block truncate font-bold text-ink">{name}</span><span className="text-[12px] text-ink-3">{g.n} تشغيلة</span></span>
        {g.dropping ? <Badge tone="danger" icon={<AlertTriangle />}>العائد نازل</Badge> : <Badge tone="ok">ثابت</Badge>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <span><span className="num block text-[26px] font-extrabold leading-none text-ink">{pct(g.avgBp)}</span><span className="text-[12px] text-ink-3">المتوسط · آخر 3: <b className="num">{pct(g.recentBp)}</b></span></span>
        <span className="flex h-12 items-end gap-1" aria-label="آخر التشغيلات">
          {g.trend.map((y, i) => (
            <span key={i} title={pct(y)} className="w-2.5 rounded-t" style={{ height: `${Math.max(12, ((y - min) / (max - min)) * 100)}%`, background: y < g.avgBp - 300 ? "var(--sf-danger)" : "var(--sf-brass)" }} />
          ))}
        </span>
      </div>
    </div>
  );
}
