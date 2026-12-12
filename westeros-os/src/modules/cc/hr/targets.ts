/**
 * التارجت والـ upsell (Mohammed 2026-12-12، لائحة وستروس): التارجت مش ثابت، بيتغير حسب الموسم.
 * الإدارة بتعمل «خطة» لفترة ولكاشيرية بعينهم، وتختار: يدوي (رقم يومي)، تلقائي (متوسط مبيعاته × زيادة)، أو مقترح (النظام يقترح والإدارة تعتمد).
 * الخطة ممكن يكون فيها أصناف بكميات يومية، وحافز يوم التارجت (مبلغ ثابت أو % من اللي فوق التارجت)، و% upsell على مبيعات أصناف بعينها.
 * الموظف ياخد الحافز بس لو عدّى الشهور المطلوبة من تعيينه (اللائحة: 3 شهور). Pure.
 */
import type { Units } from "@/lib/money";

export type TargetMode = "manual" | "auto" | "suggested";
export const MODE_LABEL: Record<TargetMode, string> = { manual: "يدوي", auto: "تلقائي", suggested: "مقترح من السيستم" };

export interface TargetItem { itemId: string; name: string; qty: number }
export interface TargetPlan {
  name: string;
  from: string;
  to: string;
  /** الكاشيرية (memberships) */
  memberIds: string[];
  mode: TargetMode;
  /** يدوي: التارجت اليومي للمبيعات (0 = من غير تارجت مبيعات) */
  daily: Units;
  /** تلقائي/مقترح: متوسط مبيعاته اليومية آخر 4 أسابيع + الزيادة دي % */
  upliftPct: number;
  /** مقترح: الرقم اللي الإدارة اعتمدته لكل كاشير */
  approved?: Record<string, Units>;
  /** أصناف لازم تتباع بكميات يومية عشان اليوم يتحسب تارجت */
  items: TargetItem[];
  bonusKind: "fixed" | "pct";
  /** fixed: مبلغ (Units) عن كل يوم تارجت · pct: % من اللي فوق التارجت (basis points) */
  bonus: number;
  /** upsell % (basis points) على مبيعات أصناف الـ upsell */
  upsellBp: number;
  upsellItems: { itemId: string; name: string }[];
  /** الحافز بعد كام شهر من التعيين */
  minMonths: number;
  active: boolean;
}

export const newPlan = (today: string): TargetPlan => ({ name: "", from: today, to: `${today.slice(0, 4)}-12-31`, memberIds: [], mode: "suggested", daily: 0, upliftPct: 10, approved: {}, items: [], bonusKind: "fixed", bonus: 0, upsellBp: 100, upsellItems: [], minMonths: 3, active: true });

export function planProblem(p: TargetPlan): string {
  if (!p.name.trim()) return "اكتب اسم الخطة";
  if (!p.from || !p.to || p.to < p.from) return "اختار فترة صح";
  if (!p.memberIds.length) return "اختار الكاشيرية";
  if (p.mode === "manual" && !p.daily && !p.items.length) return "اكتب التارجت اليومي أو ضيف أصناف";
  if (p.upsellBp < 0 || p.upsellBp > 2000) return "نسبة الـ upsell بين 0% و20%";
  if (p.items.some((i) => !(i.qty > 0))) return "كل صنف لازم كميته أكبر من صفر";
  return "";
}

/** يوم واحد لكاشير واحد */
export interface DayStat { sales: Units; items: Record<string, number>; itemSales: Record<string, Units> }
export type Stats = Map<string, Map<string, DayStat>>;

interface RecLike { kind: string; issuedAt: string; issuedBy: string | null; bill: { payable: Units; lines: { itemId: string | null; qty: number; total: Units }[] } }
const cairoDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(iso));

/** مبيعات كل كاشير في كل يوم من الفواتير (المرتجع بيتخصم) */
export function dailyStats(receipts: RecLike[]): Stats {
  const out: Stats = new Map();
  for (const r of receipts) {
    if (!r.issuedBy || (r.kind !== "SC" && r.kind !== "RC")) continue;
    const sign = r.kind === "RC" ? -1 : 1;
    const day = cairoDay(r.issuedAt);
    const m = out.get(r.issuedBy) ?? new Map<string, DayStat>();
    const d = m.get(day) ?? { sales: 0, items: {}, itemSales: {} };
    d.sales += sign * r.bill.payable;
    for (const l of r.bill.lines) if (l.itemId) { d.items[l.itemId] = (d.items[l.itemId] ?? 0) + sign * l.qty; d.itemSales[l.itemId] = (d.itemSales[l.itemId] ?? 0) + sign * l.total; }
    m.set(day, d); out.set(r.issuedBy, m);
  }
  return out;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const ROUND = 50 * 100_000;

/** المقترح: متوسط مبيعاته في الأيام اللي اشتغلها آخر 28 يوم قبل `before` + الزيادة، مقرّب لأقرب 50 ج.م */
export function suggestedGoal(stats: Map<string, DayStat> | undefined, before: string, upliftPct: number): Units {
  if (!stats) return 0;
  const from = addDays(before, -28);
  const days = [...stats.entries()].filter(([d, s]) => d >= from && d < before && s.sales > 0).map(([, s]) => s.sales);
  if (!days.length) return 0;
  const avg = days.reduce((a, b) => a + b, 0) / days.length;
  return Math.round((avg * (1 + upliftPct / 100)) / ROUND) * ROUND;
}

/** تارجت الكاشير: يدوي = رقم الخطة، تلقائي = المقترح، مقترح = اللي الإدارة اعتمدته (لو لسه ما اعتمدتش: مفيش تارجت مبيعات) */
export function goalOf(p: TargetPlan, memberId: string, stats: Stats): { goal: Units; suggested: Units; approved: boolean } {
  const suggested = suggestedGoal(stats.get(memberId), p.from, p.upliftPct);
  if (p.mode === "manual") return { goal: p.daily, suggested, approved: true };
  if (p.mode === "auto") return { goal: suggested, suggested, approved: true };
  const a = p.approved?.[memberId];
  return { goal: a ?? 0, suggested, approved: a != null };
}

export interface DayResult { date: string; sales: Units; hit: boolean; missing: string[]; bonus: Units; upsell: Units }
export function dayResult(p: TargetPlan, goal: Units, date: string, s: DayStat): DayResult {
  const missing = p.items.filter((i) => (s.items[i.itemId] ?? 0) < i.qty).map((i) => `${i.name} ${s.items[i.itemId] ?? 0}/${i.qty}`);
  const hasGoal = goal > 0 || p.items.length > 0;
  const hit = hasGoal && s.sales >= goal && !missing.length;
  const bonus = !hit ? 0 : p.bonusKind === "fixed" ? p.bonus : Math.round((Math.max(0, s.sales - goal) * p.bonus) / 10_000);
  const upsellSales = p.upsellItems.reduce((a, i) => a + Math.max(0, s.itemSales[i.itemId] ?? 0), 0);
  return { date, sales: s.sales, hit, missing, bonus, upsell: Math.round((upsellSales * p.upsellBp) / 10_000) };
}

export interface PersonTarget { memberId: string; goal: Units; suggested: Units; approved: boolean; days: DayResult[]; worked: number; hits: number; sales: Units; bonus: Units; upsell: Units; eligible: boolean }

/** شهر كاشير واحد داخل فترة الخطة */
export function monthTarget(p: TargetPlan, memberId: string, stats: Stats, month: string, hireDate: string | null): PersonTarget {
  const g = goalOf(p, memberId, stats);
  const days = [...(stats.get(memberId)?.entries() ?? [])]
    .filter(([d, s]) => d.startsWith(month) && d >= p.from && d <= p.to && s.sales !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, s]) => dayResult(p, g.goal, d, s));
  const eligible = !hireDate || addMonths(hireDate, p.minMonths) <= `${month}-28`;
  const sum = (k: "sales" | "bonus" | "upsell") => days.reduce((a, d) => a + d[k], 0);
  return { memberId, ...g, days, worked: days.length, hits: days.filter((d) => d.hit).length, sales: sum("sales"), bonus: eligible ? sum("bonus") : 0, upsell: eligible ? sum("upsell") : 0, eligible };
}

export function addMonths(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
