/**
 * موظفين مكررين (Saqr 2026-12-14 20:05): the same person saved as two users (added by hand and again from the sheet or
 * the users Excel, each with its own code). Two active users are the same person when they share the name (spelling
 * differences of alef/yaa/taa marbuta ignored), the mobile number or the national ID. Pure.
 */
import { normName } from "./sheetImport";

const phoneKey = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "").slice(-10);

export interface DupPerson { id: string; name: string; phone?: string | null; nationalId?: string | null }

/** groups of 2+ people that look like one person, biggest first */
export function dupGroups<T extends DupPerson>(people: T[]): T[][] {
  const parent = new Map<string, string>(people.map((p) => [p.id, p.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
  const join = (a: string, b: string) => parent.set(find(a), find(b));
  const seen = new Map<string, string>();
  for (const p of people) {
    const keys = [normName(p.name) ? `n:${normName(p.name)}` : "", phoneKey(p.phone).length === 10 ? `p:${phoneKey(p.phone)}` : "", (p.nationalId ?? "").replace(/\D/g, "").length === 14 ? `i:${p.nationalId!.replace(/\D/g, "")}` : ""];
    for (const k of keys) {
      if (!k) continue;
      const o = seen.get(k);
      if (o) join(p.id, o);
      else seen.set(k, p.id);
    }
  }
  const groups = new Map<string, T[]>();
  for (const p of people) groups.set(find(p.id), [...(groups.get(find(p.id)) ?? []), p]);
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}

/** the people already saved that look like this new one */
export function lookAlikes<T extends DupPerson>(people: T[], name: string, phone: string): T[] {
  const n = normName(name);
  const ph = phoneKey(phone);
  return people.filter((p) => (n && normName(p.name) === n) || (ph.length === 10 && phoneKey(p.phone) === ph));
}
