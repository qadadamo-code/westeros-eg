/**
 * سجل حرارة الثلاجات والفريزرات (Saqr 2026-12-12, suggestion 10): two readings a day per cold warehouse, alert the
 * management when one is out of the warehouse's range. Readings are rows of staff_task_log (no new table): taskId
 * "temp:<locationId>", title = the reading in °C, place = the warehouse name, dueAt = the slot it answers. Pure.
 */
import type { StorageLocation } from "@/data/types";

export type ColdKind = "fridge" | "freezer";
export const TEMP_TASK = "temp:";
export const isTempLog = (taskId: string) => taskId.startsWith(TEMP_TASK);

/** the cold warehouses: نوع المخزن مبرد / مجمد, or the older fridge / freezer kind */
export function coldKind(l: Pick<StorageLocation, "kind" | "type">): ColdKind | null {
  if (l.type === "freezer" || l.kind === "freezer") return "freezer";
  if (l.type === "cold" || l.kind === "fridge") return "fridge";
  return null;
}

export const DEFAULT_RANGE: Record<ColdKind, { min: number; max: number }> = { fridge: { min: 0, max: 5 }, freezer: { min: -25, max: -15 } };
export const DEFAULT_TIMES: [string, string] = ["10:00", "20:00"];

export type TempState = "ok" | "high" | "low";
export function tempState(t: number, r: { min: number; max: number }): TempState {
  return t > r.max ? "high" : t < r.min ? "low" : "ok";
}

export interface Reading { locationId: string; temp: number; at: string; by: string | null; slot: 0 | 1; photo?: string }

/** a log row back to a reading (null for any other task) */
export function readingOf(l: { taskId: string; title: string; doneAt: string; doneBy: string | null; dueAt?: string | null; photo?: string }, times: [string, string] = DEFAULT_TIMES, hourOf: (iso: string) => string): Reading | null {
  if (!isTempLog(l.taskId)) return null;
  const temp = Number(l.title);
  if (!Number.isFinite(temp)) return null;
  return { locationId: l.taskId.slice(TEMP_TASK.length), temp, at: l.doneAt, by: l.doneBy, slot: slotOf(hourOf(l.doneAt), times), photo: l.photo };
}

/** which of the day's two readings a time answers: before the middle of the two times = the first */
export function slotOf(hm: string, times: [string, string]): 0 | 1 {
  const m = (s: string) => { const [h, mi] = s.split(":").map(Number); return h * 60 + (mi || 0); };
  return m(hm) < (m(times[0]) + m(times[1])) / 2 ? 0 : 1;
}

/** the slots that are due by now and have no reading yet */
export function missingSlots(readings: Pick<Reading, "slot">[], nowHm: string, times: [string, string]): (0 | 1)[] {
  const m = (s: string) => { const [h, mi] = s.split(":").map(Number); return h * 60 + (mi || 0); };
  const out: (0 | 1)[] = [];
  for (const s of [0, 1] as const) if (m(nowHm) >= m(times[s]) && !readings.some((r) => r.slot === s)) out.push(s);
  return out;
}

/** «من 25° إلى 15° تحت الصفر»: no minus signs, so it reads the same in any right-to-left text (cards, badges) */
export function rangeText(r: { min: number; max: number }): string {
  const d = (t: number) => `${Math.abs(t)}°`;
  if (r.min < 0 && r.max < 0) return `من ${d(r.min)} إلى ${d(r.max)} تحت الصفر`;
  const one = (t: number) => (t < 0 ? `${d(t)} تحت الصفر` : d(t));
  return `من ${one(r.min)} إلى ${one(r.max)}`;
}
