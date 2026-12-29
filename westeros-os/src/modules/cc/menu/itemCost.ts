/**
 * تكلفة الصنف في المنيو (Saqr 2026-12-06):
 *   تكلفة الصنف = تكلفة مكوناته (من أصناف البيع) + لكل مجموعة خيارات إجبارية: متوسط تكلفة خياراتها × عدد اللي لازم يتختار.
 *   تكلفة الخيار = مكونات الخيار الإضافي (أصناف البيع > الإضافات)، أو أصناف المنيو اللي جواه بكمياتها.
 *   الخيارات المخفية عن الصنف ما بتدخلش في المتوسط. المجموعات الاختيارية بتتحسب لوحدها لما الزبون يختار.
 */
import { useMemo } from "react";
import { UNITS_PER_MAJOR } from "@/lib/money";
import { useLive } from "@/data/hooks";
import type { MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { listsOf } from "../lib";
import { useCc } from "../useCc";
import { groupsOf } from "./bonbell";
import { allSideOptions, partsOf } from "./sideOptions";
import { flatLines } from "@/modules/inventory/saleLines";

type Line = { itemId: string; qty: number; use?: "dine" | "pickup" };
const UNIT_AR: Record<string, string> = { g: "جم", ml: "مل", pc: "قطعة" };
const linesCost = (lines: Line[], unitCost: (id: string) => number) => lines.reduce((a, l) => (l.use && l.use !== "dine" ? a : a + l.qty * unitCost(l.itemId)), 0);

export interface CostOption { id: string; name: string; cost: number; /** الخيار مالوش مكونات: تكلفته ناقصة */ missing: boolean }
export interface CostLineInfo { itemId: string; name: string; qty: number; unit: string; cost: number; use?: "dine" | "pickup" }
export interface ItemCost {
  /** مكونات الصنف نفسه (null = مالوش مكونات) */
  base: number | null;
  /** مكونات الصنف سطر سطر (بعد فك أصناف البيع اللي جواه) */
  lines: CostLineInfo[];
  /** مجموعات إجبارية: متوسط تكلفة الخيار × العدد */
  groups: { id: string; name: string; avg: number; count: number; min: number; max: number; options: CostOption[] }[];
  /** مجموعات اختيارية: من / إلى تكلفة الخيار الواحد */
  optional: { id: string; name: string; min: number; max: number; count: number; options: CostOption[] }[];
  /** بالمتوسط */
  total: number | null;
  /** أقل وأعلى تكلفة (الأعلى بيشمل أغلى الإضافات الاختيارية لحد الحد الأقصى للمجموعة) */
  min: number | null;
  max: number | null;
  /** خيارات بتظهر مع الصنف ومالهاش مكونات */
  missing: CostOption[];
}

/** the cost kit: each menu item with its options (dine-in packaging), and the cost of one option */
export function useCostKit(groups: ModifierGroup[], mods: Modifier[]) {
  const cc = useCc();
  const recipes = useLive("recipes").data;
  const lists = listsOf(useLive("mfgSettings").data[0]);
  return useMemo(() => {
    const unitCost = cc.prod.unitCost;
    const itemRecipe = new Map(recipes.filter((r) => r.ownerType === "menu_item" && !r.scopeItemId).map((r) => [r.ownerId, r]));
    const sideRecipe = new Map(recipes.filter((r) => r.ownerType === "modifier" && !r.scopeItemId).map((r) => [r.ownerId, r]));
    const sides = new Map(allSideOptions(lists).map((o) => [o.id, o]));
    const off = lists.itemOffMods ?? {};
    const flat = (itemId: string) => {
      const r = itemRecipe.get(itemId);
      return r?.lines.length ? { r, lines: flatLines(r.lines as Line[], (id) => itemRecipe.get(id) as never, new Set([itemId])) } : null;
    };
    const recipeCost = (itemId: string): number | null => {
      const f = flat(itemId);
      return f ? linesCost(f.lines, unitCost) / Math.max(1, f.r.yieldQty || 1) : null;
    };
    const modInfo = (m: Modifier): { cost: number; missing: boolean } => {
      const sr = m.sideOptionId ? sideRecipe.get(m.sideOptionId) : undefined;
      if (sr?.lines.length) return { cost: linesCost(flatLines(sr.lines as Line[], (id) => itemRecipe.get(id) as never), unitCost) / Math.max(1, sr.yieldQty || 1), missing: false };
      const so = m.sideOptionId ? sides.get(m.sideOptionId) : undefined;
      const parts = so ? partsOf(so) : m.menuItemId ? [{ itemId: m.menuItemId, qty: 1 }] : [];
      const costs = parts.map((p) => ({ c: recipeCost(p.itemId), qty: p.qty }));
      return { cost: costs.reduce((a, p) => a + (p.c ?? 0) * p.qty, 0), missing: !costs.length || costs.some((p) => p.c == null) };
    };
    const modCost = (m: Modifier) => modInfo(m).cost;
    const cache = new Map<string, ItemCost>();
    const item = (it: MenuItem): ItemCost => {
      const hit = cache.get(it.id);
      if (hit) return hit;
      const f = flat(it.id);
      const y = Math.max(1, f?.r.yieldQty || 1);
      const lines: CostLineInfo[] = f ? f.lines.map((l) => { const si = cc.prod.itemById.get(l.itemId); return { itemId: l.itemId, name: si ? si.name.ar || si.name.en : "—", qty: l.qty / y, unit: si ? UNIT_AR[si.baseUnit] : "", cost: (l.use && l.use !== "dine" ? 0 : l.qty * unitCost(l.itemId)) / y, use: l.use }; }) : [];
      const base = f ? linesCost(f.lines, unitCost) / y : null;
      const hidden = new Set(off[it.id] ?? []);
      const req: ItemCost["groups"] = [];
      const opt: ItemCost["optional"] = [];
      const missing: CostOption[] = [];
      for (const g of groupsOf(it, groups)) {
        const options = mods.filter((m) => m.groupId === g.id && m.available !== false && !hidden.has(m.id)).map((m) => ({ id: m.id, name: m.name.ar || m.name.en, ...modInfo(m) }));
        if (!options.length) continue;
        missing.push(...options.filter((o) => o.missing));
        const costs = options.map((o) => o.cost);
        const min = Math.min(...costs), max = Math.max(...costs);
        const need = g.required || g.min > 0 ? Math.max(1, g.min || 1) : 0;
        if (need) req.push({ id: g.id, name: g.name.ar || g.name.en, avg: costs.reduce((a, c) => a + c, 0) / costs.length, count: need, min, max, options });
        else opt.push({ id: g.id, name: g.name.ar || g.name.en, min, max, count: Math.max(1, g.max || 1), options });
      }
      const extra = req.reduce((a, g) => a + g.avg * g.count, 0);
      const none = base == null && !extra;
      const total = none ? null : Math.round((base ?? 0) + extra);
      const lo = none ? null : Math.round((base ?? 0) + req.reduce((a, g) => a + g.min * g.count, 0));
      // الأعلى: أغلى خيار بكل مجموعة إجبارية، وأغلى الإضافات الاختيارية لحد عددها الأقصى
      const optMax = opt.reduce((a, g) => a + [...g.options].map((o) => o.cost).sort((x, z) => z - x).slice(0, g.count).reduce((s, c) => s + c, 0), 0);
      const hi = none && !optMax ? null : Math.round((base ?? 0) + req.reduce((a, g) => a + g.max * g.count, 0) + optMax);
      const out = { base: base == null ? null : Math.round(base), lines, groups: req, optional: opt, total, min: lo, max: hi, missing };
      cache.set(it.id, out);
      return out;
    };
    return { item, modCost, modInfo };
  }, [cc.prod.unitCost, cc.prod.itemById, recipes, lists, groups, mods]);
}

/** the cost of each menu item with its required options (dine-in packaging) */
export function useItemCost(groups: ModifierGroup[], mods: Modifier[]) {
  return useCostKit(groups, mods).item;
}

/** التكلفة لأقرب رقم واحد بعد العلامة (Saqr 2026-12-06) */
export const costText = (u: number) => (u / UNITS_PER_MAJOR).toLocaleString("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const costNum = (u: number) => Math.round((u / UNITS_PER_MAJOR) * 10) / 10;
