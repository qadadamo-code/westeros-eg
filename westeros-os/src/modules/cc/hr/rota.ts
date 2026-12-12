/** شيفتات الوظائف والراحات والتبديل (Mohammed 2026-12-12): لكل وظيفة شيفتين أو أكتر بمواعيد وعدد مطلوب، الموظف متسكّن على شيفت،
 *  جدول الشهر بيتعمل لوحده، والموظف بياخد راحته من رصيده أو يبدّل مع زميل في نفس الوظيفة بموافقته، ومفيش شيفت يفضل ناقص. */
import type { RotaShift, ShiftSwap } from "@/data/types";

export interface JobShift { id: string; name: string; start: string; end: string; need: number }
export const DEFAULT_SHIFTS: JobShift[] = [
  { id: "s1", name: "الشيفت الصباحي", start: "09:00", end: "17:00", need: 1 },
  { id: "s2", name: "الشيفت المسائي", start: "17:00", end: "01:00", need: 1 },
];

export const stationOf = (jobId: string, shiftId: string) => `job:${jobId}:${shiftId}`;
export function parseStation(s: string | null | undefined): { jobId: string; shiftId: string } | null {
  const m = /^job:([^:]+):(.+)$/.exec(s ?? "");
  return m ? { jobId: m[1], shiftId: m[2] } : null;
}
export const offTag = (memberId: string) => `off:${memberId}`;
/** صاحب الراحة على السطر ده (لو اتاخد راحة) */
export const offOwner = (r: Pick<RotaShift, "note">) => (/^off:([^|\s]+)/.exec(r.note ?? "")?.[1] ?? null);

export const monthDays = (month: string): string[] => {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
};
export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const addDaysIso = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
export const shiftHours = (start: string, end: string) => (((hm(end) - hm(start) + 1440) % 1440) || 1440) / 60;

export interface PlanPerson { memberId: string; jobId: string; shiftId: string; branchId: string; weeklyOff: number[]; offMode: "weekly" | "monthly" }
export type NewRota = Omit<RotaShift, "id" | "restaurantId" | "createdAt" | "updatedAt">;

/** سطور جدول الشهر: سطر لكل موظف في كل يوم على شيفته؛ اللي راحته أسبوعية بيتساب يوم راحته؛ اللي عنده سطر في اليوم ده بيتساب (مش بنكرر). */
export function planMonth(month: string, people: PlanPerson[], shifts: Map<string, JobShift[]>, existing: Pick<RotaShift, "membershipId" | "date" | "note">[], from: string): NewRota[] {
  const has = new Set(existing.flatMap((r) => [r.membershipId, offOwner(r)].filter(Boolean).map((m) => `${m}|${r.date}`)));
  const out: NewRota[] = [];
  for (const p of people) {
    const sh = shifts.get(p.jobId)?.find((s) => s.id === p.shiftId);
    if (!sh) continue;
    for (const date of monthDays(month)) {
      if (date < from || has.has(`${p.memberId}|${date}`)) continue;
      if (p.offMode === "weekly" && p.weeklyOff.includes(weekday(date))) continue;
      out.push({ branchId: p.branchId, membershipId: p.memberId, date, start: sh.start, end: sh.end, breakMin: 0, station: stationOf(p.jobId, sh.id), templateId: null, published: true, publishedAt: new Date().toISOString(), note: "" });
    }
  }
  return out;
}

/** كام واحد شغال على الشيفت ده في اليوم ده */
export const staffed = (rows: Pick<RotaShift, "date" | "station" | "membershipId">[], date: string, station: string) => rows.filter((r) => r.date === date && r.station === station && r.membershipId).length;

/** أيام الراحة اللي اتاخدت في الشهر */
export const offsUsed = (rows: Pick<RotaShift, "date" | "note">[], memberId: string, month: string) => rows.filter((r) => r.date.startsWith(month) && offOwner(r) === memberId).length;

export interface OffCheck { ok: boolean; alone: boolean; reason: string }
/** ينفع ياخد اليوم ده راحة؟ لازم رصيد (لو الراحة شهرية)، والشيفت يفضل مغطّى: إما العدد يكفي من غيره، أو زميل يغطيه. */
export function canTakeOff(o: { rows: Pick<RotaShift, "date" | "station" | "membershipId" | "note">[]; row: Pick<RotaShift, "date" | "station">; memberId: string; need: number; offMode: "weekly" | "monthly"; offDays: number; today: string }): OffCheck {
  if (o.row.date < o.today) return { ok: false, alone: false, reason: "اليوم ده عدى" };
  if (o.offMode === "monthly" && offsUsed(o.rows, o.memberId, o.row.date.slice(0, 7)) >= o.offDays) return { ok: false, alone: false, reason: `خلصت رصيد راحتك الشهر ده (${o.offDays} أيام)` };
  const alone = staffed(o.rows, o.row.date, o.row.station ?? "") - 1 >= o.need;
  return { ok: true, alone, reason: alone ? "" : "الشيفت هيفضل ناقص، لازم زميل يغطيك" };
}

export interface Colleague { memberId: string; free: boolean; double: boolean }
/** زمايل نفس الوظيفة اللي ممكن يغطّوا يوم: اللي مش شغال اليوم ده (فاضي)، أو شغال الشيفت التاني (شيفتين ورا بعض، لو العقد يسمح والإدارة توافق). */
export function coverOptions(rows: Pick<RotaShift, "date" | "station" | "membershipId">[], date: string, station: string, mates: string[], me: string, allowDouble: boolean): Colleague[] {
  return mates.filter((m) => m !== me).flatMap((m): Colleague[] => {
    const mine = rows.filter((r) => r.date === date && r.membershipId === m);
    if (mine.some((r) => r.station === station)) return [];
    if (!mine.length) return [{ memberId: m, free: true, double: false }];
    return allowDouble ? [{ memberId: m, free: false, double: true }] : [];
  });
}

export type SwapKind = "swap" | "give" | "off";
export interface SwapPlan { kind: SwapKind; shiftId: string; backShiftId: string | null; toId: string; needsManager: boolean }
/** طلبات «كل أسبوع»: نفس اليوم من الأسبوع لحد آخر سطر منشور عندي */
export function weeklyPairs(rows: RotaShift[], me: string, mate: string, first: RotaShift, back: RotaShift | null): { mine: RotaShift; back: RotaShift | null }[] {
  const gap = back ? Math.round((Date.parse(back.date) - Date.parse(first.date)) / 86_400_000) : 0;
  const out: { mine: RotaShift; back: RotaShift | null }[] = [];
  for (let d = first.date; ; d = addDaysIso(d, 7)) {
    const mine = rows.find((r) => r.date === d && r.membershipId === me && r.station === first.station);
    if (!mine) break;
    const b = back ? rows.find((r) => r.date === addDaysIso(d, gap) && r.membershipId === mate && r.station === back.station) ?? null : null;
    if (back && !b) break;
    out.push({ mine, back: b });
  }
  return out;
}

export const SWAP_KIND: Record<SwapKind, string> = { swap: "تبديل شيفت", give: "يغطي شيفتي", off: "راحة وزميل يغطي" };
export const SWAP_STATUS: Record<ShiftSwap["status"], { label: string; tone: "warn" | "info" | "ok" | "danger" | "neutral" }> = {
  pending: { label: "مستني رد زميلك", tone: "warn" }, accepted: { label: "زميلك وافق، مستني الإدارة", tone: "info" },
  approved: { label: "اتنفذ", tone: "ok" }, rejected: { label: "اترفض", tone: "danger" }, cancelled: { label: "اتلغى", tone: "neutral" },
};
