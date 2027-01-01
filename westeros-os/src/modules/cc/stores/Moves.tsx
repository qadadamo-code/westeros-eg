/** 2.2 الحركات المخزنية: the list of movements and adding one (opening balance, damage, transfer). */
import { storePath } from "./branchTree";
import { itemCode } from "@/lib/codes";
import { useLinkedStores } from "../finance/linkedStores";
import { useArea, useMay } from "../useAccess";
import { RawDialog } from "../catalog/RawMaterials";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Pencil, Plus, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { usePermCheck } from "../perms";
import { useDb, useLive } from "@/data/hooks";
import type { MoveKind, StockItem, StockMove } from "@/data/types";
import { uuid } from "@/lib/id";
import { applyMoves } from "@/modules/inventory/stock";
import { ItemPicker } from "@/modules/production/ui";
import { Badge, Button, Card, Dialog, EmptyState, Input, Select, Table, useToast, type Column } from "@/ui";
import { fmtAt, fromLocal, lineUnit, nowLocal, num, toBaseQty, toLine } from "../lib";
import { ExportButton, ReadOnly, StockLines, type QtyLine } from "../ui";
import { useCc, type Cc } from "../useCc";

type MoveType = "opening" | "damage" | "transfer";
const TYPE_LABEL: Record<MoveType, string> = { opening: "رصيد افتتاحي للمخزن", damage: "اتلاف", transfer: "نقل" };
export const KIND_LABEL: Partial<Record<MoveKind, string>> = {
  opening: "رصيد افتتاحي", receive: "شراء (دخول)", waste: "اتلاف", transfer_out: "نقل (خروج)", transfer_in: "نقل (دخول)", production_in: "تصنيع (ناتج)", production_out: "تصنيع (مكونات)", count_adjust: "تسوية جرد",
};

interface MoveGroup { key: string; no: number; kind: MoveKind; locationId: string; at: string; by: string | null; lines: StockMove[] }

export default function Moves() {
  const cc = useCc();
  const { can } = useSession();
  const area = useArea();
  // الفلاتر: نوع الحركة، المخزون، المخزن. They go to the database so the latest 300 matching moves are shown, not 300 then filtered
  const [kind, setKind] = useState<MoveKind | "">("");
  const [itemId, setItemId] = useState("");
  const [locId, setLocId] = useState("");
  // الأنواع اللي بتظهر هون بس (Saqr 2027-01-01 22:02: حركات البيع كانت تاكل الحد فحركات كتير ما بتبين)
  const where: { kind: MoveKind | MoveKind[]; itemId?: string | string[]; locationId?: string } = { kind: kind || (Object.keys(KIND_LABEL) as MoveKind[]) };
  // خامة أساسية (Saqr 2027-01-01): its moves are those of the raw materials under it
  if (itemId) {
    const it = cc.itemById.get(itemId);
    const kids = it?.spec?.base ? cc.raws.filter((r) => r.spec?.baseId === itemId).map((r) => r.id) : [];
    where.itemId = it?.spec?.base ? (kids.length ? kids : ["-"]) : itemId;
  }
  if (locId) where.locationId = locId;
  const [limit, setLimit] = useState(2000);
  const live = useLive("stockMoves", { where, orderBy: [{ field: "at", dir: "desc" }], limit });
  const moves = live.data;
  const [add, setAdd] = useState(false);
  const may = usePermCheck();
  const [fix, setFix] = useState<StockMove | null>(null);
  const rows = useMemo(() => { const br = new Map(cc.locations.map((l) => [l.id, l.branchId])); return moves.filter((m) => KIND_LABEL[m.kind] && cc.inView(br.get(m.locationId))); }, [moves, cc]);
  const picked = itemId ? cc.itemById.get(itemId) : undefined;
  const filtered = !!(kind || itemId || locId);
  const locById = useMemo(() => new Map(cc.locations.map((l) => [l.id, l])), [cc.locations]);
  const exportRows = () => groups.flatMap((g) => g.lines.map((m) => [g.no, ...lineRow(m)]));
  const lineRow = (m: StockMove) => {
    const it = cc.itemById.get(m.itemId);
    const l = locById.get(m.locationId);
    return [fmtAt(m.at), KIND_LABEL[m.kind] ?? "", l?.name.ar ?? "", l ? cc.branchName(l.branchId) : "", itemCode(it), it?.name.ar ?? "", it ? toLine(m.qty, it) : m.qty, it ? lineUnit(it).label : "", cc.memberById.get(m.by ?? "")?.name ?? ""];
  };
  // قائمة الحركات بالحركة مش بالصنف (Saqr 2027-01-01): one row per movement (its lines share a group), its items in a dialog
  const groups = useMemo(() => {
    const m = new Map<string, MoveGroup>();
    for (const x of rows) {
      const key = `${x.groupId || x.refId || `${x.at}|${x.by ?? ""}`}|${x.kind}|${x.locationId}`;
      const g = m.get(key);
      if (g) g.lines.push(x);
      else m.set(key, { key, no: 0, kind: x.kind, locationId: x.locationId, at: x.at, by: x.by, lines: [x] });
    }
    // رقم الحركة: counted from the oldest shown, so the list and the Excel lines carry the same number
    const out = [...m.values()];
    out.forEach((g, i) => { g.no = out.length - i; });
    return out;
  }, [rows]);
  const [open, setOpen] = useState<MoveGroup | null>(null);
  const [addTo, setAddTo] = useState<MoveGroup | null>(null);
  // بطاقة المادة الخام من اسمها (Saqr 2027-01-01): بصلاحية اضافة وتعديل مواد الخام
  const mayArea = useMay();
  const rawCard = can("inventory.manage") && (mayArea("catalog.raws", "add") || mayArea("catalog.raws", "edit"));
  const rawIds = useMemo(() => new Set(cc.raws.map((r) => r.id)), [cc.raws]);
  const [raw, setRaw] = useState<StockItem | null>(null);
  const columns: Column<MoveGroup>[] = [
    { key: "no", header: "رقم الحركة", cell: (g) => <span className="num font-semibold" dir="ltr">{g.no}</span> },
    { key: "at", header: "التاريخ والوقت", cell: (g) => <span className="num whitespace-nowrap text-[13px]">{fmtAt(g.at)}</span> },
    { key: "kind", header: "نوع الحركة", cell: (g) => <Badge tone={g.kind === "waste" ? "danger" : g.kind === "opening" ? "brass" : "info"} size="sm">{KIND_LABEL[g.kind]}</Badge> },
    { key: "loc", header: "المخزن", cell: (g) => { const l = locById.get(g.locationId); return l ? <span>{l.name.ar} <span className="text-[12.5px] text-muted">({cc.branchName(l.branchId)})</span></span> : "—"; } },
    { key: "items", header: "الأصناف", cell: (g) => perItem(g.lines).length === 1
      ? <span className="font-semibold">{cc.itemById.get(g.lines[0].itemId)?.name.ar ?? "—"} <span className="num text-muted" dir="ltr">{(() => { const it = cc.itemById.get(g.lines[0].itemId); return it ? `${num(toLine(g.lines[0].qty, it))} ${lineUnit(it).label}` : ""; })()}</span></span>
      : <span className="font-semibold">{perItem(g.lines).length} صنف <span className="text-[12.5px] font-normal text-muted">({g.lines.slice(0, 2).map((l) => cc.itemById.get(l.itemId)?.name.ar ?? "").join("، ")}{g.lines.length > 2 ? "…" : ""})</span></span> },
    { key: "by", header: "امين المخزن", hideOnMobile: true, cell: (g) => cc.memberById.get(g.by ?? "")?.name ?? "—" },
  ];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">قائمة الحركات المخزنية الحالية والسابقة</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton file="الحركات المخزنية" head={["رقم الحركة", "التاريخ والوقت", "نوع الحركة", "المخزن", "الفرع", "الكود", "المخزون", "الكمية", "وحدة الكمية", "امين المخزن"]} rows={exportRows} />
          {can("inventory.count") && area.add ? <Button icon={<Plus />} onClick={() => setAdd(true)}>اضافة حركة مخزنية</Button> : null}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="نوع الحركة" value={kind} onChange={(e) => setKind(e.target.value as MoveKind | "")} options={[{ value: "", label: "كل الأنواع" }, ...(Object.keys(KIND_LABEL) as MoveKind[]).map((k) => ({ value: k, label: KIND_LABEL[k]! }))]} />
        <div className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-ink-2">المخزون</span>
          {picked ? (
            <div className="flex h-11 items-center justify-between gap-2 rounded-xl border border-primary/60 bg-surface px-3">
              <span className="truncate font-semibold">{picked.name.ar} <span className="num text-[12.5px] text-muted" dir="ltr">{itemCode(picked)}</span></span>
              <button type="button" aria-label="إلغاء فلتر المخزون" className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink" onClick={() => setItemId("")}><X className="size-4" /></button>
            </div>
          ) : (
            <ItemPicker items={cc.all} onPick={(i) => setItemId(i.id)} placeholder="كل المخزون: اكتب الاسم أو الكود" />
          )}
        </div>
        <Select label="المخزن" value={locId} onChange={(e) => setLocId(e.target.value)} options={[{ value: "", label: "كل المخازن" }, ...cc.locations.filter((l) => cc.inView(l.branchId)).map((l) => ({ value: l.id, label: whName(cc, l) }))]} />
      </div>
      {filtered ? (
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <span>{`${groups.length} حركة مطابقة`}</span>
          <button type="button" className="font-semibold text-primary hover:underline" onClick={() => (setKind(""), setItemId(""), setLocId(""))}>مسح الفلاتر</button>
        </div>
      ) : null}
      <Card className="overflow-hidden">
        <Table columns={columns} rows={groups} rowKey={(g) => g.key} onRowClick={(g) => setOpen(g)} dense loading={live.loading} empty={<EmptyState compact icon={<ArrowLeftRight />} title={filtered ? "لا توجد حركات مطابقة للفلتر" : "لا توجد حركات مخزنية"} />} />
      </Card>
      {moves.length >= limit ? <div className="flex justify-center"><Button variant="secondary" loading={live.loading} onClick={() => setLimit((n) => n + 2000)}>عرض حركات أقدم</Button></div> : null}
      {add ? <MoveDialog cc={cc} onClose={() => setAdd(false)} /> : null}
      {raw ? <RawDialog key={raw.id} item={cc.itemById.get(raw.id) ?? raw} cc={cc} cats={cc.lists.rawCategories} readOnly={!mayArea("catalog.raws", "edit")} onClose={() => setRaw(null)} /> : null}
      {open ? (
        <Dialog open onClose={() => setOpen(null)} size="lg" title={`حركة ${open.no} · ${KIND_LABEL[open.kind] ?? "حركة"} · ${fmtAt(open.at)}`}>
          <p className="mb-3 text-[13.5px] text-muted">{(() => { const l = locById.get(open.locationId); return l ? whName(cc, l) : ""; })()} · {cc.memberById.get(open.by ?? "")?.name ?? "—"}</p>
          <Table dense rows={perItem(open.lines)} rowKey={(m) => m.id} columns={[
            { key: "code", header: "الكود", cell: (m) => <span className="num text-muted" dir="ltr">{itemCode(cc.itemById.get(m.itemId))}</span> },
            { key: "item", header: "المخزون", cell: (m) => { const it = cc.itemById.get(m.itemId); return rawCard && it && rawIds.has(it.id) ? <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => setRaw(it)}>{it.name.ar}</button> : <span className="font-semibold">{it?.name.ar ?? "—"}</span>; } },
            { key: "qty", header: "الكمية", align: "end", cell: (m) => { const it = cc.itemById.get(m.itemId); return it ? <span className="num" dir="ltr">{num(toLine(m.qty, it))}</span> : "—"; } },
            { key: "unit", header: "وحدة الكمية", cell: (m) => { const it = cc.itemById.get(m.itemId); return it ? <span className="text-muted">{lineUnit(it).label}</span> : "—"; } },
          ]} />
          {may("opening.stock") && open.kind === "opening" ? <div className="mt-3"><Button variant="secondary" icon={<Pencil />} onClick={() => { setAddTo(open); setOpen(null); }}>تعديل الحركة</Button></div> : null}
        </Dialog>
      ) : null}
      {addTo ? <EditOpening cc={cc} group={addTo} onClose={() => setAddTo(null)} /> : null}
      {fix ? <OpeningFix cc={cc} move={fix} onClose={() => setFix(null)} /> : null}
    </div>
  );
}

/** the warehouse with its branch: "مخزن التبريد (الفرع الرئيسي)" */
/** the warehouse name with the warehouse it sits under (شجرة المخازن) and its branch */
export const whName = (cc: Cc, l: { id?: string; name: { ar: string }; branchId: string }) => {
  const up = storePath(cc, l);
  return `${up.length ? `${up.join(" › ")} › ` : ""}${l.name.ar} (${cc.branchName(l.branchId)})`;
};

/** بطاقة المادة الخام من اسمها (Saqr 2027-01-01): بصلاحية اضافة وتعديل مواد الخام */
function useRawCard(cc: Cc) {
  const { can } = useSession();
  const mayArea = useMay();
  const allowed = can("inventory.manage") && (mayArea("catalog.raws", "add") || mayArea("catalog.raws", "edit"));
  const rawIds = useMemo(() => new Set(cc.raws.map((r) => r.id)), [cc.raws]);
  const [raw, setRaw] = useState<StockItem | null>(null);
  const opener = (it: StockItem) => (allowed && rawIds.has(it.id) ? () => setRaw(it) : null);
  const dialog = raw ? <RawDialog key={raw.id} item={cc.itemById.get(raw.id) ?? raw} cc={cc} cats={cc.lists.rawCategories} readOnly={!mayArea("catalog.raws", "edit")} onClose={() => setRaw(null)} /> : null;
  return { opener, dialog };
}

function MoveDialog({ cc, onClose }: { cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const may = usePermCheck();
  const types = (Object.keys(TYPE_LABEL) as MoveType[]).filter((t) => t !== "opening" || may("opening.stock"));
  const [at, setAt] = useState(nowLocal);
  const [type, setType] = useState<MoveType>(() => (may("opening.stock") ? "opening" : "damage"));
  const [from, setFrom] = useState(cc.viewWarehouses[0]?.id ?? "");
  const [to, setTo] = useState("");
  const [lines, setLines] = useState<QtyLine[]>([]);
  const [busy, setBusy] = useState(false);
  const loc = cc.viewWarehouses.find((l) => l.id === from);
  // *** المخزن فيه اصناف حسب نوعه
  const items = useMemo(() => (loc ? cc.all.filter((i) => i.active && cc.fits(loc, i)) : []), [cc, loc]);
  const good = lines.filter((l) => l.qty > 0);
  const short = type !== "opening" ? good.find((l) => { const it = cc.itemById.get(l.itemId); return it && toBaseQty(l.qty, it) > cc.onHand(l.itemId, from) + 1e-6; }) : undefined;
  // الربط الخاص (Saqr 12-09): a tied item enters (رصيد أول / تحويل) only its own warehouse
  const tiedOf = useLinkedStores();
  const target = type === "transfer" ? to : type === "opening" ? from : "";
  const misplaced = target ? good.find((l) => { const t = tiedOf(cc.itemById.get(l.itemId)); return t && !t.includes(target); }) : undefined;
  const valid = !!loc && good.length > 0 && !short && !misplaced && (type !== "transfer" || (!!to && to !== from));
  const save = async () => {
    if (!loc) return;
    setBusy(true);
    try {
      const when = fromLocal(at);
      const groupId = uuid();
      const base = good.map((l) => ({ itemId: l.itemId, qty: toBaseQty(l.qty, cc.itemById.get(l.itemId)!) }));
      if (type === "opening") {
        await applyMoves(db, base.map((l) => ({ itemId: l.itemId, locationId: from, branchId: loc.branchId, kind: "opening" as const, qty: l.qty, value: Math.round(l.qty * (cc.itemById.get(l.itemId)?.lastCost ?? 0)), groupId, refType: "opening", refId: groupId, at: when })));
      } else if (type === "damage") {
        await applyMoves(db, base.map((l) => ({ itemId: l.itemId, locationId: from, branchId: loc.branchId, kind: "waste" as const, qty: -l.qty, reason: "other" as const, groupId, refType: "waste", refId: groupId, at: when })));
      } else {
        const dest = cc.warehouses.find((l) => l.id === to)!;
        const out = await applyMoves(db, base.map((l) => ({ itemId: l.itemId, locationId: from, branchId: loc.branchId, kind: "transfer_out" as const, qty: -l.qty, groupId, refType: "transfer", refId: groupId, at: when })));
        await applyMoves(db, base.map((l) => ({ itemId: l.itemId, locationId: to, branchId: dest.branchId, kind: "transfer_in" as const, qty: l.qty, value: Math.abs(out.find((m) => m.itemId === l.itemId)?.value ?? 0), groupId, refType: "transfer", refId: groupId, at: when })));
      }
      toast({ tone: "success", title: "تم تسجيل الحركة المخزنية" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const card = useRawCard(cc);
  return (
    <Dialog open onClose={onClose} size="xl" title="اضافة حركة مخزنية"
      footer={<div className="flex items-center justify-end gap-2">{short ? <span className="me-auto text-[13px] text-danger">الكمية أكبر من المتوفر في المخزن</span> : misplaced ? <span className="me-auto text-[13px] text-danger">«{cc.itemById.get(misplaced.itemId)?.name.ar}» مربوط بمخزن تاني في الربط الخاص (الحسابات)</span> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!valid} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="التاريخ والوقت" type="datetime-local" dir="ltr" value={at} onChange={(e) => setAt(e.target.value)} />
          <Select label="نوع الحركة" value={type} onChange={(e) => setType(e.target.value as MoveType)} options={types.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
          <Select label={type === "transfer" ? "من مخزن" : "المخزن"} value={from} onChange={(e) => (setFrom(e.target.value), setLines([]))} options={cc.viewWarehouses.map((l) => ({ value: l.id, label: whName(cc, l) }))} />
          {type === "transfer" ? <Select label="الى مخزن" value={to} onChange={(e) => setTo(e.target.value)} options={[{ value: "", label: "اختر المخزن" }, ...cc.warehouses.filter((l) => l.id !== from).map((l) => ({ value: l.id, label: whName(cc, l) }))]} /> : null}
          <ReadOnly label="اسم امين المخزن">{cc.staff?.name ?? "—"}</ReadOnly>
        </div>
        <div className="grid gap-2">
          <h3 className="text-[14.5px] font-bold">اختيار المخزون</h3>
          <StockLines onOpen={card.opener} items={items} itemById={cc.itemById} lines={lines} onChange={setLines} available={(id) => cc.onHand(id, from)} qtyLabel="الكمية المراد تحريكها" placeholder="أضف مخزون من مواد الخام أو المنتجات المصنعة: اكتب الاسم أو الكود" />
        </div>
      </div>
      {card.dialog}
    </Dialog>
  );
}

/** تعديل رصيد أول المدة للمخزن (Saqr 2027-01-01): the new total for the item in this warehouse; the difference is posted
 *  as another opening move at the same unit value, so the stock account and the opening balances account stay right */
function OpeningFix({ cc, move, onClose }: { cc: Cc; move: StockMove; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const it = cc.itemById.get(move.itemId);
  const loc = cc.locations.find((l) => l.id === move.locationId);
  const all = useLive("stockMoves", { where: { kind: "opening", itemId: move.itemId, locationId: move.locationId } });
  const total = all.data.reduce((a, m) => a + m.qty, 0);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const unitValue = move.qty ? move.value / move.qty : it?.lastCost ?? 0;
  const next = it && qty.trim() !== "" ? toBaseQty(Number(qty) || 0, it) : null;
  const diff = next == null ? 0 : Math.round((next - total) * 1000) / 1000;
  const save = async () => {
    if (!it || !loc || next == null || !diff) return onClose();
    setBusy(true);
    try {
      // stays inside the same movement (Saqr 2027-01-01)
      const groupId = move.groupId ?? uuid();
      await applyMoves(db, [{ itemId: it.id, locationId: loc.id, branchId: loc.branchId, kind: "opening", qty: diff, value: Math.round(diff * unitValue), groupId, refType: "opening", refId: move.refId ?? groupId, at: move.at }]);
      toast({ tone: "success", title: "تم تعديل رصيد أول المدة" });
      onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={`تعديل رصيد أول المدة: ${it?.name.ar ?? ""}`}
      footer={<div className="flex items-center justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={next == null || next < 0 || all.loading} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3">
        <ReadOnly label="المخزن">{loc ? whName(cc, loc) : "—"}</ReadOnly>
        <ReadOnly label="رصيد أول المدة الحالي (مجموع حركاته)">{it ? `${num(toLine(total, it))} ${lineUnit(it).label}` : "—"}</ReadOnly>
        <Input label={`رصيد أول المدة الصحيح${it ? ` (${lineUnit(it).label})` : ""}`} dir="ltr" inputMode="decimal" autoFocus value={qty} onChange={(e) => setQty(e.target.value)}
          hint={next != null && it ? (diff ? `بيتسجل فرق ${diff > 0 ? "+" : ""}${num(toLine(diff, it))} ${lineUnit(it).label} كرصيد افتتاحي بنفس سعر الوحدة` : "نفس الرصيد الحالي") : "اكتب الكمية الصحيحة كاملة، مش الفرق"} />
      </div>
    </Dialog>
  );
}

/** one line per item: an opening movement fixed later holds the fix as another line of the same item */
function perItem(lines: StockMove[]): StockMove[] {
  const m = new Map<string, StockMove>();
  for (const l of lines) { const x = m.get(l.itemId); m.set(l.itemId, x ? { ...x, qty: x.qty + l.qty, value: x.value + l.value } : l); }
  return [...m.values()].filter((l) => Math.abs(l.qty) > 1e-9 || lines.length === 1);
}

/** تعديل حركة رصيد افتتاحي زي التسجيل بالظبط (Saqr 2027-01-01): the same item table, prefilled; saving posts only the
 *  differences inside the same movement (same number, warehouse and time), so nothing already posted is rewritten */
function EditOpening({ cc, group, onClose }: { cc: Cc; group: MoveGroup; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const loc = cc.locations.find((l) => l.id === group.locationId);
  const before = useMemo(() => perItem(group.lines), [group]);
  const [lines, setLines] = useState<QtyLine[]>(() => before.map((m) => { const it = cc.itemById.get(m.itemId); return { itemId: m.itemId, qty: it ? toLine(m.qty, it) : m.qty }; }));
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => (loc ? cc.all.filter((i) => i.active && cc.fits(loc, i)) : []), [cc, loc]);
  const save = async () => {
    if (!loc) return;
    setBusy(true);
    try {
      const g0 = group.lines[0];
      const groupId = g0.groupId ?? uuid();
      const old = new Map(before.map((m) => [m.itemId, m]));
      const now = new Map(lines.filter((l) => l.qty >= 0).map((l) => [l.itemId, toBaseQty(l.qty, cc.itemById.get(l.itemId)!)]));
      const ids = new Set([...old.keys(), ...now.keys()]);
      const moves = [...ids].flatMap((id) => {
        const was = old.get(id);
        const diff = Math.round(((now.get(id) ?? 0) - (was?.qty ?? 0)) * 1000) / 1000;
        if (!diff) return [];
        const unit = was && was.qty ? was.value / was.qty : cc.itemById.get(id)?.lastCost ?? 0;
        return [{ itemId: id, locationId: loc.id, branchId: loc.branchId, kind: "opening" as const, qty: diff, value: Math.round(diff * unit), groupId, refType: "opening", refId: g0.refId ?? groupId, at: group.at }];
      });
      if (moves.length) await applyMoves(db, moves);
      toast({ tone: "success", title: moves.length ? "تم تعديل الحركة" : "ما في تغيير" });
      onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) }); } finally { setBusy(false); }
  };
  const card = useRawCard(cc);
  return (
    <Dialog open onClose={onClose} size="xl" title={`تعديل حركة ${group.no}: رصيد افتتاحي للمخزن`}
      footer={<div className="flex items-center justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ التعديل</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <ReadOnly label="التاريخ والوقت">{fmtAt(group.at)}</ReadOnly>
          <ReadOnly label="نوع الحركة">{TYPE_LABEL.opening}</ReadOnly>
          <ReadOnly label="المخزن">{loc ? whName(cc, loc) : "—"}</ReadOnly>
          <ReadOnly label="اسم امين المخزن">{cc.memberById.get(group.by ?? "")?.name ?? "—"}</ReadOnly>
        </div>
        <div className="grid gap-2">
          <h3 className="text-[14.5px] font-bold">اختيار المخزون</h3>
          <StockLines onOpen={card.opener} items={items} itemById={cc.itemById} lines={lines} onChange={setLines} qtyLabel="الكمية" placeholder="أضف مخزون من مواد الخام أو المنتجات" />
          <p className="text-[12.5px] text-muted">عدّل الكميات، أضف أصناف، أو احذف صنف من الجدول. بيتسجل الفرق بس جوا نفس الحركة.</p>
        </div>
      </div>
      {card.dialog}
    </Dialog>
  );
}
