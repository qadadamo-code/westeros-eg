/**
 * تاريخ + ساعة بشكل عملي (Saqr 2026-12-20): خانة تاريخ عادية وجنبها قائمة ساعات كل نص ساعة، بتوقيت الجهاز.
 * The value stays an ISO instant (or null); it is shown and edited in local time, so saving twice never shifts it.
 */
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type React from "react";
import { Input } from "./Input";
import { Select, type SelectOption } from "./Select";

const pad = (n: number) => String(n).padStart(2, "0");
const ar = () => typeof document === "undefined" || document.documentElement.dir === "rtl";

/** "HH:MM" in 12-hour words: 4:00 ص / 4:30 م */
export function timeLabel(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  if (Number.isNaN(h)) return hm;
  const pm = h >= 12, h12 = h % 12 || 12;
  return ar() ? `${h12}:${pad(m || 0)} ${pm ? "م" : "ص"}` : `${h12}:${pad(m || 0)} ${pm ? "PM" : "AM"}`;
}

/** every half hour of the day, plus the value if it is off the grid, plus 11:59 PM for an end */
export function timeOptions(extra?: string | null, empty?: string, step = 30): SelectOption[] {
  const out: string[] = [];
  for (let m = 0; m < 24 * 60; m += step) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  out.push("23:59");
  if (extra && !out.includes(extra)) out.push(extra);
  out.sort();
  return [...(empty != null ? [{ value: "", label: empty }] : []), ...out.map((v) => ({ value: v, label: timeLabel(v) }))];
}

const localParts = (iso: string | null | undefined) => {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};
const toIso = (date: string, time: string) => {
  const [y, mo, d] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d, h || 0, mi || 0, 0, 0).toISOString();
};

export function DateTimeInput({ label, value, onChange, edge = "start", hint }: { label?: ReactNode; value: string | null | undefined; onChange: (iso: string | null) => void; /** the hour taken when only a day is picked: start of day, or end of day */ edge?: "start" | "end"; hint?: ReactNode }) {
  const p = localParts(value);
  const fallback = edge === "end" ? "23:59" : "00:00";
  return (
    <div className="grid gap-1.5">
      {label ? <span className="text-[13px] font-semibold text-ink-2">{label}</span> : null}
      <div className="flex items-center gap-2">
        <Input type="date" dir="ltr" aria-label="التاريخ" wrapClassName="min-w-0 flex-1" value={p.date} onChange={(e) => onChange(e.target.value ? toIso(e.target.value, p.time || fallback) : null)} />
        <div className="w-32 shrink-0"><Select aria-label="الساعة" disabled={!p.date} value={p.time || ""} onChange={(e) => onChange(toIso(p.date, e.target.value || fallback))} options={timeOptions(p.time, p.date ? undefined : "—")} /></div>
        {value ? <button type="button" aria-label="مسح" title="مسح" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink" onClick={() => onChange(null)}><X className="size-4" /></button> : null}
      </div>
      {hint ? <p className="text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** a daily hour ("HH:MM" or null), from the same half-hour list */
export function TimeSelect({ label, value, onChange, hint, empty = "—" }: { label?: ReactNode; value: string | null | undefined; onChange: (hm: string | null) => void; hint?: ReactNode; empty?: string }) {
  return <Select label={label} hint={hint} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} options={timeOptions(value, empty)} />;
}

type FakeEvent = { target: { value: string }; currentTarget: { value: string } };
const ev = (value: string) => ({ target: { value }, currentTarget: { value } }) as FakeEvent as unknown as React.ChangeEvent<HTMLInputElement> & React.FocusEvent<HTMLInputElement>;

/**
 * Drop-in for <Input type="time"> across the system (Saqr 2026-12-20): same props (value or defaultValue,
 * onChange / onBlur with e.target.value "HH:MM"), shown as the half-hour list.
 */
export function TimeField({ label, hint, value, defaultValue, onChange, onBlur, disabled, className, wrapClassName, empty, step, "aria-label": ariaLabel }: {
  label?: ReactNode; hint?: ReactNode; value?: string | null; defaultValue?: string | null; disabled?: boolean; className?: string; wrapClassName?: string; dir?: string; empty?: string; "aria-label"?: string; /** minutes between choices (30) */ step?: number;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void; onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
}) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const v = value !== undefined ? value ?? "" : own;
  return (
    <div className={wrapClassName}>
      <Select label={label} hint={hint} aria-label={ariaLabel} disabled={disabled} className={className} value={v}
        onChange={(e) => { const x = e.target.value; setOwn(x); onChange?.(ev(x)); onBlur?.(ev(x)); }}
        options={timeOptions(v, empty ?? (v ? undefined : "—"), step)} />
    </div>
  );
}

/** Drop-in for <Input type="datetime-local"> whose value is a local "YYYY-MM-DDTHH:MM" string. */
export function LocalDateTimeField({ label, hint, value, onChange, max, wrapClassName, step = 5 }: { label?: ReactNode; hint?: ReactNode; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; max?: string; wrapClassName?: string; dir?: string; type?: string; step?: number }) {
  const [date, time] = (value || "").split("T");
  const t = (time ?? "").slice(0, 5);
  const emit = (d: string, h: string) => onChange(ev(d ? `${d}T${h || "00:00"}` : ""));
  return (
    <div className={`grid gap-1.5 ${wrapClassName ?? ""}`}>
      {label ? <span className="text-[13px] font-semibold text-ink-2">{label}</span> : null}
      <div className="flex items-center gap-2">
        <Input type="date" dir="ltr" aria-label="التاريخ" wrapClassName="min-w-0 flex-1" max={max?.slice(0, 10)} value={date ?? ""} onChange={(e) => emit(e.target.value, t)} />
        <div className="w-32 shrink-0"><Select aria-label="الساعة" disabled={!date} value={t} onChange={(e) => emit(date ?? "", e.target.value)} options={timeOptions(t, date ? undefined : "—", step)} /></div>
      </div>
      {hint ? <p className="text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}
