/** بصمة الموظف بعد انتهاء خدمته (Saqr 2026-12-20): اللي جاي من الجهاز بعد آخر يوم شغل ما بيظهرش في الحضور */
import type { AttendancePunch, StaffProfile } from "@/data/types";

const cairoDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

export function dropEndedPunches<T extends Pick<AttendancePunch, "membershipId" | "at" | "source">>(punches: T[], profiles: Iterable<Pick<StaffProfile, "membershipId" | "terminatedAt">>): T[] {
  const ended = new Map<string, string>();
  for (const p of profiles) if (p.terminatedAt) ended.set(p.membershipId, p.terminatedAt.slice(0, 10));
  if (!ended.size) return punches;
  return punches.filter((p) => {
    const last = p.membershipId ? ended.get(p.membershipId) : undefined;
    return !last || p.source !== "device" || cairoDay(p.at) <= last;
  });
}
