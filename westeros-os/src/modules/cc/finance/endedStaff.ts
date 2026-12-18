/**
 * حسابات الموظفين المنتهية خدمتهم (Saqr 2026-12-18 «نفذ»): الموظف بيفضل سجل موظف سابق ببياناته ومستنداته، وحساباته في الشجرة:
 *  - مفيش عليها ولا حركة: بتتحذف،
 *  - عليها حركات ورصيدها صفر: بتتوقف (بتختفي من الشجرة والقوائم وقيودها فاضلة في التقارير)،
 *  - رصيدها مش صفر: بتفضل ظاهرة لحد ما تتسوى، وبعدها بتتوقف في المرة الجاية.
 */
import type { Db } from "@/data/hooks";
import type { FinAccount, FinEntry } from "@/data/financeTypes";
import { CUSTODY_LINK, EMPLOYEE_LINK, SAVINGS_LINK } from "./payroll";

const LINKS = new Set([EMPLOYEE_LINK, SAVINGS_LINK, CUSTODY_LINK]);

export interface EndedPlan { remove: FinAccount[]; stop: FinAccount[]; open: { account: FinAccount; balance: number }[] }

/** Pure: what happens to each account of an ended employee (by payroll employee id or `member:<id>`). */
export function endedPlan(accounts: FinAccount[], entries: Pick<FinEntry, "status" | "lines">[], ended: (linkId: string) => boolean): EndedPlan {
  const plan: EndedPlan = { remove: [], stop: [], open: [] };
  const mine = accounts.filter((a) => a.linkType && LINKS.has(a.linkType) && a.linkId && ended(a.linkId) && a.parentCode && !a.system);
  if (!mine.length) return plan;
  const ids = new Set(mine.map((a) => a.id));
  const lines = new Map<string, number>(), bal = new Map<string, number>();
  for (const e of entries) for (const l of e.lines) if (ids.has(l.account)) {
    lines.set(l.account, (lines.get(l.account) ?? 0) + 1);
    if (e.status === "posted") bal.set(l.account, (bal.get(l.account) ?? 0) + l.debit - l.credit);
  }
  for (const a of mine) {
    if (accounts.some((x) => x.parentCode === a.code)) continue;
    if (!lines.get(a.id)) plan.remove.push(a);
    else if (!(bal.get(a.id) ?? 0)) { if (a.active) plan.stop.push(a); }
    else plan.open.push({ account: a, balance: bal.get(a.id)! });
  }
  return plan;
}

export async function cleanEndedStaffAccounts(db: Db, ended: (linkId: string) => boolean): Promise<EndedPlan> {
  const [accounts, entries, docs] = await Promise.all([db.list("finAccounts"), db.list("finEntries"), db.list("finDocs", { where: { kind: "employee" } })]);
  const plan = endedPlan(accounts, entries, ended);
  for (const a of plan.remove) {
    await db.remove("finAccounts", a.id);
    for (const d of docs) if ((d.data as { accountId?: string }).accountId === a.id) await db.update("finDocs", d.id, { data: { ...d.data, accountId: "" } });
  }
  for (const a of plan.stop) await db.update("finAccounts", a.id, { active: false });
  // a parent left without children takes entries again
  for (const p of new Set(plan.remove.map((a) => a.parentCode))) {
    const parent = accounts.find((x) => x.code === p);
    if (parent && parent.parentCode && !parent.system && !accounts.some((x) => x.parentCode === parent.code && !plan.remove.includes(x))) await db.update("finAccounts", parent.id, { postable: true });
  }
  if (plan.remove.length || plan.stop.length) await db.audit("finance.endedStaff", "finAccounts", null, { removed: plan.remove.map((a) => a.code), stopped: plan.stop.map((a) => a.code) });
  return plan;
}
