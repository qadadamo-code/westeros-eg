/**
 * توحيد الموظفين المكررين (Saqr 2026-12-14 20:15): one person saved twice (by hand and again from the sheet) becomes one
 * file. The kept user is the one used to sign in (account, PIN, last sign-in, code). Everything of the others moves to it:
 * the data card (only what is empty), the HR file (only what is empty), contracts, sheet history and every HR record,
 * attendance, shifts, leave, advances, payslips and the staff-purchase profile. The sheet's employee number is the
 * fingerprint number (Saqr). The kept user's code follows its role. The others are stopped, never deleted, and their
 * file says which user they joined (السجل والاسترجاع can undo every step).
 */
import type { Db } from "@/data/hooks";
import type { HrDoc } from "@/data/hrDocTypes";
import type { Membership } from "@/data/types";
import type { StaffProfile } from "@/data/hrTypes";
import { nextUserCode, userTypeOf } from "../lib";
import { fileOf, K, type FileData } from "./model";
import { dupGroups } from "./dups";
import type { Hrx } from "./useHrx";

export const keeperScore = (m: Membership, codes: Record<string, number>) => (m.userId ? 8 : 0) + (m.hasPin ? 4 : 0) + (m.lastSeenAt ? 2 : 0) + (codes[m.id] ? 1 : 0);
/** the user to keep: signs in, then the oldest */
export function keeperOf(group: Membership[], codes: Record<string, number>): Membership {
  return [...group].sort((a, b) => keeperScore(b, codes) - keeperScore(a, codes) || (b.lastSeenAt ?? "").localeCompare(a.lastSeenAt ?? "") || a.createdAt.localeCompare(b.createdAt))[0];
}

const empty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v as object).length);
/** fills what `keep` has empty from `from` */
export function fillEmpty<T extends object>(keep: T, from: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(from) as [keyof T, T[keyof T]][]) if (!empty(v) && empty(keep[k])) out[k] = v;
  return out;
}

/** collections whose rows point at the user by membershipId */
const BY_MEMBERSHIP = ["rotaShifts", "attendancePunches", "leaveRequests", "leaveBalances", "advances", "payrollAdjustments", "payslips"] as const;

export async function mergePeople(db: Db, hrx: Hrx, keep: Membership, others: Membership[]): Promise<void> {
  const settings = (await db.list("mfgSettings"))[0] ?? null;
  const codes: Record<string, number> = { ...(settings?.chefCodes ?? {}) };
  const profiles: StaffProfile[] = await db.list("staffProfiles", { where: { membershipId: [keep.id, ...others.map((o) => o.id)] } });
  let kp: StaffProfile | null = profiles.find((p) => p.membershipId === keep.id) ?? null;
  const fileRows: HrDoc[] = (await db.list("hrDocs", { where: { kind: K.file, memberId: [keep.id, ...others.map((o) => o.id)] } })) as HrDoc[];
  let kfRow: HrDoc | null = fileRows.find((d) => d.memberId === keep.id) ?? null;
  const memberPatch: Partial<Membership> = {};
  for (const o of others) {
    // the data card
    const op = profiles.find((p) => p.membershipId === o.id) ?? null;
    const ofRow = fileRows.find((d) => d.memberId === o.id) ?? null;
    const of = fileOf(ofRow);
    // رقم الموظف في الشيت = رقم البصمة
    const finger = (op?.deviceUserId || (of.employeeNo && of.employeeNo !== "-" ? of.employeeNo : "")) || null;
    if (op && !kp) kp = await db.update("staffProfiles", op.id, { membershipId: keep.id });
    else if (op && kp) {
      const patch = fillEmpty(kp, op) as Partial<StaffProfile>;
      delete (patch as { membershipId?: string }).membershipId;
      delete (patch as { id?: string }).id;
      if (op.hireDate && kp.hireDate && op.hireDate < kp.hireDate) patch.hireDate = op.hireDate;
      if (op.documents?.length) patch.documents = [...(kp.documents ?? []), ...op.documents.filter((d) => !(kp!.documents ?? []).some((x) => x.id === d.id))];
      if (Object.keys(patch).length) kp = await db.update("staffProfiles", kp.id, patch);
    }
    if (kp && finger && !kp.deviceUserId) kp = await db.update("staffProfiles", kp.id, { deviceUserId: finger });
    // the HR file
    if (ofRow && !kfRow) kfRow = await db.update("hrDocs", ofRow.id, { memberId: keep.id, name: keep.name, data: { ...ofRow.data, employee: true } });
    else if (ofRow && kfRow) {
      const kf = fileOf(kfRow);
      const patch = fillEmpty(kf, of) as Partial<FileData>;
      delete patch.employeeNo; // the number is the user's code now; the sheet number went to the fingerprint
      if (of.employee || kf.employee !== false) patch.employee = true;
      if (Object.keys(patch).length) kfRow = await db.update("hrDocs", kfRow.id, { data: { ...kfRow.data, ...patch } });
      await db.update("hrDocs", ofRow.id, { data: { ...ofRow.data, employee: false, mergedInto: keep.id }, status: "ended" });
    }
    // every other HR record of the other user
    const docs = ((await db.list("hrDocs", { where: { memberId: o.id } })) as HrDoc[]).filter((d) => d.kind !== K.file);
    for (const d of docs) await db.update("hrDocs", d.id, { memberId: keep.id });
    for (const c of BY_MEMBERSHIP) {
      const rows = (await db.list(c, { where: { membershipId: o.id } }).catch(() => [])) as { id: string }[];
      for (const r of rows) await db.update(c, r.id, { membershipId: keep.id } as never);
    }
    const reqs = await db.list("staffRequests", { where: { memberId: o.id, kind: "profile" } }).catch(() => []);
    for (const r of reqs) await db.update("staffRequests", r.id, { memberId: keep.id });
    if (!keep.phone && !memberPatch.phone && o.phone) memberPatch.phone = o.phone;
    if (!keep.branchIds.length && o.branchIds.length) memberPatch.branchIds = o.branchIds;
    await db.update("memberships", o.id, { active: false });
    delete codes[o.id];
  }
  if (Object.keys(memberPatch).length) await db.update("memberships", keep.id, memberPatch);
  // كود الموظف حسب دوره
  const type = userTypeOf(keep, hrx.lists);
  if (settings && type) {
    const code = nextUserCode(type, codes, keep.id);
    if (code) codes[keep.id] = code;
    await db.update("mfgSettings", settings.id, { chefCodes: codes });
  }
}

/* ───────── توحيد كل الموظفين مع الشيت (Saqr 20:18: «عدل ونفذ بدون معاينة، قارن بيانات الموظف في النظام مع بياناته في الشيت») ───────── */

const tk = (s: string) => String(s ?? "").replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/عبد\s+/g, "عبد").trim().split(/\s+/).filter(Boolean);
const ph = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "").slice(-10);
const nid = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

/** one person of the sheet: the user the import tied them to, and what the sheet says about them */
export interface SheetPerson { memberId: string; name: string; nationalIds: string[]; phones: string[]; empNo: string; current: boolean }
export interface SysPerson { id: string; name: string; phone: string | null; nationalId: string | null; role: string; active: boolean }

/** the sheet's rows (one per work period) grouped by the user the import tied them to */
export function sheetPeople(periods: { memberId: string | null; data: { name: string; empNo: string; nationalId: string; phone: string; start: string; current: boolean } }[]): SheetPerson[] {
  const by = new Map<string, typeof periods>();
  for (const p of periods) if (p.memberId) by.set(p.memberId, [...(by.get(p.memberId) ?? []), p]);
  return [...by.entries()].map(([memberId, rows]) => {
    const sorted = [...rows].sort((a, b) => a.data.start.localeCompare(b.data.start));
    const last = sorted[sorted.length - 1].data;
    const cur = sorted.filter((r) => r.data.current).pop()?.data;
    return {
      memberId, name: last.name, current: !!cur,
      empNo: (cur ?? last).empNo && /\d/.test((cur ?? last).empNo) ? String((cur ?? last).empNo).trim() : "",
      nationalIds: [...new Set(rows.map((r) => nid(r.data.nationalId)).filter((x) => x.length >= 6))],
      phones: [...new Set(rows.flatMap((r) => String(r.data.phone ?? "").split(/[-–,/]/)).map(ph).filter((x) => x.length === 10))],
    };
  });
}

/** does this user's name belong to this sheet name: the same, or a short form of it (same first word, every word inside) */
export function nameFits(user: string, sheet: string): boolean {
  const u = tk(user), s = tk(sheet);
  if (!u.length || !s.length) return false;
  if (u.join(" ") === s.join(" ")) return true;
  return u.length >= 2 && u[0] === s[0] && u.every((w) => s.includes(w));
}

/** for each sheet person, the active users in the system that are them (each user to one sheet person only). Pure. */
export function sheetGroups(sheet: SheetPerson[], sys: SysPerson[]): { sheet: SheetPerson; ids: string[] }[] {
  const live = sys.filter((m) => m.active && m.role !== "owner" && m.role !== "platform_admin");
  const claims = new Map<string, SheetPerson[]>();
  const claim = (id: string, s: SheetPerson) => { const l = claims.get(id) ?? []; if (!l.includes(s)) claims.set(id, [...l, s]); };
  for (const s of sheet) {
    for (const m of live) {
      if (m.id === s.memberId) continue;
      const byId = !!m.nationalId && s.nationalIds.includes(nid(m.nationalId));
      const byPhone = ph(m.phone).length === 10 && s.phones.includes(ph(m.phone)) && sheet.filter((o) => o.phones.includes(ph(m.phone))).length === 1;
      const byName = s.current && nameFits(m.name, s.name) && sheet.filter((o) => nameFits(m.name, o.name)).length === 1;
      if (byId || byPhone || byName) claim(m.id, s);
    }
  }
  const sheetIds = new Set(sheet.map((s) => s.memberId));
  return sheet.map((s) => ({
    sheet: s,
    ids: [s.memberId, ...[...claims.entries()].filter(([id, l]) => l.length === 1 && l[0] === s && !sheetIds.has(id)).map(([id]) => id)],
  }));
}

export interface UnifyResult { merged: number; stopped: number; fingers: number; codes: number; problems: string[] }

/** runs everything at once: sheet people with their look-alikes, then the remaining sure duplicates; then fingerprint + code */
export async function unifyAll(db: Db, hrx: Hrx, onStep?: (done: number, total: number) => void): Promise<UnifyResult> {
  const res: UnifyResult = { merged: 0, stopped: 0, fingers: 0, codes: 0, problems: [] };
  const archives = (await db.list("hrDocs", { where: { kind: K.archive } })) as HrDoc[];
  const sheet = sheetPeople(archives.map((d) => ({ memberId: d.memberId ?? null, data: d.data as never })));
  const profiles = await db.list("staffProfiles") as StaffProfile[];
  const pBy = new Map(profiles.map((p) => [p.membershipId, p]));
  const members = await db.list("memberships") as Membership[];
  const sys: SysPerson[] = members.map((m) => ({ id: m.id, name: m.name, phone: m.phone, nationalId: pBy.get(m.id)?.nationalId ?? null, role: m.role, active: m.active }));
  const codes0 = ((await db.list("mfgSettings"))[0]?.chefCodes ?? {}) as Record<string, number>;
  const byId = new Map(members.map((m) => [m.id, m]));
  const plan = sheetGroups(sheet, sys);
  const done = new Set<string>();
  const keepOfSheet = new Map<string, string>();
  // the sure duplicates that are not in the sheet
  const inPlan = new Set(plan.flatMap((g) => g.ids));
  const rest = dupGroups(sys.filter((m) => m.active && m.role !== "owner" && m.role !== "platform_admin" && !inPlan.has(m.id)));
  const total = plan.length + rest.length;
  let n = 0;
  const run = async (ids: string[], label: string) => {
    const group = ids.map((id) => byId.get(id)).filter((m): m is Membership => !!m && !done.has(m.id));
    const active = group.filter((m) => m.active);
    if (!active.length) return group[0]?.id ?? null;
    const keep = keeperOf(active, codes0);
    const others = group.filter((m) => m.id !== keep.id && m.active);
    // the user the sheet made may be stopped already: its file and history still move over
    const stoppedSheetUser = group.filter((m) => m.id !== keep.id && !m.active);
    try {
      if (others.length || stoppedSheetUser.length) {
        await mergePeople(db, hrx, keep, [...others, ...stoppedSheetUser]);
        res.merged++; res.stopped += others.length;
      }
    } catch (e) { res.problems.push(`${label}: ${(e as Error).message ?? e}`); }
    group.forEach((m) => done.add(m.id));
    return keep.id;
  };
  for (const g of plan) { onStep?.(n++, total); const k = await run(g.ids, g.sheet.name); if (k) keepOfSheet.set(g.sheet.memberId, k); }
  for (const g of rest) { onStep?.(n++, total); await run(g.map((m) => m.id), g[0].name); }
  // رقم الموظف في الشيت = رقم البصمة (للي شغال حالياً)
  const fresh = await db.list("staffProfiles") as StaffProfile[];
  const liveMembers = new Map((await db.list("memberships") as Membership[]).map((m) => [m.id, m]));
  for (const g of plan) {
    const keepId = keepOfSheet.get(g.sheet.memberId);
    if (!keepId || !g.sheet.current || !g.sheet.empNo) continue;
    const taken = fresh.find((p) => p.deviceUserId === g.sheet.empNo && p.membershipId !== keepId && liveMembers.get(p.membershipId)?.active);
    if (taken) { res.problems.push(`${g.sheet.name}: رقم البصمة ${g.sheet.empNo} متسجل لـ ${liveMembers.get(taken.membershipId)?.name ?? "حد تاني"}`); continue; }
    const kp = fresh.find((p) => p.membershipId === keepId);
    try {
      if (kp && kp.deviceUserId !== g.sheet.empNo) { await db.update("staffProfiles", kp.id, { deviceUserId: g.sheet.empNo }); kp.deviceUserId = g.sheet.empNo; res.fingers++; }
      else if (!kp) { await db.insert("staffProfiles", { membershipId: keepId, deviceUserId: g.sheet.empNo, photoUrl: null, nationalId: g.sheet.nationalIds[0] ?? null, birthDate: null, hireDate: null, contractType: "permanent", position: { ar: "", en: "" }, notes: "", address: null, emergencyContact: null, nationality: "EG", contractEnd: null, station: null, foodHandler: false, documents: [], weeklyOff: [5], terminatedAt: null, terminationReason: null } as never); res.fingers++; }
    } catch (e) { res.problems.push(`${g.sheet.name}: ${(e as Error).message ?? e}`); }
  }
  // كود الموظف حسب دوره، لكل موظف شغال
  const settings = (await db.list("mfgSettings"))[0] ?? null;
  if (settings) {
    const codes: Record<string, number> = { ...(settings.chefCodes ?? {}) };
    let changed = false;
    for (const m of liveMembers.values()) {
      if (!m.active || m.role === "owner" || m.role === "platform_admin") continue;
      const type = userTypeOf(m, hrx.lists);
      if (!type) continue;
      const c = nextUserCode(type, codes, m.id);
      if (c && codes[m.id] !== c) { codes[m.id] = c; changed = true; res.codes++; }
    }
    if (changed) await db.update("mfgSettings", settings.id, { chefCodes: codes });
  }
  onStep?.(total, total);
  return res;
}
