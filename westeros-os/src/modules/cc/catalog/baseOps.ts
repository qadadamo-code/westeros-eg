/**
 * الخامات الأساسية (Saqr 2026-12-28): create a base, put raw materials under it or take them out, and the suggestions
 * built from the raw materials already defined. Putting a raw material under a base moves the recipe lines that use it
 * to the base (and taking it out of the base never breaks a recipe: a deleted base hands its lines to a raw material).
 */
import type { Db } from "@/data/hooks";
import type { MfgProduct, Recipe, RawSpec, StockItem } from "@/data/types";
import { syncBaseCosts } from "@/modules/inventory/bases";
import type { MfgLists } from "@/data/productionTypes";
import { specOf, stockFieldsOf } from "../lib";

/** next free base code: B001, B002 … */
export const nextBaseCode = (bases: Pick<StockItem, "sku">[]) => `B${String(Math.max(0, ...bases.map((b) => Number(b.sku.replace(/^B/i, "")) || 0)) + 1).padStart(3, "0")}`;

/** a base takes its units, category and store type from a raw material under it */
export function baseRow(name: string, sku: string, from: StockItem, lists: MfgLists): Omit<StockItem, "id" | "createdAt" | "updatedAt" | "restaurantId"> {
  const s = specOf(from, lists);
  const spec: RawSpec = { image: s.image, category: s.category, storageUnit: s.storageUnit, mfgUnit: s.mfgUnit, perStorage: s.perStorage, lastPrice: s.lastPrice, lastPurchaseDate: null, storeType: s.storeType, expiryDate: null, base: true, baseId: null };
  return {
    name: { ar: name, en: name }, sku, category: from.category, kind: "raw", ...stockFieldsOf(spec, lists), account: from.account, levels: { min: 0, par: 0, max: 0 }, branchLevels: {},
    supplierIds: [], preferredSupplierId: null, defaultLocationIds: from.defaultLocationIds, trackBatches: false, shelfLifeDays: null, vatBp: 0, yieldBp: from.yieldBp, allergens: [], active: true,
    note: s.category, marketKey: null, mfg: true, spec,
  };
}

/** swaps item ids on recipe lines; two lines that end up on the same item are added together */
const swapLines = <L extends { itemId: string; qty: number; use?: unknown }>(lines: L[], to: (id: string) => string): L[] | null => {
  if (!lines.some((l) => to(l.itemId) !== l.itemId)) return null;
  const out: L[] = [];
  for (const l of lines) {
    const id = to(l.itemId);
    const same = out.find((x) => x.itemId === id && x.use === l.use);
    if (same) same.qty = Math.round((same.qty + l.qty) * 1000) / 1000;
    else out.push({ ...l, itemId: id });
  }
  return out;
};

/** every recipe and product line on one of `from` now points at `to(id)` */
export async function moveRecipeLines(db: Db, recipes: Recipe[], products: MfgProduct[], to: (id: string) => string): Promise<number> {
  // كله مع بعض مش واحد ورا التاني (Saqr 2026-12-28: الحفظ كان بياخد وقت)
  const jobs: Promise<unknown>[] = [];
  for (const r of recipes) {
    const lines = swapLines(r.lines, to);
    if (lines) jobs.push(db.update("recipes", r.id, { lines }));
  }
  for (const p of products) {
    const lines = swapLines(p.lines, to);
    const packaging = swapLines(p.packaging, to);
    if (lines || packaging) jobs.push(db.update("mfgProducts", p.id, { ...(lines ? { lines } : {}), ...(packaging ? { packaging } : {}) }));
  }
  await Promise.all(jobs);
  return jobs.length;
}

/** puts raw materials under a base (or out of it with base = null) and moves their recipe lines to the base */
export async function setBaseOf(db: Db, items: StockItem[], base: StockItem | null, ctx: { lists: MfgLists; recipes: Recipe[]; products: MfgProduct[] }, opts?: { wait?: boolean }): Promise<string[]> {
  const old = new Set(items.map((i) => i.spec?.baseId).filter((x): x is string => !!x));
  await Promise.all(items.flatMap((i) => {
    const spec = specOf(i, ctx.lists);
    return (spec.baseId ?? null) === (base?.id ?? null) ? [] : [db.update("stockItems", i.id, { spec: { ...spec, baseId: base?.id ?? null } })];
  }));
  if (base) {
    const ids = new Set(items.map((i) => i.id));
    await moveRecipeLines(db, ctx.recipes, ctx.products, (id) => (ids.has(id) ? base.id : id));
  }
  const touched = [...old, ...(base ? [base.id] : [])];
  // سعر الخامة الأساسية بيتحدّث في الخلفية، الشاشة ما بتستناه
  const sync = syncBaseCosts(db, touched).catch(() => undefined);
  if (opts?.wait) await sync;
  return touched;
}

/** deletes a base: its raw materials stand alone again and its recipe lines go to the raw material used next */
export async function removeBase(db: Db, base: StockItem, members: StockItem[], ctx: { lists: MfgLists; recipes: Recipe[]; products: MfgProduct[] }): Promise<void> {
  const heir = members[0];
  const used = ctx.recipes.some((r) => r.lines.some((l) => l.itemId === base.id)) || ctx.products.some((p) => [...p.lines, ...p.packaging].some((l) => l.itemId === base.id));
  if (used && !heir) throw new Error("الخامة الأساسية داخلة في وصفات وما تحتها ولا مادة خام");
  if (used) await moveRecipeLines(db, ctx.recipes, ctx.products, (id) => (id === base.id ? heir.id : id));
  await Promise.all(members.map((m) => db.update("stockItems", m.id, { spec: { ...specOf(m, ctx.lists), baseId: null } })));
  await db.remove("stockItems", base.id);
}

/* ───────── suggestions from what is defined now ───────── */

const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[()\-_/.,«»"']/g, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter(Boolean);

export interface BaseSuggestion { key: string; name: string; items: StockItem[] }

/**
 * Raw materials that look like the same thing from different makers: same category and unit, and the same first two
 * words of the name («بطاطس مجمده ماكين» + «بطاطس مجمده فارم فريتس»). The base name is the words they all share.
 */
export function suggestBases(raws: StockItem[], lists: MfgLists): BaseSuggestion[] {
  const groups = new Map<string, StockItem[]>();
  for (const i of raws) {
    if (i.spec?.baseId || i.spec?.base || !i.active) continue;
    const w = words(i.name.ar);
    if (w.length < 2) continue;
    // sizes in the name (4", 2 اونز, 9 مم) must match: a 2-ounce box is not a 1-ounce box
    const sizes = (norm(i.name.ar).match(/\d+(?:\.\d+)?/g) ?? []).join(",");
    const key = `${specOf(i, lists).category}|${i.baseUnit}|${w.slice(0, 2).join(" ")}|${sizes}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const out: BaseSuggestion[] = [];
  for (const [key, items] of groups) {
    if (items.length < 2) continue;
    const ws = items.map((i) => words(i.name.ar));
    const common: string[] = [];
    for (let k = 0; k < Math.min(...ws.map((w) => w.length)); k++) {
      if (ws.every((w) => w[k] === ws[0][k])) common.push(items[0].name.ar.split(/\s+/)[k] ?? ws[0][k]);
      else break;
    }
    out.push({ key, name: common.join(" "), items });
  }
  return out.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "ar"));
}
