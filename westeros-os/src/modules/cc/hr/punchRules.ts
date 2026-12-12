/**
 * مصدر البصمة لكل وظيفة (Mohammed 2026-12-12، زي بلانت CRM بس على أجهزة وستروس): الحضور والتأخير والإضافي بيتحسبوا من
 * جهاز البصمة بس، أو من السيستم بس (PIN على جهاز المطعم، الموبايل بالموقع، التعديل اليدوي)، أو الاتنين؛
 * وبكل البصمات (دخول وخروج واستراحة) أو أول بصمة وآخر بصمة في اليوم بس. Pure (punchRules.test.ts).
 */
import type { AttendancePunch, PunchSource } from "@/data/hrTypes";
import { punchesByDay } from "@/modules/hr/lib/attendance";

export type PunchFrom = "device" | "system" | "both";
export type PunchMode = "all" | "first_last";
export interface PunchRule { from: PunchFrom; mode: PunchMode }
export const PUNCH_DEFAULT: PunchRule = { from: "both", mode: "all" };
export const PUNCH_FROM: Record<PunchFrom, string> = { device: "جهاز البصمة بس", system: "السيستم بس (PIN، الموبايل، اليدوي)", both: "الاتنين" };
export const PUNCH_MODE: Record<PunchMode, string> = { all: "كل البصمات (دخول وخروج واستراحة)", first_last: "أول بصمة وآخر بصمة في اليوم" };

const DEVICE: PunchSource[] = ["device", "csv"];
export const fromOf = (s: PunchSource): Exclude<PunchFrom, "both"> => (DEVICE.includes(s) ? "device" : "system");

type P = Pick<AttendancePunch, "at" | "membershipId" | "voided" | "kind" | "source">;

/** بصمات موظف واحد بعد قاعدة وظيفته. التعديل اليدوي من الإدارة بيتحسب دايمًا. */
export function applyPunchRule<T extends P>(punches: T[], rule: PunchRule, tz: string): T[] {
  const kept = punches.filter((p) => !p.voided && (rule.from === "both" || p.source === "manual" || fromOf(p.source) === rule.from));
  if (rule.mode === "all") return kept;
  const out: T[] = [];
  for (const day of punchesByDay(kept, tz).values()) {
    const s = [...day].sort((a, b) => a.at.localeCompare(b.at));
    out.push({ ...s[0], kind: "in" });
    if (s.length > 1) out.push({ ...s[s.length - 1], kind: "out" });
  }
  return out;
}
