import { forwardRef, useId, useRef, type ChangeEvent, type FocusEvent, type FormEvent, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const FIELD =
  "w-full rounded-xl border border-line bg-surface text-ink placeholder:text-faint transition-[border-color,box-shadow] duration-150 outline-none " +
  "hover:border-line-strong focus:border-primary focus:shadow-[var(--sf-glow)] disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--sf-danger)_18%,transparent)]";

export function Field({ label, hint, error, children, className, htmlFor }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-[13px] font-semibold text-ink-2">
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="text-[12.5px] font-medium text-danger">{error}</p> : hint ? <p className="text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  icon?: ReactNode;
  end?: ReactNode;
  size?: "md" | "lg";
  wrapClassName?: string;
  /** خانة نسبة مئوية: بتقبل رقم من 0 لـ 100 بس (سالب لو min أقل من صفر). لو مش متحدد، أي خانة اسمها فيه ٪ أو % أو «نسبة» */
  percent?: boolean | { min?: number; max?: number };
}

/* خانات النسبة (Saqr 2026-12-19): أي خانة نسبة مئوية في النظام ما تقبلش أرقام كبيرة */
const PCT_LABEL = /[٪%]|نسبة/;
const toLatin = (v: string) => v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫،]/g, ".");
export function pctOk(v: string, min = 0, max = 100): boolean {
  const t = toLatin(v.trim());
  if (t === "" || (min < 0 && t === "-")) return true;
  if (min >= 0 && t.startsWith("-")) return false;
  if (!/^-?\d{0,3}(\.\d{0,2})?$/.test(t)) return false;
  const n = Number(t);
  return !Number.isFinite(n) || (n >= min && n <= max);
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, hint, error, icon, end, size = "md", className, wrapClassName, id, percent, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  const pct = percent === undefined ? typeof label === "string" && PCT_LABEL.test(label) : percent;
  const lim = typeof pct === "object" ? pct : {};
  const min = lim.min ?? (typeof label === "string" && label.includes("سالب") ? -100 : 0);
  const max = lim.max ?? 100;
  const last = useRef<string | null>(null);
  const guard = pct
    ? {
        inputMode: rest.inputMode ?? ("decimal" as const),
        onFocusCapture: (e: FocusEvent<HTMLInputElement>) => { last.current = e.currentTarget.value; },
        // قيمة غلط (أكبر من 100 أو حروف) بترجع زي ما كانت قبل ما الشاشة تشوفها
        onInputCapture: (e: FormEvent<HTMLInputElement>) => {
          const el = e.currentTarget;
          if (pctOk(el.value, min, max)) last.current = el.value;
          else el.value = last.current ?? "";
        },
      }
    : {};
  // خانات التاريخ والوقت (Saqr 2026-12-20): وهو بيعدل جزء (اليوم أو الساعة) المتصفح بيبعت قيمة فاضية، فالشاشة كانت
  // بتمسح الخانة وتلخبط. القيمة الناقصة بتتجاهل لحد ما تكمل، والخانة دايما من الشمال لليمين.
  const dated = rest.type === "date" || rest.type === "time" || rest.type === "datetime-local" || rest.type === "month";
  const dateGuard = dated
    ? {
        dir: rest.dir ?? "ltr",
        onChange: rest.onChange ? (e: ChangeEvent<HTMLInputElement>) => { if (e.target.validity?.badInput) return; rest.onChange!(e); } : undefined,
      }
    : {};
  return (
    <Field label={label} hint={hint} error={error} htmlFor={fid} className={wrapClassName}>
      <div className="relative">
        {icon ? <span className="pointer-events-none absolute inset-y-0 start-3.5 grid place-items-center text-muted [&_svg]:size-[18px]">{icon}</span> : null}
        <input
          ref={ref}
          id={fid}
          aria-invalid={error ? true : undefined}
          className={cn(FIELD, size === "lg" ? "h-13 text-[16px]" : "h-11 text-[15px]", icon ? "ps-11" : "ps-3.5", end ? "pe-12" : "pe-3.5", className)}
          {...rest}
          {...guard}
          {...dateGuard}
        />
        {end ? <span className="absolute inset-y-0 end-1 grid place-items-center">{end}</span> : null}
      </div>
    </Field>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; hint?: ReactNode; error?: ReactNode }>(function Textarea({ label, hint, error, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} htmlFor={fid}>
      <textarea ref={ref} id={fid} aria-invalid={error ? true : undefined} className={cn(FIELD, "min-h-24 resize-y px-3.5 py-2.5 text-[15px]", className)} {...rest} />
    </Field>
  );
});

/** شكل المفتاح (Saqr 2026-12-06): واضح إذا مفعل أو لا في كل السيستم: أخضر بعلامة ✓ مفعل، رمادي بعلامة ✕ مقفول */
export function SwitchTrack({ on, small }: { on: boolean; small?: boolean }) {
  return (
    <span aria-hidden className={cn("relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200", small ? "h-6 w-11" : "h-7 w-12", on ? "bg-ok" : "bg-line-strong")}>
      <span className={cn("absolute grid place-items-center rounded-full bg-white shadow-sf-sm transition-[inset-inline-start] duration-200 ease-[var(--ease-sf)]", small ? "size-5" : "size-5.5", on ? (small ? "[inset-inline-start:22px]" : "[inset-inline-start:23px]") : "[inset-inline-start:3px]")}>
        <svg viewBox="0 0 12 12" className={cn("size-3", on ? "text-ok" : "text-faint")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {on ? <path d="M2.5 6.3 5 8.6l4.5-5.2" /> : <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" />}
        </svg>
      </span>
    </span>
  );
}

/** boxed: a framed option row (label + switch close together), for settings grids on wide screens (Saqr 2026-12-18) */
export function Switch({ checked, onChange, label, description, disabled, boxed }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean; boxed?: boolean }) {
  // the label points at the switch itself: a «؟» button inside the label text must never take the tap (Saqr 2026-12-09)
  const id = useId();
  return (
    <label htmlFor={id} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-4", boxed && "min-h-14 rounded-2xl border px-3.5 py-2 transition-colors", boxed && (checked ? "border-ok/40 bg-ok/5" : "border-line bg-surface-2"), disabled && "cursor-not-allowed opacity-60")}>
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {description ? <span className="block text-[13px] text-muted">{description}</span> : null}
      </span>
      <span className="relative inline-flex shrink-0 rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary">
        <input id={id} type="checkbox" role="switch" className="sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <SwitchTrack on={checked} />
      </span>
    </label>
  );
}
