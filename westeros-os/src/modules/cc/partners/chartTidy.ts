/**
 * ترتيب حسابات شركات التوصيل والطلبات (Saqr 2026-12-25 «تمام نفذ»):
 *   1104 «شركات التوصيل والطلبات»
 *     ├ «برامج الطلبات»        → «طلبات تحت التسوية <الاسم>» لكل برنامج طلبات
 *     └ «شركات خدمة التوصيل»   → «خدمات توصيل تحت التسوية <الاسم>» لكل شركة توصيل
 * Codes may change (moveAccount); lines follow by id, so no entry or balance changes. An empty spare account
 * (no lines, no children, nothing in the finance settings points at it) under 1104 is deleted.
 * `planTidy` is pure: the chart screen shows it before anything is written.
 */
import type { Db } from "@/data/hooks";
import type { FinEntry } from "@/data/financeTypes";
import { moveAccount, saveSettings, settingsOf } from "../finance/ops";
import { indexChart, nextCode, usageOf, type Acc as TreeAcc } from "../finance/tree";
import { partnersOf, type Partner } from "./model";

export const ROOT_NAME = "شركات التوصيل والطلبات";
export const GROUPS = {
  apps: { key: "aggregators.apps", name: "برامج الطلبات" },
  fleets: { key: "aggregators.fleets", name: "شركات خدمة التوصيل" },
} as const;
export type GroupId = keyof typeof GROUPS;

/** the group account itself (by its key, or by its name for one made by hand), never whatever else holds the default code */
export const isGroup = (a: Pick<Acc, "system" | "name">, g: GroupId) => a.system === GROUPS[g].key || a.name.ar.trim() === GROUPS[g].name;

export const partnerAccountName = (p: Pick<Partner, "kind" | "name">) => (p.kind === "app" ? `طلبات تحت التسوية ${p.name.trim()}` : `خدمات توصيل تحت التسوية ${p.name.trim()}`);
export const groupOf = (p: Pick<Partner, "kind">): GroupId => (p.kind === "app" ? "apps" : "fleets");

type Acc = TreeAcc;
export interface TidyPlan {
  root: Acc | null;
  renameRoot: boolean;
  groups: Record<GroupId, Acc | null>;
  moves: { acc: Acc; partner: Partner; to: GroupId; name: string }[];
  removes: Acc[];
  keeps: { acc: Acc; why: string }[];
}

export function planTidy(accounts: Acc[], entries: Pick<FinEntry, "lines">[], settingsData: { links?: Record<string, string>; partners?: unknown }): TidyPlan {
  const links = settingsData.links ?? {};
  const root = accounts.find((a) => a.code === links.aggregators) ?? null;
  const out: TidyPlan = { root, renameRoot: !!root && root.name.ar.trim() !== ROOT_NAME, groups: { apps: null, fleets: null }, moves: [], removes: [], keeps: [] };
  if (!root) return out;
  const ix = indexChart(accounts);
  const under = ix.descendants(root.code);
  for (const g of Object.keys(GROUPS) as GroupId[])
    out.groups[g] = under.find((a) => isGroup(a, g)) ?? null;
  const partners = partnersOf(settingsData as never).filter((p) => p.receivableId);
  const owned = new Set<string>();
  for (const p of partners) {
    const acc = accounts.find((a) => a.id === p.receivableId);
    if (!acc) continue;
    for (const d of [acc, ...ix.descendants(acc.code)]) owned.add(d.id);
    const to = groupOf(p);
    const name = partnerAccountName(p);
    const g = out.groups[to];
    if (!g || acc.parentCode !== g.code || acc.name.ar.trim() !== name) out.moves.push({ acc, partner: p, to, name });
  }
  // what's left under 1104: empty spares go, anything in use stays where it is
  const json = JSON.stringify({ ...settingsData, links: undefined });
  const groupIds = new Set(Object.values(out.groups).filter(Boolean).map((g) => g!.id));
  const leaving = new Set<string>();
  for (const a of [...under].sort((x, y) => y.code.length - x.code.length)) {
    if (owned.has(a.id) || groupIds.has(a.id)) continue;
    const u = usageOf(a, accounts, entries);
    const kidsLeft = accounts.filter((x) => x.parentCode === a.code && !leaving.has(x.id) && !owned.has(x.id)).length;
    const linkedKey = Object.entries(links).find(([k, v]) => v === a.code && k !== "aggregator.talabat")?.[0];
    if (u.lines) out.keeps.push({ acc: a, why: `عليه ${u.lines} حركة` });
    else if (kidsLeft) out.keeps.push({ acc: a, why: "تحته حسابات مستخدمة" });
    else if (json.includes(a.id)) out.keeps.push({ acc: a, why: "مربوط بإعداد (طريقة دفع أو شركة)" });
    else if (linkedKey) out.keeps.push({ acc: a, why: `مربوط بقسم ${linkedKey}` });
    else { leaving.add(a.id); out.removes.push(a); }
  }
  return out;
}

const audit = (db: Db, action: string, id: string, data: Record<string, unknown>) => db.audit(action, "finAccounts", id, data);

/** writes the plan; returns what could not be done */
export async function runTidy(db: Db): Promise<{ done: number; problems: string[] }> {
  const problems: string[] = [];
  let done = 0;
  const load = async () => ({ accounts: await db.list("finAccounts"), entries: await db.list("finEntries"), set: (await db.list("finSettings"))[0] });
  let { accounts, entries, set } = await load();
  const plan = planTidy(accounts, entries, settingsOf(set));
  const root = plan.root ? accounts.find((a) => a.id === plan.root!.id) : null;
  if (!root) return { done, problems: ["حساب «مستحقات شركات التوصيل» مش مربوط في ربط الحسابات"] };

  if (plan.renameRoot) { await db.update("finAccounts", root.id, { name: { ar: ROOT_NAME, en: "Delivery companies and ordering apps" } }); done++; }

  // المجموعتين
  const groupCode: Partial<Record<GroupId, string>> = {};
  for (const g of Object.keys(GROUPS) as GroupId[]) {
    const have = plan.groups[g];
    if (have) {
      groupCode[g] = have.code;
      continue;
    }
    if (root.postable) { problems.push(`«${root.name.ar}» عليه حركات مباشرة، ما ينفعش يبقى أب`); break; }
    try {
      const code = nextCode(root.code, accounts);
      const row = await db.insert("finAccounts", {
        code, name: { ar: GROUPS[g].name, en: g === "apps" ? "Ordering apps" : "Delivery service companies" }, parentCode: root.code, type: root.type, postable: false, kind: root.kind,
        cashflow: root.cashflow, branchId: null, requireCentre: false, allowManual: true, system: GROUPS[g].key, linkType: null, linkId: null, alertMin: null, alertMax: null, active: true, note: "",
      });
      accounts = [...accounts, row];
      groupCode[g] = code;
      await audit(db, "finance.tidy.group", row.id, { code, name: GROUPS[g].name });
      done++;
    } catch (e) { problems.push(`${GROUPS[g].name}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const settings = settingsOf((await db.list("finSettings"))[0]);
  const linkPatch: Record<string, string> = {};
  for (const g of Object.keys(GROUPS) as GroupId[]) if (groupCode[g] && settings.links[GROUPS[g].key] !== groupCode[g]) linkPatch[GROUPS[g].key] = groupCode[g]!;
  if (Object.keys(linkPatch).length) await saveSettings(db, { links: { ...settings.links, ...linkPatch } });

  // حساب كل شركة: تحت مجموعتها وباسمها
  for (const m of plan.moves) {
    try {
      const fresh = await db.list("finAccounts");
      const acc = fresh.find((a) => a.id === m.acc.id);
      const to = groupCode[m.to];
      if (!acc || !to) continue;
      if (acc.parentCode !== to) await moveAccount(db, acc, to);
      if (acc.name.ar.trim() !== m.name) await db.update("finAccounts", acc.id, { name: { ar: m.name, en: acc.name.en } });
      await audit(db, "finance.tidy.partner", acc.id, { from: acc.code, name: m.name });
      done++;
    } catch (e) { problems.push(`${m.name}: ${e instanceof Error ? e.message : String(e)}`); }
  }

  // «طلبات تحت التسوية» القديم في ربط الحسابات يروح لحساب طلبات اللي شغال
  ({ accounts, entries, set } = await load());
  const s2 = settingsOf(set);
  const talabat = partnersOf(s2 as never).find((p) => p.known === "talabat" && p.receivableId);
  const tAcc = talabat ? accounts.find((a) => a.id === talabat.receivableId) : undefined;
  const again = planTidy(accounts, entries, s2);
  for (const a of again.removes) {
    try {
      if (s2.links["aggregator.talabat"] === a.code) {
        if (!tAcc) { problems.push(`${a.code} «${a.name.ar}»: مربوط بطلبات ومفيش حساب طلبات تاني يتنقل له الربط`); continue; }
        await saveSettings(db, { links: { ...settingsOf((await db.list("finSettings"))[0]).links, "aggregator.talabat": tAcc.code } });
      }
      const now = await db.list("finAccounts");
      if (now.some((x) => x.parentCode === a.code)) continue;
      await db.remove("finAccounts", a.id);
      await audit(db, "finance.tidy.remove", a.id, { code: a.code, name: a.name.ar });
      done++;
    } catch (e) { problems.push(`${a.code} «${a.name.ar}»: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // a group left without children stays a group (never postable)
  return { done, problems };
}
