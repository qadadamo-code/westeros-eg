/**
 * التأخير والخصومات (Mohammed, 2026-12-09, "زي بلانت CRM"): كل يوم في الشهر = في الميعاد، متأخر، انصراف بدري، غياب،
 * إجازة، أو معذور (إذن معتمد أو الإدارة عذرته). الخصم بالأيام من شرائح الحضور (السماح، شرائح التأخير والانصراف، خصم الغياب)
 * وفوقها قواعد الشهر: أول كام مرة تأخير في الشهر من غير خصم، وخصم زيادة لما التأخير يتكرر. Pure: tested in lateness.test.ts.
 */
import type { DayEval } from "@/modules/hr/lib/attendance";
import { tierDays } from "@/modules/hr/lib/attendance";
import type { HrSettings as AttRules } from "@/modules/hr/lib/settings";
import type { Units } from "@/lib/money";

/** قواعد الشهر (في إعدادات الموارد البشرية) */
export interface MonthRules {
  /** أول كام مرة تأخير في الشهر من غير خصم (بتتسجل بس) */
  lateFree: number;
  /** خصم زيادة بالأيام من المرة رقم كذا في الشهر (أعلى درجة توصلها هي اللي تتحسب) */
  lateRepeat: { from: number; days: number }[];
  /** الإذن المعتمد (طلب إذن تأخير أو خروج) بيلغي خصم تأخير وانصراف اليوم ده */
  permissionExcuses: boolean;
  /**
   * طريقة الحساب (Mohammed 2026-12-12 «التأخير خده من الشيت»): "minutes" = كل دقايق التأخير بعد السماح × معامل × أجر الساعة،
   * ومن المرة رقم كذا في الشهر نسبة ثابتة من أجر اليوم (lateBands). "tiers" = شرائح الأيام القديمة (lateFree / lateRepeat).
   */
  method?: "minutes" | "tiers";
  /** ساعات يوم الشغل (أجر الساعة = أجر اليوم ÷ الساعات) */
  hoursPerDay?: number;
  /** دقيقة التأخير = معامل × أجر الدقيقة (الشيت: ×2) */
  lateFactor?: number;
  /** دقيقة الانصراف بدري = معامل × أجر الدقيقة (الشيت: ×1) */
  earlyFactor?: number;
  /** من المرة رقم from للمرة رقم to في الشهر: خصم pct% من أجر اليوم بدل الدقايق */
  lateBands?: { from: number; to: number; pct: number }[];
  /** الساعات الإضافية: بعد حد أدنى (دقيقة) كل الدقايق × المعامل × أجر الساعة */
  otOn?: boolean;
  otMinMin?: number;
  otFactor?: number;
  /** أجر اليوم بيتقرّب لفوق لأقرب كام جنيه (الشيت: 5)، 0 = من غير تقريب */
  dayRound?: number;
}
export const DEFAULT_MONTH_RULES: MonthRules = {
  lateFree: 2, lateRepeat: [{ from: 5, days: 0.5 }, { from: 8, days: 1 }], permissionExcuses: true,
  method: "minutes", hoursPerDay: 9, lateFactor: 2, earlyFactor: 1, lateBands: [{ from: 4, to: 8, pct: 50 }, { from: 9, to: 31, pct: 100 }],
  otOn: true, otMinMin: 60, otFactor: 1.5, dayRound: 5,
};
/** القواعد كاملة (الناقص من الافتراضي) */
export const fullRules = (r: Partial<MonthRules> | undefined): Required<MonthRules> => ({ ...(DEFAULT_MONTH_RULES as Required<MonthRules>), ...(r ?? {}) } as Required<MonthRules>);

export type DayKind = "on_time" | "late" | "early" | "absent" | "leave" | "excused" | "off" | "open";
export const DAY_KIND: Record<DayKind, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" | "brass" }> = {
  on_time: { label: "في الميعاد", tone: "ok" }, late: { label: "متأخر", tone: "warn" }, early: { label: "انصراف بدري", tone: "warn" }, absent: { label: "غياب", tone: "danger" },
  leave: { label: "إجازة", tone: "info" }, excused: { label: "معذور", tone: "brass" }, off: { label: "راحة", tone: "neutral" }, open: { label: "لسه", tone: "neutral" },
};

export interface DayLine {
  date: string; kind: DayKind; lateMin: number; earlyMin: number; missingOut: boolean;
  /** رقم مرة التأخير في الشهر (0 لو مش متأخر أو معذور) */
  lateNo: number;
  /** الخصم بالأيام: تأخير + انصراف بدري + تكرار + غياب */
  lateDays: number; earlyDays: number; repeatDays: number; absentDays: number; total: number;
  /** الساعات الإضافية المحسوبة (دقيقة) وقيمتها بالأيام (بعد المعامل) */
  otMin: number; otDays: number;
  /** ليه مفيش خصم أو ليه في خصم زيادة */
  note: string;
  firstIn: string | null; lastOut: string | null;
}
export interface MonthSum {
  scheduled: number; worked: number; lateCount: number; lateMin: number; earlyCount: number; earlyMin: number; absent: number; leave: number; excused: number; missingOut: number;
  lateDays: number; earlyDays: number; repeatDays: number; absentDays: number; totalDays: number;
  otMin: number; otDays: number;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * one person's month. `excused`: days the management excused (date → reason); `permits`: days with an approved permission request.
 */
export function monthLines(days: DayEval[], att: Pick<AttRules, "lateTiers" | "earlyTiers" | "absenceDays">, partial: MonthRules, excused: Map<string, string>, permits: Set<string>): DayLine[] {
  const rules = fullRules(partial);
  const minutes = rules.method === "minutes";
  const hpd = rules.hoursPerDay > 0 ? rules.hoursPerDay : 9;
  const asDays = (min: number, factor: number) => round4((min / 60 / hpd) * factor);
  const otOf = (d: DayEval) => (rules.otOn && d.overtimeMin > 0 && d.overtimeMin >= rules.otMinMin ? d.overtimeMin : 0);
  let lateNo = 0;
  return [...days].sort((a, b) => a.date.localeCompare(b.date)).map((d) => {
    const missingOut = d.status === "missing_out";
    const base: DayLine = { date: d.date, kind: "off", lateMin: d.lateMin, earlyMin: d.earlyMin, missingOut, lateNo: 0, lateDays: 0, earlyDays: 0, repeatDays: 0, absentDays: 0, total: 0, otMin: 0, otDays: 0, note: "", firstIn: d.firstIn, lastOut: d.lastOut };
    if (d.status === "leave") return { ...base, kind: "leave", note: "إجازة معتمدة" };
    if (d.status === "upcoming" || (d.status === "absent" && d.deductionDays === 0 && d.scheduledMin > 0)) return { ...base, kind: "open" };
    if (d.scheduledMin === 0) return { ...base, kind: d.workedMin > 0 ? "on_time" : "off", note: d.workedMin > 0 ? "شغل يوم راحته" : "" };
    const why = excused.get(d.date);
    const permitted = rules.permissionExcuses && permits.has(d.date);
    if (d.status === "absent") {
      if (why !== undefined) return { ...base, kind: "excused", note: why || "الإدارة عذرته" };
      const absentDays = att.absenceDays;
      return { ...base, kind: "absent", absentDays, total: absentDays, note: "غياب بدون إذن" };
    }
    const late = d.lateMin > 0, early = d.earlyMin > 0 && !missingOut;
    const otMin = otOf(d), otDays = otMin ? asDays(otMin, rules.otFactor) : 0;
    if ((late || early) && (why !== undefined || permitted)) return { ...base, kind: "excused", otMin, otDays, note: why !== undefined ? why || "الإدارة عذرته" : "عنده إذن معتمد" };
    let lateDays = 0, repeatDays = 0, note = "";
    let n = 0;
    if (late && minutes) {
      n = ++lateNo;
      const band = rules.lateBands.find((b) => n >= b.from && n <= (b.to || 31) && b.pct > 0);
      if (band) { lateDays = round4(band.pct / 100); note = `المرة ${n} في الشهر: ${band.pct}% من اليوم`; }
      else { lateDays = asDays(d.lateMin, rules.lateFactor); note = `المرة ${n}: ${d.lateMin} دقيقة × ${rules.lateFactor}`; }
    } else if (late) {
      n = ++lateNo;
      const tier = tierDays(d.lateMin, att.lateTiers);
      if (n <= rules.lateFree) note = `مرة ${n} من ${rules.lateFree} مسموحين في الشهر`;
      else lateDays = tier;
      repeatDays = rules.lateRepeat.filter((r) => r.from > 0 && n >= r.from).reduce((m, r) => Math.max(m, r.days), 0);
      if (repeatDays) note = `تكرار التأخير (المرة ${n})`;
    }
    const earlyDays = early ? (minutes ? asDays(d.earlyMin, rules.earlyFactor) : tierDays(d.earlyMin, att.earlyTiers)) : 0;
    const total = round4(lateDays + earlyDays + repeatDays);
    const kind: DayKind = late ? "late" : early ? "early" : "on_time";
    return { ...base, kind, lateNo: n, lateDays, earlyDays, repeatDays, total, otMin, otDays, note: note || (missingOut ? "نسي يبصم انصراف" : otMin ? `إضافي ${otMin} دقيقة` : "") };
  });
}

export function monthSum(lines: DayLine[]): MonthSum {
  const s: MonthSum = { scheduled: 0, worked: 0, lateCount: 0, lateMin: 0, earlyCount: 0, earlyMin: 0, absent: 0, leave: 0, excused: 0, missingOut: 0, lateDays: 0, earlyDays: 0, repeatDays: 0, absentDays: 0, totalDays: 0, otMin: 0, otDays: 0 };
  for (const l of lines) {
    if (l.kind === "off" || l.kind === "open") continue;
    if (l.kind !== "leave") s.scheduled++;
    if (l.kind === "on_time" || l.kind === "late" || l.kind === "early" || (l.kind === "excused" && l.firstIn)) s.worked++;
    if (l.kind === "late") { s.lateCount++; s.lateMin += l.lateMin; }
    if (l.earlyMin > 0 && !l.missingOut && l.kind !== "excused" && l.kind !== "absent") { s.earlyCount++; s.earlyMin += l.earlyMin; }
    if (l.kind === "absent") s.absent++;
    if (l.kind === "leave") s.leave++;
    if (l.kind === "excused") s.excused++;
    if (l.missingOut) s.missingOut++;
    s.lateDays += l.lateDays; s.earlyDays += l.earlyDays; s.repeatDays += l.repeatDays; s.absentDays += l.absentDays; s.totalDays += l.total;
    s.otMin += l.otMin; s.otDays += l.otDays;
  }
  for (const k of ["lateDays", "earlyDays", "repeatDays", "absentDays", "totalDays", "otDays"] as const) s[k] = round4(s[k]);
  return s;
}

/** أجر اليوم = الراتب ÷ أيام الشهر، متقرّب لفوق لأقرب `round` جنيه (الشيت: CEILING(راتب/30، 5)) */
export const dayWage = (monthly: Units, monthDays: number, round = 0): Units => {
  if (!(monthDays > 0) || !(monthly > 0)) return 0;
  const raw = monthly / monthDays;
  const step = round > 0 ? round * 100_000 : 0;
  return step ? Math.ceil(raw / step - 1e-9) * step : Math.round(raw);
};
/** مبلغ الخصم (أو الإضافي): أيام × أجر اليوم، متقرّب لأقرب قرش */
export const deductionAmount = (days: number, monthly: Units, monthDays: number, round = 0): Units => (days > 0 ? Math.round((dayWage(monthly, monthDays, round) * days) / 1000) * 1000 : 0);

/** every date of an approved request, from..to inclusive */
export function requestDates(from: string | null, to: string | null): string[] {
  if (!from) return [];
  const out: string[] = [];
  const end = to && to >= from ? to : from;
  for (let t = Date.parse(`${from}T00:00:00Z`), e = Date.parse(`${end}T00:00:00Z`), i = 0; t <= e && i < 62; t += 86_400_000, i++) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
