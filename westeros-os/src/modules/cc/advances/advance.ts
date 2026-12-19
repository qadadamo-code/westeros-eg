/**
 * سلفة الموظف من درج الكاشير (Mohammed 2026-12-12): الكاشير بيختار الموظف والمبلغ في «صرف من الدرج»، والموظف بيوافق
 * بالرقم السري من موبايله، أو المدير بيوافق بالنيابة عنه برقمه السري على الكاشير. بعد الصرف بتترحّل على حساب سلف الموظف
 * (بتظهر في حسابه وفي كشف المرتب كرصيد سلفة بيتخصم)، وبتظهر في حركة الدرج. قواعد اللائحة (يوم الصرف وحد الشهر) من
 * إعدادات الموارد البشرية > الصرف والسلف.
 * الصفوف: staff_requests kind 'advance': pending → approved (أو declined) → used لما الفلوس تطلع من الدرج.
 */
import type { Db } from "@/data/hooks";
import type { Shift, StaffRequest } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { nowIso } from "@/lib/time";
import { cashMove } from "@/modules/pos/sale";
import { K, payOf, settingsOf } from "../hr/model";
import { drawState, periodWord } from "./draws";
import { daysText } from "../hr/policy";

export const ADVANCE = "advance" as const;

export interface AdvanceData {
  name: string;
  cashier: string;
  cashierId: string | null;
  finEmployeeId: string | null;
  shiftId: string;
  device: string;
  note?: string;
  /** a manager approved instead of the employee, at the cashier */
  onBehalf?: { id: string; name: string } | null;
  approvedAt?: string | null;
  decidedAt?: string | null;
  moveId?: string | null;
}
export const advanceOf = (r: Pick<StaffRequest, "data">) => r.data as unknown as AdvanceData;
export const advanceReason = (name: string) => `سلفة موظف · ${name}`;

/** what the bylaws allow this employee now: problem text (or null), and how much is left this period (Saqr 2026-12-19: أسبوع أو شهر، وحد المسحوبات الكلي) */
export async function advanceRules(db: Db, memberId: string, amount: Units, today: string): Promise<{ problem: string | null; left: Units | null; salary: number }> {
  const [settingsRow] = await db.list("hrDocs", { where: { kind: K.settings }, limit: 1 }).catch(() => []);
  const p = payOf(settingsOf(settingsRow ?? null));
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  const s = await drawState(db, memberId, today);
  if (p.advanceDays.length && !p.advanceDays.includes(wd)) return { problem: `السلف بتتصرف يوم ${daysText(p.advanceDays)} بس`, left: null, salary: s.salary };
  const w = periodWord(s.period);
  const m = (u: number) => formatMoney(u as Units, { lang: "ar" });
  let problem: string | null = null;
  if (s.adv.limit != null && s.adv.taken + amount > s.adv.limit) problem = `${s.advFrom === "file" ? `حد السلف في ${w} من ملف الموظف ${m(s.adv.limit)}` : `حد السلف في ${w} ${p.advancePct}% من المرتب`}. الباقي له ${m(s.adv.left ?? 0)}`;
  else if (s.all.limit != null && s.all.taken + amount > s.all.limit) problem = `حد المسحوبات (سلف + مشتريات) في ${w} ${m(s.all.limit)}، اتسحب منه ${m(s.all.taken)}. الباقي له ${m(s.all.left ?? 0)}`;
  return { problem, left: s.advLeft, salary: s.salary };
}

/** the cashier asks the employee (his phone shows it with a ring); an earlier open ask for him goes away */
export async function askAdvance(db: Db, x: { memberId: string; branchId: string | null; amount: Units; data: AdvanceData; onBehalf?: { id: string; name: string } }): Promise<StaffRequest> {
  const old = await db.list("staffRequests", { where: { kind: ADVANCE, memberId: x.memberId, status: "pending" } });
  await Promise.all(old.map((r) => db.update("staffRequests", r.id, { status: "cancelled" })));
  const now = nowIso();
  return db.insert("staffRequests", {
    kind: ADVANCE, memberId: x.memberId, checkId: null, branchId: x.branchId, status: x.onBehalf ? "approved" : "pending", amount: x.amount,
    data: { ...x.data, onBehalf: x.onBehalf ?? null, approvedAt: x.onBehalf ? now : null } as unknown as Record<string, unknown>, createdBy: db.actorId,
  } as never);
}

export const answerAdvance = (db: Db, r: StaffRequest, ok: boolean) =>
  db.update("staffRequests", r.id, { status: ok ? "approved" : "declined", data: { ...r.data, [ok ? "approvedAt" : "decidedAt"]: nowIso() } });

/** the money leaves the drawer: one paid-out move, tied to the request so the books post it on the employee's advance account */
export async function payAdvance(db: Db, shift: Shift, r: StaffRequest, approvedBy: string | null): Promise<void> {
  const fresh = await db.get("staffRequests", r.id);
  if (!fresh || fresh.status !== "approved") throw new Error("السلفة مش متوافق عليها");
  const m = await cashMove(db, shift, "out", r.amount, advanceReason(advanceOf(r).name), approvedBy ?? advanceOf(r).onBehalf?.id ?? null);
  await db.update("staffRequests", r.id, { status: "used", data: { ...fresh.data, moveId: m.id } });
}
