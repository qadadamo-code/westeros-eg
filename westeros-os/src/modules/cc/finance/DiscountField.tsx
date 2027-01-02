/**
 * خصم بقيمة أو نسبة (Saqr 2027-01-02): فاتورة الشراء والمصروف. اكتب القيمة أو النسبة، والتانية بتتحسب لحالها.
 * The discount is stored as an amount; the percent is kept while the person last typed it, so the amount follows the
 * lines if they change afterwards.
 */
import { useEffect, useState } from "react";
import { Input } from "@/ui";
import { fromText, toText } from "./ui";

const pctText = (amount: number, base: number) => (base > 0 && amount > 0 ? String(Math.round((amount / base) * 10000) / 100) : "");

export function DiscountField({ base, value, onChange, label = "خصم" }: { base: number; value: string; onChange: (amount: string) => void; label?: string }) {
  // the percent the person typed; null while they type the amount
  const [pct, setPct] = useState<string | null>(null);
  useEffect(() => {
    if (pct == null) return;
    const p = Number(pct.replace(/,/g, ""));
    const next = Number.isFinite(p) && p > 0 ? toText(Math.round((base * Math.min(p, 100)) / 100)) : "";
    if (next !== value) onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pct, base]);
  const shown = pct ?? pctText(fromText(value), base);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted">{label}</span>
      <div className="flex items-center gap-1.5">
        <Input aria-label={`${label} قيمة`} dir="ltr" inputMode="decimal" placeholder="0" className="w-24" value={value} onChange={(e) => { setPct(null); onChange(e.target.value); }} />
        <div className="relative w-20">
          <Input aria-label={`${label} نسبة`} dir="ltr" inputMode="decimal" placeholder="0" className="w-20 pe-6" value={shown} onChange={(e) => setPct(e.target.value)} />
          <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-[13px] text-muted">%</span>
        </div>
      </div>
    </div>
  );
}
