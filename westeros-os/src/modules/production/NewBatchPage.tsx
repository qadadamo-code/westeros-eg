/**
 * تشغيلة جديدة — the four manufacturing methods of the Cost Control document (+ fat preparation). The chef picks the
 * method, types what went in and what came out, and sees the figures of the document live; saving signs the batch with the
 * chef, moves the stock and opens the sticker.
 */
import { useLinkedStores } from "@/modules/cc/finance/linkedStores";
import { useArea } from "@/modules/cc/useAccess";
import { searchHit } from "@/lib/search";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Beef, Check, ChefHat, Layers, RefreshCw, Scale, Search, ShieldCheck, Shapes, TriangleAlert } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { MfgBatch, MfgCategoryDef, MfgMethod, MfgProduct, MfgRecipeLine } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { nowIso } from "@/lib/time";
import { Badge, Button, Card, Dialog, EmptyState, Input, Segmented, Select, Skeleton, Switch, useToast } from "@/ui";
import { buildBatch, scaleLines, type BatchDraft, type BuildCtx } from "./build";
import { categoryName } from "./defaults";
import { LabelDialog } from "./LabelDialog";
import { packagingItems, recipeItems } from "./ProductsPage";
import { setupOf } from "./methodSetup";
import { memberCan } from "@/modules/cc/perms";
import { listsOf } from "@/modules/cc/lib";
import { BatchError, saveBatch, ShortageError, type Shortage } from "./ops";
import { ERROR_TEXT, LinesEditor, Num, ResultPanel, r3 } from "./ui";
import { useProduction, type Prod } from "./useProduction";
import { COST_CONTROL_ONLY } from "@/costControl";
import { StepsButton } from "@/modules/cc/mfg/RecipeCard";
import { lineUnit, productStoreType, storeTemp, storeType, storeTypeName, tempOfLocation, tempOfStoreType } from "@/modules/cc/lib";

type Tab = MfgMethod;
/**
 * the «تصنيع صنف» flow (Saqr 2026-12-17) shows a form in two parts: «qty» = how much + the scaled recipe, then after the
 * steps screen «out» = what came out + storing and saving. «all» is the one-page form.
 */
export type Phase = "all" | "qty" | "out";
interface FlowProps { phase?: Phase; onNext?: () => void; /** the products this run makes (for the steps screen) */ onMade?: (ids: string[]) => void; /** the run as typed so far: the recipe panel beside the steps (Saqr 2027-01-02) */ onDraft?: (d: BatchDraft) => void }

/** one product's form, by its method (used by the full-screen flow) */
export function MakeForm({ prod, product, onDone, ...flow }: { prod: Prod; product: MfgProduct; onDone: () => void } & FlowProps) {
  const p = product;
  if (p.method === "weight" || p.method === "portion") return <SimpleForm method={p.method} prod={prod} onDone={onDone} initial={p} chosen {...flow} />;
  if (p.method === "chicken") return <ChickenForm prod={prod} onDone={onDone} initial={p} chosen {...flow} />;
  return <BurgerForm kind={setupOf(p, prod.settings, prod.categories).burger} categoryId={p.category} leadId={p.id} prod={prod} onDone={onDone} {...flow} />;
}

/** the big «متابعة» at the foot of the quantity screen */
function NextBar({ onNext, ready, why }: { onNext: () => void; ready: boolean; why?: string }) {
  return (
    <div className="sticky bottom-0 z-10 grid gap-1.5 bg-gradient-to-t from-bg via-bg/95 to-transparent pb-3 pt-6">
      {!ready && why ? <p className="text-center text-[14px] text-muted">{why}</p> : null}
      <button type="button" disabled={!ready} onClick={onNext} className="flex min-h-16 items-center justify-center gap-2 rounded-2xl bg-brass text-[19px] font-extrabold text-black transition active:scale-[0.99] disabled:opacity-40">
        متابعة<ArrowLeft className="size-6" aria-hidden />
      </button>
    </div>
  );
}

/** a product as a big card (image, name, a line under it); tapping toggles it when onToggle is given */
function ProductCard({ p, on, sub, onToggle, children }: { p: MfgProduct; on: boolean; sub?: ReactNode; onToggle?: () => void; children?: ReactNode }) {
  const head = (
    <span className="flex items-center gap-3">
      {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-brass/15 text-brass"><ChefHat className="size-7" /></span>}
      <span className="min-w-0 flex-1"><span className="block text-[18px] font-extrabold leading-tight">{p.name.ar}</span>{sub ? <span className="block text-[13px] text-muted">{sub}</span> : null}</span>
      {onToggle ? <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border-2", on ? "border-[var(--sf-ok)] bg-[var(--sf-ok)] text-white" : "border-line")}>{on ? <Check className="size-5" /> : null}</span> : null}
    </span>
  );
  return (
    <li className={cn("grid gap-3 rounded-[22px] border-2 bg-surface p-4 transition-colors", on ? "border-brass" : "border-line")}>
      {onToggle ? <button type="button" aria-pressed={on} onClick={onToggle} className="text-start">{head}</button> : head}
      {on && children ? <div className="grid gap-3 border-t border-line pt-3">{children}</div> : null}
    </li>
  );
}
const clean = (l: MfgRecipeLine[]) => l.filter((x) => x.qty > 0).map((x) => ({ itemId: x.itemId, qty: Math.round(x.qty * 10_000) / 10_000 }));

export default function NewBatchPage() {
  const { L } = useT();
  const { can } = useSession();
  const prod = useProduction();
  const [params] = useSearchParams();
  const wanted = params.get("product");
  if (!can("production.run")) return <EmptyState icon={<ShieldCheck />} title={L("تسجيل التشغيلات للشيف وفريق المطبخ", "Recording batches is for the kitchen team")} />;
  // opened from the daily plan with a product: wait for the products so the form starts on it
  if (wanted && !prod.products.length) return <Skeleton className="h-96" rounded="rounded-[20px]" />;
  const initial = wanted ? prod.productById.get(wanted) : undefined;
  return COST_CONTROL_ONLY ? <ByProduct key={wanted ?? ""} prod={prod} initial={initial} /> : <Forms key={wanted ?? ""} prod={prod} initial={initial} />;
}

const tabOf = (p: MfgProduct | undefined): Tab => p?.method ?? "weight";

/**
 * Cost Control version: the chef says WHAT is being made; the way it is made comes from the product itself
 * (set once on the product in قائمة المنتجات), so the methods are never shown here.
 */
function ByProduct({ prod, initial }: { prod: Prod; initial: MfgProduct | undefined }) {
  const { loc } = useT();
  const [productId, setProductId] = useState(initial?.id ?? "");
  const [run, setRun] = useState(0);
  const [q, setQ] = useState("");
  const p = prod.productById.get(productId);
  // picking a product (or saving one) opens the next page from its top, not where the list was scrolled (Saqr 2026-11-25, phone)
  useEffect(() => { if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); }, [productId, run]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return prod.products.filter((x) => x.active && searchHit(n, x.name.ar, x.code));
  }, [prod.products, q]);
  // after a save: back to choosing the next product
  const again = () => {
    setProductId("");
    setQ("");
    setRun((n) => n + 1);
  };
  if (!p) {
    return (
      <Block title="إيه الصنف اللي هتصنعه؟" hint="اختار الصنف، وهتظهر لك الخانات المطلوبة ومكوناته">
        <div className="grid gap-4">
          <Input icon={<Search />} placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
          {prod.products.some((x) => x.active) ? (
            list.length ? <ProductChips products={list} cats={prod.categories} value="" onPick={setProductId} /> : <p className="text-[14px] text-muted">لا يوجد صنف بهذا الاسم.</p>
          ) : (
            <p className="text-[14px] text-muted">لا توجد منتجات مصنعة. أضفها من قائمة المنتجات والخامات.</p>
          )}
        </div>
      </Block>
    );
  }
  const key = `${p.id}-${run}`;
  return (
    <div className="grid gap-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-[12.5px] text-muted">الصنف اللي بيتصنع</p>
          <p className="truncate font-sans text-[18px] font-bold">{loc(p.name)} <span className="num text-[13px] font-semibold text-muted">{p.code}</span></p>
          <p className="text-[13px] text-muted">{loc(categoryName(prod.categories, p.category))}{p.method === "burger" ? ` · تشغيلة واحدة بتطلع كل أصناف برجر ${setupOf(p, prod.settings, prod.categories).burger === "beef" ? "اللحم" : "الدجاج"} في الفئة دي` : ""}</p>
        </div>
        <Button variant="outline" icon={<RefreshCw />} onClick={() => setProductId("")}>تغيير الصنف</Button>
      </Card>
      {p.method === "weight" || p.method === "portion" ? (
        <SimpleForm key={key} method={p.method} prod={prod} onDone={again} initial={p} chosen />
      ) : p.method === "chicken" ? (
        <ChickenForm key={key} prod={prod} onDone={again} initial={p} chosen />
      ) : (
        // one burger run makes every burger product of the category: meat with fat for the beef type, minced chicken otherwise
        <BurgerForm key={`${p.category}-${run}`} kind={setupOf(p, prod.settings, prod.categories).burger} categoryId={p.category} leadId={p.id} prod={prod} onDone={again} />
      )}
    </div>
  );
}

function Forms({ prod, initial }: { prod: Prod; initial: MfgProduct | undefined }) {
  const { L } = useT();
  const [tab, setTab] = useState<Tab>(() => tabOf(initial));
  const [run, setRun] = useState(0);
  const key = `${tab}-${run}`;
  const again = () => setRun((n) => n + 1);
  // the product the plan asked for is preselected once, on its own tab
  const first = run === 0 && tabOf(initial) === tab ? initial : undefined;
  return (
    <div className="grid gap-4">
      <Segmented<Tab>
        label={L("طريقة التصنيع", "Manufacturing method")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "weight", label: COST_CONTROL_ONLY ? "1. يخزن بالوزن" : L("بالوزن", "By weight"), icon: <Scale /> },
          { value: "portion", label: COST_CONTROL_ONLY ? "2. يخزن بحصة محددة (بورشن)" : L("بالحصة", "By portion"), icon: <Shapes /> },
          { value: "chicken", label: COST_CONTROL_ONLY ? "3. من مادة خام واحدة" : L("من مادة خام واحدة", "One raw material"), icon: <Layers /> },
          { value: "burger", label: COST_CONTROL_ONLY ? "4. البرجر (لحم / دجاج)" : L("البرجر", "Burger"), icon: <Beef /> },
        ]}
      />
      {tab === "weight" || tab === "portion" ? (
        <SimpleForm key={key} method={tab} prod={prod} onDone={again} initial={first} />
      ) : tab === "chicken" ? (
        <ChickenForm key={key} prod={prod} onDone={again} initial={first} />
      ) : (
        <BurgerTab key={key} prod={prod} onDone={again} initial={first} />
      )}
    </div>
  );
}

/* ───────── shared ───────── */

function useCtx(prod: Prod): BuildCtx {
  const [madeAt] = useState(nowIso);
  return useMemo(() => ({ products: prod.productById, items: prod.itemById, settings: prod.settings, unitCost: prod.unitCost, madeAt }), [prod.productById, prod.itemById, prod.settings, prod.unitCost, madeAt]);
}

/** Who signs the batch, the note, the save button — and the sticker once it is saved. */
function SaveBar({ prod, draft, ready, onDone, afterSave, beforeSave }: { prod: Prod; draft: BatchDraft; ready: boolean; onDone: () => void; afterSave?: () => Promise<unknown>; /** product fields the batch itself needs, saved first */ beforeSave?: () => Promise<unknown> }) {
  // إضافة in تصنيع صنف (المستخدمين ← الأدوار)
  const area = useArea();
  const { L, lang } = useT();
  const db = useDb();
  const { staff, role } = useSession();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [chefId, setChefId] = useState(staff?.id ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<MfgBatch | null>(null);
  // نواقص الخامات (Saqr 2026-12-21): the list, and a supply request made from it
  const [short, setShort] = useState<Shortage[] | null>(null);
  // Cost Control: "متابعة" first, then the warehouse each product is stored in, then save
  const [storing, setStoring] = useState(false);
  const [where, setWhere] = useState<Record<string, string>>({});
  const locations = useLive("storageLocations", { orderBy: [{ field: "sort" }] }).data;
  const branches = useLive("branches").data;
  const made = useMemo(() => {
    const ids = draft.method === "chicken" ? draft.outputs.map((o) => o.productId) : draft.method === "burger" ? draft.products.filter((x) => x.count > 0).map((x) => x.productId) : [draft.productId];
    return [...new Set(ids)].map((id) => prod.productById.get(id)).filter((x): x is MfgProduct => !!x);
  }, [JSON.stringify(draft), prod.productById]); // eslint-disable-line react-hooks/exhaustive-deps
  // the warehouses that suit a product: of a branch marked مطبخ مركزي, and of the product's warehouse type (same temperature)
  const central = useMemo(() => new Set(branches.filter((b) => b.isCentral).map((b) => b.id)), [branches]);
  // الربط الخاص (Saqr 12-09): a product tied to a warehouse is stored there only
  const tiedOf = useLinkedStores();
  // a tie to a warehouse that is gone or stopped (e.g. of a deleted branch) no longer hides the rest (Saqr 2027-01-02 11:45)
  const suits = (p: MfgProduct) => { const tied = tiedOf({ id: p.stockItemId, spec: null, note: "" }); const tiedOk = tied ? locations.filter((l) => l.active && tied.includes(l.id)) : []; return tiedOk.length ? tiedOk : locations.filter((l) => l.active && central.has(l.branchId) && (storeType(l.type)?.id === productStoreType(p) || tempOfLocation(l) === tempOfStoreType(productStoreType(p)))); };
  const chosen = (p: MfgProduct) => { const ok = suits(p); return ok.find((l) => l.id === where[p.stockItemId])?.id ?? ok[0]?.id ?? ""; };
  // a chef signs their own batches; a manager may record one on behalf of the chef who made it
  // Cost Control: the batch always belongs to the signed-in user; only management may put it under another chef
  const delegate = role === "owner" || role === "admin" || (!COST_CONTROL_ONLY && role === "manager");
  const chefs = prod.staff.filter((m) => m.active && (m.role === "chef" || m.role === "kitchen" || m.id === staff?.id));
  const chef = (delegate ? chefs.find((c) => c.id === chefId) : null) ?? staff;
  const code = chef ? prod.settings?.chefCodes[chef.id] : undefined;
  const save = async () => {
    if (!chef || !prod.branchId) return;
    setBusy(true);
    try {
      await beforeSave?.();
      const b = await saveBatch(db, draft, { chef, branchId: prod.branchId, note: note.trim(), outputLocations: COST_CONTROL_ONLY ? Object.fromEntries(made.map((x) => [x.stockItemId, chosen(x)]).filter((x) => x[1])) : undefined, allowShort: memberCan(staff, listsOf(prod.settings), "mfg.makeShort") });
      await afterSave?.();
      setStoring(false);
      setSaved(b);
    } catch (e) {
      if (e instanceof ShortageError) { setStoring(false); setShort(e.items); return; }
      toast({ tone: "error", title: L("لم تُحفظ التشغيلة", "The batch was not saved"), description: e instanceof BatchError ? e.errors.map((x) => ERROR_TEXT[x][lang]).join("، ") : String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3">
      {delegate && chefs.length > 1 ? (
        <Select label={L("الشيف صاحب التشغيلة", "Chef who made it")} value={chef?.id ?? ""} onChange={(e) => setChefId(e.target.value)} options={chefs.map((c) => ({ value: c.id, label: `${c.name}${prod.settings?.chefCodes[c.id] ? ` (${prod.settings.chefCodes[c.id]})` : ""}` }))} />
      ) : (
        <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5">
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          <span className="text-[13px] text-muted">{L("تُسجل باسم", "Signed by")}</span>
          <span className="truncate text-[14px] font-bold">{chef?.name ?? "—"}</span>
          {code ? <Badge tone="brass" size="sm">{L("كود", "Code")} {code}</Badge> : null}
        </div>
      )}
      <Input placeholder={L("ملاحظة (اختياري)", "Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />
      {COST_CONTROL_ONLY ? (
        <Button size="lg" block disabled={!ready} onClick={() => setStoring(true)}>متابعة</Button>
      ) : (
        <Button size="lg" block icon={<Check />} loading={busy} disabled={!ready || !area.add} title={area.add ? undefined : "الدور بتاعك مالوش صلاحية إضافة تشغيلة"} onClick={save}>
          {L("حفظ التشغيلة وطباعة الستيكر", "Save batch & print sticker")}
        </Button>
      )}
      {storing ? (
        <Dialog open onClose={() => (busy ? undefined : setStoring(false))} size="md" title="مخزن تخزين المنتج" description="المخازن المناسبة: التابعة لفرع معرف كمطبخ مركزي، وبنفس درجة حرارة تخزين المنتج."
          footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setStoring(false)}>رجوع</Button><Button icon={<Check />} loading={busy} disabled={!ready || !area.add || made.some((x) => !chosen(x))} onClick={save}>حفظ التشغيلة وطباعة الستيكر</Button></div>}>
          <div className="grid gap-4">
            {made.map((x) => {
              const ok = suits(x);
              const type = productStoreType(x);
              return (
                <div key={x.id} className="grid gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[15px] font-bold">{x.name.ar}</span>
                    <span className="text-[13px] text-muted">{storeTypeName(type)} · <span className="num" dir="ltr">{storeTemp(type)}</span></span>
                  </div>
                  {ok.length ? (
                    <div role="radiogroup" aria-label={x.name.ar} className="grid gap-1.5">
                      {ok.map((l) => {
                        const on = chosen(x) === l.id;
                        return (
                          <button key={l.id} type="button" role="radio" aria-checked={on} onClick={() => setWhere((w) => ({ ...w, [x.stockItemId]: l.id }))}
                            className={cn("flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-start transition-colors", on ? "border-primary bg-primary-soft/50" : "border-line hover:bg-surface-2")}>
                            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", on ? "border-primary bg-primary text-primary-ink" : "border-line")}>{on ? <Check className="size-3.5" /> : null}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold">{l.name.ar}</span><span className="block text-[12.5px] text-muted">{branches.find((b) => b.id === l.branchId)?.name.ar ?? "—"}</span></span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-danger/50 px-3 py-3 text-[13.5px] text-danger">
                      {central.size ? `لا يوجد مخزن من نوع ${storeTypeName(type)} في فرع المطبخ المركزي. أضفه من المخازن والفروع.` : "لا يوجد فرع معرف كمطبخ مركزي. حدده من المخازن والفروع ثم الفروع."}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Dialog>
      ) : null}
      {short ? <ShortageDialog prod={prod} items={short} onClose={() => setShort(null)} onRequest={(q) => { const p = new URLSearchParams({ new: "1", lines: q, note: "نواقص تصنيع صنف" }); navigate(`/stores/supply?${p.toString()}`); }} /> : null}
      <LabelDialog
        batch={saved}
        justSaved
        onClose={() => {
          setSaved(null);
          toast({ tone: "success", title: L("التشغيلة في السجل والمخزن اتحدث", "Batch logged and stock updated"), action: { label: L("فتح السجل", "Open log"), onClick: () => navigate(COST_CONTROL_ONLY ? "/manufacturing/log" : "/production/batches") } });
          onDone();
        }}
      />
    </div>
  );
}

/** نواقص الخامات: what the batch needs, what all the warehouses hold, and what is missing; one tap opens a supply request with it */
function ShortageDialog({ prod, items, onClose, onRequest }: { prod: Prod; items: Shortage[]; onClose: () => void; onRequest: (lines: string) => void }) {
  const toLine = (x: Shortage) => {
    const it = prod.itemById.get(x.itemId);
    if (!it) return { qty: 0, label: "" };
    const u = lineUnit(it);
    const step = it.kind === "prep" && it.baseUnit !== "pc" ? 0.5 : 1;
    return { qty: Math.max(step, Math.ceil((x.need - x.have) / u.factor / step - 1e-9) * step), label: u.label };
  };
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(items.map((x) => [x.itemId, String(toLine(x).qty)])));
  const lines = items.map((x) => `${x.itemId}:${Number(qty[x.itemId]) || 0}`).filter((l) => !l.endsWith(":0")).join(",");
  return (
    <Dialog open onClose={onClose} size="lg" title="خامات ناقصة" description="التشغيلة ما اتحفظتش لأن الخامات دي مش كفاية في كل المخازن. حدد الكميات واعمل طلب توريد."
      footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={onClose}>إغلاق</Button><Button icon={<TriangleAlert />} disabled={!lines} onClick={() => onRequest(lines)}>اعمل طلب توريد بالنواقص</Button></div>}>
      <div className="overflow-x-auto thin-scrollbar rounded-xl border border-line">
        <table className="w-full text-[14px]">
          <thead><tr className="text-[12.5px] text-muted">{["الصنف", "المطلوب", "المتاح", "الناقص", "كمية التوريد"].map((h) => <th key={h} className="border-b border-line px-3 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{items.map((x) => (
            <tr key={x.itemId} className="border-t border-line/60">
              <td className="px-3 py-2 font-semibold">{x.name}</td>
              <td className="num px-3 py-2" dir="ltr">{Math.round(x.need)} {x.unit}</td>
              <td className="num px-3 py-2" dir="ltr">{Math.round(x.have)} {x.unit}</td>
              <td className="num px-3 py-2 font-bold text-danger" dir="ltr">{Math.round(x.need - x.have)} {x.unit}</td>
              <td className="px-3 py-2"><span className="flex items-center gap-1.5"><Input aria-label={`كمية توريد ${x.name}`} dir="ltr" inputMode="decimal" className="h-10 w-24 text-center" value={qty[x.itemId] ?? ""} onChange={(e) => setQty({ ...qty, [x.itemId]: e.target.value })} /><span className="text-[12.5px] text-muted">{toLine(x).label}</span></span></td>
            </tr>))}</tbody>
        </table>
      </div>
    </Dialog>
  );
}

function Layout({ children, side }: { children: ReactNode; side: ReactNode }) {
  if (!side) return <div className="grid gap-4">{children}</div>;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_370px]">
      <div className="grid gap-4">{children}</div>
      <div className="lg:sticky lg:top-4">{side}</div>
    </div>
  );
}

function Block({ title, hint, children, step }: { title: ReactNode; hint?: ReactNode; children: ReactNode; step?: number }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2.5">
        {step ? <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-bold text-primary-ink">{step}</span> : null}
        <div className="min-w-0">
          <h3 className="font-sans text-[16px] font-bold">{title}</h3>
          {hint ? <p className="text-[12.5px] text-muted">{hint}</p> : null}
        </div>
      </div>
      {children}
    </Card>
  );
}

function ProductChips({ products, cats, value, onPick, multi }: { products: MfgProduct[]; cats: MfgCategoryDef[]; value: string | string[]; onPick: (id: string) => void; multi?: boolean }) {
  const { L, loc } = useT();
  const on = (id: string) => (Array.isArray(value) ? value.includes(id) : value === id);
  // categories in the order of the constants, then anything whose category was removed
  const known = new Set(cats.map((c) => c.id));
  const groups = [...cats.map((c) => ({ c: c.id, name: c.name, list: products.filter((p) => p.category === c.id) })), { c: "", name: { ar: "بدون فئة", en: "No category" }, list: products.filter((p) => !known.has(p.category)) }].filter((g) => g.list.length);
  if (!products.length) return <p className="text-[14px] text-muted">{L("لا توجد منتجات بهذه الطريقة. أضفها من صفحة المنتجات.", "No products use this method yet. Add them in Products.")}</p>;
  return (
    <div className="grid gap-5">
      {groups.map((g) => (
        <section key={g.c} className="grid gap-2.5">
          {groups.length > 1 ? (
            <h4 className="flex items-center gap-2 text-[13px] font-bold text-ink-2 after:h-px after:flex-1 after:bg-line">
              {loc(g.name)}<span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-muted">{g.list.length}</span>
            </h4>
          ) : null}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
            {g.list.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={on(p.id)}
                onClick={() => onPick(p.id)}
                className={cn(
                  "flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-start text-[14px] font-semibold transition-[background-color,border-color,color,box-shadow] duration-150",
                  on(p.id) ? "border-primary bg-primary text-primary-ink shadow-sf-sm" : "border-line bg-surface text-ink-2 hover:border-brass/60 hover:bg-surface-2 hover:shadow-sf-sm",
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">{multi && on(p.id) ? <Check className="size-4 shrink-0" aria-hidden /> : null}<span className="line-clamp-2">{loc(p.name)}</span></span>
                {p.portionGrams ? <span className="num shrink-0 rounded-md bg-surface-3/70 px-1.5 py-0.5 text-[11.5px] opacity-80">{p.portionGrams}{L("جم", "g")}</span> : null}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function RecipeSwitch({ value, onChange, empty }: { value: boolean; onChange: (v: boolean) => void; empty: boolean }) {
  const { L } = useT();
  return (
    <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2">
      <Switch
        checked={value}
        onChange={onChange}
        label={<span className="text-[14px]">{L("احفظ هذه الكميات كوصفة المنتج", "Save these quantities as the product's recipe")}</span>}
        description={empty ? L("المنتج بدون وصفة حتى الآن، والتشغيلة القادمة ستبدأ بهذه الكميات", "This product has no recipe yet; the next batch will start from these quantities") : L("يستبدل الوصفة الحالية", "Replaces the current recipe")}
      />
    </div>
  );
}

/** ملاحظات التصنيع: shown to the chef inside the ingredients box, right after the recipe ingredients, in a bright colour */
function MfgNotes({ text, title }: { text?: string | null; title?: string }) {
  const t = text?.trim();
  if (!t) return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-2xl border-2 border-[#F8BB18] bg-[#F8BB18]/20 p-4">
      <TriangleAlert className="mt-0.5 size-6 shrink-0 text-warn" aria-hidden />
      <div className="min-w-0">
        <p className="text-[13.5px] font-bold text-warn">ملاحظات التصنيع{title ? ` · ${title}` : ""}</p>
        <p className="whitespace-pre-wrap text-[16px] font-bold leading-relaxed" dir="auto">{t}</p>
      </div>
    </div>
  );
}

/* ───────── 1 + 2 · by weight / by portion ───────── */

export const DEFAULT_MEALS = [0.5, 1, 2, 4, 8];
/** عدد الوجبات buttons, set in ثوابت النظام › التصنيع (Saqr 2026-11-25) */
export const mealOptionsOf = (prod: Prod): number[] => {
  const v = (prod.settings?.lists?.mealOptions ?? []).filter((n) => n > 0);
  return v.length ? [...v].sort((a, b) => a - b) : DEFAULT_MEALS;
};

function MealButtons({ options, value, onChange }: { options: number[]; value: number; onChange: (n: number) => void }) {
  const { L } = useT();
  // رقم حر جنب الأزرار الثابتة (Saqr 2026-11-25): a typed number wins until a button is pressed
  const [custom, setCustom] = useState(() => (options.includes(value) ? "" : String(r3(value))));
  // the multiplier can also come from an ingredient's amount typed in the recipe: show it in the free box
  useEffect(() => {
    if (options.includes(value)) { if (custom && Number(custom) !== value) setCustom(""); return; }
    if (Number(custom) !== value) setCustom(String(r3(value)));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-1.5 sm:col-span-2">
      <span className="text-[13px] font-semibold text-ink-2">{L("عدد الوجبات", "Number of meals")} <span className="font-normal text-muted">· {L("يضرب كميات الوصفة", "Multiplies the recipe")}</span></span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={L("عدد الوجبات", "Number of meals")}>
        {options.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => (setCustom(""), onChange(n))}
            className={cn("num min-h-12 min-w-14 rounded-xl border px-4 text-[17px] font-bold transition-colors", value === n ? "border-brass bg-brass/15 text-brass-text" : "border-line bg-surface hover:bg-surface-2")}>
            {n}
          </button>
        ))}
        <Input aria-label={L("رقم آخر", "Other number")} placeholder={L("رقم آخر", "Other")} inputMode="decimal" wrapClassName="w-28"
          className={cn("num min-h-12 text-center text-[17px] font-bold", !options.includes(value) && value > 0 && "border-brass bg-brass/15")}
          value={custom} onChange={(e) => { const t = e.target.value.replace(",", "."); setCustom(t); const n = Number(t); if (!t.trim()) onChange(options.includes(1) ? 1 : options[0]); else if (Number.isFinite(n) && n > 0) onChange(n); }} />
      </div>
    </div>
  );
}

function SimpleForm({ method, prod, onDone, initial, chosen, phase = "all", onNext, onMade, onDraft }: { method: Extract<MfgMethod, "weight" | "portion">; prod: Prod; onDone: () => void; initial?: MfgProduct; /** the product was chosen before the form: no product step */ chosen?: boolean } & FlowProps) {
  const { L } = useT();
  const db = useDb();
  const ctx = useCtx(prod);
  const list = useMemo(() => prod.products.filter((p) => p.active && p.method === method), [prod.products, method]);
  const [productId, setProductId] = useState(initial?.id ?? "");
  const [meals, setMeals] = useState(() => { const o = mealOptionsOf(prod); return o.includes(1) ? 1 : o[0]; });
  const [net, setNet] = useState(0);
  const [editedLines, setLines] = useState<MfgRecipeLine[]>(initial?.lines ?? []);
  const [editedPackaging, setPackaging] = useState<MfgRecipeLine[]>(initial?.packaging ?? []);
  const [keepEdited, setKeep] = useState(!!initial && !initial.lines.length);
  const p = prod.productById.get(productId);
  useEffect(() => { onMade?.(p ? [p.id] : []); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cost Control: ingredients and packaging are numbers only, always straight from the recipe (edited in الوصفات)
  const fixed = COST_CONTROL_ONLY;
  const lines = fixed ? p?.lines ?? [] : editedLines;
  const packaging = fixed ? p?.packaging ?? [] : editedPackaging;
  const keep = fixed ? false : keepEdited;
  const pick = (id: string) => {
    const x = prod.productById.get(id);
    setProductId(id);
    setLines(x?.lines ?? []);
    setPackaging(x?.packaging ?? []);
    setKeep(!x?.lines.length);
  };
  // Cost Control: the storage packaging follows what came out, not the meals: the net weight after preparation
  // (stored by weight) or the net count (stored by portion: one container per piece × the pieces made)
  const packBy = fixed ? (method === "weight" ? net : Math.round(net)) : meals;
  // stored by weight: the number of each packaging item is rounded up to a whole number (2.3 kilos at one bag a kilo = 3 bags)
  const wholePack = fixed && method === "weight";
  const draft: BatchDraft =
    method === "weight"
      ? { method, productId, meals, netKg: net, lines: scaleLines(lines, meals), packaging: scaleLines(packaging, packBy, wholePack) }
      : { method, productId, meals, netCount: Math.round(net), lines: scaleLines(lines, meals), packaging: scaleLines(packaging, packBy) };
  const draftKey = JSON.stringify(draft);
  useEffect(() => { onDraft?.(draft); }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = useMemo(() => buildBatch(draft, ctx), [JSON.stringify(draft), ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cost Control: a recipe may have no ingredients yet (the batch then costs its packaging only)
  const ready = !built.errors.length && (fixed || lines.some((l) => l.qty > 0));
  return (
    <Layout
      side={phase === "qty" ? null : <ResultPanel built={built} footer={<SaveBar prod={prod} draft={draft} ready={ready} onDone={onDone} afterSave={keep && p ? () => db.update("mfgProducts", p.id, { lines: clean(lines), packaging: clean(packaging) }) : undefined} />} />}
    >
      {chosen ? null : (
        <Block step={1} title={L("المنتج", "Product")} hint={method === "weight" ? L("صوصات وخلطات وتتبيلات تخزن بالوزن", "Sauces, mixes and marinades stored by weight") : L("منتجات تخزن بحصة محددة (بورشن)", "Products stored in fixed portions")}>
          <ProductChips products={list} cats={prod.categories} value={productId} onPick={pick} />
        </Block>
      )}
      {p ? (
        <>
          {phase === "out" ? null : (
          <Block step={chosen ? 1 : 2} title={phase === "qty" ? "كم وجبة هتعمل؟" : L("الكمية", "Quantity")}>
            <div className="grid gap-3 sm:grid-cols-3">
              <MealButtons options={mealOptionsOf(prod)} value={meals} onChange={setMeals} />
              {phase === "qty" ? null : method === "weight" ? (
                <Num big label={L("الوزن الصافي بعد التجهيز", "Net weight after cooking")} suffix={L("جم", "g")} value={r3(net * 1000)} onChange={(g) => setNet(g / 1000)} />
              ) : (
                <Num big label={L("العدد الصافي الناتج", "Net count produced")} suffix={L("قطعة", "pcs")} value={net} onChange={setNet} hint={p.portionGrams ? L(`وزن الحصة ${p.portionGrams} جم`, `Portion ${p.portionGrams} g`) : L("حدد وزن الحصة من صفحة المنتجات", "Set the portion weight in Products")} />
              )}
            </div>
          </Block>
          )}
          {phase === "out" ? (
            <Block title={method === "weight" ? "الوزن الناتج" : "العدد الناتج"} hint={`${p.name.ar} · × ${r3(meals)} من الوصفة`}>
              {method === "weight" ? (
                <Num big autoFocus className="max-w-72" label={L("الوزن الصافي بعد التجهيز", "Net weight after cooking")} suffix={L("جم", "g")} value={r3(net * 1000)} onChange={(g) => setNet(g / 1000)} />
              ) : (
                <Num big autoFocus className="max-w-72" label={L("العدد الصافي الناتج", "Net count produced")} suffix={L("قطعة", "pcs")} value={net} onChange={setNet} hint={p.portionGrams ? `وزن الحصة ${p.portionGrams} جم` : "حدد وزن الحصة من صفحة المنتجات"} />
              )}
            </Block>
          ) : (
          <Block step={chosen ? 2 : 3} title={phase === "qty" ? "الوصفة" : L("المكونات", "Ingredients")} hint={fixed ? "الكميات المطلوبة لهذه التشغيلة" : L("الكميات الفعلية التي دخلت هذه التشغيلة", "What actually went into this batch")}>
            <div className="grid gap-5">
              <LinesEditor readOnly={fixed} title={L("الوصفة", "Recipe")} lines={lines} onChange={setLines} by={meals} items={recipeItems(prod, p.recipeType, p.stockItemId)} itemById={prod.itemById} unitCost={prod.unitCost}
                onScale={fixed ? setMeals : undefined}
                hint={fixed && lines.some((l) => l.qty > 0) ? <>غيّر كمية أي مكوّن والباقي يتظبط بنفس نسب الوصفة{meals !== 1 ? <b className="num ms-1 text-brass-text">· × {r3(meals)} من الوصفة</b> : null}</> : undefined} />
              {fixed ? <MfgNotes text={p.mfgNotes} /> : null}
              {phase === "all" ? <StepsButton product={p} /> : null}
              {phase === "qty" ? null : <LinesEditor readOnly={fixed} title={L("باكيج التخزين", "Storage packaging")} whole={wholePack} hint={fixed ? (method === "weight" ? "على الوزن الصافي بعد التجهيز، بالتقريب لأعلى لأقرب عدد صحيح. يدخل في التكلفة فقط" : "على العدد الصافي الناتج. يدخل في التكلفة فقط") : L("يدخل في التكلفة فقط", "Costed only")} lines={packaging} onChange={setPackaging} by={packBy} items={packagingItems(prod)} itemById={prod.itemById} unitCost={prod.unitCost} />}
              {fixed ? (p.lines.length ? <p className="text-[12.5px] text-muted">تغيير الكمية هنا للتشغيلة دي بس. تعديل الوصفة نفسها والباكيج يكون من الوصفات.</p> : <p className="text-[13px] font-semibold text-warn">الوصفة بدون مكونات، فالتكلفة هتطلع من غير مكونات. تقدر تضيفها من تبويب الوصفات.</p>) : <RecipeSwitch value={keep} onChange={setKeep} empty={!p.lines.length} />}
            </div>
          </Block>
          )}
          {phase === "qty" && onNext ? <NextBar onNext={onNext} ready={meals > 0} /> : null}
        </>
      ) : null}
    </Layout>
  );
}

/* ───────── 3 · chicken ───────── */

interface ChickenRow {
  productId: string;
  weightKg: number;
  count: number;
  lines: MfgRecipeLine[];
  packaging: MfgRecipeLine[];
}

function ChickenForm({ prod, onDone, initial, chosen, phase = "all", onNext, onMade, onDraft }: { prod: Prod; onDone: () => void; initial?: MfgProduct; chosen?: boolean } & FlowProps) {
  const { L, lang, loc } = useT();
  const db = useDb();
  const ctx = useCtx(prod);
  const [chickenKg, setChickenKg] = useState(0);
  const [rows, setRows] = useState<ChickenRow[]>(() => (initial ? [{ productId: initial.id, weightKg: 0, count: 0, lines: initial.lines, packaging: initial.packaging }] : []));
  // more products from the same quantity: the ones cut from the same raw material
  const firstRaw = (() => { const f = prod.productById.get(rows[0]?.productId ?? ""); return f ? setupOf(f, prod.settings, prod.categories).rawItemId : null; })();
  const list = useMemo(() => prod.products.filter((p) => p.active && p.method === "chicken" && (!COST_CONTROL_ONLY || !firstRaw || setupOf(p, prod.settings, prod.categories).rawItemId === firstRaw)), [prod.products, prod.settings, prod.categories, firstRaw]);
  const [keepEdited, setKeep] = useState(!!initial && !initial.lines.length);
  // Cost Control: ingredients and packaging are numbers only, always straight from each product's recipe
  const fixed = COST_CONTROL_ONLY;
  const keep = fixed ? false : keepEdited;
  const linesOf = (r: ChickenRow) => (fixed ? prod.productById.get(r.productId)?.lines ?? [] : r.lines);
  const packagingOf = (r: ChickenRow) => (fixed ? prod.productById.get(r.productId)?.packaging ?? [] : r.packaging);
  // the raw material this batch is cut from. Cost Control: always the one fixed in ثوابت النظام › تعريف اللحوم
  // (مادة الخام الواحدة), the chef cannot change it; the full system lets any raw item be picked.
  const raws = useMemo(() => prod.items.filter((i) => i.active && i.kind === "raw"), [prod.items]);
  // مادة الخام الواحدة بتتحدد على المنتج (Saqr 2026-11-28): the batch is cut from the raw material of the first product picked
  const lead = prod.productById.get(rows[0]?.productId ?? initial?.id ?? "");
  const leadRaw = lead ? setupOf(lead, prod.settings, prod.categories).rawItemId ?? "" : "";
  const [pickedRaw, setRawId] = useState<string>(() => leadRaw);
  const rawId = fixed ? leadRaw : pickedRaw;
  const chicken = rawId ? prod.itemById.get(rawId) : undefined;
  const toggle = (id: string) =>
    setRows((r) => {
      if (r.some((x) => x.productId === id)) return r.filter((x) => x.productId !== id);
      const p = prod.productById.get(id);
      if (p && !p.lines.length) setKeep(true);
      return [...r, { productId: id, weightKg: 0, count: 0, lines: p?.lines ?? [], packaging: p?.packaging ?? [] }];
    });
  const set = (id: string, patch: Partial<ChickenRow>) => setRows((r) => r.map((x) => (x.productId === id ? { ...x, ...patch } : x)));
  const madeIds = rows.map((r) => r.productId).join(",");
  useEffect(() => { onMade?.(madeIds ? madeIds.split(",") : []); }, [madeIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cost Control: storage packaging of a counted product (متبل قبل/بعد العد) = recipe quantity × pieces made; of a product
  // made by weight = recipe quantity × output kilos. Every packaging quantity is rounded up to a whole number.
  const modeOf = (r: ChickenRow) => prod.productById.get(r.productId)?.chickenMode ?? "weight";
  const packByOf = (r: ChickenRow) => (fixed && modeOf(r) !== "weight" ? Math.round(r.count) : r.weightKg);
  const packOf = (r: ChickenRow) => scaleLines(packagingOf(r), packByOf(r), fixed);
  const draft: BatchDraft = { method: "chicken", itemId: rawId || null, chickenKg, outputs: rows.map((r) => ({ productId: r.productId, weightKg: r.weightKg, count: Math.round(r.count), lines: scaleLines(linesOf(r), r.weightKg), packaging: packOf(r) })) };
  const draftKey = JSON.stringify(draft);
  useEffect(() => { onDraft?.(draft); }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = useMemo(() => buildBatch(draft, ctx), [JSON.stringify(draft), ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const MODE = { weight: L("بالوزن", "By weight"), pre_count: L("متبل قبل العد", "Marinated before counting"), post_count: L("متبل بعد العد", "Marinated after counting") };
  return (
    <Layout
      side={phase === "qty" ? null : (
        <ResultPanel
          built={built}
          footer={<SaveBar prod={prod} draft={draft} ready={!built.errors.length} onDone={onDone} afterSave={keep ? () => Promise.all(rows.map((r) => db.update("mfgProducts", r.productId, { lines: clean(r.lines), packaging: clean(r.packaging) }))) : undefined} />}
        />
      )}
    >
      {phase === "out" ? null : <Block step={1} title={L("المادة الخام ووزنها", "Raw material & weight")} hint={chicken ? `${fixed ? `${loc(chicken.name)} · ` : ""}${formatMoney(prod.unitCost(chicken.id) * 1000, { lang })} / ${L("كجم", "kg")}` : fixed ? (rows.length ? "حدد المادة الخام في بيانات المنتج (التصنيع › المنتجات)" : "اختار المنتج الأول") : L("اختر المادة الخام التي ستُقطّع", "Pick the raw material being cut")}>
        <div className="grid gap-3 sm:grid-cols-2">
          {fixed ? null : <Select label={L("المادة الخام", "Raw material")} value={rawId} onChange={(e) => setRawId(e.target.value)} options={[{ value: "", label: L("اختر", "Choose") }, ...raws.map((i) => ({ value: i.id, label: loc(i.name) }))]} />}
          <Num big label={L("الوزن قبل التجهيز", "Weight before prep")} suffix={L("كجم", "kg")} value={chickenKg} onChange={setChickenKg} />
        </div>
      </Block>}
      {phase === "qty" ? (
        <Block step={2} title="الأصناف من نفس المادة الخام" hint="اضغط على كرت كل صنف هتعمله، واكتب الوزن المتوقع له. الوصفة بتتحسب لوحدها، ولو غيرت كمية أي مكوّن الباقي بيتظبط بنفس النسب">
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.map((p) => {
              const r = rows.find((x) => x.productId === p.id);
              return (
                <ProductCard key={p.id} p={p} on={!!r} onToggle={() => toggle(p.id)} sub={`${MODE[p.chickenMode ?? "weight"]}${p.portionGrams ? ` · حصة ${p.portionGrams} جم` : ""}`}>
                  {r ? (
                    <>
                      <Num big className="max-w-60" label="الوزن الناتج المتوقع" suffix={L("كجم", "kg")} value={r.weightKg} onChange={(v) => set(p.id, { weightKg: v })} />
                      <LinesEditor readOnly title={r.weightKg > 0 ? "الوصفة" : "الوصفة لكل 1 كجم"} lines={linesOf(r)} onChange={() => undefined} by={r.weightKg} onScale={(by) => set(p.id, { weightKg: by })} items={recipeItems(prod, p.recipeType, p.stockItemId)} itemById={prod.itemById} unitCost={prod.unitCost} />
                      <MfgNotes text={p.mfgNotes} />
                    </>
                  ) : null}
                </ProductCard>
              );
            })}
          </ul>
        </Block>
      ) : phase === "out" ? null : (
      <Block step={2} title={chosen ? "أصناف تانية من نفس الكمية (اختياري)" : L("المنتجات الناتجة", "Products made")} hint={chosen ? "لو نفس المادة الخام طلع منها أكتر من صنف، اختارهم هنا" : L("اختر كل منتج خرج من نفس الكمية", "Pick every product made from this quantity")}>
        <ProductChips products={list} cats={prod.categories} value={rows.map((r) => r.productId)} onPick={toggle} multi />
      </Block>
      )}
      {phase === "out" ? (
        <Block title="الناتج" hint={`${chicken ? `${loc(chicken.name)} · ` : ""}${r3(chickenKg)} كجم قبل التجهيز. اكتب اللي طلع فعلاً من كل صنف`}>
          <ul className="grid gap-3 lg:grid-cols-2">
            {rows.map((r) => {
              const p = prod.productById.get(r.productId);
              if (!p) return null;
              const mode = p.chickenMode ?? "weight";
              return (
                <ProductCard key={r.productId} p={p} on sub={MODE[mode]}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Num big label={L("الوزن الناتج", "Output weight")} suffix={L("كجم", "kg")} value={r.weightKg} onChange={(v) => set(r.productId, { weightKg: v })} />
                    {mode !== "weight" ? <Num big label={L("العدد الناتج", "Count")} suffix={L("قطعة", "pcs")} value={r.count} onChange={(v) => set(r.productId, { count: v })} /> : null}
                  </div>
                </ProductCard>
              );
            })}
          </ul>
        </Block>
      ) : null}
      {phase === "qty" && onNext ? <NextBar onNext={onNext} ready={chickenKg > 0 && rows.length > 0} why="اكتب وزن المادة الخام، واختار صنف واحد على الأقل" /> : null}
      {phase !== "all" ? null : rows.map((r, i) => {
        const p = prod.productById.get(r.productId);
        if (!p) return null;
        const mode = p.chickenMode ?? "weight";
        return (
          <Block key={r.productId} step={i + 3} title={loc(p.name)} hint={`${MODE[mode]}${p.portionGrams ? ` · ${L("حصة", "portion")} ${p.portionGrams} ${L("جم", "g")}` : ""}`}>
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Num big label={L("الوزن الناتج", "Output weight")} suffix={L("كجم", "kg")} value={r.weightKg} onChange={(v) => set(r.productId, { weightKg: v })} />
                {mode !== "weight" ? <Num big label={L("العدد الناتج", "Count")} suffix={L("قطعة", "pcs")} value={r.count} onChange={(v) => set(r.productId, { count: v })} /> : null}
              </div>
              <LinesEditor readOnly={fixed} title={L("التتبيلة والمكونات", "Marinade & ingredients")} hint={L("لكامل وزن هذا المنتج", "For this product's whole weight")} lines={linesOf(r)} onChange={(l) => set(r.productId, { lines: l })} by={r.weightKg} items={recipeItems(prod, p.recipeType, p.stockItemId)} itemById={prod.itemById} unitCost={prod.unitCost} />
              {fixed ? <MfgNotes text={p.mfgNotes} /> : null}
              <StepsButton product={p} />
              <LinesEditor readOnly={fixed} title={L("باكيج التخزين", "Storage packaging")} hint={fixed ? (mode === "weight" ? "على الوزن الناتج، بالتقريب لأعلى لأقرب عدد صحيح. يدخل في التكلفة فقط" : "على العدد الناتج، بالتقريب لأعلى لأقرب عدد صحيح. يدخل في التكلفة فقط") : undefined} lines={packagingOf(r)} onChange={(l) => set(r.productId, { packaging: l })} by={packByOf(r)} whole={fixed} items={packagingItems(prod)} itemById={prod.itemById} unitCost={prod.unitCost} />
            </div>
          </Block>
        );
      })}
      {!rows.length || phase !== "all" ? null : fixed ? <p className="text-[12.5px] text-muted">تغيير الكمية هنا للتشغيلة دي بس. تعديل الوصفة نفسها والباكيج يكون من الوصفات.</p> : <RecipeSwitch value={keep} onChange={setKeep} empty={rows.every((r) => !prod.productById.get(r.productId)?.lines.length)} />}
    </Layout>
  );
}

/* ───────── 4 · burger ───────── */

/** نوع البرجر: every burger category, meat and chicken apart (one category may hold both, Saqr 2026-11-28). */
function BurgerTab({ prod, onDone, initial }: { prod: Prod; onDone: () => void; initial?: MfgProduct }) {
  const { L, loc } = useT();
  const types = useMemo(() => {
    const out: { key: string; categoryId: string; kind: "beef" | "chicken"; leadId: string; label: string }[] = [];
    for (const p of prod.products) {
      if (!p.active || p.method !== "burger") continue;
      const kind = setupOf(p, prod.settings, prod.categories).burger;
      const key = `${p.category}:${kind}`;
      if (out.some((t) => t.key === key)) continue;
      const c = prod.categories.find((x) => x.id === p.category);
      out.push({ key, categoryId: p.category, kind, leadId: p.id, label: `${c ? loc(c.name) : "—"} · ${kind === "beef" ? "لحم" : "دجاج"}` });
    }
    return out;
  }, [prod.products, prod.settings, prod.categories, loc]);
  const [key, setKey] = useState(() => (initial ? `${initial.category}:${setupOf(initial, prod.settings, prod.categories).burger}` : (types[0]?.key ?? "")));
  const t = types.find((x) => x.key === key) ?? types[0];
  if (!t) return <EmptyState title={L("لا توجد منتجات برجر. أضفها من المنتجات بطريقة البرجر.", "No burger products yet. Add them in Products.")} />;
  return (
    <div className="grid gap-4">
      {types.length > 1 ? <Segmented label={L("نوع البرجر", "Burger type")} value={t.key} onChange={setKey} options={types.map((x) => ({ value: x.key, label: x.label }))} /> : null}
      <BurgerForm key={t.key} kind={t.kind} categoryId={t.categoryId} leadId={t.leadId} prod={prod} onDone={onDone} />
    </div>
  );
}

function BurgerForm({ kind, categoryId, leadId, prod, onDone, phase = "all", onNext, onMade, onDraft }: { kind: "beef" | "chicken"; categoryId: string; leadId: string; prod: Prod; onDone: () => void } & FlowProps) {
  const { L, lang, loc } = useT();
  const db = useDb();
  const ctx = useCtx(prod);
  const levels = useLive("stockLevels").data;
  const beef = kind === "beef";
  const list = useMemo(() => prod.products.filter((p) => p.active && p.method === "burger" && p.category === categoryId && setupOf(p, prod.settings, prod.categories).burger === kind), [prod.products, prod.settings, prod.categories, categoryId, kind]);
  const first = list.find((p) => p.id === leadId) ?? list[0];
  // the cuts, fat and minced chicken come from the product (Saqr 2026-11-28)
  const setup = setupOf(first, prod.settings, prod.categories);
  // one run makes every burger product of the category: each product's notes, the same text shown once
  const burgerNotes = [...new Map(list.filter((x) => x.mfgNotes?.trim()).map((x) => [x.mfgNotes!.trim(), { id: x.id, name: loc(x.name), text: x.mfgNotes!.trim() }])).values()];
  const meats = setup.cuts.map((c) => ({ ...c, label: c.name || (c.stockItemId ? loc(prod.itemById.get(c.stockItemId)?.name ?? { ar: "—", en: "—" }) : "—") }));
  const [meatTypeId, setMeatTypeId] = useState<string | null>(null);
  const [meatKg, setMeatKg] = useState(0);
  const [netKg, setNetKg] = useState(0);
  const [fatKg, setFatKg] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  // وزن القطعة: typed here for a product that has none yet, and kept on the product when the batch is saved
  const [portions, setPortions] = useState<Record<string, number>>({});
  const missing = list.filter((p) => !p.portionGrams);
  const listIds = list.map((p) => p.id).join(",");
  useEffect(() => { onMade?.(listIds ? listIds.split(",") : []); }, [listIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const burgerCtx = useMemo<BuildCtx>(() => {
    if (!Object.values(portions).some((g) => g > 0)) return ctx;
    const products = new Map(ctx.products);
    for (const p of list) if (!p.portionGrams && portions[p.id] > 0) products.set(p.id, { ...p, portionGrams: portions[p.id] });
    return { ...ctx, products };
  }, [ctx, list, portions]);
  const [editedLines, setLines] = useState<MfgRecipeLine[]>(() => first?.lines ?? []);
  const [editedPackaging, setPackaging] = useState<MfgRecipeLine[]>(() => first?.packaging ?? []);
  const [keepEdited, setKeep] = useState(() => !first?.lines.length);
  // Cost Control: the mix is shown as numbers only, always straight from the recipe (edited in الوصفات),
  // and is worked out on the whole mix: net meat after trimming plus the added fat.
  const fixed = COST_CONTROL_ONLY;
  const lines = fixed ? first?.lines ?? [] : editedLines;
  const packaging = fixed ? first?.packaging ?? [] : editedPackaging;
  const keep = fixed ? false : keepEdited;
  const mixKg = fixed && beef ? netKg + fatKg : netKg;
  const meat = meats.find((m) => m.id === meatTypeId);
  // Cost Control: the storage packaging follows the total count produced (2 sheets a piece × 180 pieces = 360)
  const packBy = fixed ? list.reduce((a, p) => a + Math.round(counts[p.id] ?? 0), 0) : mixKg;
  const draft: BatchDraft = {
    method: "burger", kind, meatTypeId, meatKg, netKg, fatKg, lines: scaleLines(lines, mixKg), packaging: scaleLines(packaging, packBy),
    cuts: setup.cuts, fatItemId: setup.fatItemId, minceItemId: setup.minceItemId,
    products: list.map((p) => ({ productId: p.id, count: Math.round(counts[p.id] ?? 0) })),
  };
  const draftKey = JSON.stringify(draft);
  useEffect(() => { onDraft?.(draft); }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = useMemo(() => buildBatch(draft, burgerCtx), [JSON.stringify(draft), burgerCtx]); // eslint-disable-line react-hooks/exhaustive-deps
  const savePortions = async () => {
    for (const p of missing) if (portions[p.id] > 0 && (counts[p.id] ?? 0) > 0) await db.update("mfgProducts", p.id, { portionGrams: portions[p.id] });
  };
  const mince = setup.minceItemId ? prod.itemById.get(setup.minceItemId) : undefined;
  const suggested = built.suggestedFatKg ?? 0;
  // the fat of a meat burger is a stock item of its own (the ready fat product): its price and what the stores hold
  const fatItem = beef && setup.fatItemId ? prod.itemById.get(setup.fatItemId) : undefined;
  const fatOnHandKg = fatItem ? Math.round(levels.reduce((a, l) => (l.itemId === fatItem.id ? a + l.qty : a), 0)) / 1000 : 0;
  if (!list.length) return <EmptyState title={L("لا توجد منتجات في هذه الفئة بطريقة البرجر. أضفها من صفحة المنتجات.", "No burger products in this category yet. Add them in Products.")} />;
  return (
    <Layout
      side={phase === "qty" ? null : (
        <ResultPanel
          built={built}
          footer={<SaveBar prod={prod} draft={draft} ready={!built.errors.length} onDone={onDone} beforeSave={savePortions} afterSave={keep ? () => Promise.all(list.map((p) => db.update("mfgProducts", p.id, { lines: clean(lines), packaging: clean(packaging) }))) : undefined} />}
        />
      )}
    >
      {phase === "out" ? null : beef ? (
        <Block step={1} title={L("اللحم", "Meat")} hint={L("نوع اللحم يحدد وزن الدهن المقترح", "The cut sets the suggested fat weight")}>
          <div className="grid gap-4">
            <div className="flex flex-wrap gap-1.5">
              {meats.map((m) => (
                <button key={m.id} type="button" aria-pressed={m.id === meatTypeId} onClick={() => setMeatTypeId(m.id)} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-[14.5px] font-semibold transition-colors", m.id === meatTypeId ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:bg-surface-2")}>
                  {m.label}
                  <span className="num text-[12px] opacity-70">{m.fatGramsPerKg}{L("جم دهن", "g fat")}</span>
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Num big label={L("وزن اللحم قبل التنظيف", "Meat before trimming")} suffix={L("كجم", "kg")} value={meatKg} onChange={setMeatKg} hint={meat?.stockItemId ? `${formatMoney(prod.unitCost(meat.stockItemId) * 1000, { lang })} / ${L("كجم", "kg")}` : undefined} />
              <Num big label={L("الوزن الصافي بعد التنظيف", "Net after trimming")} suffix={L("كجم", "kg")} value={netKg} onChange={setNetKg} />
              <div className="grid gap-1.5">
                <Num big label={L("وزن الدهن المضاف", "Fat added")} suffix={L("كجم", "kg")} value={fatKg} onChange={setFatKg} hint={fatItem ? `${loc(fatItem.name)} · ${formatMoney(prod.unitCost(fatItem.id) * 1000, { lang })} / ${L("كجم", "kg")}` : "حدد الدهن في بيانات المنتج"} />
                {fatItem ? (
                  <span className={cn("num text-[12.5px]", fatKg > fatOnHandKg + 1e-9 ? "font-semibold text-danger" : "text-muted")}>
                    {L(`المتاح في المخزن ${fatOnHandKg} كجم`, `In stock ${fatOnHandKg} kg`)}
                    {fatKg > fatOnHandKg + 1e-9 ? L(" · الكمية أكبر من المتاح", " · more than in stock") : ""}
                  </span>
                ) : null}
                {suggested > 0 ? (
                  <button type="button" className="num text-start text-[12.5px] font-semibold text-primary hover:underline" onClick={() => setFatKg(suggested)}>
                    {L(`المقترح ${suggested} كجم، اضغط للاستخدام`, `Suggested ${suggested} kg — tap to use`)}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </Block>
      ) : (
        <Block step={1} title={L("دجاج الفرم", "Minced chicken")} hint={mince ? `${loc(mince.name)} · ${formatMoney(prod.unitCost(mince.id) * 1000, { lang })} / ${L("كجم", "kg")}` : "حدد دجاج الفرم في بيانات المنتج"}>
          <Num big className="max-w-56" label={L("وزن دجاج الفرم", "Minced chicken weight")} suffix={L("كجم", "kg")} value={netKg} onChange={setNetKg} />
        </Block>
      )}
      {phase === "out" ? null : <Block step={2} title={L("الخلطة", "Mix")} hint={fixed ? (beef ? `الكميات المطلوبة لإجمالي ${r3(mixKg)} كجم (الصافي + الدهن)` : `الكميات المطلوبة لإجمالي ${r3(mixKg)} كجم`) : L("كميات هذه التشغيلة", "Quantities of this batch")}>
        <div className="grid gap-5">
          <LinesEditor readOnly={fixed} title={L("مكونات الوصفة", "Recipe")} lines={lines} onChange={setLines} by={mixKg} items={recipeItems(prod, first?.recipeType ?? "main", first?.stockItemId)} itemById={prod.itemById} unitCost={prod.unitCost} />
          {fixed ? burgerNotes.map((n) => <MfgNotes key={n.id} text={n.text} title={burgerNotes.length > 1 ? n.name : undefined} />) : null}
          {phase === "qty" ? null : <LinesEditor readOnly={fixed} title={L("باكيج التخزين", "Storage packaging")} hint={fixed ? "على إجمالي العدد الناتج. يدخل في التكلفة فقط" : L("يدخل في التكلفة فقط", "Costed only")} lines={packaging} onChange={setPackaging} by={packBy} items={packagingItems(prod)} itemById={prod.itemById} unitCost={prod.unitCost} />}
          {phase !== "all" ? null : fixed ? <p className="text-[12.5px] text-muted">تغيير الكمية هنا للتشغيلة دي بس. تعديل الوصفة نفسها والباكيج يكون من الوصفات.</p> : <RecipeSwitch value={keep} onChange={setKeep} empty={!first?.lines.length} />}
        </div>
      </Block>}
      {phase === "qty" ? (
        <>
          <Block step={3} title="الأصناف اللي بتطلع من الخلطة" hint="بعد التجهيز هتكتب عدد كل صنف">
            <ul className="grid gap-3 lg:grid-cols-2">{list.map((p) => <ProductCard key={p.id} p={p} on={false} sub={p.portionGrams ? `وزن القطعة ${p.portionGrams} جم` : "وزن القطعة بيتكتب مع العدد"} />)}</ul>
          </Block>
          {onNext ? <NextBar onNext={onNext} ready={netKg > 0 && (!beef || !!meatTypeId)} why={beef ? "اختار نوع اللحم واكتب الوزن الصافي" : "اكتب وزن دجاج الفرم"} /> : null}
        </>
      ) : phase === "out" ? (
        <Block title="العدد الناتج من كل صنف" hint={`الخلطة ${r3(mixKg)} كجم. سيب اللي ما اتعملش صفر`}>
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.map((p) => (
              <ProductCard key={p.id} p={p} on sub={p.portionGrams ? `وزن القطعة ${p.portionGrams} جم` : undefined}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Num big label="العدد" suffix={L("قطعة", "pcs")} value={counts[p.id] ?? 0} onChange={(v) => setCounts((c) => ({ ...c, [p.id]: v }))} />
                  {p.portionGrams ? null : <Num big label={L("وزن القطعة", "Piece weight")} suffix={L("جم", "g")} value={portions[p.id] ?? 0} onChange={(v) => setPortions((c) => ({ ...c, [p.id]: v }))} hint="يتسجل على الصنف مع أول تشغيلة" />}
                </div>
              </ProductCard>
            ))}
          </ul>
        </Block>
      ) : (
      <Block step={3} title={L("العدد الناتج", "Patties made")} hint={L("نفس الكمية بتطلع كل الأصناف دي. اكتب عدد كل صنف، وسيب اللي ما اتصنعش صفر", "The same quantity makes all of these. Type each count; leave zero for what was not made")}>
        <div className="grid gap-3 sm:grid-cols-3">
          {list.map((p) => (
            <div key={p.id} className="grid content-start gap-2">
              <Num big label={loc(p.name)} suffix={L("قطعة", "pcs")} value={counts[p.id] ?? 0} onChange={(v) => setCounts((c) => ({ ...c, [p.id]: v }))} hint={p.portionGrams ? L(`وزن القطعة ${p.portionGrams} جم`, `Piece ${p.portionGrams} g`) : undefined} />
              {p.portionGrams ? null : <Num label={L("وزن القطعة", "Piece weight")} suffix={L("جم", "g")} value={portions[p.id] ?? 0} onChange={(v) => setPortions((c) => ({ ...c, [p.id]: v }))} hint={L("يتسجل على الصنف مع أول تشغيلة", "Saved on the product with the first batch")} />}
            </div>
          ))}
        </div>
      </Block>
      )}
    </Layout>
  );
}
