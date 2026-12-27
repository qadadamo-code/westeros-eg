/** الموارد البشرية: everything that writes. Each function takes the db and what the screens already loaded (Hrx). */
import { advanceDayOk, advanceWhenText, notice, policyOf } from "./policy";
import { periodStart, periodWord } from "../advances/draws";
import type { Db } from "@/data/hooks";
import type { HrDoc } from "@/data/hrDocTypes";
import type { FinDoc } from "@/data/financeTypes";
import type { Membership } from "@/data/types";
import type { Units } from "@/lib/money";
import { nextUserCode, userTypesOf } from "../lib";
import { saveEmployee, employeeOf, payrollOf } from "../finance/payroll";
import { saveMove, cancelMove } from "../finance/staffMoves";
import type { Actor } from "../finance/journalOps";
import type { Hrx } from "./useHrx";
import {
  K, addDays, dataOf, fileOf, nextCode, payOf, requestState, type RequestType,
  type CandidateData, type DecisionData, type ExitData, type FileData, type HrSettings, type OnboardingData, type PayslipData, type RequestData, type TaskState, type WarningData,
} from "./model";
import { JOB_CATALOG, dutiesText, kpisText } from "./jobCatalog";
import { toText } from "../finance/ui";

export interface DocFields { kind: string; name?: string; code?: string; memberId?: string | null; branchId?: string | null; status?: string; date?: string | null; data: Record<string, unknown> }

/** add a row, or change one (its data is merged) */
export async function saveDoc(db: Db, row: HrDoc | null, f: DocFields): Promise<HrDoc> {
  if (row) return db.update("hrDocs", row.id, { ...f, data: { ...row.data, ...f.data } });
  const code = f.code ?? nextCode(await db.list("hrDocs", { where: { kind: f.kind } }));
  return db.insert("hrDocs", { name: "", memberId: null, branchId: null, status: "active", date: null, ...f, code });
}
export const removeDoc = (db: Db, id: string) => db.remove("hrDocs", id);

let firstSettings: Promise<HrDoc> | null = null;
export async function saveSettings(db: Db, hrx: Hrx, patch: Partial<HrSettings>): Promise<HrDoc> {
  // first time: an empty row now, then the change as an update (held as a draft inside the settings page)
  const row = hrx.settingsRow ?? (await (firstSettings ??= saveDoc(db, null, { kind: K.settings, name: "إعدادات الموارد البشرية", data: {} })));
  return saveDoc(db, row, { kind: K.settings, name: "إعدادات الموارد البشرية", data: { ...hrx.settings, ...patch } });
}
/** حفظ تعديل في القواعد أو اللائحة + تنبيه للموظفين بالسطور اللي اتغيرت (لو في) */
export async function saveWithNotice(db: Db, hrx: Hrx, patch: Partial<HrSettings>, title: string, lines: string[]): Promise<HrDoc> {
  const pol = policyOf({ policy: patch.policy ?? hrx.settings.policy });
  const notices = lines.length ? [...pol.notices, notice(title, lines, hrx.staff?.name ?? "")] : pol.notices;
  return saveSettings(db, hrx, { ...patch, policy: { ...pol, notices } });
}

/** a role (user type) for one employee: the role's code range gives the next free code, and the database level follows */
export async function setRole(db: Db, hrx: Hrx, member: Membership, roleId: string): Promise<void> {
  const s = (await db.list("mfgSettings"))[0];
  const types = userTypesOf(hrx.lists);
  const t = types.find((x) => x.id === roleId);
  if (!s || !t || member.role === "owner") return;
  const codes = { ...s.chefCodes };
  const c = nextUserCode(t, codes, member.id);
  if (!c) throw new Error(`أكواد "${t.name}" خلصت. زود عدد المستخدمين للدور من المستخدمين ← الأدوار.`);
  codes[member.id] = c;
  await db.update("mfgSettings", s.id, { chefCodes: codes, lists: { ...hrx.lists, userTypes: types, userTypeOf: { ...(hrx.lists.userTypeOf ?? {}), [member.id]: t.id } } });
  if (member.role !== t.role) await db.update("memberships", member.id, { role: t.role });
}

/** ملف الموظف: saving a new job gives the employee the job's role (and so its permissions) when the setting is on */
export async function saveFile(db: Db, hrx: Hrx, memberId: string, patch: Partial<FileData>): Promise<{ roleChanged: boolean }> {
  const row = hrx.fileRows.get(memberId) ?? null;
  const before = fileOf(row);
  const member = hrx.memberById.get(memberId);
  await saveDoc(db, row, { kind: K.file, memberId, name: member?.name ?? "", branchId: member?.branchIds[0] ?? null, status: patch.empStatus ?? before.empStatus, data: { ...before, ...patch } as unknown as Record<string, unknown> });
  const jobId = patch.jobId ?? null;
  if (!member || !jobId || jobId === before.jobId || !hrx.settings.jobSetsRole) return { roleChanged: false };
  const job = hrx.jobs.find((j) => j.id === jobId);
  const roleId = job ? hrx.jobData(job).roleId : null;
  if (!roleId) return { roleChanged: false };
  await setRole(db, hrx, member, roleId);
  return { roleChanged: true };
}

/** a job's role changed: every employee holding the job follows (when the setting is on) */
export async function applyJobToHolders(db: Db, hrx: Hrx, jobId: string, roleId: string | null): Promise<number> {
  if (!roleId || !hrx.settings.jobSetsRole) return 0;
  let n = 0;
  for (const m of hrx.members) if (m.active && hrx.fileOfMember(m.id).jobId === jobId) { await setRole(db, hrx, m, roleId); n++; }
  return n;
}

/** القرار على خطوة من الطلب; the last approval (or any rejection) closes it */
export async function decide(db: Db, hrx: Hrx, req: HrDoc, ok: boolean, note: string): Promise<HrDoc> {
  const r = dataOf<RequestData>(req);
  const type = hrx.settings.requestTypes.find((t) => t.id === r.typeId);
  const decisions = hrx.by(K.decision).filter((d) => dataOf<DecisionData>(d).requestId === req.id);
  const st = requestState(type, decisions);
  if (st.done || st.rejected || req.status !== "pending") throw new Error("الطلب اتقفل بالفعل");
  const me = hrx.staff;
  const dec: DecisionData = { requestId: req.id, step: st.step, ok, note: note.trim(), by: me?.name ?? "", byId: me?.id ?? "" };
  await saveDoc(db, null, { kind: K.decision, memberId: req.memberId, date: hrx.today, status: ok ? "approved" : "rejected", data: dec as unknown as Record<string, unknown> });
  const after = requestState(type, [...decisions, { data: dec } as unknown as HrDoc]);
  if (after.rejected) return db.update("hrDocs", req.id, { status: "rejected" });
  if (after.done) return db.update("hrDocs", req.id, { status: "approved" });
  return req;
}

export async function newRequest(db: Db, hrx: Hrx, memberId: string, d: Omit<RequestData, "by">): Promise<HrDoc> {
  const type = hrx.settings.requestTypes.find((t) => t.id === d.typeId);
  if (!type) throw new Error("اختر نوع الطلب");
  if (type.dates && !d.from) throw new Error("اختر التاريخ");
  if (d.to && d.from && d.to < d.from) throw new Error("تاريخ النهاية قبل البداية");
  if (type.money && !(d.amount > 0)) throw new Error("اكتب المبلغ");
  const problem = requestRuleProblem(hrx, memberId, type, d);
  if (problem) throw new Error(problem);
  return db.insert("hrDocs", { kind: K.request, code: String(Date.now()).slice(-7), name: type.name, memberId, branchId: hrx.memberById.get(memberId)?.branchIds[0] ?? null, status: "pending", date: hrx.today, data: { ...d, by: hrx.staff?.name ?? "" } });
}

/**
 * قواعد اللائحة على طلب الموظف لنفسه (الإدارة لما تسجل عن حد مش بتتقيد): السلفة في أيامها وفي حدود النسبة من الراتب في الشهر،
 * والإجازة (غير المرضية) قبلها بالأيام المحددة.
 */
export function requestRuleProblem(hrx: Hrx, memberId: string, type: RequestType, d: Pick<RequestData, "typeId" | "from" | "amount">): string | null {
  if (memberId !== hrx.staff?.id) return null;
  const p = payOf(hrx.settings);
  if (type.id === "advance" || (type.money && /سلف/.test(type.name))) {
    if (!advanceDayOk(p, hrx.today)) return `طلب السلفة ${advanceWhenText(p)} بس`;
    const salary = hrx.salaryOf(memberId);
    if (salary > 0 && p.advancePct > 0) {
      const from = periodStart(hrx.today, p.drawPeriod);
      const taken = hrx.by(K.request).filter((r) => r.memberId === memberId && (r.status === "pending" || r.status === "approved") && (r.date ?? "") >= from && (r.date ?? "") <= hrx.today && dataOf<RequestData>(r).typeId === type.id).reduce((a, r) => a + (dataOf<RequestData>(r).amount || 0), 0);
      const limit = Math.floor((salary * p.advancePct) / 100);
      if (taken + d.amount > limit) return `مجموع السلف في ${periodWord(p.drawPeriod)} ما يزيدش عن ${p.advancePct}% من الراتب. المتاح لك دلوقتي ${toText(Math.max(0, limit - taken))} ج.م`;
    }
  }
  if (type.leaveTypeId && type.leaveTypeId !== "sick" && d.from && p.leaveNoticeDays > 0) {
    const min = new Date(Date.parse(`${hrx.today}T00:00:00Z`) + p.leaveNoticeDays * 86_400_000).toISOString().slice(0, 10);
    if (d.from < min) return `طلب الإجازة لازم يكون قبلها بـ ${p.leaveNoticeDays} يوم على الأقل (من ${min.split("-").reverse().join("/")} وبعده). لو ظرف طارئ كلم مديرك يسجلها لك.`;
  }
  return null;
}

/** a warning's deduction goes to الحسابات > حركات الموظفين as a خصم waiting for the month's payroll */
export async function pushDeduction(db: Db, hrx: Hrx, w: HrDoc, actor: Actor): Promise<HrDoc> {
  const d = dataOf<WarningData>(w);
  const finId = hrx.fileOfMember(w.memberId).finEmployeeId;
  if (!finId) throw new Error("الموظف مش مربوط بموظف في الرواتب. اربطه من ملفه الأول.");
  if (!(d.amount > 0)) throw new Error("مفيش مبلغ خصم");
  const month = d.month ?? (w.date ?? hrx.today).slice(0, 7);
  const move = await saveMove(db, { type: "deduction", employeeId: finId, date: w.date ?? hrx.today, amount: d.amount, month, memo: `جزاء: ${w.name} (${d.incident || "إنذار رقم " + w.code})` }, actor);
  return db.update("hrDocs", w.id, { data: { ...w.data, pushedMoveId: move.id, month } });
}
export async function cancelWarning(db: Db, hrx: Hrx, w: HrDoc, actor: Actor): Promise<void> {
  const d = dataOf<WarningData>(w);
  if (d.pushedMoveId) await cancelMove(db, d.pushedMoveId, actor, hrx.today);
  await db.update("hrDocs", w.id, { status: "cancelled" });
}

/** تعيين متقدم: a new employee (no PIN yet), their card and HR file, and their onboarding list */
export async function hireCandidate(db: Db, hrx: Hrx, cand: HrDoc, v: { roleId: string; branchId: string | null; jobId: string | null; departmentId: string | null; start: string; salary: Units; onboardingId: string | null }): Promise<Membership> {
  const c = dataOf<CandidateData>(cand);
  const role = hrx.roles.find((r) => r.id === v.roleId);
  if (!role) throw new Error("اختر الدور");
  const member = await db.insert("memberships", { name: cand.name, phone: c.phone || null, email: c.email || null, branchIds: v.branchId ? [v.branchId] : [], userId: null, role: role.role, color: "#F8BB18", hasPin: false, active: true, lastSeenAt: null } as never) as Membership;
  await db.insert("staffProfiles", { membershipId: member.id, nationalId: null, birthDate: null, address: null, hireDate: v.start, contractType: "probation", position: { ar: v.jobId ? hrx.jobs.find((j) => j.id === v.jobId)?.name ?? "" : "", en: "" }, deviceUserId: null, emergencyContact: null, notes: `اتعين من التوظيف (${cand.name})`, photoUrl: null, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: [], weeklyOff: [5], terminatedAt: null, terminationReason: null } as never);
  await setRole(db, hrx, member, role.id);
  const probationEnd = addDays(v.start, hrx.settings.probationDays);
  await saveDoc(db, null, { kind: K.file, memberId: member.id, name: cand.name, branchId: v.branchId, status: "probation", data: { ...fileOf(null), jobId: v.jobId, departmentId: v.departmentId, phone: c.phone, email: c.email, probationEnd, empStatus: "probation", custom: c.custom ?? {} } as unknown as Record<string, unknown> });
  if (v.salary > 0) await saveDoc(db, null, { kind: K.contract, memberId: member.id, name: cand.name, date: v.start, status: "active", data: { typeId: hrx.settings.contractTypes[0]?.id ?? "", start: v.start, end: null, probationEnd, salary: v.salary, hours: 8, terms: "", renewedFrom: null, custom: {} } });
  if (v.onboardingId) await startOnboarding(db, hrx, member.id, cand.name, v.onboardingId, v.start);
  await db.update("hrDocs", cand.id, { status: "hired", data: { ...cand.data, stage: "hired", hiredMemberId: member.id } });
  return member;
}

export async function startOnboarding(db: Db, hrx: Hrx, memberId: string, name: string, templateId: string, start: string): Promise<HrDoc> {
  const tpl = hrx.settings.onboarding.find((x) => x.id === templateId);
  if (!tpl) throw new Error("اختر قائمة الاستلام");
  const tasks: TaskState[] = tpl.tasks.map((t) => ({ ...t, done: false, by: "", at: null, note: "" }));
  const data: OnboardingData = { templateId, start, tasks };
  return saveDoc(db, null, { kind: K.onboarding, memberId, name, date: start, status: "open", data: data as unknown as Record<string, unknown> });
}

/** إنهاء الخدمة: the employee stops (no sign-in, out of new payrolls); their dues go to the month's payroll as a حافز */
export async function finishExit(db: Db, hrx: Hrx, ex: HrDoc, actor: Actor, stopAccount = true): Promise<void> {
  const d = dataOf<ExitData>(ex);
  const memberId = ex.memberId!;
  const member = hrx.memberById.get(memberId);
  // حساب الدخول بيتوقف معاه إلا لو الإدارة اختارت تسيبه (Saqr 2026-12-15: المستخدم مش شرط يكون موظف)
  if (stopAccount && member && member.role !== "owner") await db.update("memberships", memberId, { active: false });
  const prof = hrx.profileBy.get(memberId);
  if (prof) await db.update("staffProfiles", prof.id, { terminatedAt: d.lastDay, terminationReason: hrx.settings.exitReasons.find((r) => r.id === d.reasonId)?.name ?? d.type });
  await saveFile(db, hrx, memberId, { empStatus: "ended" });
  const finId = hrx.fileOfMember(memberId).finEmployeeId;
  let pushed: string | null = d.pushedMoveId;
  const fin = finId ? hrx.finById.get(finId) : null;
  if (fin) {
    const e = employeeOf(fin);
    await saveEmployee(db, fin, { name: fin.name, branchId: fin.branchId, active: false, data: { job: e.job, phone: e.phone, nationalId: e.nationalId, hired: e.hired, salary: e.salary, allowances: e.allowances, insEmployee: e.insEmployee, insEmployer: e.insEmployer, tax: e.tax, centreId: e.centreId, note: e.note } });
    const dues = d.gratuity + d.leavePay + d.other - d.deductions;
    if (!pushed && dues > 0) pushed = (await saveMove(db, { type: "bonus", employeeId: fin.id, date: d.lastDay, amount: dues, month: d.lastDay.slice(0, 7), memo: `مستحقات نهاية الخدمة: ${ex.name}` }, actor)).id;
  }
  // العهدة اللي مرجعتش بتتحسب عليه (قيمتها في خصومات المخالصة)
  for (const c of hrx.by(K.custody).filter((x) => x.memberId === memberId && x.status === "open")) await db.update("hrDocs", c.id, { status: "charged", data: { ...c.data, charged: true } });
  await db.update("hrDocs", ex.id, { status: "done", data: { ...ex.data, done: true, pushedMoveId: pushed } });
}

/** ربط موظف الرواتب: an existing payroll employee, or a new one made from the HR file */
export async function linkFinEmployee(db: Db, hrx: Hrx, memberId: string, finId: string | "new", salary?: { salary: Units; allowances: Units }): Promise<FinDoc | null> {
  const member = hrx.memberById.get(memberId);
  if (!member) return null;
  let fin: FinDoc | null = finId === "new" ? null : hrx.finById.get(finId) ?? null;
  if (finId === "new") {
    const p = hrx.profileBy.get(memberId);
    fin = await saveEmployee(db, null, { name: member.name, branchId: member.branchIds[0] ?? null, active: true, data: { job: hrx.jobOf(memberId)?.name ?? p?.position.ar ?? "", phone: member.phone ?? "", nationalId: p?.nationalId ?? "", hired: p?.hireDate ?? "", salary: salary?.salary ?? 0, allowances: salary?.allowances ?? 0, insEmployee: 0, insEmployer: 0, tax: 0, centreId: null, note: "" } });
  }
  await saveFile(db, hrx, memberId, { finEmployeeId: fin?.id ?? null });
  return fin;
}

/** نشر قسائم كشف رواتب: one payslip per linked employee, shown on their page (again = updated) */
export async function publishPayslips(db: Db, hrx: Hrx, payroll: FinDoc): Promise<number> {
  const p = payrollOf(payroll);
  const memberOfFin = new Map<string, string>();
  for (const [memberId, row] of hrx.fileRows) { const f = fileOf(row).finEmployeeId; if (f) memberOfFin.set(f, memberId); }
  const have = hrx.by(K.payslip);
  let n = 0;
  for (const l of p.lines) {
    const memberId = memberOfFin.get(l.employeeId);
    if (!memberId) continue;
    const gross = l.basic + l.allowances + l.overtime + l.bonus - l.deductions;
    const net = gross - l.insEmployee - l.tax - l.advance - (l.savings ?? 0);
    const data: PayslipData = { month: p.month, payrollId: payroll.id, line: { ...l } as unknown as Record<string, number | string | null>, net, gross };
    const row = have.find((d) => d.memberId === memberId && dataOf<PayslipData>(d).payrollId === payroll.id) ?? null;
    await saveDoc(db, row, { kind: K.payslip, memberId, name: l.name, date: payroll.date, status: "published", data: data as unknown as Record<string, unknown> });
    n++;
  }
  return n;
}

/* ───────── التأخير والخصومات ───────── */

export interface AttDeductData { month: string; days: number; amount: Units; moveId: string; lateCount: number; lateMin: number; absent: number; by: string; otMin?: number; otAmount?: Units; otMoveId?: string | null }
/** the active deduction already pushed for a person's month */
export const attDeductOf = (hrx: Hrx, memberId: string, month: string) => hrx.by(K.attDeduct).find((d) => d.memberId === memberId && d.status !== "cancelled" && dataOf<AttDeductData>(d).month === month) ?? null;

/** خصم الشهر ينزل في الحسابات > حركات الموظفين كخصم مستني كشف رواتب الشهر (مرة واحدة لكل موظف في الشهر) */
export async function pushAttDeductions(db: Db, hrx: Hrx, month: string, rows: { memberId: string; days: number; amount: Units; lateCount: number; lateMin: number; absent: number; otMin?: number; otAmount?: Units }[], actor: Actor): Promise<{ done: number; unlinked: string[] }> {
  let done = 0;
  const unlinked: string[] = [];
  const mm = month.split("-").reverse().join("/");
  for (const r of rows) {
    const ot = r.otAmount ?? 0;
    if (!(r.amount > 0 || ot > 0) || attDeductOf(hrx, r.memberId, month)) continue;
    const finId = hrx.fileOfMember(r.memberId).finEmployeeId;
    if (!finId) { unlinked.push(hrx.name(r.memberId)); continue; }
    const memo = `خصم تأخير وغياب ${mm}: ${Math.round(r.days * 100) / 100} يوم (${r.lateCount} تأخير، ${r.absent} غياب)`;
    const move = r.amount > 0 ? await saveMove(db, { type: "deduction", employeeId: finId, date: hrx.today, amount: r.amount, month, memo }, actor) : null;
    const otMove = ot > 0 ? await saveMove(db, { type: "bonus", employeeId: finId, date: hrx.today, amount: ot, month, memo: `ساعات إضافية ${mm}: ${Math.round(((r.otMin ?? 0) / 60) * 100) / 100} ساعة` }, actor) : null;
    const data: AttDeductData = { month, days: r.days, amount: r.amount, moveId: move?.id ?? "", lateCount: r.lateCount, lateMin: r.lateMin, absent: r.absent, by: hrx.staff?.name ?? "", otMin: r.otMin ?? 0, otAmount: ot, otMoveId: otMove?.id ?? null };
    await saveDoc(db, null, { kind: K.attDeduct, memberId: r.memberId, name: hrx.name(r.memberId), branchId: hrx.memberById.get(r.memberId)?.branchIds[0] ?? null, date: hrx.today, status: "active", data: data as unknown as Record<string, unknown> });
    done++;
  }
  return { done, unlinked };
}
/** إلغاء خصم شهر نزل (لو لسه ما دخلش كشف رواتب) */
export async function cancelAttDeduct(db: Db, hrx: Hrx, row: HrDoc, actor: Actor): Promise<void> {
  const d = dataOf<AttDeductData>(row);
  if (d.moveId) await cancelMove(db, d.moveId, actor, hrx.today);
  if (d.otMoveId) await cancelMove(db, d.otMoveId, actor, hrx.today);
  await db.update("hrDocs", row.id, { status: "cancelled" });
}
/** عذر يوم (تأخير أو غياب أو انصراف بدري) */
export async function excuseDay(db: Db, hrx: Hrx, memberId: string, date: string, reason: string): Promise<HrDoc> {
  const had = hrx.by(K.excuse).find((x) => x.memberId === memberId && x.date === date && x.status !== "cancelled");
  if (had) return db.update("hrDocs", had.id, { data: { ...had.data, reason: reason.trim() } });
  return saveDoc(db, null, { kind: K.excuse, memberId, name: hrx.name(memberId), date, status: "active", data: { reason: reason.trim(), by: hrx.staff?.name ?? "" } });
}
export async function unexcuseDay(db: Db, hrx: Hrx, memberId: string, date: string): Promise<void> {
  for (const x of hrx.by(K.excuse)) if (x.memberId === memberId && x.date === date && x.status !== "cancelled") await db.update("hrDocs", x.id, { status: "cancelled" });
}

/** «تحميل الوظائف الجاهزة» (Mohammed 2026-12-12): الأقسام والوظائف من jobCatalog، ومن غير ما يلمس اللي اسمه موجود */
export async function loadJobCatalog(db: Db, jobs: HrDoc[], departments: HrDoc[]): Promise<{ jobs: number; depts: number; skipped: number }> {
  const deptId = new Map(departments.map((d) => [d.name.trim(), d.id]));
  let nj = 0, nd = 0, skipped = 0;
  for (const c of JOB_CATALOG) {
    if (jobs.some((j) => j.name.trim() === c.name)) { skipped++; continue; }
    let dep = deptId.get(c.dept);
    if (!dep) {
      const d = await saveDoc(db, null, { kind: K.department, name: c.dept, data: { parentId: null, headId: null, description: "", color: "" } });
      dep = d.id; deptId.set(c.dept, dep); nd++;
    }
    await saveDoc(db, null, { kind: K.job, name: c.name, data: { departmentId: dep, roleId: null, gradeId: null, description: c.summary, duties: dutiesText(c), kpis: kpisText(c), requirements: "", courses: [], headcount: 0, catalogKey: c.key } });
    nj++;
  }
  return { jobs: nj, depts: nd, skipped };
}

/**
 * اعتماد مستخدم كموظف أو إلغاؤه (Mohammed 2026-12-12): بيعمل له ملف لو مش موجود. الموظف بس اللي عليه مهام وشيفتات وعقد وحضور.
 */
export async function makeEmployee(db: Db, hrx: Hrx, memberId: string, on: boolean): Promise<void> {
  const row = hrx.fileRows.get(memberId) ?? null;
  const m = hrx.memberById.get(memberId);
  if (row) await saveDoc(db, row, { kind: K.file, data: { employee: on } });
  else await saveDoc(db, null, { kind: K.file, memberId, name: m?.name ?? "", branchId: m?.branchIds[0] ?? null, status: "active", data: { ...fileOf(null), phone: m?.phone ?? "", employee: on } as unknown as Record<string, unknown> });
  if (on && !hrx.profileBy.get(memberId)) await db.insert("staffProfiles", { membershipId: memberId, nationalId: null, birthDate: null, address: null, hireDate: hrx.today, contractType: "probation", position: { ar: "", en: "" }, deviceUserId: null, emergencyContact: null, notes: "", photoUrl: null, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: [], weeklyOff: [], terminatedAt: null, terminationReason: null } as never);
}
