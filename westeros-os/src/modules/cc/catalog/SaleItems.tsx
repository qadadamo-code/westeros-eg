/** 3.3 أصناف البيع: the same items as المنيو (one table), each with its general info and its components for the cost.
 * No Excel import here (Mohammed 2026-11-23): items come from the menu. */
import { codeHit, fmtCode } from "@/lib/codes";
import { useArea } from "../useAccess";
import { searchHit } from "@/lib/search";
import { useMemo, useState, type ReactNode } from "react";
import { Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { MenuCategory, MenuItem, MfgRecipeLine, Recipe } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { LinesEditor } from "@/modules/production/ui";
import { Button, Card, Dialog, EmptyState, IconButton, Input, Select, Table, useToast } from "@/ui";
import { ExportButton, ImageField, Result } from "../ui";
import { nextCode } from "../menu/codes";
import { useAutoCodes } from "../menu/useAutoCodes";
import { listsOf } from "../lib";
import { mainBranchOf, onMenuOf, sameItem } from "../menu/menuBranch";
import { useCc, type Cc } from "../useCc";
import { allSideOptions, type SideOpt } from "../menu/sideOptions";
import { BulkBar, useSelection, type DeleteResult } from "./Bulk";
import { SideCard, SideList } from "./SideList";
import { flatLines, saleTree } from "@/modules/inventory/saleLines";
import { CellInput, CellSelect, EditModeButton, PrevNext, useColumnPicker, type PickCol } from "./tableTools";

const money = (u: number) => formatMoney(u, { lang: "ar" });
const SIDES = "__sides";
type CostLine = { itemId: string; qty: number; use?: "dine" | "pickup" };
/** تكلفة محلي / تكلفة استلام (Saqr 2026-11-25): the same components, with the packaging of that kind of order only */
const linesCost = (lines: CostLine[], unitCost: (id: string) => number, kind: "dine" | "pickup") =>
  Math.round(lines.reduce((a, l) => (l.use && l.use !== kind ? a : a + l.qty * unitCost(l.itemId)), 0));
const blank = (categoryId: string): Omit<MenuItem, "id" | "createdAt" | "updatedAt" | "restaurantId"> => ({
  categoryId, name: { ar: "", en: "" }, description: { ar: "", en: "" }, price: 0, cost: null, sku: null, stationId: null, modifierGroupIds: [], tags: [], prepMinutes: 10, available: true,
  vatExempt: false, imageUrl: null, sort: 999, active: true, channelPrices: {}, branchPrices: {}, schedule: [], allergens: [], calories: null, comboOf: [], hiddenOn: [],
});

export default function SaleItems() {
  const cc = useCc();
  const db = useDb();
  const { can } = useSession();
  const liveItems = useLive("menuItems", { orderBy: [{ field: "sort" }] }).data;
  const deletedItems = listsOf(useLive("mfgSettings").data[0]).deletedItems;
  const allItems = useMemo(() => { const gone = new Set(deletedItems ?? []); return gone.size ? liveItems.filter((i) => !gone.has(i.id)) : liveItems; }, [liveItems, deletedItems]);
  const allCats = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data;
  // كل فرع إله منيو (0054): أصناف البيع بتعرض كل صنف مرة وحدة (Saqr 2026-11-25). The main branch's row, and a branch's
  // own item only when the main menu doesn't have it; the recipe of the main row serves every branch's copy.
  const main = mainBranchOf(useSession().branches);
  const onMain = onMenuOf(main, main);
  const items = useMemo(() => {
    const mine = allItems.filter(onMain);
    const extra: MenuItem[] = [];
    for (const i of allItems) if (!onMain(i) && !mine.some((m) => sameItem(m, i)) && !extra.some((m) => sameItem(m, i))) extra.push(i);
    return [...mine, ...extra];
  }, [allItems, main]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => {
    const mine = allCats.filter(onMain);
    return [...mine, ...allCats.filter((c) => !onMain(c) && !mine.some((m) => m.name.ar.trim() === c.name.ar.trim()) && items.some((i) => i.categoryId === c.id))];
  }, [allCats, items, main]); // eslint-disable-line react-hooks/exhaustive-deps
  const recipes = useLive("recipes").data;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState<MenuItem | "new" | null>(null);
  const [editSide, setEditSide] = useState<SideOpt | null>(null);
  // الخيارات الإضافية (Saqr 2026-11-25): every side option with a price, straight from المنيو > الخيارات الإضافية, so its
  // components and cost are set here. An option that stands for a menu item uses that item's recipe, so it isn't listed.
  // كل الإضافات (Saqr 2026-12-28): ربطها بصنف بيع ومكوناتها ووين تظهر بيتحددوا هنا
  const sides = allSideOptions(cc.lists);
  const sideRecipeOf = (id: string) => recipes.find((r) => r.ownerType === "modifier" && r.ownerId === id && !r.scopeItemId) ?? null;
  const sideRows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (cat && cat !== SIDES ? [] : sides).filter((o) => searchHit(n, o.nameAr || o.name, o.name));
  }, [sides, q, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = useArea();
  const manage = can("menu.edit");
  useAutoCodes(manage, allCats, allItems);
  const catName = (id: string) => cats.find((c) => c.id === id)?.name.ar ?? "—";
  const recipeOf = (id: string) => recipes.find((r) => r.ownerType === "menu_item" && r.ownerId === id && !r.scopeItemId) ?? null;
  // تكلفة الصنف: قيمة مكوناته (الكمية × تكلفة الوحدة لكل مكون)
  // صنف بيع جوه صنف بيع (Saqr 2026-12-28): its lines stand for that item's own components
  const recipeById = useMemo(() => new Map(recipes.filter((r) => r.ownerType === "menu_item" && !r.scopeItemId).map((r) => [r.ownerId, r])), [recipes]);
  const costOf = (id: string, kind: "dine" | "pickup" = "dine") => linesCost(flatLines(recipeOf(id)?.lines ?? [], (x) => recipeById.get(x), new Set([id])), cc.prod.unitCost, kind);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return cat === SIDES ? [] : items.filter((i) => (!cat || i.categoryId === cat) && (searchHit(n, i.name.ar, i.sku) || codeHit(n, "sale", i.sku)));
  }, [items, q, cat]);
  const sel = useSelection(rows, (i) => i.id);
  const move = async (categoryId: string) => {
    for (const i of sel.rows) if (i.categoryId !== categoryId) await db.update("menuItems", i.id, { categoryId });
    return sel.rows.length;
  };
  const remove = async (): Promise<DeleteResult> => {
    const out: DeleteResult = { deleted: 0, refused: [] };
    for (const i of sel.rows) {
      // an item that was sold stays: its orders point at it
      if ((await db.list("orderItems", { where: { itemId: i.id }, limit: 1 })).length) {
        out.refused.push({ name: i.name.ar, why: "اتباع في طلبات" });
        continue;
      }
      try {
        await db.remove("menuItems", i.id);
        for (const r of recipes.filter((x) => x.ownerType === "menu_item" && x.ownerId === i.id)) await db.remove("recipes", r.id);
        out.deleted++;
      } catch {
        out.refused.push({ name: i.name.ar, why: "مرتبط ببيانات أخرى" });
      }
    }
    return out;
  };
  // تعديل مباشر على الجدول + اختيار الأعمدة (Saqr 2026-12-23)
  const canEdit = manage && area.edit;
  const [editing, setEditing] = useState(false);
  const live = editing && canEdit;
  const { toast } = useToast();
  const put = async (i: MenuItem, patch: Partial<MenuItem>) => {
    try {
      await db.update("menuItems", i.id, patch);
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    }
  };
  const cols: PickCol<MenuItem>[] = [
    ...(manage ? [{ ...sel.column, fixed: true }] : []),
    { key: "code", fixed: true, header: "كود الصنف", cell: (i) => <span className="num text-muted" dir="ltr">{fmtCode("sale", i.sku) || "—"}</span> },
    { key: "name", fixed: true, header: "اسم الصنف", cell: (i) => <span className="font-semibold">{i.name.ar}</span>,
      edit: (i) => <CellInput value={i.name.ar} onSave={(v) => v.trim() && put(i, { name: { ar: v.trim(), en: i.name.en && i.name.en !== i.name.ar ? i.name.en : v.trim() } })} /> },
    { key: "en", off: true, header: "الاسم بالإنجليزي", hideOnMobile: true, cell: (i) => <span dir="ltr">{i.name.en || "—"}</span>,
      edit: (i) => <CellInput dir="ltr" value={i.name.en} onSave={(v) => put(i, { name: { ar: i.name.ar, en: v.trim() || i.name.ar } })} /> },
    { key: "cat", header: "فئة الصنف", cell: (i) => catName(i.categoryId), edit: (i) => <CellSelect value={i.categoryId} options={cats.map((c) => ({ value: c.id, label: c.name.ar }))} onSave={(categoryId) => put(i, { categoryId })} /> },
    { key: "price", off: true, header: "سعر البيع", align: "end", cell: (i) => <span className="num">{money(i.price)}</span> },
    { key: "act", off: true, header: "ظاهر في المنيو", hideOnMobile: true, cell: (i) => (i.active ? "نعم" : "لا") },
    { key: "comp", header: "مكونات الصنف", hideOnMobile: true, cell: (i) => { const n = recipeOf(i.id)?.lines.length ?? 0; return n ? <span className="num">{n} مكون</span> : <span className="text-faint">—</span>; } },
    { key: "cost", header: "تكلفة محلي", align: "end", cell: (i) => (recipeOf(i.id)?.lines.length ? <span className="num font-semibold">{money(costOf(i.id, "dine"))}</span> : <span className="text-faint">—</span>) },
    { key: "costOut", header: "تكلفة استلام", align: "end", cell: (i) => (recipeOf(i.id)?.lines.length ? <span className="num font-semibold">{money(costOf(i.id, "pickup"))}</span> : <span className="text-faint">—</span>) },
    { key: "pct", off: true, header: "نسبة التكلفة", align: "end", cell: (i) => (recipeOf(i.id)?.lines.length && i.price > 0 ? <span className="num">{Math.round((costOf(i.id, "dine") / i.price) * 100)}%</span> : <span className="text-faint">—</span>) },
  ];
  const { columns, picker } = useColumnPicker("saleItems", cols, live);
  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-muted">أصناف البيع وفئاتها بتتضاف وتتعدل من المنيو بس. هنا بتحدد مكونات كل صنف وتكلفته.</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto]">
        <Input icon={<Search />} placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} options={[{ value: "", label: "كل الفئات" }, ...cats.map((c) => ({ value: c.id, label: c.name.ar })), ...(sides.length ? [{ value: SIDES, label: "الإضافات" }] : [])]} />
        <ExportButton file="أصناف البيع" head={["كود الصنف", "اسم الصنف", "فئة الصنف", "عدد المكونات", "تكلفة محلي", "تكلفة استلام"]} rows={() => rows.map((i) => [i.sku ?? "", i.name.ar, catName(i.categoryId), recipeOf(i.id)?.lines.length ?? 0, costOf(i.id, "dine") / 100_000, costOf(i.id, "pickup") / 100_000])} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">{picker}{canEdit ? <EditModeButton on={editing} onChange={setEditing} /> : null}</div>
      {manage ? <BulkBar count={sel.rows.length} noun="صنف" onClear={sel.clear} onEdit={() => setEdit(sel.rows[0])} categories={cats.map((c) => ({ value: c.id, label: c.name.ar }))} onMove={move} onDelete={remove} /> : null}
      <Card className="overflow-hidden">
        <Table columns={columns} rows={rows} rowKey={(i) => i.id} dense onRowClick={live ? undefined : (i) => setEdit(i)} empty={<EmptyState compact icon={<UtensilsCrossed />} title="لا توجد أصناف بيع" body="أصناف البيع وفئاتها بتتضاف من المنيو بس، وبتظهر هنا لوحدها علشان تحدد مكوناتها" />} />
      </Card>
      {sideRows.length ? <SideList rows={sideRows} items={items} cc={cc} recipes={recipes} costOf={costOf} canEdit={canEdit} onOpen={setEditSide} /> : null}
      {editSide ? <SideCard key={editSide.id} opt={editSide} recipe={sideRecipeOf(editSide.id)} items={items} cc={cc} costOf={costOf} readOnly={!manage || !area.edit} onClose={() => setEditSide(null)} /> : null}
      {edit ? <SaleDialog key={edit === "new" ? "new" : edit.id} item={edit === "new" ? null : edit} recipe={edit === "new" ? null : recipeOf(edit.id)} cats={cats} items={items} cc={cc} costOf={costOf} recipeOf={(x) => recipeById.get(x)} readOnly={!manage || (edit === "new" ? !area.add : !area.edit)} onClose={() => setEdit(null)}
        nav={edit === "new" ? undefined : <PrevNext list={rows} current={edit} idOf={(i) => i.id} onGo={setEdit} />} /> : null}
    </div>
  );
}

function SaleDialog({ item, recipe, cats, items, cc, costOf, recipeOf, readOnly, onClose, nav }: { item: MenuItem | null; recipe: Recipe | null; cats: MenuCategory[]; items: MenuItem[]; cc: Cc; costOf: (id: string, kind: "dine" | "pickup") => number; recipeOf: (id: string) => Recipe | undefined; readOnly: boolean; onClose: () => void; nav?: ReactNode }) {
  const db = useDb();
  const { toast } = useToast();
  const prod = cc.prod;
  const [d, setD] = useState(() => ({ name: item?.name.ar ?? "", imageUrl: item?.imageUrl ?? null, sku: item ? item.sku ?? "" : (null as string | null), categoryId: item?.categoryId ?? cats[0]?.id ?? "" }));
  const [lines, setLines] = useState<MfgRecipeLine[]>(() => (recipe?.lines ?? []).filter((l) => !l.sale).map((l) => ({ itemId: l.itemId, qty: l.qty, ...(l.use ? { use: l.use } : {}) })));
  // أصناف بيع جوه مكونات الصنف (Saqr 2026-12-28)
  const [saleLines, setSaleLines] = useState<MfgRecipeLine[]>(() => (recipe?.lines ?? []).filter((l) => l.sale).map((l) => ({ itemId: l.itemId, qty: l.qty, sale: true, ...(l.use ? { use: l.use } : {}) })));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  // a sale item that holds this one (directly or deeper) can't go inside it
  const saleChoices = useMemo(() => items.filter((i) => i.id !== item?.id && !(item && saleTree(i.id, recipeOf).has(item.id))), [items, item, recipeOf]);
  const cost = (kind: "dine" | "pickup") => linesCost(lines.filter((l) => l.qty > 0), prod.unitCost, kind) + Math.round(saleLines.filter((l) => l.qty > 0 && l.itemId && (!l.use || l.use === kind)).reduce((a, l) => a + costOf(l.itemId, kind) * l.qty, 0));
  // مكونات الصنف: المواد الخام + المنتجات المصنعة ذات الوصفة الرئيسية (Mohammed 2026-11-23). الوصفات الفرعية والتتبيلات تدخل في الرئيسية
  // (plus anything already on this item's recipe, so an old line still shows its name)
  const choices = useMemo(() => {
    const made = new Set(prod.products.filter((p) => p.active && p.recipeType === "main").map((p) => p.stockItemId));
    const onRecipe = new Set((recipe?.lines ?? []).map((l) => l.itemId));
    // a raw material under a خامة أساسية is picked through its base (Saqr 2026-12-28)
    return prod.items.filter((i) => (i.active && ((i.kind === "raw" && !i.spec?.baseId) || made.has(i.id))) || onRecipe.has(i.id));
  }, [prod.products, prod.items, recipe]);
  // كود الصنف: the next free code of the category's block of 1000 (same rule as المنيو), until the user types one
  const auto = nextCode(cats.find((c) => c.id === d.categoryId), items, d.categoryId);
  const sku = d.sku ?? auto;
  const dupe = !!sku.trim() && items.some((i) => i.sku === sku.trim() && i.id !== item?.id);
  const save = async () => {
    setBusy(true);
    try {
      const n = d.name.trim();
      const fields = { name: { ar: n, en: item?.name.en && item.name.en !== item.name.ar ? item.name.en : n }, imageUrl: d.imageUrl, sku: sku.trim() || null, categoryId: d.categoryId };
      const row = item ? await db.update("menuItems", item.id, fields) : await db.insert("menuItems", { ...blank(d.categoryId), ...fields, sort: items.length + 1 });
      const clean = [...lines.filter((l) => l.qty > 0), ...saleLines.filter((l) => l.qty > 0 && l.itemId && l.itemId !== row.id)];
      if (recipe) await db.update("recipes", recipe.id, { lines: clean, updatedBy: db.actorId });
      else if (clean.length) await db.insert("recipes", { ownerType: "menu_item", ownerId: row.id, scopeItemId: null, lines: clean, yieldQty: 1, method: "", updatedBy: db.actorId });
      toast({ tone: "success", title: "تم حفظ الصنف" });
      // كرت صنف موجود بيضل مفتوح بعد الحفظ (الخروج بـ x، والتنقل بالسابق/التالي) — Saqr 2026-12-25
      if (!item) onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="xl" title={item ? "تعديل صنف" : "اضافة صنف"}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2"><div>{nav}</div><div className="flex gap-2"><Button variant="ghost" onClick={onClose}>{readOnly ? "إغلاق" : "إلغاء"}</Button>{readOnly ? null : <Button loading={busy} disabled={!d.name.trim() || !d.categoryId || dupe} onClick={save}>حفظ</Button>}</div></div>}>
      <fieldset disabled={readOnly} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="اسم الصنف" value={d.name} onChange={(e) => set({ name: e.target.value })} />
          <Input label="كود الصنف" dir="ltr" className="num" value={sku} onChange={(e) => set({ sku: e.target.value })} error={dupe ? "الكود مستخدم لصنف آخر" : undefined} hint={!item && d.sku === null ? (auto ? "تلقائي حسب فئة الصنف" : "هيتحط تلقائي بعد الحفظ") : undefined} />
        </div>
        {item ? (
          <div className="grid gap-2 rounded-xl border border-line p-3 text-[13.5px] sm:grid-cols-4">
            <Info label="الاسم بالإنجليزي"><span dir="ltr">{item.name.en || "—"}</span></Info>
            <Info label="سعر البيع"><span className="num">{money(item.price)}</span>{item.discount ? <span className="num block text-[12px] text-success">بعد الخصم {money(item.price - item.discount)}</span> : null}</Info>
            <Info label="ظاهر في المنيو">{item.active ? "أيوه" : "لأ"}{!item.available ? " · خلصان" : ""}</Info>
            <Info label="مجموعات الخيارات"><span className="num">{item.modifierGroupIds.length || "—"}</span></Info>
            {item.description.ar || item.description.en ? <div className="sm:col-span-4"><Info label="الوصف">{item.description.ar || item.description.en}</Info></div> : null}
            <p className="text-[12px] text-muted sm:col-span-4">السعر والوصف والخيارات بتتعدل من المنيو. الصنف ده هو نفس صنف المنيو.</p>
          </div>
        ) : null}
        <ImageField value={d.imageUrl} onChange={(imageUrl) => set({ imageUrl })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="فئة الصنف" value={d.categoryId} onChange={(e) => set({ categoryId: e.target.value })} options={cats.map((c) => ({ value: c.id, label: c.name.ar }))} />
          <div className="grid grid-cols-2 gap-3">
            <Result label="تكلفة محلي">{money(cost("dine"))}</Result>
            <Result label="تكلفة استلام">{money(cost("pickup"))}</Result>
          </div>
        </div>
        <LinesEditor readOnly={readOnly} title="مكونات الصنف" hint="من المواد الخام والمنتجات المصنعة ذات الوصفة الرئيسية" lines={lines} onChange={setLines} items={choices} itemById={prod.itemById} unitCost={prod.unitCost} uses />
        <SaleLinesEditor readOnly={readOnly} lines={saleLines} onChange={setSaleLines} items={saleChoices} all={items} costOf={costOf} />
      </fieldset>
    </Dialog>
  );
}

/** أصناف بيع جوه الصنف (Saqr 2026-12-28): each counts with its own components × qty, in the cost and the stock */
function SaleLinesEditor({ lines, onChange, items, all, costOf, readOnly }: { lines: MfgRecipeLine[]; onChange: (l: MfgRecipeLine[]) => void; items: MenuItem[]; all: MenuItem[]; costOf: (id: string, kind: "dine" | "pickup") => number; readOnly: boolean }) {
  const opts = [{ value: "", label: "— اختار صنف بيع —" }, ...items.map((i) => ({ value: i.id, label: i.name.ar || i.name.en }))];
  const set = (i: number, p: Partial<MfgRecipeLine>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
  return (
    <section className="grid gap-2 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[14px] font-bold">أصناف بيع ضمن المكونات</h4>
        <div className="flex-1" />
        {!readOnly ? <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => onChange([...lines, { itemId: "", qty: 1, sale: true }])}>صنف بيع</Button> : null}
      </div>
      <p className="text-[12px] text-muted">زي بوكس فيه برجر وبطاطس: كل صنف بيتحسب بمكوناته وتكلفته، وبيخصم مخزونه لما الصنف ده يتباع.</p>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_80px_110px_auto] items-end gap-2">
          <Select aria-label="صنف البيع" value={l.itemId} options={l.itemId && !items.some((x) => x.id === l.itemId) ? [...opts, { value: l.itemId, label: all.find((x) => x.id === l.itemId)?.name.ar ?? "—" }] : opts} onChange={(e) => set(i, { itemId: e.target.value })} />
          <Input aria-label="الكمية" inputMode="decimal" dir="ltr" className="num" value={String(l.qty)} onChange={(e) => set(i, { qty: Number(e.target.value) || 0 })} />
          <Select aria-label="يتحسب في" value={l.use ?? ""} options={[{ value: "", label: "الكل" }, { value: "dine", label: "محلي بس" }, { value: "pickup", label: "استلام بس" }]} onChange={(e) => set(i, { use: (e.target.value || undefined) as MfgRecipeLine["use"] })} />
          <span className="flex items-center gap-2">
            <span className="num w-20 text-end text-[12.5px] text-muted">{l.itemId ? money(Math.round(costOf(l.itemId, l.use ?? "dine") * l.qty)) : ""}</span>
            {!readOnly ? <IconButton size="sm" label="شيل" onClick={() => onChange(lines.filter((_, k) => k !== i))}><Trash2 /></IconButton> : null}
          </span>
        </div>
      ))}
    </section>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="block text-[12px] text-muted">{label}</span><span className="font-semibold">{children}</span></div>;
}
