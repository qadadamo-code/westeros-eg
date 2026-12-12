/**
 * النقاط والمكافآت (Mohammed وافق على الاقتراح 2026-12-12 19:22): كل موظف بيبدأ الشهر بـ 100 نقطة، بتزيد وتقل تلقائي
 * من النظام (الحضور، المهام، تغطية الشيفتات، الجزاءات، التقييم، العهدة) وبحركات يدوية من المدير بسبب.
 * آخر الشهر: المستوى، ومكافأة كل نقطة فوق البداية، وموظف الشهر. كل الأرقام بتتعدل. Pure (points.test.ts).
 */
import { ACTION_LABEL, type Penalty } from "./model";

export interface PointsRules {
  start: number;
  cleanMonth: number; task: number; cover: number; targetDay: number; kudos: number; evalPer10: number;
  late: number; absent: number; missedTask: number; complaint: number; custody: number;
  violation: Record<Penalty["action"], number>;
  gold: number; silver: number; normal: number;
  /** جنيه لكل نقطة فوق البداية */
  pointValue: number;
  /** مكافأة موظف الشهر (جنيه) */
  eotmBonus: number;
  /** اللي تحت الاختبار بياخد فلوس؟ (اللائحة: لأ) */
  probationCash: boolean;
  /** الاعتراض خلال كام ساعة */
  objectionHours: number;
  /** المكافأة (Mohammed 2026-12-12): "gift" = الموظف بيحوّل رصيد نقاطه لكارت هدية يتصرف من الكاشير؛ "salary" = على المرتب */
  reward: "gift" | "salary";
  /** أقل رصيد نقاط يقدر يحوّله لكارت هدية */
  redeemMin: number;
}
export const DEFAULT_POINTS: PointsRules = {
  start: 100, cleanMonth: 10, task: 1, cover: 5, targetDay: 2, kudos: 5, evalPer10: 1,
  late: -1, absent: -10, missedTask: -2, complaint: -5, custody: -5,
  violation: { verbal: -5, written: -10, deduct: -10, final: -15, suspend: -20, terminate: -20 },
  gold: 120, silver: 100, normal: 80, pointValue: 10, eotmBonus: 1000, probationCash: false, objectionHours: 48, reward: "gift", redeemMin: 20,
};
export const pointsRulesOf = (p: Partial<PointsRules> | undefined): PointsRules => ({ ...DEFAULT_POINTS, ...(p ?? {}), violation: { ...DEFAULT_POINTS.violation, ...(p?.violation ?? {}) } });

/** الحركات اليدوية الجاهزة (المدير يختار أو يكتب رقم) */
export const MANUAL_PRESETS = (r: PointsRules) => [
  { key: "kudos", label: "إشادة من عميل أو من المدير", pts: r.kudos },
  { key: "complaint", label: "شكوى عميل مؤكدة", pts: r.complaint },
  { key: "missedTask", label: "مهمة اتسابت أو اترفضت", pts: r.missedTask },
  { key: "targetDay", label: "يوم حقق فيه التارجت", pts: r.targetDay },
  { key: "other", label: "سبب تاني", pts: 0 },
];

export interface PointLine { key: string; date: string; pts: number; label: string; auto: boolean; ref?: string }
export interface PointsInput {
  lateCount: number; absent: number; scheduled: number;
  tasksDone: number; covers: number;
  warnings: { id: string; date: string; action: Penalty["action"]; name: string }[];
  evals: { id: string; date: string; total: number }[];
  custody: { id: string; date: string; item: string }[];
  manual: { id: string; date: string; pts: number; reason: string }[];
  month: string;
}
export interface PointsMonth { lines: PointLine[]; total: number; level: Level; cash: number; clean: boolean; penalties: number }
export type Level = "gold" | "silver" | "normal" | "watch";
export const LEVEL: Record<Level, { label: string; tone: "brass" | "info" | "neutral" | "danger" }> = {
  gold: { label: "ذهبي", tone: "brass" }, silver: { label: "فضي", tone: "info" }, normal: { label: "عادي", tone: "neutral" }, watch: { label: "محتاج متابعة", tone: "danger" },
};
export const levelOf = (total: number, r: PointsRules): Level => (total >= r.gold ? "gold" : total >= r.silver ? "silver" : total >= r.normal ? "normal" : "watch");

const end = (month: string) => `${month}-28`;

export function monthPoints(x: PointsInput, r: PointsRules, cashOk = true): PointsMonth {
  const lines: PointLine[] = [];
  const add = (l: PointLine) => { if (l.pts) lines.push(l); };
  const d = end(x.month);
  if (x.scheduled > 0 && x.lateCount === 0 && x.absent === 0) add({ key: "clean", date: d, pts: r.cleanMonth, label: "شهر كامل من غير تأخير ولا غياب", auto: true });
  if (x.lateCount) add({ key: "late", date: d, pts: r.late * x.lateCount, label: `تأخير ${x.lateCount} مرة`, auto: true });
  if (x.absent) add({ key: "absent", date: d, pts: r.absent * x.absent, label: `غياب من غير إذن ${x.absent} يوم`, auto: true });
  if (x.tasksDone) add({ key: "tasks", date: d, pts: r.task * x.tasksDone, label: `${x.tasksDone} مهمة خلصت`, auto: true });
  if (x.covers) add({ key: "cover", date: d, pts: r.cover * x.covers, label: `غطّى شيفت زميل ${x.covers} مرة`, auto: true });
  for (const w of x.warnings) add({ key: `w:${w.id}`, date: w.date, pts: r.violation[w.action] ?? 0, label: `مخالفة: ${w.name}`, auto: true, ref: w.id });
  for (const e of x.evals) add({ key: `e:${e.id}`, date: e.date, pts: Math.floor(e.total / 10) * r.evalPer10, label: `التقييم ${e.total}%`, auto: true, ref: e.id });
  for (const c of x.custody) add({ key: `c:${c.id}`, date: c.date, pts: r.custody, label: `عهدة اتحسبت عليه: ${c.item}`, auto: true, ref: c.id });
  for (const m of x.manual) add({ key: `m:${m.id}`, date: m.date, pts: m.pts, label: m.reason, auto: false, ref: m.id });
  lines.sort((a, b) => a.date.localeCompare(b.date));
  const total = r.start + lines.reduce((s, l) => s + l.pts, 0);
  const cash = cashOk ? Math.max(0, total - r.start) * r.pointValue : 0;
  return { lines, total, level: levelOf(total, r), cash, clean: x.lateCount === 0 && x.absent === 0, penalties: x.warnings.length };
}

/** موظف الشهر: أعلى رصيد من غير جزاء في الشهر (التعادل: الأعلى في التقييم) */
export function employeeOfMonth(rows: { id: string; m: PointsMonth; evalAvg: number; eligible: boolean }[]): string | null {
  const ok = rows.filter((r) => r.eligible && r.m.penalties === 0).sort((a, b) => b.m.total - a.m.total || b.evalAvg - a.evalAvg);
  return ok[0]?.id ?? null;
}

/** لسه في وقت الاعتراض؟ */
export const canObject = (date: string, r: PointsRules, now = Date.now()) => now - Date.parse(`${date}T23:59:59+02:00`) <= r.objectionHours * 3_600_000;

export function pointsLines(r: PointsRules): string[] {
  const v = (Object.entries(r.violation) as [Penalty["action"], number][]).map(([a, n]) => `${ACTION_LABEL[a]} ${n}`).join("، ");
  return [
    `- كل موظف بيبدأ الشهر بـ ${r.start} نقطة.`,
    `- بتزيد: شهر من غير تأخير ولا غياب +${r.cleanMonth}، كل مهمة خلصت +${r.task}، تغطية شيفت زميل +${r.cover}، يوم تارجت +${r.targetDay}، إشادة +${r.kudos}، التقييم كل 10% = +${r.evalPer10}.`,
    `- بتقل: كل تأخير ${r.late}، غياب من غير إذن ${r.absent}، مهمة اتسابت ${r.missedTask}، شكوى عميل ${r.complaint}، عهدة اتحسبت ${r.custody}. المخالفات: ${v}.`,
    `- المستويات: ذهبي من ${r.gold}، فضي من ${r.silver}، عادي من ${r.normal}، وأقل من كده محتاج متابعة.`,
    r.reward === "gift"
      ? `- النقاط اللي فوق ${r.start} بتدخل رصيدك بعد قفل الشهر، وكل نقطة بـ ${r.pointValue} جنيه. لما رصيدك يوصل ${r.redeemMin} نقطة تحوّله لكارت هدية يتصرف من الكاشير${r.probationCash ? "" : " (اللي تحت الاختبار بيجمع نقاط من غير رصيد)"}.`
      : `- كل نقطة فوق ${r.start} = ${r.pointValue} جنيه في الراتب${r.probationCash ? "" : " (اللي تحت الاختبار بيجمع نقاط من غير فلوس)"}.`,
    `- موظف الشهر: أعلى رصيد من غير أي جزاء في الشهر، مكافأته ${r.eotmBonus} جنيه.`,
    `- تقدر تعترض على أي خصم نقاط من صفحتك خلال ${r.objectionHours} ساعة.`,
  ];
}

