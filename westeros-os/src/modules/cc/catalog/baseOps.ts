/**
 * الخامات الأساسية (Saqr 2026-12-28): create a base, put raw materials under it or take them out, and the suggestions
 * built from the raw materials already defined. Putting a raw material under a base moves the recipe lines that use it
 * to the base (and taking it out of the base never breaks a recipe: a deleted base hands its lines to a raw material).
 */
import type { Db } from "@/data/hooks";
import type { MfgProduct, Recipe, RawSpec, StockItem } from "@/data/types";
import { syncBaseCosts } from "@/modules/inventory/bases";
import type { MfgLists, MfgMethodSetup, MfgSettings } from "@/data/productionTypes";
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

/** a manufactured product's method answers (main raw material, meat cuts, fat, minced chicken) moved by `to` */
const swapSetup = (s: MfgMethodSetup | null | undefined, to: (id: string) => string): MfgMethodSetup | null => {
  if (!s) return null;
  const m = (id: string | null | undefined) => (id ? to(id) : id);
  const next: MfgMethodSetup = { ...s, ...(s.rawItemId ? { rawItemId: m(s.rawItemId) } : {}), ...(s.fatItemId ? { fatItemId: m(s.fatItemId) } : {}), ...(s.minceItemId ? { minceItemId: m(s.minceItemId) } : {}), ...(s.cuts ? { cuts: s.cuts.map((c) => (c.stockItemId ? { ...c, stockItemId: to(c.stockItemId) } : c)) } : {}) };
  return JSON.stringify(next) === JSON.stringify(s) ? null : next;
};
/** the manufacturing constants (chicken, fat, minced chicken, meat types) moved by `to` */
const swapSettings = (s: MfgSettings, to: (id: string) => string): Partial<MfgSettings> | null => {
  const m = (id: string | null | undefined) => (id ? to(id) : (id ?? null));
  const next: Partial<MfgSettings> = { chickenItemId: m(s.chickenItemId), rawFatItemId: m(s.rawFatItemId), mincedChickenItemId: m(s.mincedChickenItemId), meatTypes: (s.meatTypes ?? []).map((t) => (t.stockItemId ? { ...t, stockItemId: to(t.stockItemId) } : t)) };
  return next.chickenItemId === s.chickenItemId && next.rawFatItemId === s.rawFatItemId && next.mincedChickenItemId === s.mincedChickenItemId && JSON.stringify(next.meatTypes) === JSON.stringify(s.meatTypes ?? []) ? null : next;
};

/**
 * every recipe and product line on one of `from` now points at `to(id)`; so do the products' method answers and the
 * manufacturing constants (Saqr 2027-01-02: «الوصفات تاخذ من الخامات الأساسية عشان لو غيرت أي مادة خام ما يصير مشكلة بالتصنيع»)
 */
export async function moveRecipeLines(db: Db, recipes: Recipe[], products: MfgProduct[], to: (id: string) => string, settings?: MfgSettings | null): Promise<number> {
  // كله مع بعض مش واحد ورا التاني (Saqr 2026-12-28: الحفظ كان بياخد وقت)
  const jobs: Promise<unknown>[] = [];
  for (const r of recipes) {
    const lines = swapLines(r.lines, to);
    if (lines) jobs.push(db.update("recipes", r.id, { lines }));
  }
  for (const p of products) {
    const lines = swapLines(p.lines, to);
    const packaging = swapLines(p.packaging, to);
    const setup = swapSetup(p.setup, to);
    if (lines || packaging || setup) jobs.push(db.update("mfgProducts", p.id, { ...(lines ? { lines } : {}), ...(packaging ? { packaging } : {}), ...(setup ? { setup } : {}) }));
  }
  const set = settings ? swapSettings(settings, to) : null;
  if (settings && set) jobs.push(db.update("mfgSettings", settings.id, set));
  await Promise.all(jobs);
  return jobs.length;
}

/** puts raw materials under a base (or out of it with base = null) and moves their recipe lines to the base */
export async function setBaseOf(db: Db, items: StockItem[], base: StockItem | null, ctx: { lists: MfgLists; recipes: Recipe[]; products: MfgProduct[]; settings?: MfgSettings | null }, opts?: { wait?: boolean }): Promise<string[]> {
  const old = new Set(items.map((i) => i.spec?.baseId).filter((x): x is string => !!x));
  await Promise.all(items.flatMap((i) => {
    const spec = specOf(i, ctx.lists);
    return (spec.baseId ?? null) === (base?.id ?? null) ? [] : [db.update("stockItems", i.id, { spec: { ...spec, baseId: base?.id ?? null } })];
  }));
  if (base) {
    const ids = new Set(items.map((i) => i.id));
    await moveRecipeLines(db, ctx.recipes, ctx.products, (id) => (ids.has(id) ? base.id : id), ctx.settings);
  }
  const touched = [...old, ...(base ? [base.id] : [])];
  // سعر الخامة الأساسية بيتحدّث في الخلفية، الشاشة ما بتستناه
  const sync = syncBaseCosts(db, touched).catch(() => undefined);
  if (opts?.wait) await sync;
  return touched;
}

/** deletes a base: its raw materials stand alone again and its recipe lines go to the raw material used next */
export async function removeBase(db: Db, base: StockItem, members: StockItem[], ctx: { lists: MfgLists; recipes: Recipe[]; products: MfgProduct[]; settings?: MfgSettings | null }): Promise<void> {
  const heir = members[0];
  const used = ctx.recipes.some((r) => r.lines.some((l) => l.itemId === base.id)) || ctx.products.some((p) => [...p.lines, ...p.packaging].some((l) => l.itemId === base.id) || !!swapSetup(p.setup, (id) => (id === base.id ? "" : id)))
    || !!(ctx.settings && swapSettings(ctx.settings, (id) => (id === base.id ? "" : id)));
  if (used && !heir) throw new Error("الخامة الأساسية داخلة في وصفات وما تحتها ولا مادة خام");
  if (used) await moveRecipeLines(db, ctx.recipes, ctx.products, (id) => (id === base.id ? heir.id : id), ctx.settings);
  await Promise.all(members.map((m) => db.update("stockItems", m.id, { spec: { ...specOf(m, ctx.lists), baseId: null } })));
  await db.remove("stockItems", base.id);
}
