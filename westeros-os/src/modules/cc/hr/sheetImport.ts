/**
 * السجل القديم للموظفين (قبل السيستم): شكل البيانات المحفوظة وأدوات العرض بس. قراءة الشيت اتشالت (Saqr 2026-12-18).
 */

export interface ArchAdvance { date: string; amount: number; penalty: number; note: string }
export interface ArchPunch { date: string; in: string; out: string; hours: string; late: string; ot: number; mark: string; wage: number; note: string }
export interface ArchPayslip { month: string; cells: [string, string][] }
export interface ArchivePeriod {
  key: string; name: string; empNo: string; nationalId: string; nationality: string; birth: string; phone: string;
  hours: string; salary: number; daily: boolean; day: number; hour: number; otHour: number; eveningStart: string; advanceLimit: number;
  job: string; start: string; end: string; note: string; current: boolean;
  advances: ArchAdvance[]; punches: ArchPunch[];
  /** علامة اليوم من شيت الشهر: غ، Yes، ×2، … (date → mark) */
  marks: Record<string, string>;
  payslips: ArchPayslip[];
}
export const normName = (s: string) => String(s ?? "").replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, "").trim();

/** totals of one period for the screens */
export function archiveTotals(p: ArchivePeriod) {
  const advances = p.advances.reduce((s, a) => s + a.amount, 0), penalties = p.advances.reduce((s, a) => s + a.penalty, 0);
  const absent = Object.values(p.marks).filter((m) => m === "غ" || m === "غ غ").length;
  return { advances, penalties, absent };
}
