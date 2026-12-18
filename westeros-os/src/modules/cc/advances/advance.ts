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
import { employeeOf, EMPLOYEE } from "../finance/payroll";
import { K, fileOf, payOf, settingsOf } from "../hr/model";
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

/** what the bylaws allow this employee now: problem text (or null), and how much is left this month */
export async function advanceRules(db: Db, memberId: string, amount: Units, today: string): Promise<{ problem: string | null; left: Units | null; salary: number }> {
  const [settingsRow] = await db.list("hrDocs", { where: { kind: K.settings }, limit: 1 }).catch(() => []);
  const p = payOf(settingsOf(settingsRow ?? null));
  const [file] = await db.list("hrDocs", { where: { kind: K.file, memberId }, limit: 1 }).catch(() => []);
  const finId = fileOf(file ?? null).finEmployeeId;
  const fin = finId ? await db.get("finDocs", finId).catch(() => null) : null;
  const salary = fin && fin.kind === EMPLOYEE ? (() => { const e = employeeOf(fin); return e.salary + e.allowances; })() : 0;
  // Saqr 2026-12-18: الحد المعرّف في ملف الموظف أولاً، وإلا نسبة اللائحة من المرتب
  const own = fin && fin.kind === EMPLOYEE ? (employeeOf(fin).advanceLimit ?? 0) : 0;
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (p.advanceDays.length && !p.advanceDays.includes(wd)) return { problem: `السلف بتتصرف يوم ${daysText(p.advanceDays)} بس`, left: null, salary };
  if (!own && !(salary > 0 && p.advancePct > 0)) return { problem: null, left: null, salary };
  const month = today.slice(0, 7);
  const taken = (await db.list("staffRequests", { where: { kind: ADVANCE, memberId, status: ["approved", "used"] } }))
    .filter((r) => r.createdAt.slice(0, 7) === month)
    .reduce((a, r) => a + r.amount, 0);
  const limit = own > 0 ? own : Math.floor((salary * p.advancePct) / 100);
  const left = Math.max(0, limit - taken) as Units;
  const what = own > 0 ? `حد السلف في الشهر من ملف الموظف ${formatMoney(own as Units, { lang: "ar" })}` : `حد السلف في الشهر ${p.advancePct}% من المرتب`;
  return { problem: taken + amount > limit ? `${what}. الباقي له ${formatMoney(left, { lang: "ar" })}` : null, left, salary };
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
