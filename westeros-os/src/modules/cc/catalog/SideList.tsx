/**
 * الإضافات في أصناف البيع (Saqr 2026-12-28): the side options as a list like the menu, edited straight on the table or
 * from the option's card. Here each option is linked to a sale item (or several, a box), gets its own components, and
 * is shown or hidden for the kitchen, the cashier and the customer. Name and prices stay in المنيو > الخيارات الإضافية.
 */
import { useMemo, useState } from "react";
import { ChefHat, Link2, MonitorSmartphone, User } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { MenuItem, MfgRecipeLine, Recipe } from "@/data/types";
import type { MfgLists, MfgSettings } from "@/data/productionTypes";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/cn";
import { LinesEditor } from "@/modules/production/ui";
import { Button, Card, Dialog, Switch, Table, useToast, type Column } from "@/ui";
import { Result } from "../ui";
import { listsOf } from "../lib";
import type { Cc } from "../useCc";
import { partsOf, type OptPart, type SideOpt } from "../menu/sideOptions";
import { SHOW_TO, shownTo, type ShowTo } from "../menu/optShow";
import { OptionPartsDialog } from "../menu/OptionParts";
import { EditModeButton } from "./tableTools";

const money = (u: number) => formatMoney(u, { lang: "ar" });
const ICON: Record<ShowTo, typeof ChefHat> = { kitchen: ChefHat, cashier: MonitorSmartphone, customer: User };

/** the option changed in the main list and in every branch's list that has it (link, visibility: the same everywhere) */
export async function patchSideOption(db: ReturnType<typeof useDb>, settings: MfgSettings | undefined, id: string, patch: Partial<SideOpt>) {
  if (!settings) throw new Error("ثوابت النظام لسه ما اتعملتش");
  const lists = listsOf(settings);
  const fix = (l: SideOpt[] | undefined) => l?.map((o) => (o.id === id ? { ...o, ...patch } : o));
  const next: MfgLists = {
    ...lists,
    ...(lists.sideOptions ? { sideOptions: fix(lists.sideOptions) } : {}),
    ...(lists.sideOptionsByBranch ? { sideOptionsByBranch: Object.fromEntries(Object.entries(lists.sideOptionsByBranch).map(([b, l]) => [b, fix(l) ?? []])) } : {}),
  };
  await db.update("mfgSettings", settings.id, { lists: next });
  // the option's modifiers on every item stand for the same menu item (sales counts, the kitchen line)
  if ("menuItemId" in patch) for (const m of await db.list("modifiers", { where: { sideOptionId: id } })) if ((m.menuItemId ?? null) !== (patch.menuItemId ?? null)) await db.update("modifiers", m.id, { menuItemId: patch.menuItemId ?? null });
}

export function SideList({ rows, items, cc, recipes, costOf, canEdit, onOpen }: {
  rows: SideOpt[]; items: MenuItem[]; cc: Cc; recipes: Recipe[];
  costOf: (menuItemId: string, kind: "dine" | "pickup") => number; canEdit: boolean; onOpen: (o: SideOpt) => void;
}) {
  const db = useDb();
  const { toast } = useToast();
  const settings = useLive("mfgSettings").data[0];
  const [editing, setEditing] = useState(false);
  const [linkFor, setLinkFor] = useState<SideOpt | null>(null);
  const live = editing && canEdit;
  const recipeOf = (id: string) => recipes.find((r) => r.ownerType === "modifier" && r.ownerId === id && !r.scopeItemId) ?? null;
  const name = (id: string) => items.find((i) => i.id === id)?.name.ar ?? "—";
  const cost = (o: SideOpt, kind: "dine" | "pickup") => optCost(o, recipeOf(o.id), cc, costOf, kind);
  const put = async (o: SideOpt, patch: Partial<SideOpt>) => {
    try {
      await patchSideOption(db, settings, o.id, patch);
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    }
  };
  const columns: Column<SideOpt>[] = [
    { key: "name", header: "اسم الإضافة", cell: (o) => <span className="font-semibold">{o.nameAr || o.name}</span> },
    { key: "price", header: "سعر البيع", cell: (o) => <span className="num">{money(Math.round(o.price * 100_000))}</span> },
    { key: "link", header: "مربوطة بصنف بيع", cell: (o) => {
      const parts = partsOf(o);
      const label = parts.length ? parts.map((p) => (p.qty === 1 ? name(p.itemId) : `${name(p.itemId)} × ${p.qty}`)).join(" + ") : "—";
      return live ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); setLinkFor(o); }} className="inline-flex max-w-56 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-start text-[13px] hover:border-line-strong">
          <Link2 className="size-3.5 shrink-0 text-muted" /><span className={cn("truncate", !parts.length && "text-muted")}>{parts.length ? label : "اربطها بصنف"}</span>
        </button>
      ) : <span className={parts.length ? "" : "text-faint"}>{label}</span>;
    } },
    { key: "comp", header: "المكونات", hideOnMobile: true, cell: (o) => { const n = recipeOf(o.id)?.lines.length ?? 0; return n ? <span className="num">{n} مكون</span> : partsOf(o).length ? <span className="text-muted">من الصنف</span> : <span className="text-faint">—</span>; } },
    { key: "cost", header: "تكلفة محلي", align: "end", cell: (o) => { const c = cost(o, "dine"); return c == null ? <span className="text-faint">—</span> : <span className="num font-semibold">{money(c)}</span>; } },
    { key: "costOut", header: "تكلفة استلام", align: "end", hideOnMobile: true, cell: (o) => { const c = cost(o, "pickup"); return c == null ? <span className="text-faint">—</span> : <span className="num font-semibold">{money(c)}</span>; } },
    { key: "show", header: "بتظهر في", cell: (o) => (
      <span className="flex flex-wrap gap-1">
        {SHOW_TO.map(({ key, label }) => {
          const on = shownTo(o, key);
          const Icon = ICON[key];
          const chip = cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-semibold", on ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-surface-2 text-faint line-through");
          return live ? (
            <button key={key} type="button" aria-pressed={on} title={on ? `اخفيها عن ${label}` : `اظهرها في ${label}`} className={chip}
              onClick={(e) => { e.stopPropagation(); void put(o, { show: { ...(o.show ?? {}), [key]: !on } }); }}>
              <Icon className="size-3" />{label}
            </button>
          ) : <span key={key} className={chip}><Icon className="size-3" />{label}</span>;
        })}
      </span>
    ) },
  ];
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-sans text-[15px] font-bold">الإضافات <span className="num text-[13px] font-normal text-muted">({rows.length})</span></h3>
        <div className="flex-1" />
        {canEdit ? <EditModeButton on={editing} onChange={setEditing} /> : null}
      </div>
      <p className="text-[12.5px] text-muted">اضغط على الإضافة تفتح كارتها: ربطها بصنف بيع، مكوناتها، ووين تظهر. الإضافة المخفية بتخصم من المخزن وبتدخل في التكلفة عادي. الاسم والسعر من المنيو &gt; الخيارات الإضافية.</p>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={rows} rowKey={(o) => o.id} dense onRowClick={live ? undefined : onOpen} />
      </Card>
      <OptionPartsDialog open={!!linkFor} readOnly={!canEdit} items={items} title={linkFor ? linkFor.nameAr || linkFor.name : ""} parts={linkFor ? partsOf(linkFor) : []}
        onClose={() => setLinkFor(null)}
        onSave={(parts) => { if (linkFor) void put(linkFor, { parts: parts.length ? parts : null, menuItemId: parts[0]?.itemId ?? null }); setLinkFor(null); }} />
    </div>
  );
}

/** the option's own components, else the components of the sale items it is linked to; null when it has neither */
export function optCost(o: SideOpt, own: Recipe | null, cc: Cc, costOf: (menuItemId: string, kind: "dine" | "pickup") => number, kind: "dine" | "pickup", lines?: MfgRecipeLine[]): number | null {
  const l = lines ?? own?.lines ?? [];
  if (l.length) return Math.round(l.reduce((a, x) => (x.use && x.use !== kind ? a : a + x.qty * (x.sale ? costOf(x.itemId, kind) : cc.prod.unitCost(x.itemId))), 0));
  const parts = partsOf(o);
  return parts.length ? Math.round(parts.reduce((a, p) => a + costOf(p.itemId, kind) * p.qty, 0)) : null;
}

/** the option's card: link to sale items, where it shows, and its own components */
export function SideCard({ opt, recipe, items, cc, costOf, readOnly, onClose }: {
  opt: SideOpt; recipe: Recipe | null; items: MenuItem[]; cc: Cc; costOf: (menuItemId: string, kind: "dine" | "pickup") => number; readOnly: boolean; onClose: () => void;
}) {
  const db = useDb();
  const { toast } = useToast();
  const settings = useLive("mfgSettings").data[0];
  const prod = cc.prod;
  const [lines, setLines] = useState<MfgRecipeLine[]>(() => (recipe?.lines ?? []).map((l) => ({ itemId: l.itemId, qty: l.qty, ...(l.use ? { use: l.use } : {}) })));
  const [parts, setParts] = useState<OptPart[]>(() => partsOf(opt));
  const [show, setShow] = useState<Record<ShowTo, boolean>>(() => ({ kitchen: shownTo(opt, "kitchen"), cashier: shownTo(opt, "cashier"), customer: shownTo(opt, "customer") }));
  const [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const choices = useMemo(() => {
    const made = new Set(prod.products.filter((p) => p.active && p.recipeType === "main").map((p) => p.stockItemId));
    const onRecipe = new Set((recipe?.lines ?? []).map((l) => l.itemId));
    return prod.items.filter((i) => (i.active && ((i.kind === "raw" && !i.spec?.baseId) || made.has(i.id))) || onRecipe.has(i.id));
  }, [prod.products, prod.items, recipe]);
  const name = (id: string) => items.find((i) => i.id === id)?.name.ar ?? "—";
  const ok = lines.filter((l) => l.qty > 0);
  const probe = { ...opt, parts: parts.length ? parts : null, menuItemId: parts[0]?.itemId ?? null };
  const save = async () => {
    setBusy(true);
    try {
      const allOn = SHOW_TO.every(({ key }) => show[key]);
      await patchSideOption(db, settings, opt.id, { parts: parts.length ? parts : null, menuItemId: parts[0]?.itemId ?? null, show: allOn ? undefined : show });
      if (recipe) await db.update("recipes", recipe.id, { lines: ok, updatedBy: db.actorId });
      else if (ok.length) await db.insert("recipes", { ownerType: "modifier", ownerId: opt.id, scopeItemId: null, lines: ok, yieldQty: 1, method: "", updatedBy: db.actorId });
      toast({ tone: "success", title: "تم حفظ الإضافة" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const c = (k: "dine" | "pickup") => optCost(probe, null, cc, costOf, k, ok);
  return (
    <Dialog open onClose={onClose} size="xl" title={`إضافة: ${opt.nameAr || opt.name}`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{readOnly ? "إغلاق" : "إلغاء"}</Button>{readOnly ? null : <Button loading={busy} onClick={save}>حفظ</Button>}</div>}>
      <fieldset disabled={readOnly} className="grid gap-4">
        <div className="grid gap-2 rounded-xl border border-line p-3 text-[13.5px] sm:grid-cols-3">
          <Info label="الاسم">{opt.nameAr || opt.name}</Info>
          <Info label="بالإنجليزي"><span dir="ltr">{opt.name}</span></Info>
          <Info label="سعر البيع"><span className="num">{money(Math.round(opt.price * 100_000))}</span></Info>
          <p className="text-[12px] text-muted sm:col-span-3">الاسم والسعر بيتعدلوا من المنيو &gt; الخيارات الإضافية.</p>
        </div>
        <section className="grid gap-2 rounded-xl border border-line p-3">
          <h4 className="text-[14px] font-bold">وين تظهر</h4>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {SHOW_TO.map(({ key, label }) => <Switch key={key} checked={show[key]} onChange={(v) => setShow((s) => ({ ...s, [key]: v }))} label={label} />)}
          </div>
          <p className="text-[12px] text-muted">المخفية عن الكاشير بتنضاف لوحدها لو هي افتراضية أو مجموعتها إجبارية. المخفية عن المطبخ ما بتطلع على الشاشة ولا الطباعة. المخفية عن الزبون ما بتطلع في الموقع ولا الإيصال. وفي كل الحالات بتخصم من المخزن وبتدخل في التكلفة.</p>
        </section>
        <section className="grid gap-2 rounded-xl border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[14px] font-bold">مربوطة بصنف بيع</h4>
            <div className="flex-1" />
            {!readOnly ? <Button size="sm" variant="secondary" icon={<Link2 />} onClick={() => setLinking(true)}>{parts.length ? "تعديل الربط" : "اربطها بصنف"}</Button> : null}
          </div>
          {parts.length ? (
            <p className="text-[13.5px] font-semibold">{parts.map((p) => (p.qty === 1 ? name(p.itemId) : `${name(p.itemId)} × ${p.qty}`)).join(" + ")}</p>
          ) : <p className="text-[13px] text-muted">مش مربوطة. لو الإضافة هي صنف من المنيو (برجر جوه بوكس مثلاً) اربطها عشان تتحسب في مبيعاته وتاخد مكوناته.</p>}
        </section>
        <div className="grid grid-cols-2 gap-3">
          <Result label="تكلفة محلي">{c("dine") == null ? "—" : money(c("dine")!)}</Result>
          <Result label="تكلفة استلام">{c("pickup") == null ? "—" : money(c("pickup")!)}</Result>
        </div>
        <LinesEditor readOnly={readOnly} title="مكونات الإضافة" hint={parts.length ? "فاضية = مكونات الصنف المربوط. لو حطيت مكونات هنا بتتحسب هي بدالها" : "من المواد الخام والمنتجات المصنعة ذات الوصفة الرئيسية"} lines={lines} onChange={setLines} items={choices} itemById={prod.itemById} unitCost={prod.unitCost} uses />
      </fieldset>
      <OptionPartsDialog open={linking} items={items} title={opt.nameAr || opt.name} parts={parts} onClose={() => setLinking(false)} onSave={(p) => { setParts(p); setLinking(false); }} />
    </Dialog>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="block text-[12px] text-muted">{label}</span><span className="font-semibold">{children}</span></div>;
}
