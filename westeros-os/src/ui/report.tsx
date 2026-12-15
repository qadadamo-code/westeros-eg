/**
 * Report pieces in the Westeros look (after the 21st.dev "Corbel" dashboard, 2026-12-15):
 * count-up figures, a delta chip, a score gauge, a week × time-of-day heatmap and a focusable donut.
 * Gold (brass) carries the eye; everything else stays ink on paper / paper on ink.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useTransform } from "motion/react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { useReduced } from "./motion";
import { ChartEmpty } from "./charts";

const EXPO = [0.16, 1, 0.3, 1] as const;
const IN_OUT = [0.65, 0, 0.35, 1] as const;

/** a number that counts up to its value */
export function Count({ value, format = (n) => Math.round(n).toLocaleString("en"), duration = 1.1, delay = 0, className }: { value: number; format?: (n: number) => string; duration?: number; delay?: number; className?: string }) {
  const reduced = useReduced();
  const mv = useMotionValue(reduced ? value : 0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduced) { mv.set(value); return; }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduced, mv]);
  return <motion.span className={cn("num", className)}>{text}</motion.span>;
}

/**
 * Count-up for figures that arrive already formatted (money, "12 تشغيلة"...): after paint, the digits in the text
 * run up from zero to what React rendered, then the real text is put back. If React changes the text meanwhile,
 * the run stops at once, so the screen never disagrees with the data.
 */
export function useCountUp(ref: React.RefObject<HTMLElement | null>, deps: unknown[], duration = 900) {
  const reduced = useReduced();
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced || typeof window === "undefined") return;
    const nodes: { n: Text; final: string; last: string }[] = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
      if (/\d/.test(t.nodeValue ?? "")) nodes.push({ n: t, final: t.nodeValue ?? "", last: "" });
    }
    if (!nodes.length) return;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      let alive = false;
      for (const x of nodes) {
        if (x.last && x.n.nodeValue !== x.last) continue; // React wrote a new value: leave it alone
        const next = p >= 1 ? x.final : x.final.replace(/\d[\d,]*(\.\d+)?/g, (m) => {
          const clean = Number(m.replace(/,/g, ""));
          if (!Number.isFinite(clean)) return m;
          const dec = m.includes(".") ? m.split(".")[1].length : 0;
          const v = clean * e;
          const s = dec ? v.toFixed(dec) : String(Math.round(v));
          return m.includes(",") ? Number(s).toLocaleString("en", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s;
        });
        x.n.nodeValue = next;
        x.last = next;
        alive = true;
      }
      if (p < 1 && alive) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      for (const x of nodes) if (x.last && x.n.nodeValue === x.last) x.n.nodeValue = x.final;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** a small up/down chip: +12% / −3% */
export function Delta({ value, suffix = "%", className }: { value: number; suffix?: string; className?: string }) {
  if (!Number.isFinite(value)) return null;
  const down = value < 0;
  return (
    <span className={cn("inline-flex h-5 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-bold", down ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok", className)}>
      <ArrowUp className={cn("size-3", down && "rotate-180")} strokeWidth={2.4} aria-hidden />
      <span className="num">{Math.abs(value).toLocaleString("en", { maximumFractionDigits: 1 })}{suffix}</span>
    </span>
  );
}

const TICKS = 31;
const ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104, r2 = i % 5 === 0 ? 113 : 109;
  return { x1: 120 + r1 * Math.cos(a), y1: 125 - r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a) };
});

/** a half-circle gauge for a 0..100 share (target reached, completion...) */
export function Gauge({ value, label, sub, delta }: { value: number; label?: ReactNode; sub?: ReactNode; delta?: number }) {
  const id = useId().replace(/:/g, "");
  const reduced = useReduced();
  const score = Math.max(0, Math.min(100, value || 0));
  const v = useMotionValue(reduced ? score : 0);
  useEffect(() => {
    if (reduced) { v.set(score); return; }
    const c = animate(v, score, { duration: 1.5, delay: 0.25, ease: IN_OUT });
    return () => c.stop();
  }, [score, reduced, v]);
  const len = useTransform(v, (x) => Math.max(0.001, x / 100));
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => `${Math.round(x)}%`);
  const [lit, setLit] = useState(reduced ? Math.round((score / 100) * (TICKS - 1)) : -1);
  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });
  return (
    <div className="relative mx-auto w-full max-w-[280px]" dir="ltr">
      <svg viewBox="0 0 240 136" className="block h-auto w-full overflow-visible" role="img" aria-label={`${Math.round(score)}%`}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--sf-brass-soft)" />
            <stop offset=".55" stopColor="var(--sf-brass)" />
            <stop offset="1" stopColor="var(--sf-brass-text)" />
          </linearGradient>
        </defs>
        {TICK_LINES.map((t, i) => (
          <line key={i} {...t} stroke="var(--sf-ink)" strokeWidth={2} strokeLinecap="round" style={{ opacity: i <= lit ? 0.8 : 0.12, transition: "opacity .25s" }} />
        ))}
        <path d={ARC} fill="none" stroke="var(--sf-surface-3)" strokeWidth={16} strokeLinecap="round" />
        <motion.path d={ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--sf-surface)" stroke="var(--sf-ink)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--sf-brass)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5" dir="rtl">
        <p className="flex items-center gap-1.5">
          <motion.b className="num font-display text-[32px] font-semibold leading-none tracking-tight">{txt}</motion.b>
          {delta !== undefined ? <Delta value={delta} suffix="" /> : null}
        </p>
        {label ? <small className="text-[12px] text-muted">{label}</small> : null}
        {sub ? <small className="text-[11.5px] text-faint">{sub}</small> : null}
      </div>
    </div>
  );
}

/** rows × columns of intensity (e.g. time of day × weekday) with a floating tooltip */
export function Heatmap({ rows, cols, values, format = (v) => String(v), empty }: { rows: string[]; cols: string[]; values: number[][]; format?: (v: number) => string; empty?: ReactNode }) {
  const reduced = useReduced();
  const max = Math.max(0, ...values.flat());
  const level = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));
  const [hot, setHot] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  if (max <= 0) return <ChartEmpty text={empty} />;
  const show = (r: number, c: number, el: HTMLElement) => {
    const b = box.current?.getBoundingClientRect();
    const rc = el.getBoundingClientRect();
    if (b) setHot({ r, c, x: rc.left - b.left + rc.width / 2, y: rc.top - b.top });
  };
  return (
    <div ref={box} className="relative">
      <div className="grid items-center gap-[6px]" style={{ gridTemplateColumns: `minmax(58px,auto) repeat(${cols.length}, minmax(0,1fr))` }} onPointerLeave={() => setHot(null)}>
        <span />
        {cols.map((c) => <span key={c} className="truncate text-center text-[11px] text-muted">{c}</span>)}
        {values.map((row, r) => (
          <div key={r} className="contents">
            <span className="truncate whitespace-nowrap text-[11px] text-muted">{rows[r]}</span>
            {row.map((v, c) => (
              <span key={c} className="h-8 max-md:h-[26px]" onPointerEnter={(e) => show(r, c, e.currentTarget)} onClick={(e) => show(r, c, e.currentTarget)}>
                <motion.i className="block h-full rounded-[9px]"
                  style={{ background: `var(--sf-heat-${level(v)})`, boxShadow: hot && hot.r === r && hot.c === c ? "0 0 0 2px var(--sf-surface), 0 0 0 3.5px var(--sf-ink)" : undefined, transition: "box-shadow .2s" }}
                  initial={reduced ? false : { scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: reduced ? 0 : 0.2 + (r * cols.length + c) * 0.012 }} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1 text-[11px] text-muted" aria-hidden>
        <span className="mx-1">أقل</span>
        {[0, 1, 2, 3, 4].map((l) => <i key={l} className="size-3.5 rounded" style={{ background: `var(--sf-heat-${l})` }} />)}
        <span className="mx-1">أكتر</span>
      </div>
      <AnimatePresence>
        {hot ? (
          <motion.div className="sf-tip pointer-events-none absolute left-0 top-0 z-[3] grid gap-px whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-[12px]"
            initial={{ opacity: 0, scale: 0.94, x: hot.x, y: hot.y - 50 }} animate={{ opacity: 1, scale: 1, x: hot.x, y: hot.y - 50 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} style={{ translateX: "-50%" }} aria-hidden>
            <b className="num font-semibold">{format(values[hot.r]?.[hot.c] ?? 0)}</b>
            <span className="opacity-70">{cols[hot.c]} · {rows[hot.r]}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export const RING_COLORS = ["var(--sf-brass)", "var(--sf-ink)", "var(--sf-info)", "var(--sf-ok)", "var(--sf-warn)", "var(--sf-danger)", "var(--sf-faint)"];
const GAP = 1.4;

/** a donut you can read slice by slice: point at a slice or a legend row and the middle shows its share */
export function Ring({ rows, format, empty = "لا توجد بيانات بعد.", total: totalLabel }: { rows: { key: string; label: string; value: number }[]; format?: (v: number) => ReactNode; empty?: ReactNode; total?: ReactNode }) {
  const reduced = useReduced();
  const [focus, setFocus] = useState(-1);
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const slices = sorted.length > 7 ? [...sorted.slice(0, 6), { key: "other", label: "أخرى", value: sorted.slice(6).reduce((a, r) => a + r.value, 0) }] : sorted;
  const total = slices.reduce((a, r) => a + r.value, 0);
  if (!total) return <ChartEmpty text={empty} />;
  let acc = 0;
  const segs = slices.map((p) => { const s = { start: acc, len: (p.value / total) * 100 }; acc += s.len; return s; });
  const k = focus < 0 ? 0 : focus;
  const p = slices[k];
  const one = slices.length === 1;
  return (
    <div className="@container">
    <div className="grid items-center gap-5 @md:grid-cols-[minmax(0,1fr)_164px]">
      <ul className="grid gap-0.5 max-@md:order-2">
        {slices.map((s, i) => (
          <li key={s.key}>
            <button type="button" onPointerEnter={() => setFocus(i)} onPointerLeave={() => setFocus(-1)} onFocus={() => setFocus(i)} onBlur={() => setFocus(-1)} onClick={() => setFocus((f) => (f === i ? -1 : i))}
              className={cn("flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-start text-[13px] transition-[background-color,opacity] hover:bg-surface-3", focus >= 0 && focus !== i && "opacity-40")}>
              <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: RING_COLORS[i % RING_COLORS.length] }} />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink-2">{s.label}</span>
              <span className="num font-semibold">{format ? format(s.value) : s.value.toLocaleString("en")}</span>
              <span className="num w-10 text-end text-[12px] text-muted">{Math.round((s.value / total) * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="relative mx-auto aspect-square w-[164px] max-@md:w-40">
        <svg viewBox="0 0 160 160" className="block size-full overflow-visible" role="img" aria-label="رسم دائري">
          <circle cx="80" cy="80" r="62" fill="none" stroke="var(--sf-surface-3)" strokeWidth={20} />
          {segs.map((s, i) => (
            <motion.circle key={slices[i].key} cx="80" cy="80" r="62" fill="none" strokeWidth={20} stroke={RING_COLORS[i % RING_COLORS.length]} className="cursor-pointer"
              onPointerEnter={() => setFocus(i)} onPointerLeave={() => setFocus(-1)}
              initial={reduced ? false : { pathLength: 0, rotate: -90 }}
              animate={{ pathLength: Math.max(0, s.len - (one ? 0 : GAP)) / 100, rotate: -90 + (s.start + (one ? 0 : GAP / 2)) * 3.6, opacity: focus < 0 || focus === i ? 1 : 0.3, scale: focus === i ? 1.05 : 1 }}
              transition={{ pathLength: { duration: 1, ease: IN_OUT, delay: reduced ? 0 : 0.2 + i * 0.12 }, rotate: { duration: 1, ease: IN_OUT, delay: reduced ? 0 : 0.2 + i * 0.12 }, default: { duration: 0.4, ease: EXPO } }}
              style={{ originX: "50%", originY: "50%" }} />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center px-6 text-center">
          {focus < 0 && totalLabel ? (
            <>
              <b className="font-display text-[19px] font-semibold leading-tight">{totalLabel}</b>
              <small className="text-[11.5px] text-muted">الإجمالي</small>
            </>
          ) : (
            <>
              <b className="num font-display text-[24px] font-semibold leading-tight"><Count value={p ? (p.value / total) * 100 : 0} format={(n) => `${Math.round(n)}%`} duration={0.5} /></b>
              <small className="line-clamp-2 text-[11.5px] text-muted">{p?.label}</small>
            </>
          )}
        </div>
      </div>
    </div>
    </div>
  );
}

/** ranked bars: name, a gliding bar, the figure. Zero rows fold into one line so a list of zeros never fills a card. */
export function RankList({ rows, format, empty = "لا توجد بيانات بعد.", limit = 8 }: { rows: { key: string; label: ReactNode; value: number; tone?: string }[]; format?: (v: number) => ReactNode; empty?: ReactNode; limit?: number }) {
  const reduced = useReduced();
  const [all, setAll] = useState(false);
  const live = rows.filter((r) => r.value !== 0);
  const zeros = rows.length - live.length;
  if (!live.length) return <ChartEmpty text={empty} />;
  const max = Math.max(1e-9, ...live.map((r) => Math.abs(r.value)));
  const shown = all ? live : live.slice(0, limit);
  return (
    <div className="grid gap-1">
      <ul className="grid grid-cols-[22px_minmax(0,10rem)_minmax(0,1fr)_auto] gap-x-3 gap-y-1">
        {shown.map((r, i) => (
          <li key={r.key} className="group col-span-4 grid grid-cols-subgrid items-center rounded-xl px-1.5 py-1.5 text-[13.5px] transition-colors hover:bg-surface-3/70">
            <span className={cn("num grid size-[22px] place-items-center rounded-full text-[11px] font-bold", i === 0 ? "bg-brass text-brass-ink" : "bg-surface-3 text-muted")}>{i + 1}</span>
            <span className="truncate font-semibold text-ink-2">{r.label}</span>
            <span className="relative h-2.5 overflow-hidden rounded-full bg-surface-3">
              <motion.span className="absolute inset-y-0 start-0 rounded-full" style={{ background: r.tone ?? (i === 0 ? "linear-gradient(90deg, var(--sf-brass), color-mix(in srgb, var(--sf-brass) 70%, var(--sf-ink)))" : "var(--sf-ink-2)") }}
                initial={reduced ? false : { width: 0 }} animate={{ width: `${(Math.abs(r.value) / max) * 100}%` }} transition={{ duration: 0.9, ease: EXPO, delay: reduced ? 0 : 0.1 + i * 0.05 }} />
            </span>
            <span className="num text-end font-semibold">{format ? format(r.value) : r.value.toLocaleString("en")}</span>
          </li>
        ))}
      </ul>
      {live.length > limit || zeros ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1.5 pt-1 text-[12px] text-muted">
          {live.length > limit ? (
            <button type="button" className="font-semibold text-ink-2 underline decoration-line underline-offset-4 hover:decoration-current" onClick={() => setAll((a) => !a)}>
              {all ? "اعرض أقل" : `اعرض الكل (${live.length})`}
            </button>
          ) : <span />}
          {zeros ? <span>و <span className="num">{zeros}</span> بدون رصيد / حركة</span> : null}
        </div>
      ) : null}
    </div>
  );
}
