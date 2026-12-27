/**
 * الخيارات الإجبارية (Saqr 2026-12-10): a menu item whose required option groups are not filled by its default options
 * opens the options sheet before it goes on the bill; a line still missing them shows yellow, and the bill can't be sent
 * to the kitchen or paid until every line has its required options.
 */
import type { MenuItem, Modifier, ModifierGroup, OrderItem } from "@/data/types";

/** how many options the group needs (min, or 1 for a group marked required) */
export const groupNeed = (g: ModifierGroup) => Math.max(g.min ?? 0, g.required ? 1 : 0);

/** the item's required groups that `chosen` does not fill. Groups with no option on sale here (`mods`) are skipped. */
export function missingGroups(item: Pick<MenuItem, "modifierGroupIds">, chosen: { groupId: string }[], groups: ModifierGroup[], mods: Pick<Modifier, "groupId">[]): ModifierGroup[] {
  const out: ModifierGroup[] = [];
  for (const id of item.modifierGroupIds ?? []) {
    const g = groups.find((x) => x.id === id);
    if (!g) continue;
    const need = groupNeed(g);
    if (!need || !mods.some((m) => m.groupId === g.id)) continue;
    if (chosen.filter((c) => c.groupId === g.id).length < need) out.push(g);
  }
  return out;
}

/** bill lines (not void) whose item still lacks required options */
export function incompleteLines(lines: OrderItem[], items: MenuItem[], groups: ModifierGroup[], mods: Pick<Modifier, "groupId">[]): Set<string> {
  const out = new Set<string>();
  for (const l of lines) {
    if (l.status === "void") continue;
    const it = items.find((x) => x.id === l.itemId);
    if (it && missingGroups(it, l.modifiers, groups, mods).length) out.add(l.id);
  }
  return out;
}

/** what a group starts with when the item opens (Saqr 2026-12-27): an option whose minimum qty is above 0 is picked by
 *  itself at that qty, then the default options at 1 (or their minimum). The group's max caps the total (0 = no cap). */
export function startPicks(g: Pick<ModifierGroup, "max">, groupMods: Pick<Modifier, "id" | "isDefault" | "available" | "minQty">[]): [string, number][] {
  const out: [string, number][] = [];
  let left = g.max > 0 ? g.max : Infinity;
  const take = (m: Pick<Modifier, "id" | "minQty">) => {
    const q = Math.min(Math.max(1, m.minQty ?? 0), left);
    if (q > 0 && !out.some(([id]) => id === m.id)) { out.push([m.id, q]); left -= q; }
  };
  for (const m of groupMods) if (m.available && (m.minQty ?? 0) > 0) take(m);
  for (const m of groupMods) if (m.available && m.isDefault) take(m);
  return out;
}
