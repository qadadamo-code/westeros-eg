/**
 * The name shown everywhere for an employee: the first two names ("محمد أحمد"), with compound names kept whole
 * ("عبد الله", "أبو بكر", "نور الدين"). The full name is shown only in the employee file (Saqr 2026-12-23).
 */
const JOIN_NEXT = new Set(["عبد", "عبدال", "ابو", "أبو", "أبو", "ابن", "بن", "abd", "abdel", "abu", "el", "al"]);
const JOIN_PREV = new Set(["الدين", "الله", "الرحمن", "الرحيم", "الكريم", "العزيز"]);

export function shortName(full: string | null | undefined): string {
  const s = (full ?? "").trim().replace(/\s+/g, " ");
  if (!s) return "";
  const words = s.split(" ");
  const parts: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let w = words[i];
    while (JOIN_NEXT.has(w.toLowerCase()) && i + 1 < words.length) w = `${w} ${words[++i]}`;
    while (i + 1 < words.length && JOIN_PREV.has(words[i + 1])) w = `${w} ${words[++i]}`;
    parts.push(w);
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}
