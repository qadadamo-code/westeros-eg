/**
 * التصنيع ← وضع الشيف (Saqr 2026-12-12, suggestion 11): one full screen for a tablet in the kitchen, big buttons, no
 * menus or tabs: ① today's plan → pick the product ② the recipe card step by step ③ weigh and save (the usual batch
 * form, which prints the sticker after saving) → back to the plan.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, ChefHat, Clock3, Flame, LayoutGrid, Scale, Thermometer, Wrench, X } from "lucide-react";
import { useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/ui";
import { buildPlan, type PlanRow } from "@/modules/production/plan";
import { useProduction } from "@/modules/production/useProduction";
import type { MfgProduct } from "@/data/types";
import { cardOf } from "./RecipeCard";

const NewBatchPage = lazy(() => import("@/modules/production/NewBatchPage"));
const fmt = (n: number) => String(Math.round(n * 100) / 100);
type Stage = "plan" | "steps" | "make";

export default function ChefTablet() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const prod = useProduction();
  const stage = (params.get("s") as Stage | null) ?? "plan";
  const product = prod.productById.get(params.get("product") ?? "") ?? null;
  const go = (s: Stage, p?: MfgProduct | null) => { setParams(p ? { s, product: p.id } : { s }); window.scrollTo(0, 0); };
  // the shell's scroll stays put behind the full screen
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  const STAGES: { id: Stage; label: string; icon: JSX.Element }[] = [
    { id: "plan", label: "خطة اليوم", icon: <LayoutGrid /> },
    { id: "steps", label: "خطوات الوصفة", icon: <ChefHat /> },
    { id: "make", label: "الوزن والحفظ", icon: <Scale /> },
  ];
  const at = STAGES.findIndex((x) => x.id === stage);
  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-bg" dir="rtl">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur sm:px-6">
        <ChefHat className="size-7 text-brass" />
        <b className="text-[20px]">وضع الشيف</b>
        <ol className="mx-auto hidden items-center gap-2 md:flex">
          {STAGES.map((x, i) => (
            <li key={x.id} className={cn("flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-bold [&>svg]:size-5", i === at ? "bg-brass text-black" : i < at ? "bg-[var(--sf-ok)]/15 text-[var(--sf-ok)]" : "text-ink-3")}>
              <span className="num grid size-6 place-items-center rounded-full bg-black/10 text-[13px]">{i + 1}</span>{x.label}
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => nav("/manufacturing/plan")} className="ms-auto grid size-12 place-items-center rounded-2xl border border-line text-ink-2 hover:text-ink md:ms-0" aria-label="اقفل وضع الشيف"><X className="size-6" /></button>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        {prod.loading ? <Skeleton className="h-96" rounded="rounded-[24px]" /> : stage === "plan" || !product ? (
          <PlanStage prod={prod} onPick={(p) => go(cardOf(p) ? "steps" : "make", p)} />
        ) : stage === "steps" ? (
          <StepsStage product={product} onBack={() => go("plan")} onDone={() => go("make", product)} />
        ) : (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <BigButton tone="ghost" icon={<ArrowRight />} onClick={() => go(cardOf(product) ? "steps" : "plan", cardOf(product) ? product : null)}>{cardOf(product) ? "رجوع للخطوات" : "رجوع للخطة"}</BigButton>
              <b className="text-[22px]">{product.name.ar}</b>
              <BigButton tone="ok" icon={<CheckCircle2 />} className="ms-auto" onClick={() => go("plan")}>خلّصت · ع الخطة</BigButton>
            </div>
            <p className="text-[14px] text-ink-3">وزّن، اكتب الأرقام، واضغط حفظ. الستيكر بيطلع للطباعة بعد الحفظ على طول.</p>
            <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[24px]" />}><NewBatchPage /></Suspense>
          </div>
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

function PlanStage({ prod, onPick }: { prod: ReturnType<typeof useProduction>; onPick: (p: MfgProduct) => void }) {
  const levels = useLive("stockLevels").data;
  const since = useMemo(() => new Date(Date.now() - 35 * 86_400_000).toISOString(), []);
  const moves = useLive("stockMoves", { gte: { at: since } });
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const onHand = new Map<string, number>();
    for (const l of levels) if (!prod.branchId || l.branchId === prod.branchId) onHand.set(l.itemId, (onHand.get(l.itemId) ?? 0) + l.qty);
    return buildPlan({ products: prod.products, items: prod.itemById, onHand, moves: moves.data.filter((m) => !prod.branchId || m.branchId === prod.branchId), batches: prod.batches, now: new Date().toISOString(), branchId: prod.branchId });
  }, [levels, moves.data, prod.products, prod.itemById, prod.batches, prod.branchId]);
  const make = rows.filter((r) => r.status === "make");
  const shown = all ? rows : make;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[26px] font-extrabold">{all ? "كل المنتجات" : make.length ? "اعمل النهارده" : "المخزون مكفّي النهارده 👌"}</h1>
        <BigButton tone="ghost" className="ms-auto" icon={<LayoutGrid />} onClick={() => setAll(!all)}>{all ? "المطلوب بس" : "كل المنتجات"}</BigButton>
      </div>
      {moves.loading ? <Skeleton className="h-72" rounded="rounded-[24px]" /> : !shown.length ? (
        <div className="grid place-items-center gap-3 rounded-[28px] border border-dashed border-line p-12 text-center">
          <ChefHat className="size-14 text-brass" />
          <p className="text-[20px] font-bold">{all ? "لسه مفيش منتجات مصنعة" : "مفيش حاجة مطلوبة دلوقتي"}</p>
          {!all ? <BigButton onClick={() => setAll(true)} icon={<LayoutGrid />}>اختار من كل المنتجات</BigButton> : null}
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
  return (
    <li>
      <button type="button" onClick={onPick} className={cn("relative grid w-full gap-3 overflow-hidden rounded-[24px] border-2 bg-surface p-5 text-start transition active:scale-[0.99]", r.status === "make" ? "border-brass" : done ? "border-[var(--sf-ok)]" : "border-line")}>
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
      </button>
    </li>
  );
}

function StepsStage({ product, onBack, onDone }: { product: MfgProduct; onBack: () => void; onDone: () => void }) {
  const card = cardOf(product)!;
  const total = card.steps.length + (card.finalPhoto ? 1 : 0);
  const [i, setI] = useState(0);
  const step = card.steps[i];
  const last = i >= total - 1;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <BigButton tone="ghost" icon={<ArrowRight />} onClick={onBack}>الخطة</BigButton>
        <h1 className="text-[24px] font-extrabold">{product.name.ar}</h1>
        <BigButton className="ms-auto" icon={<Scale />} onClick={onDone}>اتخطّى للوزن</BigButton>
      </div>
      {card.tools ? <p className="flex items-center gap-2 text-[16px] text-ink-2"><Wrench className="size-5 text-brass" />الأدوات: {card.tools}</p> : null}
      <div className="flex justify-center gap-2" aria-hidden>
        {Array.from({ length: total }, (_, k) => <span key={k} className={cn("h-2.5 rounded-full transition-all", k === i ? "w-10 bg-brass" : k < i ? "w-2.5 bg-[var(--sf-ok)]" : "w-2.5 bg-line")} />)}
      </div>
      <div className="grid items-center gap-6 rounded-[28px] border border-line bg-surface p-6 md:grid-cols-2">
        {step ? (
          <>
            <div className="grid gap-4">
              <span className="num grid size-16 place-items-center rounded-2xl bg-brass text-[30px] font-extrabold text-black">{i + 1}</span>
              <p className="text-[28px] font-bold leading-snug">{step.text}</p>
              <div className="flex flex-wrap gap-3">
                {step.minutes ? <span className="flex items-center gap-2 rounded-xl bg-[var(--sf-info)]/12 px-4 py-2 text-[18px] font-bold text-[var(--sf-info)]"><Clock3 className="size-5" /><span className="num">{step.minutes}</span> دقيقة</span> : null}
                {step.tempC != null ? <span className="flex items-center gap-2 rounded-xl bg-[var(--sf-danger)]/12 px-4 py-2 text-[18px] font-bold text-[var(--sf-danger)]"><Thermometer className="size-5" /><span className="num">{step.tempC}°</span></span> : null}
              </div>
            </div>
            {step.photo ? <img src={step.photo} alt="" className="max-h-[50vh] w-full rounded-2xl object-cover" /> : <span className="hidden md:block" />}
          </>
        ) : (
          <>
            <div className="grid gap-3"><CheckCircle2 className="size-14 text-[var(--sf-ok)]" /><p className="text-[28px] font-bold">ده الشكل النهائي</p></div>
            {card.finalPhoto ? <img src={card.finalPhoto} alt="" className="max-h-[50vh] w-full rounded-2xl object-cover" /> : null}
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <BigButton tone="ghost" icon={<ArrowRight />} disabled={i === 0} onClick={() => setI(i - 1)}>اللي قبلها</BigButton>
        {last ? <BigButton tone="ok" icon={<Scale />} onClick={onDone}>خلّصت · يلا نوزن</BigButton> : <BigButton icon={<ArrowLeft />} onClick={() => setI(i + 1)}>الخطوة اللي بعدها</BigButton>}
      </div>
    </div>
  );
}
