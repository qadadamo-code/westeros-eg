/** الفترة في اسم ملف الإكسل (Saqr 2027-01-01): the period picker on screen registers its range; ExportButton names the file with it. */
import { useEffect } from "react";

let current: { from: string | null; to: string | null } | null = null;
export function useExportPeriod(from: string | null | undefined, to: string | null | undefined) {
  useEffect(() => {
    const me = { from: from ?? null, to: to ?? null };
    current = me;
    return () => { if (current === me) current = null; };
  }, [from, to]);
}
const dmy = (d: string) => d.slice(0, 10).split("-").reverse().join("-");
/** «اسم - من 01-12-2026 إلى 31-12-2026» or «اسم - 01-01-2027» for one day */
export function withPeriod(file: string): string {
  const p = current;
  if (!p || (!p.from && !p.to)) return file;
  if (p.from && p.to && p.from.slice(0, 10) === p.to.slice(0, 10)) return `${file} - ${dmy(p.from)}`;
  if (p.from && p.to) return `${file} - من ${dmy(p.from)} إلى ${dmy(p.to)}`;
  return p.from ? `${file} - من ${dmy(p.from)}` : `${file} - حتى ${dmy(p.to!)}`;
}
