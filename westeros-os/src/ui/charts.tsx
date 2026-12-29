/**
 * Report charts, Westeros look (2026-12-15, after the 21st.dev "Corbel" dashboard Mohammed sent):
 * hatched pill bars with a gold lens that glides to the bar you point at, its tooltip riding along,
 * a dashed average line, and a real empty state instead of a row of flat zeros. Time runs LTR.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAnyLoading } from "@/lib/loading";
import { Loading } from "./EmptyState";
import { motion } from "motion/react";
import { BarChart3 } from "lucide-react";
import { cn } from "@/lib/cn";
import { useReduced } from "./motion";
import type { Tone } from "./Badge";

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  tip: string;
}

const EXPO = [0.16, 1, 0.3, 1] as const;
const fillY = (v: number, max: number) => (1 - Math.min(1, Math.max(0, v) / (max || 1))) * 100;

/** a calm "nothing here yet" panel for charts and lists */
export function ChartEmpty({ text = "لا توجد بيانات في الفترة دي.", icon, className }: { text?: ReactNode; icon?: ReactNode; className?: string }) {
  const busy = useAnyLoading();
  if (busy) return <Loading compact className={cn("rounded-2xl border border-dashed border-line", className)} />;
  return (
    <div className={cn("grid place-items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted", className)}>
      <span className="grid size-10 place-items-center rounded-full bg-surface-3 text-faint [&_svg]:size-[18px]">{icon ?? <BarChart3 />}</span>
      <span>{text}</span>
    </div>
  );
}

export function BarChart({ data, height = 190, className, highlight, ariaLabel, avg = true, empty }: { data: BarDatum[]; height?: number; className?: string; highlight?: string; ariaLabel: string; avg?: boolean; empty?: ReactNode }) {
  const reduced = useReduced();
  const max = Math.max(0, ...data.map((d) => d.value));
  const pinnedIdx = (() => {
    const h = data.findIndex((d) => d.key === highlight);
    if (h >= 0) return h;
    for (let i = data.length - 1; i >= 0; i--) if (data[i].value > 0) return i;
    return data.length - 1;
  })();
  const [shown, setShown] = useState(pinnedIdx);
  const [entered, setEntered] = useState(reduced);
  const cols = useRef<HTMLDivElement>(null);
  useEffect(() => setShown(pinnedIdx), [pinnedIdx]);
  useEffect(() => {
    if (reduced) return;
    const t = window.setTimeout(() => setEntered(true), 900);
    return () => window.clearTimeout(t);
  }, [reduced]);
  if (!data.length || max <= 0) return <ChartEmpty className={className} text={empty} />;
  const n = data.length;
  const d = data[Math.min(shown, n - 1)] ?? data[0];
  const mean = data.reduce((a, x) => a + x.value, 0) / n;
  const nearest = (x: number) => {
    const box = cols.current?.getBoundingClientRect();
    if (!box || !box.width) return shown;
    return Math.max(0, Math.min(n - 1, Math.floor(((x - box.left) / box.width) * n)));
  };
  const glide = entered ? { duration: 0.5, ease: EXPO } : { duration: 0.7, ease: EXPO, delay: 0.7 };
  const barW = n > 20 ? "w-[70%]" : "w-[min(30px,62%)]";
  const tipTop = (height * fillY(d.value, max)) / 100;
  const step = n > 16 ? Math.ceil(n / 8) : n > 8 ? 2 : 1;
  return (
    <figure className={cn("relative", className)} aria-label={ariaLabel} role="img">
      <div className="relative" style={{ height }} dir="ltr">
        {[0, 0.25, 0.5, 0.75, 1].map((g, i) => (
          <motion.i key={g} aria-hidden className="pointer-events-none absolute inset-x-0 block origin-left border-t border-dashed border-line" style={{ bottom: `${g * 100}%` }}
            initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, ease: EXPO, delay: 0.1 + i * 0.05 }} />
        ))}
        {avg && n > 2 ? (
          <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 z-[2] h-0 border-t-[1.5px] border-dashed border-brass"
            initial={reduced ? false : { opacity: 0, bottom: 0 }} animate={{ opacity: 1, bottom: `${(mean / max) * 100}%` }} transition={{ duration: 0.9, ease: EXPO, delay: 0.6 }}>
            <span className="absolute -top-[19px] end-0 rounded-md bg-brass-soft px-1.5 text-[10.5px] font-bold text-brass-text" dir="rtl">المتوسط</span>
          </motion.div>
        ) : null}
        <div ref={cols} className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
          onPointerMove={(e) => { if (e.pointerType === "mouse") { const i = nearest(e.clientX); if (i !== shown) setShown(i); } }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setShown(pinnedIdx); }}
          onClick={(e) => setShown(nearest(e.clientX))}>
          {/* the lens: one gold bar gliding to the bar in focus */}
          <motion.div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center" style={{ width: `calc(100% / ${n})` }}
            initial={false} animate={{ x: `${shown * 100}%` }} transition={glide}>
            <span className={cn("relative h-full overflow-hidden rounded-full", barW)}>
              <motion.span className="sf-lens absolute inset-0 rounded-full" initial={reduced ? false : { y: "100%" }} animate={{ y: `${fillY(d.value, max)}%` }} transition={glide}>
                <span className="absolute left-1/2 top-[5px] -ml-[4px] size-2 rounded-full bg-white/90 shadow-[0_0_0_3px_rgba(255,255,255,.25)]" />
              </motion.span>
            </span>
          </motion.div>
          {data.map((x, i) => (
            <span key={x.key} className="relative flex h-full justify-center">
              <span className={cn("relative h-full overflow-hidden rounded-full", barW)}>
                <motion.span className="sf-hatch absolute inset-0 rounded-full" initial={reduced ? false : { y: "100%" }} animate={{ y: `${fillY(x.value, max)}%` }}
                  transition={{ duration: 1, ease: EXPO, delay: reduced ? 0 : 0.15 + i * 0.03 }} />
              </span>
            </span>
          ))}
          {/* the tooltip rides with the lens */}
          <motion.div aria-hidden className="pointer-events-none absolute left-0 top-0 z-[3]" style={{ width: `calc(100% / ${n})` }}
            initial={false} animate={{ x: `${shown * 100}%`, y: Math.max(-6, tipTop - 40) }} transition={glide}>
            <motion.div className="sf-tip absolute left-1/2 top-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[12px] font-semibold" dir="rtl"
              initial={false} animate={{ x: `-${8 + (shown / Math.max(1, n - 1)) * 84}%` }} transition={glide}>
              {d.tip}
            </motion.div>
          </motion.div>
        </div>
      </div>
      <figcaption className="mt-2 grid text-[11px] text-muted" dir="ltr" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {data.map((x, i) => (
          <span key={x.key} className={cn("num min-w-0 truncate text-center transition-colors", i === shown && "font-bold text-ink")}>
            {i % step === 0 || i === shown ? x.label : ""}
          </span>
        ))}
      </figcaption>
      <p className="sr-only" aria-live="polite">{d.tip}</p>
    </figure>
  );
}

const METER: Record<Tone, string> = { neutral: "bg-faint", primary: "bg-primary", brass: "bg-brass", ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", info: "bg-info" };

export function Meter({ value, max = 1, tone = "primary", className, label }: { value: number; max?: number; tone?: Tone; className?: string; label: string }) {
  const reduced = useReduced();
  const pct = Math.max(0, Math.min(1, value / (max || 1)));
  return (
    <span className={cn("block h-2 overflow-hidden rounded-full bg-surface-3", className)} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <motion.span initial={reduced ? false : { width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ type: "spring", stiffness: 160, damping: 26 }} className={cn("block h-full rounded-full", METER[tone])} />
    </span>
  );
}
