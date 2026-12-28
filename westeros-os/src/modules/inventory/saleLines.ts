/**
 * صنف بيع جوه صنف بيع (Saqr 2026-12-28): a sale item's components may hold other sale items (a box with a burger and
 * fries). Such a line (`sale: true`, itemId = the menu item) stands for that item's own components × its qty; cost and
 * stock deduction read the flattened lines. A loop (A in B in A) is cut, and nesting stops after 5 levels.
 */
type Line = { itemId: string; qty: number; use?: "dine" | "pickup"; sale?: boolean; lossBp?: number; note?: string };
type R = { lines: Line[]; yieldQty?: number } | null | undefined;

export function flatLines<L extends Line>(lines: L[], recipeOf: (menuItemId: string) => R, seen: ReadonlySet<string> = new Set(), depth = 0): L[] {
  if (!lines.some((l) => l.sale)) return lines;
  const out: L[] = [];
  for (const l of lines) {
    if (!l.sale) { out.push(l); continue; }
    if (depth >= 5 || seen.has(l.itemId)) continue;
    const r = recipeOf(l.itemId);
    if (!r?.lines.length) continue;
    const per = l.qty / Math.max(1, r.yieldQty || 1);
    for (const x of flatLines(r.lines as L[], recipeOf, new Set([...seen, l.itemId]), depth + 1)) {
      // the packaging of one kind of order stays with that kind; a line for the other kind only is dropped
      if (l.use && x.use && x.use !== l.use) continue;
      out.push({ ...x, qty: x.qty * per, ...(l.use ? { use: l.use } : {}) });
    }
  }
  return out;
}

/** the sale items a recipe reaches through its sale lines (for the loop guard in the editor) */
export function saleTree(menuItemId: string, recipeOf: (menuItemId: string) => R, out = new Set<string>()): Set<string> {
  for (const l of recipeOf(menuItemId)?.lines ?? []) if (l.sale && !out.has(l.itemId)) { out.add(l.itemId); saleTree(l.itemId, recipeOf, out); }
  return out;
}
