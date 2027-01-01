/**
 * التصنيع ← خطة اليوم (Saqr 2026-12-12, suggestion 5): every morning, per manufactured product, what is in the
 * warehouses, what is expected to go (the same weekday over the last 4 weeks) and the ideal quantity, so «المطلوب
 * تصنيعه». A tap opens تصنيع صنف on that product; once made today the line gets its ✓.
 */
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, CheckCircle2, ChefHat, CircleHelp, Flame, Pencil, Play, Search } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Badge, Button, Dialog, EmptyState, Input, Segmented, Skeleton, StatTile, useToast } from "@/ui";
import { buildPlan, SAFETY, type PlanRow } from "@/modules/production/plan";
import { setDailyMinimum } from "@/modules/production/PlanPage";
import { Num } from "@/modules/production/ui";
import { categoryName, useProduction } from "@/modules/production/useProduction";
import { usePlanMoves } from "./planMoves";
import { useMakeAccess } from "./makeAccess";

type Show = "make" | "done" | "all";
const fmt = (n: number) => String(Math.round(n * 100) / 100);

export default function Plan() {
  const { can } = useSession();
  const prod = useProduction();
  const access = useMakeAccess();
  const nav = useNavigate();
  const levels = useLive("stockLevels").data;
  const movesLive = usePlanMoves(prod);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("make");
  const [edit, setEdit] = useState<PlanRow | null>(null);
  const rows = useMemo(() => {
    const onHand = new Map<string, number>();
    for (const l of levels) if (!prod.branchId || l.branchId === prod.branchId) onHand.set(l.itemId, (onHand.get(l.itemId) ?? 0) + l.qty);
    const moves = movesLive.data.filter((m) => !prod.branchId || m.branchId === prod.branchId);
    return buildPlan({ products: prod.products, items: prod.itemById, onHand, moves, batches: prod.batches, now: new Date().toISOString(), branchId: prod.branchId });
  }, [levels, movesLive.data, prod.products, prod.itemById, prod.batches, prod.branchId]);
  const make = rows.filter((r) => r.status === "make");
  const done = rows.filter((r) => r.madeToday > 0 && r.status !== "make");
  const shown = (show === "make" ? make : show === "done" ? done : rows).filter((r) => !q.trim() || r.product.name.ar.includes(q.trim()) || r.product.code.includes(q.trim()));
  const manage = can("production.manage");
  const u = (r: PlanRow) => (r.unit === "kg" ? "كيلو" : "قطعة");
  if (prod.loading || movesLive.loading) return <Skeleton className="h-96" rounded="rounded-[20px]" />;
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone={make.length ? "brass" : "ok"} icon={<Flame />} label="مطلوب تصنيعه" help="المطلوب = متوسط بيع نفس اليوم في آخر 4 أسابيع + 15% أمان (أو الكمية المثالية لو أكبر) − الموجود (من غير اللي بينتهي النهارده). عدد الأصناف اللي المطلوب فيها أكبر من صفر." value={<span className="num">{make.length}</span>} sub={make.length ? "الأكتر احتياجاً فوق" : "المخزون مكفّي النهارده"} />
        <StatTile index={1} tone="ok" icon={<CheckCircle2 />} label="اتعمل النهارده" value={<span className="num">{done.length}</span>} />
        <StatTile index={2} tone="danger" icon={<CalendarCheck />} label="فيه كمية بتنتهي النهارده" value={<span className="num">{rows.filter((r) => r.expiring > 0).length}</span>} sub="مش محسوبة من الموجود" />
        <StatTile index={3} tone="info" icon={<CircleHelp />} label="من غير كمية مثالية" value={<span className="num">{rows.filter((r) => r.status === "unknown").length}</span>} sub="ولسه مالهاش بيع" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<Show> label="عرض" value={show} onChange={setShow} options={[{ value: "make", label: `اعمل النهارده (${make.length})` }, { value: "done", label: `اتعمل (${done.length})` }, { value: "all", label: "الكل" }]} />
        <Input icon={<Search />} wrapClassName="w-full sm:w-64 sm:ms-auto" placeholder="ابحث عن منتج" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.length ? (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => {
            const made = r.madeToday > 0 && r.status !== "make";
            return (
              <li key={r.product.id} className={cn("sf-card relative grid gap-3 overflow-hidden rounded-[22px] border p-4", made ? "border-ok/40" : r.status === "make" ? "border-brass/40" : "border-line")}>
                <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1.5", made ? "bg-ok" : r.status === "make" ? "bg-brass" : "bg-line")} />
                <div className="flex items-start gap-3">
                  {r.product.imageUrl ? <img src={r.product.imageUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface-2 text-muted [&_svg]:size-6"><ChefHat /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-bold">{r.product.name.ar}</span>
                    <span className="block text-[12.5px] text-muted">{categoryName(prod.categories, r.product.category).ar}</span>
                  </span>
                  {made ? <span className="grid size-9 place-items-center rounded-full bg-ok text-white"><CheckCircle2 className="size-5" /></span> : null}
                </div>
                <div className="flex items-end justify-between gap-2">
                  {r.status === "make" ? (
                    <span><span className="block text-[12.5px] font-semibold text-muted">اعمل</span><span className="num text-[32px] font-extrabold leading-none text-brass-text">{fmt(r.suggest)}</span> <span className="text-[14px] font-semibold text-muted">{u(r)}</span></span>
                  ) : made ? (
                    <span className="text-[15px] font-bold text-ok">اتعمل النهارده <span className="num">{fmt(r.madeToday)}</span> {u(r)}</span>
                  ) : r.status === "ok" ? <Badge tone="ok">كفاية</Badge> : <Badge tone="neutral">حدد الكمية المثالية</Badge>}
                  {r.status === "make" && can("production.run") && access.allows(r.product) ? <Button size="lg" icon={<Play />} onClick={() => nav(`/manufacturing/make?product=${r.product.id}`)}>ابدأ</Button> : null}
                </div>
                <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-2/60 p-2.5 text-center">
                  <Fig label="الموجود" value={`${fmt(r.onHand)}`} sub={r.expiring > 0 ? `بينتهي ${fmt(r.expiring)}` : undefined} danger={r.expiring > 0} />
                  <Fig label="المتوقع يتصرف" value={r.forecast === null ? "—" : fmt(r.forecast)} sub={r.basis === "weekday" ? `نفس اليوم · ${r.samples} أسابيع` : r.basis === "recent" ? `متوسط ${r.samples} يوم` : undefined} />
                  <span className="grid">
                    <dt className="text-[11.5px] font-semibold text-muted">المثالي</dt>
                    <dd className="flex items-center justify-center gap-1"><span className="num text-[15px] font-bold">{r.par ? fmt(r.par) : "—"}</span>{manage ? <button type="button" aria-label="تعديل الكمية المثالية" onClick={() => setEdit(r)} className="grid size-6 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"><Pencil className="size-3.5" /></button> : null}</dd>
                  </span>
                </dl>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={show === "make" ? <CheckCircle2 /> : <CalendarCheck />} title={show === "make" ? "مفيش حاجة مطلوبة النهارده" : show === "done" ? "لسه ما اتعملش حاجة النهارده" : "مفيش منتجات"} body={show === "make" ? "المخزون مكفّي البيع المتوقع." : undefined} />}
      <p className="rounded-2xl border border-line bg-surface-2/60 px-4 py-2.5 text-[13px] text-muted">المطلوب = الأكبر من الكمية المثالية أو المتوقع يتصرف (نفس اليوم في آخر 4 أسابيع + {Math.round(SAFETY * 100)}٪ احتياطي)، ناقص الموجود الصالح.</p>
      {edit ? <ParDialog row={edit} branchId={prod.branchId} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function Fig({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <span className="grid">
      <dt className="text-[11.5px] font-semibold text-muted">{label}</dt>
      <dd className="num text-[15px] font-bold">{value}</dd>
      {sub ? <dd className={cn("text-[10.5px]", danger ? "font-semibold text-danger" : "text-muted")}>{sub}</dd> : null}
    </span>
  );
}

function ParDialog({ row, branchId, onClose }: { row: PlanRow; branchId: string | null; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [par, setPar] = useState(row.par);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await setDailyMinimum(db, row.product, par, branchId);
      toast({ tone: "success", title: "اتحفظت الكمية المثالية" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={row.product.name.ar} description="الكمية اللي لازم تكون جاهزة أول اليوم في المطبخ"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ</Button></div>}>
      <Num autoFocus big label="الكمية المثالية" suffix={row.unit === "kg" ? "كيلو" : "قطعة"} value={par} onChange={setPar} hint="سيبها صفر لو عايز الخطة تمشي على البيع بس" />
    </Dialog>
  );
}
