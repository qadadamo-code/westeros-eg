/**
 * المخازن ← مواد الخام ← الخامات الأساسية (Saqr 2026-12-28): the base materials, each with the raw materials under it,
 * the stock of each, which one is used next.
 */
import { useMemo, useState } from "react";
import { ArrowDownToLine, Layers, Plus, Search, Trash2, X } from "lucide-react";
import { codeHit, fmtCode } from "@/lib/codes";
import { searchHit } from "@/lib/search";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { StockItem } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { Badge, Button, Card, Dialog, EmptyState, Input, Table, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { mfgUnitPrice, num, specOf, toLine, lineUnit } from "../lib";
import { useArea } from "../useAccess";
import type { Cc } from "../useCc";
import { baseRow, nextBaseCode, removeBase, setBaseOf } from "./baseOps";
import { CellInput, EditModeButton } from "./tableTools";

const money = (u: number) => formatMoney(u, { lang: "ar" });
const OLD_FIRST = "الوصفات والتكاليف بتشوف الخامة الأساسية. الصرف بيكون من المخزون القديم أول: بيتسحب من المادة الخام اللي عليها الدور لحد ما يخلص رصيدها، وبعدين اللي بعدها. والشراء والتوريد بيضلوا على مواد الخام.";

/** the raw materials of a base, the one used next first (by stock age: the one with the oldest last delivery) */
export function useMembers(cc: Cc) {
  const moves = useLive("stockMoves", { where: { kind: ["opening", "receive", "transfer_in"] }, orderBy: [{ field: "at", dir: "desc" }], limit: 1500 }).data;
  return useMemo(() => {
    const last = new Map<string, string>();
    for (const m of moves) if (m.qty > 0 && !last.has(m.itemId)) last.set(m.itemId, m.at);
    // the turn goes to a raw material that has stock (Saqr 2027-01-02 11:50: an empty one showed «عليها الدور»)
    const has = (id: string) => (cc.onHand(id) > 0.0005 ? 0 : 1);
    return (baseId: string) => cc.raws.filter((i) => i.spec?.baseId === baseId).sort((a, b) => has(a.id) - has(b.id) || (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? ""));
  }, [moves, cc.raws, cc.onHand]);
}

export default function BaseMaterials({ cc, onOpenRaw }: { cc: Cc; onOpenRaw: (i: StockItem) => void }) {
  const db = useDb();
  const { can } = useSession();
  const area = useArea();
  const { toast } = useToast();
  const manage = can("inventory.manage");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<StockItem | "new" | null>(null);
  const [editing, setEditing] = useState(false);
  const live = editing && manage && area.edit;
  const membersOf = useMembers(cc);
  const rows = useMemo(() => { const n = q.trim().toLowerCase(); return cc.bases.filter((b) => searchHit(n, b.name.ar, b.sku) || codeHit(n, "raw", b.sku) || membersOf(b.id).some((m) => searchHit(n, m.name.ar, m.sku))); }, [cc.bases, q, membersOf]);
  const stockOf = (b: StockItem) => membersOf(b.id).reduce((a, m) => a + cc.viewOnHand(m.id), 0);
  const rename = async (b: StockItem, v: string) => { try { await db.update("stockItems", b.id, { name: { ar: v, en: v } }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) }); } };
  const columns = [
    { key: "code", header: "الكود", cell: (b: StockItem) => <span className="num text-muted" dir="ltr">{fmtCode("raw", b.sku)}</span> },
    { key: "name", header: "الخامة الأساسية", cell: (b: StockItem) => (live ? <CellInput value={b.name.ar} onSave={(v) => v.trim() && rename(b, v.trim())} /> : <span className="font-semibold">{b.name.ar}</span>) },
    { key: "cat", header: "الفئة", hideOnMobile: true, cell: (b: StockItem) => specOf(b, cc.lists).category || "—" },
    { key: "m", header: "مواد الخام تحتها", cell: (b: StockItem) => { const ms = membersOf(b.id); return ms.length ? <span className="flex flex-wrap gap-1">{ms.map((m, k) => <Badge key={m.id} tone={k === 0 ? "brass" : "neutral"} size="sm">{m.name.ar}</Badge>)}</span> : <span className="text-danger">ولا مادة خام</span>; } },
    { key: "stock", header: "الرصيد", align: "end" as const, cell: (b: StockItem) => <span className="num">{num(toLine(stockOf(b), b))} {lineUnit(b).label}</span> },
    { key: "price", header: "سعر وحدة التصنيع", align: "end" as const, cell: (b: StockItem) => { const s = specOf(b, cc.lists); return <span className="num font-semibold">{money(mfgUnitPrice(s.lastPrice, s.perStorage))} / {s.mfgUnit}</span>; } },
  ];
  const free = cc.raws.filter((i) => !i.spec?.baseId && i.active);
  return (
    <div className="grid gap-4">
      <Card className="flex items-start gap-3 border-brass/40 bg-brass/5 p-4">
        <Layers className="mt-0.5 size-5 shrink-0 text-brass-text" />
        <p className="text-[13.5px] leading-relaxed">{OLD_FIRST}</p>
      </Card>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <Input icon={<Search />} placeholder="ابحث باسم الخامة الأساسية أو مادة خام تحتها" value={q} onChange={(e) => setQ(e.target.value)} />
        {manage && area.edit ? <EditModeButton on={editing} onChange={setEditing} /> : null}
        {manage && area.add ? <Button icon={<Plus />} onClick={() => setOpen("new")}>اضافة خامة أساسية</Button> : null}
      </div>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={rows} rowKey={(b) => b.id} dense onRowClick={live ? undefined : (b) => setOpen(b)}
          empty={<EmptyState compact icon={<Layers />} title="لا توجد خامات أساسية" body="اضغط «اضافة خامة أساسية» واختار مواد الخام اللي تحتها." />} />
      </Card>
      {open ? <BaseDialog key={open === "new" ? "new" : open.id} cc={cc} base={open === "new" ? null : cc.itemById.get(open.id) ?? open} members={open === "new" ? [] : membersOf(open.id)} free={free} readOnly={!manage || (open === "new" ? !area.add : !area.edit)} onClose={() => setOpen(null)} onOpenRaw={onOpenRaw} onCreated={setOpen} /> : null}
    </div>
  );
}

/** كرت الخامة الأساسية: name, the raw materials under it (the one used next first), add / take out, delete.
 *  كل التعديلات بتستنى زر «حفظ» واحد تحت (Saqr 2026-12-28)، والإغلاق مع تعديلات بيسأل */
export function BaseDialog({ cc, base, members, free, readOnly, onClose, onOpenRaw, onCreated }: { cc: Cc; base: StockItem | null; members: StockItem[]; free: StockItem[]; readOnly: boolean; onClose: () => void; onOpenRaw: (i: StockItem) => void; onCreated: (b: StockItem) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const recipes = useLive("recipes").data;
  const ctx = { lists: cc.lists, recipes, products: cc.prod.products, settings: cc.prod.settings };
  const [name, setName] = useState(base?.name.ar ?? "");
  const [pick, setPick] = useState<string[]>([]);
  const [outs, setOuts] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  // one base unit for all: grams with grams, pieces with pieces
  const unit = base?.baseUnit ?? (pick[0] ? cc.itemById.get(pick[0])?.baseUnit : undefined);
  const options = free.filter((i) => (!unit || i.baseUnit === unit) && !pick.includes(i.id) && (!q.trim() || i.name.ar.includes(q.trim()) || i.sku.includes(q.trim()))).slice(0, 40);
  const nameChanged = !!base && !!name.trim() && name.trim() !== base.name.ar;
  const dirty = base ? nameChanged || pick.length > 0 || outs.size > 0 : !!name.trim() || pick.length > 0;
  const left = members.filter((m) => !outs.has(m.id)).length + pick.length;
  const canSave = base ? dirty && !!name.trim() && left > 0 : !!name.trim() && pick.length > 0;
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await f(); toast({ tone: "success", title: ok }); return true; }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) }); return false; }
    finally { setBusy(false); }
  };
  const save = () => run(async () => {
    if (!base) {
      const first = cc.itemById.get(pick[0])!;
      const made = await db.insert("stockItems", baseRow(name.trim(), nextBaseCode(cc.bases), first, cc.lists));
      await setBaseOf(db, pick.map((id) => cc.itemById.get(id)!), made, ctx);
      setPick([]);
      onCreated(made);
      return;
    }
    const gone = members.filter((m) => outs.has(m.id));
    await Promise.all([
      nameChanged ? db.update("stockItems", base.id, { name: { ar: name.trim(), en: name.trim() } }) : null,
      pick.length ? setBaseOf(db, pick.map((id) => cc.itemById.get(id)!), base, ctx) : null,
      gone.length ? setBaseOf(db, gone, null, ctx) : null,
    ]);
    setPick([]); setOuts(new Set());
  }, base ? "اتحفظت التعديلات" : "اتعملت الخامة الأساسية");
  const del = () => base && run(async () => { await removeBase(db, base, members, ctx); onClose(); }, "اتحذفت الخامة الأساسية");
  const close = () => (dirty && !readOnly ? setAsk(true) : onClose());
  const toggleOut = (id: string) => setOuts((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <>
    <Dialog open onClose={close} size="xl" title={base ? `الخامة الأساسية: ${base.name.ar}` : "اضافة خامة أساسية"}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <div>{base && !readOnly ? <Button variant="danger-soft" icon={<Trash2 />} loading={busy} onClick={del}>حذف الخامة الأساسية</Button> : null}</div>
        <div className="flex gap-2"><Button variant="ghost" onClick={close}>إغلاق</Button>{readOnly ? null : <Button loading={busy} disabled={!canSave} onClick={() => void save()}>{base ? "حفظ التعديلات" : "حفظ"}</Button>}</div>
      </div>}>
      <fieldset disabled={readOnly} className="grid gap-4">
        <Input label="اسم الخامة الأساسية" placeholder="مثلاً: بطاطس مجمدة 9 مم" value={name} onChange={(e) => setName(e.target.value)} />
        <section className="grid gap-2">
          <h4 className="text-[14.5px] font-bold">مواد الخام تحتها</h4>
          {base ? <p className="text-[12.5px] text-muted">{OLD_FIRST}</p> : null}
          <ul className="grid gap-2">
            {members.map((m, k) => {
              const s = specOf(m, cc.lists);
              const gone = outs.has(m.id);
              return (
                <li key={m.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border px-3 py-2", gone ? "border-danger/40 bg-danger-soft/40" : k === 0 ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                  <button type="button" className={cn("min-w-0 flex-1 text-start", gone && "line-through opacity-60")} onClick={() => onOpenRaw(m)}>
                    <span className="block truncate text-[14.5px] font-bold">{m.name.ar}</span>
                    <span className="num block text-[12px] text-muted" dir="ltr">{fmtCode("raw", m.sku)}</span>
                  </button>
                  {gone ? <Badge tone="danger">هتطلع بعد الحفظ</Badge> : k === 0 ? <Badge tone="brass" icon={<ArrowDownToLine />}>عليها الدور بالصرف</Badge> : null}
                  <span className="num text-[13.5px]">{num(toLine(cc.viewOnHand(m.id), m))} {lineUnit(m).label}</span>
                  <span className="num text-[13px] text-muted">{money(mfgUnitPrice(s.lastPrice, s.perStorage))} / {s.mfgUnit}</span>
                  {readOnly ? null : <Button size="sm" variant="ghost" icon={gone ? undefined : <X />} onClick={() => toggleOut(m.id)}>{gone ? "رجّعها" : "طلّعها"}</Button>}
                </li>
              );
            })}
            {pick.map((id) => {
              const m = cc.itemById.get(id);
              if (!m) return null;
              return (
                <li key={id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-ok/60 bg-ok/5 px-3 py-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-bold">{m.name.ar}</span><span className="num block text-[12px] text-muted" dir="ltr">{fmtCode("raw", m.sku)}</span></span>
                  <Badge tone="ok">هتنضاف بعد الحفظ</Badge>
                  <span className="num text-[13.5px]">{num(toLine(cc.viewOnHand(m.id), m))} {lineUnit(m).label}</span>
                  {readOnly ? null : <Button size="sm" variant="ghost" icon={<X />} onClick={() => setPick((p) => p.filter((x) => x !== id))}>شيلها</Button>}
                </li>
              );
            })}
            {left ? null : <li className="text-[13px] text-danger">ما تحتها ولا مادة خام: اختار وحدة على الأقل من تحت.</li>}
          </ul>
        </section>
        {readOnly ? null : (
          <section className="grid gap-2">
            <h4 className="text-[14.5px] font-bold">{base ? "ضيف مواد خام" : "اختار مواد الخام اللي تحتها"}</h4>
            <Input icon={<Search />} placeholder="ابحث باسم مادة الخام أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
              {options.map((i) => <button key={i.id} type="button" onClick={() => setPick((p) => [...p, i.id])} className="min-h-9 rounded-xl border border-line bg-surface px-3 text-[13px] font-semibold hover:border-brass hover:bg-brass/10">{i.name.ar}</button>)}
              {options.length ? null : <p className="text-[13px] text-muted">{unit ? "مفيش مواد خام تانية بنفس الوحدة ومش تحت خامة أساسية." : "مفيش مواد خام."}</p>}
            </div>
            <p className="text-[12.5px] text-muted">اضغط على مادة الخام عشان تنزل فوق، وبعدين «{base ? "حفظ التعديلات" : "حفظ"}». الوصفات اللي فيها أي مادة خام منهم بتتحول لحالها للخامة الأساسية.</p>
          </section>
        )}
      </fieldset>
    </Dialog>
    <Dialog open={ask} onClose={() => setAsk(false)} size="sm" title="عندك تعديلات مش محفوظة"
      footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => { setAsk(false); onClose(); }}>إلغاء التعديلات</Button><Button disabled={!canSave} onClick={async () => { setAsk(false); if (await save() && base) onClose(); }}>حفظ التعديلات</Button></div>}>
      <p className="text-[14px]">تحفظ التعديلات قبل ما تقفل؟</p>
    </Dialog>
    </>
  );
}
