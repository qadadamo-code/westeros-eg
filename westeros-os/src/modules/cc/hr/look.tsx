/**
 * شكل الموارد البشرية (Mohammed 2026-12-12: نفس تصميم Planet CRM، بألوان وستروس):
 * بطاقة هوية داكنة بلمعة ذهبي، بطاقات أرقام ببئر أيقونة وشريط لون، صفوف موظفين بصورة، شريط تبويبات سطر واحد بيتمرر.
 */
import { useRef, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { Avatar, FoldButton, useFold } from "@/ui";
import { cn } from "@/lib/cn";

export type LookTone = "brass" | "ok" | "warn" | "danger" | "info" | "neutral";
const WELL: Record<LookTone, { well: string; value: string; bar: string }> = {
  brass: { well: "bg-brass-soft text-brass-text", value: "text-ink", bar: "bg-brass" },
  ok: { well: "bg-ok-soft text-ok", value: "text-ok", bar: "bg-ok" },
  warn: { well: "bg-warn-soft text-warn", value: "text-warn", bar: "bg-warn" },
  danger: { well: "bg-danger-soft text-danger", value: "text-danger", bar: "bg-danger" },
  info: { well: "bg-info-soft text-info", value: "text-ink", bar: "bg-info" },
  neutral: { well: "bg-surface-3 text-ink-2", value: "text-ink", bar: "bg-line-strong" },
};

/** 📊 بطاقة رقم: بئر أيقونة ملوّن + العنوان + الرقم + سطر توضيح */
export function KpiCard({ icon: Icon, label, value, sub, tone = "neutral", to, className }: { icon: LucideIcon; label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: LookTone; to?: string; className?: string }) {
  const t = WELL[tone];
  const body = (
    <>
      <span aria-hidden className={cn("absolute inset-y-3 start-0 w-1 rounded-e-full", t.bar)} />
      <span className={cn("hidden size-10 shrink-0 place-items-center rounded-xl min-[480px]:grid [&_svg]:size-5", t.well)}><Icon aria-hidden /></span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-[12.5px] font-semibold text-muted">{label}</span>
        <span className={cn("mt-0.5 text-[24px] leading-tight font-bold tabular-nums", t.value)}>{value}</span>
        {sub ? <span className="mt-0.5 truncate text-[12px] text-muted">{sub}</span> : null}
      </span>
    </>
  );
  const cls = cn("relative flex min-w-0 items-start gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-sf-sm sm:p-4", to && "transition-colors hover:border-line-strong", className);
  return to ? <NavLink to={to} className={cls}>{body}</NavLink> : <div className={cls}>{body}</div>;
}

/** 🪪 البطاقة الداكنة أعلى الصفحة: صورة + اسم + سطر + رقاقات، وعلى الجنب مربعات أرقام */
export function HeroCard({ photo, name, kicker, line, chips, tiles, action }: { photo?: string | null; name: string; kicker?: ReactNode; line?: ReactNode; chips?: ReactNode; tiles?: ReactNode; action?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#141414_0%,#1d1a12_55%,#3a2c08_100%)] p-4 text-white shadow-sf sm:p-6">
      <span aria-hidden className="pointer-events-none absolute -end-20 -top-24 size-64 rounded-full bg-[#f8bb18]/20 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-28 end-1/3 size-56 rounded-full bg-[#f8bb18]/10 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:18px_18px]" />
      <div className="relative flex flex-wrap items-center gap-4 sm:gap-5">
        <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10 shadow-xl ring-4 ring-[#f8bb18]/25 sm:size-24">
          {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <Avatar name={name} size="xl" color="#c8930a" className="size-full rounded-none text-[30px]" />}
        </span>
        <div className="min-w-0 flex-1">
          {kicker ? <p className="text-[12px] font-semibold tracking-wide text-[#f8bb18]">{kicker}</p> : null}
          <h2 className="truncate text-[22px] leading-snug font-bold sm:text-[26px]">{name}</h2>
          {line ? <p className="mt-0.5 truncate text-[14px] text-white/70">{line}</p> : null}
          {chips ? <div className="mt-2.5 flex flex-wrap items-center gap-1.5">{chips}</div> : null}
        </div>
        {tiles || action ? <div className="flex w-full items-stretch gap-2 lg:w-auto">{tiles}{action}</div> : null}
      </div>
    </section>
  );
}
export function HeroChip({ icon, children, tone }: { icon?: ReactNode; children: ReactNode; tone?: "ok" | "warn" | "danger" }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold [&_svg]:size-3.5",
      tone === "ok" ? "border-emerald-300/30 bg-emerald-400/15 text-emerald-100" : tone === "warn" ? "border-amber-300/30 bg-amber-400/15 text-amber-100" : tone === "danger" ? "border-rose-300/30 bg-rose-400/15 text-rose-100" : "border-white/15 bg-white/10 text-white/90")}>
      {tone ? <span className={cn("size-1.5 rounded-full", tone === "ok" ? "bg-emerald-300" : tone === "warn" ? "bg-amber-300" : "bg-rose-300")} /> : icon}
      {children}
    </span>
  );
}
export function HeroTile({ icon, label, value, sub, to }: { icon: ReactNode; label: ReactNode; value: ReactNode; sub?: ReactNode; to?: string }) {
  const body = (
    <>
      <span className="flex items-center gap-1 text-[12px] font-semibold text-white/65 [&_svg]:size-3.5">{icon}{label}</span>
      <span className="mt-0.5 text-[22px] leading-snug font-bold tabular-nums">{value}</span>
      {sub ? <span className="text-[11.5px] text-white/55">{sub}</span> : null}
    </>
  );
  const cls = "grid min-w-0 flex-1 content-start rounded-2xl border border-white/15 bg-white/[0.07] px-3 py-2.5 sm:min-w-[8.5rem] sm:px-4 lg:flex-none";
  return to ? <NavLink to={to} className={cn(cls, "transition-colors hover:bg-white/[0.12]")}>{body}</NavLink> : <div className={cls}>{body}</div>;
}

/** شريط تبويبات سطر واحد بيتمرر بالعرض (مفيش سطرين ملخبطين على الشاشات الصغيرة) */
export function ScrollTabs({ label, items, size = "md" }: { label: string; items: { to: string; label: string; icon?: ReactNode; end?: boolean; active?: boolean; badge?: ReactNode }[]; size?: "md" | "sm" }) {
  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className={cn("flex w-max gap-1", size === "md" ? "rounded-2xl border border-line bg-surface p-1 shadow-sf-sm" : "gap-1.5")}>
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} aria-current={it.active ? "page" : undefined}
            className={({ isActive }) => {
              const on = it.active ?? isActive;
              return size === "md"
                ? cn("flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition-colors [&_svg]:size-4 [&_svg]:shrink-0", on ? "bg-ink text-surface shadow-sf-sm [&_svg]:text-brass" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
                : cn("flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition-colors [&_svg]:size-4", on ? "border-brass/60 bg-brass-soft text-brass-text" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink");
            }}>
            {it.icon}{it.label}{it.badge}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** صف موظف: صورة + اسم ووظيفة + رقاقة القسم + حالة + سهم */
export function PersonRow({ name, photo, line, chip, end, onClick, tail }: { name: string; photo?: string | null; line?: ReactNode; chip?: ReactNode; end?: ReactNode; tail?: ReactNode; onClick?: () => void }) {
  return (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      className={cn("group flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 sm:gap-4", onClick && "cursor-pointer transition-colors hover:bg-surface-2")}>
      {photo ? <img src={photo} alt="" className="size-10 shrink-0 rounded-full object-cover" /> : <Avatar name={name} />}
      <div className="grid min-w-0 flex-1">
        <span className="truncate text-[14.5px] font-semibold">{name}</span>
        {line ? <span className="truncate text-[12.5px] text-muted">{line}</span> : null}
        {chip ? <span className="mt-1 sm:hidden">{chip}</span> : null}
      </div>
      {chip ? <span className="hidden shrink-0 sm:inline-flex">{chip}</span> : null}
      {end ? <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">{end}</span> : null}
      {tail}
      {onClick ? <ChevronLeft className="size-4 shrink-0 text-faint transition-colors group-hover:text-brass-text" /> : null}
    </div>
  );
}
export function Chip({ children, dot }: { children: ReactNode; dot?: string }) {
  return <span className="inline-flex max-w-[12rem] items-center gap-1.5 truncate rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[12px] font-semibold text-ink-2">{dot ? <span className="size-2 shrink-0 rounded-full" style={{ background: dot }} /> : null}<span className="truncate">{children}</span></span>;
}
/** قسم في كارت: بئر أيقونة + عنوان + وصف قصير، وزرار على الجنب */
export function SectionHead({ icon, title, sub, action, fold = true }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; action?: ReactNode; fold?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const f = useFold(ref, fold, (p) => p.tagName === "SECTION");
  return (
    <div ref={ref} className="flex flex-wrap items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[linear-gradient(140deg,#f8bb18,#c8930a)] text-[#1a1406] shadow-sf-sm [&_svg]:size-5">{icon}</span>
      <div className="grid min-w-0 flex-1">
        <h3 className="text-[15.5px] font-bold">{title}</h3>
        {sub ? <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{sub}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      {f.can ? <FoldButton open={f.open} onClick={f.toggle} /> : null}
    </div>
  );
}
/** قايمة فاضية جوه كارت: أيقونة باهتة وسطر */
export function Empty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line px-3 py-5 text-[13.5px] text-muted [&_svg]:size-4 [&_svg]:text-faint">{icon}{children}</div>;
}
/** colour for a department chip, stable per name */
const DOTS = ["#f8bb18", "#e5664f", "#4cc683", "#7db7e3", "#c08adf", "#f59e0b", "#14b8a6", "#f472b6"];
export const dotOf = (key: string) => DOTS[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % DOTS.length];

/** نفس شريط التبويبات بس بحالة في الصفحة (مش رابط) */
export function TabBar<T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string; icon?: ReactNode; badge?: ReactNode }[] }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="tablist" aria-label={label} className="flex w-max gap-1 rounded-2xl border border-line bg-surface p-1 shadow-sf-sm">
        {items.map((it) => (
          <button key={it.value} type="button" role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)}
            className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition-colors [&_svg]:size-4 [&_svg]:shrink-0", value === it.value ? "bg-ink text-surface shadow-sf-sm [&_svg]:text-brass" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}>
            {it.icon}{it.label}{it.badge}
          </button>
        ))}
      </div>
    </div>
  );
}
