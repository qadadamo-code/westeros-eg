/**
 * التصنيع ← تصنيع صنف (Saqr 2026-12-17, approved design; replaces «وضع الشيف» of 2026-12-12): one full screen with big
 * buttons for a tablet or an iPad in the kitchen.
 * ① pick the product (today's plan first, or all products)
 * ② the quantity: the number of meals (or the raw weight and a card for each product cut from the same raw material) and
 *    the recipe scaled to it; changing any ingredient's amount moves the rest by the recipe's ratios
 * ③ the preparation steps with their photos, each with a tick, then «تم عمل جميع الخطوات · متابعة»
 * ④ what came out (weight / count), then the usual storing and saving, which prints the sticker
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChefHat, Clock3, Flame, LayoutGrid, ListChecks, Scale, Search, ShieldCheck, Thermometer, Video, Wrench, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { usePlanMoves } from "./planMoves";
import { cn } from "@/lib/cn";
import { searchHit } from "@/lib/search";
import { EmptyState, Input, Skeleton } from "@/ui";
import { buildPlan, type PlanRow } from "@/modules/production/plan";
import { useProduction } from "@/modules/production/useProduction";
import type { MfgProduct, RecipeCard } from "@/data/types";
import { cardOf } from "./RecipeCard";
import { useMakeAccess, type MakeAccess } from "./makeAccess";
import { MfgDeviceAsk, MfgDeviceBar } from "../devices/MfgDeviceAsk";

import { useThisDevice } from "@/modules/cc/devices/model";
const MakeForm = lazy(() => import("@/modules/production/NewBatchPage").then((m) => ({ default: m.MakeForm })));
const fmt = (n: number) => String(Math.round(n * 100) / 100);
type Stage = "plan" | "qty" | "steps" | "out";
/** a card with something to follow on the steps screen */
const stepsOf = (p: MfgProduct | undefined): RecipeCard | null => { const c = cardOf(p); return c && (c.steps.length || c.finalPhoto) ? c : null; };

export default function ChefTablet() {
  const nav = useNavigate();
  const { can } = useSession();
  const [params, setParams] = useSearchParams();
  const prod = useProduction();
  const access = useMakeAccess();
  // جهاز المطبخ المركزي ما بيطلع من تصنيع صنف (Saqr 2027-01-01)
  const me = useThisDevice();
  const mfgDevice = me.active && me.data?.deviceKind === "mfg";
  const asked = prod.productById.get(params.get("product") ?? "") ?? null;
  const product = asked && access.allows(asked) ? asked : null;
  const raw = (params.get("s") as Stage | null) ?? (product ? "qty" : "plan");
  const stage: Stage = product ? raw : "plan";
  const [run, setRun] = useState(0);
  const [made, setMade] = useState<string[]>([]);
  const [ticks, setTicks] = useState<Record<string, string[]>>({});
  const go = (s: Stage, p?: MfgProduct | null) => {
    const id = p === undefined ? product?.id : p?.id;
    setParams(id && s !== "plan" ? { s, product: id } : {});
    document.getElementById("make-flow")?.scrollTo({ top: 0 });
  };
  const withSteps = made.map((id) => prod.productById.get(id)).filter((p): p is MfgProduct => !!stepsOf(p));
  // the shell's scroll stays put behind the full screen
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  const STAGES: { id: Stage; label: string }[] = [
    { id: "plan", label: "الصنف" },
    { id: "qty", label: "الكمية والوصفة" },
    { id: "steps", label: "خطوات التجهيز" },
    { id: "out", label: "الناتج والحفظ" },
  ];
  const at = STAGES.findIndex((x) => x.id === stage);
  const start = (p: MfgProduct) => { setMade([]); setTicks({}); setRun((n) => n + 1); go("qty", p); };
  const back = () => (stage === "out" ? go(withSteps.length ? "steps" : "qty") : stage === "steps" ? go("qty") : go("plan", null));
  return createPortal(
    <div id="make-flow" className="fixed inset-0 z-[60] overflow-y-auto bg-bg" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          {stage === "plan" ? <ChefHat className="size-7 shrink-0 text-brass" /> : (
            <button type="button" onClick={back} className="grid size-12 shrink-0 place-items-center rounded-2xl border border-line text-ink-2 hover:text-ink" aria-label="رجوع"><ArrowRight className="size-6" /></button>
          )}
          <span className="min-w-0">
            <b className="block truncate text-[20px] leading-tight">{stage === "plan" || !product ? "تصنيع صنف" : product.name.ar}</b>
            <span className="block text-[13px] text-ink-3">خطوة {at + 1} من 4 · {STAGES[at].label}</span>
          </span>
          <ol className="mx-auto hidden items-center gap-1.5 lg:flex" aria-label="خطوات التصنيع">
            {STAGES.map((x, i) => (
              <li key={x.id} className={cn("flex items-center gap-2 rounded-full px-3.5 py-2 text-[14.5px] font-bold", i === at ? "bg-brass text-black" : i < at ? "bg-[var(--sf-ok)]/15 text-[var(--sf-ok)]" : "text-ink-3")}>
                <span className="num grid size-6 place-items-center rounded-full bg-black/10 text-[13px]">{i < at ? <Check className="size-4" /> : i + 1}</span>{x.label}
              </li>
            ))}
          </ol>
          {mfgDevice ? null : <button type="button" onClick={() => nav("/manufacturing")} className="ms-auto grid size-12 shrink-0 place-items-center rounded-2xl border border-line text-ink-2 hover:text-ink lg:ms-0" aria-label="اقفل شاشة التصنيع"><X className="size-6" /></button>}
        </div>
        <div className="h-1 bg-line/50"><div className="h-full bg-brass transition-all" style={{ width: `${((at + 1) / 4) * 100}%` }} /></div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        {!can("production.run") ? <EmptyState icon={<ShieldCheck />} title="تسجيل التشغيلات للشيف وفريق المطبخ" />
          : prod.loading || access.loading ? <Skeleton className="h-96" rounded="rounded-[24px]" />
          : !access.deviceOk ? <MfgDeviceAsk />
          : !access.userOk ? <EmptyState icon={<ShieldCheck />} title="مش مسموحلك تصنّع" body="الإدارة بتحدد مين بيصنّع من إعدادات التشغيل ← التصنيع ← مين بيصنّع." />
          : prod.loading ? <Skeleton className="h-96" rounded="rounded-[24px]" /> : (
          <>
            {stage === "plan" && !access.thisIsMfg ? <MfgDeviceBar /> : null}
            {stage === "plan" ? <PlanStage prod={prod} access={access} onPick={start} /> : null}
            {stage === "steps" ? (
              <StepsStage products={withSteps} ticks={ticks} setTicks={setTicks} onDone={() => go("out")} />
            ) : null}
            {product && stage !== "plan" ? (
              // the form stays mounted through the steps, so what was typed is kept
              <div className={stage === "steps" ? "hidden" : ""}>
                <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[24px]" />}>
                  <MakeForm key={`${product.id}-${run}`} prod={prod} product={product} phase={stage === "qty" ? "qty" : "out"} onMade={setMade}
                    onNext={() => go(withSteps.length ? "steps" : "out")} onDone={() => { setRun((n) => n + 1); go("plan", null); }} />
                </Suspense>
              </div>
            ) : null}
          </>
        )}
      </main>
    </div>,
    document.body,
  );
}

function BigButton({ children, icon, onClick, tone = "primary", className, disabled }: { children: React.ReactNode; icon?: JSX.Element; onClick: () => void; tone?: "primary" | "ghost" | "ok"; className?: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn("flex min-h-14 items-center justify-center gap-2 rounded-2xl px-6 text-[17px] font-bold transition active:scale-[0.98] disabled:opacity-40 [&>svg]:size-6",
      tone === "primary" ? "bg-brass text-black hover:brightness-105" : tone === "ok" ? "bg-[var(--sf-ok)] text-white" : "border border-line text-ink-2 hover:text-ink", className)}>
      {icon}{children}
    </button>
  );
}

function PlanStage({ prod, access, onPick }: { prod: ReturnType<typeof useProduction>; access: MakeAccess; onPick: (p: MfgProduct) => void }) {
  const levels = useLive("stockLevels").data;
  const moves = usePlanMoves(prod);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const onHand = new Map<string, number>();
    for (const l of levels) if (!prod.branchId || l.branchId === prod.branchId) onHand.set(l.itemId, (onHand.get(l.itemId) ?? 0) + l.qty);
    return buildPlan({ products: prod.products, items: prod.itemById, onHand, moves: moves.data.filter((m) => !prod.branchId || m.branchId === prod.branchId), batches: prod.batches, now: new Date().toISOString(), branchId: prod.branchId });
  }, [levels, moves.data, prod.products, prod.itemById, prod.batches, prod.branchId]);
  const make = rows.filter((r) => r.status === "make" && access.allows(r.product));
  // nothing asked for today: straight to every product
  const showAll = all || (!moves.loading && !make.length);
  const n = q.trim().toLowerCase();
  const shown = (showAll ? rows : make).filter((r) => r.product.active && access.allows(r.product) && searchHit(n, r.product.name.ar, r.product.code));
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[26px] font-extrabold">{showAll ? "إيه الصنف اللي هتصنعه؟" : "اعمل النهارده"}</h1>
        {make.length ? <BigButton tone="ghost" className="ms-auto" icon={showAll ? <Flame /> : <LayoutGrid />} onClick={() => setAll(!all)}>{showAll ? "المطلوب النهارده" : "كل الأصناف"}</BigButton> : null}
      </div>
      {showAll ? <Input icon={<Search />} placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} className="min-h-14 text-[17px]" /> : null}
      {moves.loading ? <Skeleton className="h-72" rounded="rounded-[24px]" /> : !shown.length ? (
        <div className="grid place-items-center gap-3 rounded-[28px] border border-dashed border-line p-12 text-center">
          <ChefHat className="size-14 text-brass" />
          <p className="text-[20px] font-bold">{n ? "مفيش صنف بالاسم ده" : "لسه مفيش منتجات مصنعة. أضفها من المنتجات المصنعة"}</p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => <Tile key={r.product.id} r={r} onPick={() => onPick(r.product)} />)}
        </ul>
      )}
    </div>
  );
}

function Tile({ r, onPick }: { r: PlanRow; onPick: () => void }) {
  const done = r.madeToday > 0 && r.status !== "make";
  const u = r.unit === "kg" ? "كيلو" : "قطعة";
  const steps = stepsOf(r.product)?.steps.length ?? 0;
  return (
    <li>
      <button type="button" onClick={onPick} className={cn("relative grid h-full w-full content-start gap-3 overflow-hidden rounded-[24px] border-2 bg-surface p-5 text-start transition active:scale-[0.99]", r.status === "make" ? "border-brass" : done ? "border-[var(--sf-ok)]" : "border-line hover:border-line-strong")}>
        <span className="flex items-center gap-3">
          {r.product.imageUrl ? <img src={r.product.imageUrl} alt="" className="size-16 shrink-0 rounded-2xl object-cover" /> : <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-brass/15 text-brass"><ChefHat className="size-8" /></span>}
          <span className="min-w-0 flex-1 text-[21px] font-extrabold leading-tight">{r.product.name.ar}</span>
          {done ? <CheckCircle2 className="size-8 shrink-0 text-[var(--sf-ok)]" /> : null}
        </span>
        {r.status === "make" ? (
          <span className="flex items-center gap-2 rounded-2xl bg-brass/15 px-4 py-3 text-[19px] font-bold"><Flame className="size-6 text-brass" />اعمل <span className="num">{fmt(r.suggest || r.needed)}</span> {u}</span>
        ) : (
          <span className="text-[15px] text-ink-3">موجود <span className="num">{fmt(r.onHand)}</span> {u}{done ? ` · اتعمل النهارده ${fmt(r.madeToday)}` : ""}</span>
        )}
        {steps ? <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink-2"><ListChecks className="size-4 text-brass" /><span className="num">{steps}</span> خطوات بالصور</span> : null}
      </button>
    </li>
  );
}

function StepsStage({ products, ticks, setTicks, onDone }: { products: MfgProduct[]; ticks: Record<string, string[]>; setTicks: (f: (t: Record<string, string[]>) => Record<string, string[]>) => void; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const p = products[Math.min(at, products.length - 1)];
  if (!p) return null;
  const card = stepsOf(p)!;
  const done = new Set(ticks[p.id] ?? []);
  const count = card.steps.filter((s) => done.has(s.id)).length;
  const toggle = (id: string) => setTicks((t) => { const cur = new Set(t[p.id] ?? []); if (cur.has(id)) cur.delete(id); else cur.add(id); return { ...t, [p.id]: [...cur] }; });
  const last = at >= products.length - 1;
  const finish = () => {
    setTicks((t) => ({ ...t, [p.id]: card.steps.map((s) => s.id) }));
    if (last) onDone(); else { setAt(at + 1); document.getElementById("make-flow")?.scrollTo({ top: 0 }); }
  };
  return (
    <div className="grid gap-5">
      {products.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="الأصناف">
          {products.map((x, i) => {
            const c = stepsOf(x)!;
            const n = c.steps.filter((s) => (ticks[x.id] ?? []).includes(s.id)).length;
            const all = n === c.steps.length;
            return (
              <button key={x.id} type="button" role="tab" aria-selected={i === at} onClick={() => setAt(i)}
                className={cn("flex min-h-14 shrink-0 items-center gap-2 rounded-2xl border-2 px-4 text-[16px] font-bold", i === at ? "border-brass bg-brass/10" : "border-line")}>
                {all ? <CheckCircle2 className="size-5 text-[var(--sf-ok)]" /> : <span className="num text-[13px] text-ink-3">{n}/{c.steps.length}</span>}{x.name.ar}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[24px] font-extrabold">خطوات تجهيز {p.name.ar}</h1>
          <span className="num ms-auto text-[16px] font-bold text-ink-2">{count} من {card.steps.length}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-line/60"><div className="h-full rounded-full bg-[var(--sf-ok)] transition-all" style={{ width: `${card.steps.length ? (count / card.steps.length) * 100 : 100}%` }} /></div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-ink-2">
          {card.tools ? <span className="flex items-center gap-2"><Wrench className="size-5 text-brass" />الأدوات: {card.tools}</span> : null}
          {card.video ? <a href={card.video} target="_blank" rel="noreferrer" className="flex items-center gap-2 font-semibold text-brass-text hover:underline"><Video className="size-5" />فيديو الطريقة</a> : null}
        </div>
      </div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {card.steps.map((s, i) => {
          const on = done.has(s.id);
          return (
            <li key={s.id} className={cn("grid content-start overflow-hidden rounded-[24px] border-2 bg-surface transition-colors", on ? "border-[var(--sf-ok)]" : "border-line")}>
              {s.photo ? <img src={s.photo} alt="" className="aspect-[4/3] w-full object-cover" /> : null}
              <div className="grid gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span className={cn("num grid size-11 shrink-0 place-items-center rounded-xl text-[20px] font-extrabold", on ? "bg-[var(--sf-ok)] text-white" : "bg-brass text-black")}>{i + 1}</span>
                  <p className="text-[19px] font-bold leading-snug">{s.text}</p>
                </div>
                {s.minutes || s.tempC != null ? (
                  <div className="flex flex-wrap gap-2">
                    {s.minutes ? <span className="flex items-center gap-1.5 rounded-xl bg-[var(--sf-info)]/12 px-3 py-1.5 text-[15px] font-bold text-[var(--sf-info)]"><Clock3 className="size-4" /><span className="num">{s.minutes}</span> دقيقة</span> : null}
                    {s.tempC != null ? <span className="flex items-center gap-1.5 rounded-xl bg-[var(--sf-danger)]/12 px-3 py-1.5 text-[15px] font-bold text-[var(--sf-danger)]"><Thermometer className="size-4" /><span className="num" dir="ltr">{s.tempC}°C</span></span> : null}
                  </div>
                ) : null}
                <button type="button" aria-pressed={on} onClick={() => toggle(s.id)}
                  className={cn("flex min-h-14 items-center justify-center gap-2 rounded-2xl text-[17px] font-bold transition active:scale-[0.98]", on ? "bg-[var(--sf-ok)] text-white" : "border-2 border-line text-ink-2 hover:text-ink")}>
                  <Check className="size-6" />{on ? "اتعملت" : "علّم إنها اتعملت"}
                </button>
              </div>
            </li>
          );
        })}
        {card.finalPhoto ? (
          <li className="grid content-start overflow-hidden rounded-[24px] border-2 border-dashed border-brass/60 bg-surface">
            <img src={card.finalPhoto} alt="" className="aspect-[4/3] w-full object-cover" />
            <p className="flex items-center gap-2 p-4 text-[19px] font-bold"><CheckCircle2 className="size-6 text-[var(--sf-ok)]" />ده الشكل النهائي</p>
          </li>
        ) : null}
      </ol>
      <div className="sticky bottom-0 z-10 bg-gradient-to-t from-bg via-bg/95 to-transparent pb-3 pt-6">
        <button type="button" onClick={finish} className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--sf-ok)] text-[19px] font-extrabold text-white transition active:scale-[0.99]">
          <CheckCircle2 className="size-6" />{last ? "تم عمل جميع الخطوات · متابعة" : "تم عمل جميع الخطوات · الصنف اللي بعده"}<ArrowLeft className="size-6" />
        </button>
      </div>
      <p className="-mt-3 flex items-center justify-center gap-1.5 text-[13.5px] text-ink-3"><Scale className="size-4" />بعدها هتكتب الوزن أو العدد الناتج وتحفظ</p>
    </div>
  );
}
