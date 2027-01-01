import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Popover } from "./Popover";

/**
 * علامة استفهام صغيرة جنب رقم محسوب (Saqr 2027-01-01): tap or click opens a short note on how the number is worked out.
 * Use it only where the number is calculated, not a value typed in.
 */
export function HelpDot({ text, className }: { text: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex align-middle", className)} onClick={(e) => e.stopPropagation()}>
      <Popover width="w-64" trigger={({ props }) => (
        <button type="button" {...props} aria-label="طريقة الحساب" title="طريقة الحساب"
          className="grid size-[17px] shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-[10.5px] font-bold leading-none text-muted transition-colors hover:border-primary/60 hover:text-primary">؟</button>
      )}>
        <div className="p-3 text-[13px] font-normal leading-relaxed text-ink-2">{text}</div>
      </Popover>
    </span>
  );
}

/** a label followed by its help dot */
export function HelpLabel({ children, help }: { children: ReactNode; help?: ReactNode }) {
  return help ? <span className="inline-flex items-center gap-1.5">{children}<HelpDot text={help} /></span> : <>{children}</>;
}
