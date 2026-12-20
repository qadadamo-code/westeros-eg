/**
 * تاريخ + ساعة بشكل عملي (Saqr 2026-12-20): خانة تاريخ عادية وجنبها قائمة ساعات كل نص ساعة، بتوقيت الجهاز.
 * The value stays an ISO instant (or null); it is shown and edited in local time, so saving twice never shifts it.
 */
import { X } from "lucide-react";
import type { ReactNode } from "react";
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
export function timeOptions(extra?: string | null, empty?: string): SelectOption[] {
  const out: string[] = [];
  for (let h = 0; h < 24; h++) out.push(`${pad(h)}:00`, `${pad(h)}:30`);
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
