import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export function Card({ className, children, interactive, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "sf-card rounded-[22px] border border-line",
        interactive && "transition-[box-shadow,transform,border-color] duration-200 ease-[var(--ease-sf)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-sf",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

const FOLD_KEY = "westeros.fold.";
const foldKey = (title: string) => `${FOLD_KEY}${typeof location !== "undefined" ? location.pathname : ""}|${title}`;

/**
 * Folding (Mohammed 2026-12-15: fold or open any list/section on every page). The header's parent box keeps only the
 * header while folded; the choice is remembered per page and title. `accept` says which parent boxes may fold.
 */
export function useFold(ref: React.RefObject<HTMLElement | null>, enabled = true, accept: (parent: HTMLElement) => boolean = (p) => p.classList.contains("sf-card")) {
  const [can, setCan] = useState(false);
  const [open, setOpen] = useState(true);
  const keyRef = useRef("");
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!enabled || !el || !box || !accept(box) || box.children.length < 2) return;
    const t = el.querySelector("h2,h3")?.textContent?.trim() ?? "";
    if (!t) return;
    el.classList.add("sf-card-head");
    box.classList.add("sf-foldable");
    keyRef.current = foldKey(t);
    let folded = false;
    try { folded = localStorage.getItem(keyRef.current) === "1"; } catch { /* private mode */ }
    setCan(true);
    setOpen(!folded);
    box.dataset.folded = folded ? "true" : "false";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  const toggle = () => {
    const box = ref.current?.parentElement;
    const next = !open;
    setOpen(next);
    if (box) box.dataset.folded = next ? "false" : "true";
    try { if (next) localStorage.removeItem(keyRef.current); else localStorage.setItem(keyRef.current, "1"); } catch { /* ignore */ }
  };
  return { can, open, toggle };
}

export function FoldButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={open ? "اطوي" : "افتح"} title={open ? "اطوي" : "افتح"}
      className="sf-fold-btn grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-ink">
      <ChevronDown className="size-[18px]" />
    </button>
  );
}

/** Card header; inside a card with more than the header it carries a fold arrow. */
export function CardHeader({ title, subtitle, icon, action, className, fold = true }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string; fold?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { can, open, toggle } = useFold(ref, fold);
  return (
    <div ref={ref} className={cn("sf-card-head flex items-center gap-3 px-5 pt-4 pb-3", className)}>
      {icon ? <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-3 text-ink-2 [&_svg]:size-[18px]">{icon}</span> : null}
      <div className={cn("min-w-0 flex-1", can && "cursor-pointer select-none")} onClick={can ? toggle : undefined}>
        <h3 className="truncate font-sans text-[15.5px] font-bold">{title}</h3>
        {subtitle ? <p className="line-clamp-2 text-[12.5px] leading-snug text-muted">{subtitle}</p> : null}
      </div>
      {action}
      {can ? <FoldButton open={open} onClick={toggle} /> : null}
    </div>
  );
}
