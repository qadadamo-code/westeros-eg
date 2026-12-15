/**
 * صور البطايق والباسبورات بالجملة (Saqr 2026-12-15 18:08): كل صورة بتتقرا على الجهاز، وبعدين بتتربط بالموظف
 * بالرقم القومي/رقم الباسبور، وإلا بالاسم. اللي مش متأكدين منه بيستنى المستخدم يختار. Pure.
 */
export interface MatchPerson { id: string; names: string[]; numbers: string[] }

const AR = /[ً-ْـ]/g;
export function normName(s: string): string[] {
  return s
    .replace(AR, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/عبد\s+/g, "عبد")
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/** share of the shorter name's words found in the other one, in order of the first words */
export function nameScore(a: string, b: string): number {
  const x = normName(a), y = normName(b);
  if (!x.length || !y.length) return 0;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const set = new Set(long);
  const hit = short.filter((t) => set.has(t)).length;
  // the first name must match, or it is another person from the same family
  if (short[0] !== long[0]) return Math.min(0.4, hit / short.length);
  return hit / short.length;
}

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9A-Za-z]/g, "").toUpperCase();

/** the person this card belongs to, or null when it isn't clear (then the user picks) */
export function matchCard(read: { number: string; name: string }, people: MatchPerson[]): { id: string; by: "number" | "name" } | null {
  const n = digits(read.number);
  if (n.length >= 6) {
    const hit = people.filter((p) => p.numbers.some((x) => digits(x) === n));
    if (hit.length === 1) return { id: hit[0].id, by: "number" };
  }
  if (!read.name.trim()) return null;
  const scored = people.map((p) => ({ id: p.id, s: Math.max(0, ...p.names.filter(Boolean).map((nm) => nameScore(read.name, nm))) })).sort((a, b) => b.s - a.s);
  const [best, next] = scored;
  if (best && best.s >= 0.66 && (!next || next.s < best.s)) return { id: best.id, by: "name" };
  return null;
}
