/**
 * مسحوبات الموظف (Saqr 2026-12-19): السلف + المشتريات على حسابه في فترة واحدة (أسبوع من السبت للجمعة، أو شهر) حسب
 * الموارد البشرية > الإعدادات > الصرف والسلف. ثلاث حدود، والكاشير بيوقف عند أول واحد يخلص:
 *  - حد السلف: من ملف الموظف (مبلغ)، وإلا نسبة اللائحة من الراتب.
 *  - حد المشتريات: من ملف الموظف > الشراء من المطعم.
 *  - حد المسحوبات الكلي: من ملف الموظف (مبلغ)، وإلا المبلغ الثابت في اللائحة، وإلا نسبة من الراتب.
 */
import type { Db } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { major, type Units } from "@/lib/money";
import { employeeOf, EMPLOYEE } from "../finance/payroll";
import { K, fileOf, payOf, settingsOf, type PayRules } from "../hr/model";
import { profileOf } from "../staffbuy/model";

export type DrawPeriod = PayRules["drawPeriod"];

/** the Cairo calendar day of an ISO moment, "2026-12-19" */
export const cairoDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** first day of the period holding `today` (week = Saturday … Friday) */
export function periodStart(today: string, period: DrawPeriod): string {
  if (period !== "week") return `${today.slice(0, 7)}-01`;
  const d = new Date(`${today}T12:00:00Z`);
  const back = (d.getUTCDay() + 1) % 7; // Saturday → 0
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}
export const periodWord = (p: DrawPeriod) => (p === "week" ? "الأسبوع" : "الشهر");

export interface DrawPart { taken: Units; limit: Units | null; left: Units | null }
export interface DrawState {
  period: DrawPeriod; from: string; salary: Units;
  adv: DrawPart; buy: DrawPart; all: DrawPart;
  /** what may still go out now, as advance / as purchase (null = no limit) */
  advLeft: Units | null; buyLeft: Units | null;
  /** where each limit came from, for the cashier's message */
  advFrom: "file" | "pct" | null; allFrom: "file" | "fixed" | "pct" | null;
}

const part = (taken: number, limit: number | null): DrawPart => ({ taken: taken as Units, limit: limit as Units | null, left: limit == null ? null : (Math.max(0, limit - taken) as Units) });
const minLeft = (...xs: (Units | null)[]): Units | null => xs.reduce<Units | null>((a, x) => (x == null ? a : a == null ? x : (Math.min(a, x) as Units)), null);

/** pure: the period's state from the rows already read (tested) */
export function drawStateOf(x: { today: string; pay: PayRules; salary: number; advanceLimit: number; drawLimit: number; buyLimit: number; advances: Pick<StaffRequest, "amount" | "createdAt" | "status">[]; buys: Pick<StaffRequest, "amount" | "createdAt" | "status">[] }): DrawState {
  const period = x.pay.drawPeriod === "week" ? "week" : "month";
  const from = periodStart(x.today, period);
  // the open work day can run past midnight (Saqr 2026-12-24), so anything after the period start counts
  const inP = (r: Pick<StaffRequest, "createdAt">) => cairoDay(r.createdAt) >= from;
  const advT = x.advances.filter((r) => (r.status === "approved" || r.status === "used") && inP(r)).reduce((a, r) => a + r.amount, 0);
  const buyT = x.buys.filter((r) => r.status === "used" && inP(r)).reduce((a, r) => a + r.amount, 0);
  const advFrom = x.advanceLimit > 0 ? "file" : x.salary > 0 && x.pay.advancePct > 0 ? "pct" : null;
  const advLimit = advFrom === "file" ? x.advanceLimit : advFrom === "pct" ? Math.floor((x.salary * x.pay.advancePct) / 100) : null;
  const allFrom = x.drawLimit > 0 ? "file" : x.pay.drawFixed > 0 ? "fixed" : x.salary > 0 && x.pay.drawPct > 0 ? "pct" : null;
  const allLimit = allFrom === "file" ? x.drawLimit : allFrom === "fixed" ? major(x.pay.drawFixed) : allFrom === "pct" ? Math.floor((x.salary * x.pay.drawPct) / 100) : null;
  const adv = part(advT, advLimit), buy = part(buyT, x.buyLimit > 0 ? x.buyLimit : null), all = part(advT + buyT, allLimit);
  return { period, from, salary: x.salary as Units, adv, buy, all, advLeft: minLeft(adv.left, all.left), buyLeft: minLeft(buy.left, all.left), advFrom, allFrom };
}

/** reads the bylaws, the employee's payroll card and buy profile, and his advances and purchases */
export async function drawState(db: Db, memberId: string, today: string): Promise<DrawState> {
  const [settingsRow] = await db.list("hrDocs", { where: { kind: K.settings }, limit: 1 }).catch(() => []);
  const pay = payOf(settingsOf(settingsRow ?? null));
  const [file] = await db.list("hrDocs", { where: { kind: K.file, memberId }, limit: 1 }).catch(() => []);
  const finId = fileOf(file ?? null).finEmployeeId;
  const fin = finId ? await db.get("finDocs", finId).catch(() => null) : null;
  const e = fin && fin.kind === EMPLOYEE ? employeeOf(fin) : null;
  const [profile] = await db.list("staffRequests", { where: { kind: "profile", memberId }, limit: 1 }).catch(() => []);
  const since = new Date(Date.parse(`${periodStart(today, pay.drawPeriod)}T00:00:00Z`) - 86_400_000).toISOString();
  const [advances, buys] = await Promise.all([
    db.list("staffRequests", { where: { kind: "advance", memberId, status: ["approved", "used"] } }).catch(() => []),
    db.list("staffRequests", { where: { kind: "request", memberId, status: "used" }, orderBy: [{ field: "createdAt", dir: "desc" }], limit: 400 }).catch(() => []),
  ]);
  return drawStateOf({
    today, pay, salary: e ? e.salary + e.allowances : 0, advanceLimit: e?.advanceLimit ?? 0, drawLimit: e?.drawLimit ?? 0,
    buyLimit: profile ? profileOf(profile).limit : 0,
    advances: advances.filter((r) => r.createdAt >= since), buys: buys.filter((r) => r.createdAt >= since),
  });
}
