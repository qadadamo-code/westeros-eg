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

/* ───────── توحيد كل الموظفين المكررين (الربط بالشيت اتشال، Saqr 2026-12-18) ───────── */

export interface SysPerson { id: string; name: string; phone: string | null; nationalId: string | null; role: string; active: boolean }

export interface UnifyResult { merged: number; stopped: number; fingers: number; codes: number; problems: string[] }

/** the sure duplicates (same name, phone or national id), then each employee's code by role */
export async function unifyAll(db: Db, hrx: Hrx, onStep?: (done: number, total: number) => void): Promise<UnifyResult> {
  const res: UnifyResult = { merged: 0, stopped: 0, fingers: 0, codes: 0, problems: [] };
  const profiles = await db.list("staffProfiles") as StaffProfile[];
  const pBy = new Map(profiles.map((p) => [p.membershipId, p]));
  const members = await db.list("memberships") as Membership[];
  const sys: SysPerson[] = members.map((m) => ({ id: m.id, name: m.name, phone: m.phone, nationalId: pBy.get(m.id)?.nationalId ?? null, role: m.role, active: m.active }));
  const codes0 = ((await db.list("mfgSettings"))[0]?.chefCodes ?? {}) as Record<string, number>;
  const byId = new Map(members.map((m) => [m.id, m]));
  const done = new Set<string>();
  const rest = dupGroups(sys.filter((m) => m.active && m.role !== "owner" && m.role !== "platform_admin"));
  const total = rest.length;
  let n = 0;
  const run = async (ids: string[], label: string) => {
    const group = ids.map((id) => byId.get(id)).filter((m): m is Membership => !!m && !done.has(m.id));
    const active = group.filter((m) => m.active);
    if (!active.length) return group[0]?.id ?? null;
    const keep = keeperOf(active, codes0);
    const others = group.filter((m) => m.id !== keep.id && m.active);
    // an extra user may be stopped already: its file and history still move over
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
  for (const g of rest) { onStep?.(n++, total); await run(g.map((m) => m.id), g[0].name); }
  const liveMembers = new Map((await db.list("memberships") as Membership[]).map((m) => [m.id, m]));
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
