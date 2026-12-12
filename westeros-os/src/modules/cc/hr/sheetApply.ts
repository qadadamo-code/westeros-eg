/**
 * إدخال الموظفين من شيت «الموظفين» (Mohammed 2026-12-12 19:35: «خود البيانات كلها من الشيت، بالتاريخ وكل شيء»):
 * كل شخص في الشيت بيبقى موظف في السستم: مستخدم (من غير PIN لحد ما الإدارة تحطه)، كارت بياناته، ملف الموارد البشرية،
 * موظف في الرواتب براتبه، عقد لكل فترة شغل، والسجل القديم (مسحوبات، بصمات، أيام، قسائم). اللي سابوا بيتسجلوا موقوفين.
 * المستخدمين الموجودين قبل كده: بنكمّل الخانات الفاضية بس، ومش بنغير دورهم ولا اسمهم.
 */
import type { Db } from "@/data/hooks";
import type { Membership, MfgUserType } from "@/data/types";
import type { StaffProfile } from "@/data/hrTypes";
import type { FinDoc } from "@/data/financeTypes";
import { major } from "@/lib/money";
import { saveEmployee } from "../finance/payroll";
import { nextUserCode } from "../lib";
import { K, fileOf, dataOf, type ContractData, type FileData } from "./model";
import { saveDoc } from "./ops";
import { normName, type ArchivePeriod } from "./sheetImport";
import type { Hrx } from "./useHrx";

export interface Person { key: string; name: string; periods: ArchivePeriod[]; last: ArchivePeriod; current: boolean; memberId: string | null; how: string }

const tok = (s: string) => String(s ?? "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/عبد\s+/g, "عبد").split(/\s+/).filter(Boolean);
const digits = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

/** the same human in several periods (rehired): same national ID, else same name */
export function groupPeople(periods: ArchivePeriod[]): Person[] {
  const out: Person[] = [];
  for (const p of [...periods].sort((a, b) => a.start.localeCompare(b.start))) {
    const id = p.nationalId.trim();
    const hit = out.find((x) => normName(x.name) === normName(p.name) && (!id || !x.last.nationalId || x.last.nationalId === id));
    if (hit) { hit.periods.push(p); hit.last = p; hit.current ||= p.current; }
    else out.push({ key: p.key, name: p.name, periods: [p], last: p, current: p.current, memberId: null, how: "" });
  }
  return out;
}

/** each person to a user already in the system: national ID, phone, then a short name that fits only them */
export function matchPeople(people: Person[], members: Membership[], profiles: Map<string, StaffProfile>): Person[] {
  const taken = new Set<string>();
  const set = (p: Person, id: string, how: string) => { p.memberId = id; p.how = how; taken.add(id); };
  for (const p of people) {
    const ids = new Set(p.periods.map((x) => x.nationalId.trim()).filter((x) => x.length >= 6));
    const m = members.find((x) => !taken.has(x.id) && ids.has((profiles.get(x.id)?.nationalId ?? "").trim()));
    if (m) set(p, m.id, "الرقم القومي");
  }
  for (const p of people.filter((x) => !x.memberId)) {
    const phones = new Set(p.periods.flatMap((x) => x.phone.split(/[-–,]/)).map((x) => digits(x).slice(-10)).filter((x) => x.length === 10));
    const m = members.filter((x) => !taken.has(x.id) && phones.has(digits(x.phone).slice(-10)));
    if (m.length === 1) set(p, m[0].id, "الموبايل");
  }
  for (const p of people.filter((x) => !x.memberId)) {
    const full = tok(p.name);
    const fits = members.filter((x) => { if (taken.has(x.id) || x.role === "owner") return false; const t = tok(x.name); return t.length >= 2 && t.every((w) => full.includes(w)); });
    if (fits.length !== 1) continue;
    // the user's name must also fit only this one person
    const t = tok(members.find((x) => x.id === fits[0].id)!.name);
    if (people.filter((o) => t.every((w) => tok(o.name).includes(w))).length === 1) set(p, fits[0].id, "الاسم");
  }
  return people;
}

/** a role (نوع مستخدم) for each job written in the sheet: same name, else the kitchen or services role, else the first */
export function guessRole(job: string, types: MfgUserType[]): string {
  const n = normName(job);
  const by = (f: (t: MfgUserType) => boolean) => types.find(f)?.id;
  return by((t) => normName(t.name) === n) ?? by((t) => normName(t.name).includes(n) || n.includes(normName(t.name)))
    ?? (/كاشير|كول|كابتن/.test(job) ? by((t) => t.role === "cashier") : undefined)
    ?? (/نظافه|نظافة|ستيوارد|خدمات/.test(job) ? by((t) => /خدمات/.test(t.name)) : undefined)
    ?? (/تحضير|سخن|كرو|شيف|مطبخ/.test(job) ? by((t) => /مساعد شيف/.test(t.name)) ?? by((t) => t.role === "kitchen") : undefined)
    ?? (/موارد|اداري|إداري|محاسب/.test(job) ? by((t) => t.role === "admin" || t.role === "manager") : undefined)
    ?? types.find((t) => t.role === "kitchen")?.id ?? types[0]?.id ?? "";
}

const NATION: Record<string, string> = { مصري: "EG", فلسطيني: "PS", نيجيري: "NG", سوداني: "SD", صومالي: "SO", اثيوبي: "ET", إثيوبي: "ET", سوري: "SY", اردني: "JO", أردني: "JO", يمني: "YE", ليبي: "LY" };
const nationOf = (s: string) => NATION[s.trim()] ?? "EG";
const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export interface ApplyCtx {
  hrx: Hrx; types: MfgUserType[]; roleOfJob: Record<string, string>; branchIds: string[];
  settings: { id: string; chefCodes: Record<string, number> } | null; lists: { userTypeOf?: Record<string, string> } & Record<string, unknown>;
  by: string; onStep?: (done: number, total: number) => void;
}

/** writes everything; safe to run again (finds what the last run made instead of adding it twice) */
export async function applyPeople(db: Db, people: Person[], ctx: ApplyCtx): Promise<{ added: number; linked: number; problems: string[] }> {
  const { hrx } = ctx;
  const problems: string[] = [];
  const codes = { ...(ctx.settings?.chefCodes ?? {}) };
  const typeOf = { ...(ctx.lists.userTypeOf ?? {}) };
  const jobs = new Map(hrx.jobs.map((j) => [normName(j.name), j.id]));
  const fins = await db.list("finDocs", { where: { kind: "employee" } });
  const contracts = hrx.by(K.contract);
  const archives = new Map((await db.list("hrDocs", { where: { kind: K.archive } })).map((d) => [dataOf<{ key: string }>(d).key, d]));
  const at = new Date().toISOString();
  let added = 0, linked = 0, n = 0;

  const jobId = async (name: string) => {
    const k = normName(name);
    if (!k) return null;
    if (!jobs.has(k)) jobs.set(k, (await saveDoc(db, null, { kind: K.job, name: name.trim(), data: { departmentId: null, roleId: ctx.roleOfJob[name] ?? null, gradeId: null, description: "", duties: "", requirements: "", courses: [], headcount: 0 } })).id);
    return jobs.get(k)!;
  };

  for (const p of people) {
    ctx.onStep?.(n++, people.length);
    const L = p.last;
    const phone = L.phone.split(/[-–,]/)[0].trim();
    try {
      const typeId = ctx.roleOfJob[L.job] ?? ctx.types[0]?.id ?? "";
      const type = ctx.types.find((t) => t.id === typeId) ?? null;
      let mid = p.memberId;
      const existing = !!mid;
      if (!mid) {
        // ran before? the user it made carries the same name
        const again = hrx.members.find((m) => normName(m.name) === normName(p.name));
        if (again) mid = again.id;
      }
      const member = mid ? hrx.memberById.get(mid) : undefined;
      if (!mid) {
        if (!type) { problems.push(`${p.name}: مفيش دور للوظيفة «${L.job}»`); continue; }
        const code = nextUserCode(type, codes);
        if (!code) { problems.push(`${p.name}: أكواد دور «${type.name}» خلصت، زوّد عددها من الأدوار`); continue; }
        mid = (await db.insert("memberships", { name: p.name, phone: phone || null, email: null, branchIds: ctx.branchIds, role: type.role, userId: null, color: "#F8BB18", hasPin: false, active: p.current, lastSeenAt: null })).id;
        codes[mid] = code; typeOf[mid] = type.id; added++;
      } else {
        linked++;
        if (member && !member.phone && phone) await db.update("memberships", mid, { phone });
      }
      // كارت البيانات: new = everything; existing = only what is empty (hire date: the sheet's first start wins)
      const prof = hrx.profileBy.get(mid);
      const first = p.periods[0];
      const card = {
        nationalId: L.nationalId || null, birthDate: day(L.birth), hireDate: (p.current ? L.start : first.start), contractType: (L.daily ? "daily" : "permanent") as StaffProfile["contractType"],
        position: { ar: L.job, en: "" }, deviceUserId: L.empNo && L.empNo !== "-" && p.current ? L.empNo : null, notes: L.note,
      };
      if (!prof) await db.insert("staffProfiles", { ...card, membershipId: mid, address: null, emergencyContact: null, photoUrl: null, nationality: nationOf(L.nationality), contractEnd: null, station: null, foodHandler: false, documents: [], weeklyOff: [5], terminatedAt: p.current ? null : L.end || null, terminationReason: p.current ? null : L.note || null });
      else {
        const patch: Partial<StaffProfile> = {};
        if (!prof.nationalId && card.nationalId) patch.nationalId = card.nationalId;
        if (!prof.birthDate && card.birthDate) patch.birthDate = card.birthDate;
        if (!prof.position?.ar && card.position.ar) patch.position = card.position;
        if (!prof.deviceUserId && card.deviceUserId) patch.deviceUserId = card.deviceUserId;
        if (p.current && (!prof.hireDate || prof.hireDate > card.hireDate)) patch.hireDate = card.hireDate;
        if (Object.keys(patch).length) await db.update("staffProfiles", prof.id, patch);
      }
      // الرواتب: one employee per person
      const fileRow = hrx.fileRows.get(mid) ?? null;
      const file = fileOf(fileRow);
      // ملف الموارد البشرية
      if (p.current || !existing || fileRow) {
        let finId = file.finEmployeeId;
        const salary = L.daily ? 0 : major(L.salary);
        if (!finId) {
          const same = fins.find((f) => normName(f.name) === normName(member?.name ?? p.name));
          const fin: FinDoc = same ?? await saveEmployee(db, null, { name: member?.name ?? p.name, branchId: ctx.branchIds[0] ?? null, active: p.current, data: { job: L.job, phone, nationalId: L.nationalId, hired: card.hireDate, salary, allowances: 0, insEmployee: 0, insEmployer: 0, tax: 0, centreId: null, note: L.daily ? `يومية ${L.day}` : "" } });
          if (!same) fins.push(fin);
          finId = fin.id;
        }
        const jid = await jobId(L.job);
        const patch: Partial<FileData> = {
          finEmployeeId: finId, employee: file.employee ?? true, jobId: file.jobId ?? jid, employeeNo: file.employeeNo || (L.empNo !== "-" ? L.empNo : ""),
          empStatus: p.current ? (fileRow ? file.empStatus : "active") : "ended", phone: file.phone || phone, contractTypeId: file.contractTypeId ?? (L.daily ? "daily" : "permanent"),
        };
        await saveDoc(db, fileRow, { kind: K.file, memberId: mid, name: member?.name ?? p.name, branchId: member?.branchIds[0] ?? ctx.branchIds[0] ?? null, status: patch.empStatus!, data: { ...file, ...patch } as unknown as Record<string, unknown> });
      }
      // عقد لكل فترة شغل
      for (const x of p.periods) {
        if (contracts.some((c) => c.memberId === mid && dataOf<ContractData>(c).start === x.start)) continue;
        const data: ContractData = { typeId: x.daily ? "daily" : "permanent", start: x.start, end: x.end || null, probationEnd: null, salary: x.daily ? 0 : major(x.salary), hours: Number(x.hours) || 9, terms: x.daily ? `يومية ${x.day} ج` : "", renewedFrom: null, custom: { "من الشيت": "نعم", ...(x.note ? { ملاحظات: x.note } : {}) } };
        await saveDoc(db, null, { kind: K.contract, memberId: mid, name: member?.name ?? p.name, date: x.start, status: x.current ? "active" : "ended", data: data as unknown as Record<string, unknown> });
      }
      // السجل القديم
      for (const x of p.periods) {
        const old = archives.get(x.key) ?? null;
        const data = { ...x, importedAt: at, by: ctx.by };
        if (old) await db.update("hrDocs", old.id, { memberId: mid, data: data as unknown as Record<string, unknown> });
        else await saveDoc(db, null, { kind: K.archive, name: x.name, memberId: mid, date: x.start, status: x.current ? "current" : "former", data: data as unknown as Record<string, unknown> });
      }
    } catch (e) {
      problems.push(`${p.name}: ${(e as Error).message ?? e}`);
    }
  }
  if (ctx.settings && added) await db.update("mfgSettings", ctx.settings.id, { lists: { ...ctx.lists, userTypes: ctx.types, userTypeOf: typeOf } as never, chefCodes: codes });
  ctx.onStep?.(people.length, people.length);
  return { added, linked, problems };
}
