/**
 * 2.1 المخازن: the list of warehouses with edit and delete; opening one shows its data and what it holds now
 * (the products, the quantity with its unit, and when each last moved), with an Excel export.
 */
import { fmtCode, itemCode } from "@/lib/codes";
import { useArea } from "../useAccess";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronDown, ChevronLeft, ExternalLink, Pencil, Plus, Printer, Store, Trash2, Warehouse } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { useDialogChanges } from "../Drafts";
import type { Branch, StorageLocation } from "@/data/types";
import { Button, Card, Dialog, EmptyState, IconButton, Input, Select, Table, Textarea, useToast, type Column } from "@/ui";
import { fmtAt, lineUnit, num, storeTypeOptions, storeTemp, storeType, storeTypeName, toLine } from "../lib";
import { ExportButton, ReadOnly } from "../ui";
import { useCc, type Cc } from "../useCc";
import { branchRows, GroupIcon, TreeName, useSaveLists, type BranchGroup } from "./branchTree";
import { StoreTypeIcon } from "./StoreTypeIcon";
import { printWarehouseCards, type CardCtx } from "./warehouseCard";

const cardCtx = (cc: Cc): CardCtx => ({ note: (id) => cc.lists.storeNotes?.[id] ?? "", branchName: cc.branchName, keeperName: (id) => cc.memberById.get(id ?? "")?.name ?? "—", ranges: cc.lists.tempRanges, times: cc.lists.tempTimes });

export default function Warehouses() {
  const cc = useCc();
  const { can } = useSession();
  const nav = useNavigate();
  const [edit, setEdit] = useState<StorageLocation | "new" | null>(null);
  const [show, setShow] = useState<StorageLocation | null>(null);
  const [del, setDel] = useState<StorageLocation | null>(null);
  const [move, setMove] = useState<StorageLocation | null>(null);
  const manage = can("inventory.manage");
  const area = useArea();
  const nextCode = Math.max(0, ...cc.locations.map((l) => l.code ?? 0)) + 1;
  // شجرة المخازن (Saqr 2026-12-14): تسميات بس (دولة، محافظة…) وآخر تسمية الفرع، وتحت الفرع المخازن اللي بتقبل حركات.
  // من غير رفوف، ومن غير مخزن جوه مخزن، ومن غير مستويات جوه الفرع
  const allRows = useMemo(() => treeRows(cc), [cc]);
  // تضييق وتوسيع الشجرة (Saqr 2026-12-23): محفوظ على الجهاز
  const [shut, setShut] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem("westeros.storeTreeShut") ?? "[]") as string[]); } catch { return new Set(); } });
  useEffect(() => { try { localStorage.setItem("westeros.storeTreeShut", JSON.stringify([...shut])); } catch { /* */ } }, [shut]);
  const toggle = (k: string) => setShut((x) => { const n = new Set(x); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const parents = useMemo(() => new Set(allRows.flatMap((r) => r.anc)), [allRows]);
  const rows = useMemo(() => allRows.filter((r) => !r.anc.some((a) => shut.has(a))), [allRows, shut]);
  const db = useDb();
  const { toast } = useToast();
  /** يحرّك المخزن خطوة لفوق أو لتحت جوه فرعه ويعيد ترقيم ترتيب مخازن الفرع */
  const shift = async (l: StorageLocation, dir: -1 | 1) => {
    const list = byOrder(cc.warehouses.filter((x) => x.branchId === l.branchId));
    const i = list.findIndex((x) => x.id === l.id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    try {
      for (const [k, x] of list.entries()) if ((x.sort ?? 0) !== k + 1) await db.update("storageLocations", x.id, { sort: k + 1 });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الترتيب", description: String((e as Error).message ?? e) });
    }
  };
  const dash = <span className="text-muted">—</span>;
  const columns: Column<TreeRow>[] = [
    { key: "code", header: "كود المخزن", cell: ({ loc: l }) => <span className="num text-muted">{fmtCode("warehouse", l?.code)}</span> },
    { key: "name", header: "الشجرة", cell: (r) => (
      <span className="inline-flex items-start gap-1">
      {!r.loc && parents.has(r.key) ? <button type="button" aria-label={shut.has(r.key) ? "وسّع" : "ضيّق"} onClick={(e) => { e.stopPropagation(); toggle(r.key); }} className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-3 hover:text-ink">{shut.has(r.key) ? <ChevronLeft className="size-4" /> : <ChevronDown className="size-4" />}</button> : <span className="size-5 shrink-0" />}
      <TreeName depth={r.depth} path="" icon={r.loc ? <StoreTypeIcon type={r.loc.type} /> : r.branch ? <Store /> : <GroupIcon />}>
        {r.loc ? <>{r.loc.name.ar}{cc.lists.storeNotes?.[r.loc.id] ? <span className="block text-[12px] font-normal text-muted">{cc.lists.storeNotes[r.loc.id]}</span> : null}</> : r.branch ? <>{r.branch.name.ar} <span className="text-[11.5px] font-normal text-muted">(فرع · {r.count} مخزن)</span></> : <>{r.group!.name} <span className="text-[11.5px] font-normal text-muted">(تسمية)</span></>}
      </TreeName>
      </span>
    ) },
    { key: "type", header: "نوع المخزن", cell: ({ loc: l }) => (!l ? null : storeType(l.type) ? <span className="inline-flex items-center gap-1.5"><StoreTypeIcon type={l.type} className="size-3.5" />{`${storeTypeName(l.type)}${storeType(l.type)!.temp != null ? ` ${storeTemp(l.type)}` : ""}`}</span> : <span className="text-warn">غير محدد</span>) },
    { key: "address", header: "عنوان المخزن", hideOnMobile: true, cell: ({ loc: l }) => (l ? l.address || dash : null) },
    { key: "map", header: "موقع المخزن", hideOnMobile: true, cell: ({ loc: l }) => (!l ? null : l.mapUrl ? <a className="inline-flex items-center gap-1 font-semibold text-primary" href={l.mapUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>لوكيشن <ExternalLink className="size-3.5" /></a> : dash) },
    { key: "keeper", header: "امين المخزن", hideOnMobile: true, cell: ({ loc: l }) => (l ? cc.memberById.get(l.keeperId ?? "")?.name ?? "—" : null) },
    ...(manage && (area.edit || area.delete)
      ? [{ key: "act", header: "", align: "end" as const, cell: (r: TreeRow) => (r.loc ? (
          <span className="inline-flex gap-2" onClick={(e) => e.stopPropagation()}>
            {area.edit ? <IconButton size="sm" variant="outline" label="لفوق" onClick={() => void shift(r.loc!, -1)}><ArrowUp /></IconButton> : null}
            {area.edit ? <IconButton size="sm" variant="outline" label="لتحت" onClick={() => void shift(r.loc!, 1)}><ArrowDown /></IconButton> : null}
            {area.edit ? <Button size="sm" variant="outline" icon={<Pencil className="size-4" />} onClick={() => setEdit(r.loc!)}>تعديل</Button> : null}
            {area.edit && cc.branches.length > 1 ? <Button size="sm" variant="outline" icon={<ArrowLeftRight className="size-4" />} onClick={() => setMove(r.loc!)}>نقل لفرع</Button> : null}
            {area.delete ? <Button size="sm" variant="outline" className="text-danger" icon={<Trash2 className="size-4" />} onClick={() => setDel(r.loc!)}>حذف</Button> : null}
          </span>
        ) : null) }]
      : []),
  ];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">شجرة المخازن</h2>
        <div className="flex flex-wrap gap-2">
          {parents.size ? <Button variant="ghost" icon={shut.size ? <ChevronDown /> : <ChevronLeft />} onClick={() => setShut(shut.size ? new Set() : new Set(parents))}>{shut.size ? "وسّع الكل" : "ضيّق الكل"}</Button> : null}
          <Button variant="secondary" icon={<GroupIcon />} onClick={() => nav("/stores/branches")}>التسميات والفروع</Button>
          {cc.warehouses.length ? <PrintCards list={cc.warehouses} cc={cc} label="اطبع كروت المخازن" /> : null}
          {manage && area.add ? <Button icon={<Plus />} onClick={() => setEdit("new")}>انشاء مخزن</Button> : null}
        </div>
      </div>
      <p className="-mt-2 text-[13px] text-muted">التسميات (دولة، محافظة، منطقة…) أسماء بس وما بتقبل حركات، وآخر تسمية هي الفرع. تحت كل فرع مخازنه، وهي بس اللي بتقبل حركات. التسميات والفروع بتتعمل من «التسميات والفروع».</p>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={rows} rowKey={(r) => r.key} onRowClick={(r) => (r.loc ? setShow(r.loc) : undefined)} empty={<EmptyState compact icon={<Warehouse />} title="لا توجد مخازن" />} />
      </Card>
      {edit ? <WarehouseDialog key={edit === "new" ? "new" : edit.id} row={edit === "new" ? null : edit} code={edit === "new" ? nextCode : (edit.code ?? nextCode)} cc={cc} onClose={() => setEdit(null)} /> : null}
      {show ? <WarehouseView key={show.id} row={cc.locations.find((l) => l.id === show.id) ?? show} cc={cc} onClose={() => setShow(null)} /> : null}
      {del ? <DeleteDialog row={del} cc={cc} onClose={() => setDel(null)} /> : null}
      {move ? <MoveDialog row={move} cc={cc} onClose={() => setMove(null)} /> : null}
    </div>
  );
}

/** ترتيب المخازن جوه الفرع (Saqr 2026-12-23): بالترتيب اللي اتحدد، وبعده الكود */
const byOrder = (l: StorageLocation[]) => [...l].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.code ?? 0) - (b.code ?? 0));
interface TreeRow { key: string; depth: number; anc: string[]; group?: BranchGroup; branch?: Branch; loc?: StorageLocation; count?: number }
/** التسميات ← الفرع ← مخازنه، بنفس ترتيب شجرة الفروع (التسميات اللي ما تحتها فرع في المعروض بتختفي) */
function treeRows(cc: Cc): TreeRow[] {
  // كل الفروع ومخازنها، مش الفرع المعروض بس (Saqr 2026-12-15 17:12: الفروع مش ظاهرة في شجرة المخازن)
  const list = cc.warehouses;
  const base = branchRows(cc);
  const shown = new Set(base.filter((r) => r.branch).flatMap((r) => [...r.path, r.key]));
  const out: TreeRow[] = [];
  for (const r of base) {
    if (!shown.has(r.key)) continue;
    if (r.group) { out.push({ key: r.key, depth: r.depth, anc: r.path, group: r.group }); continue; }
    const mine = byOrder(list.filter((l) => l.branchId === r.branch!.id));
    out.push({ key: r.key, depth: r.depth, anc: r.path, branch: r.branch, count: mine.length });
    for (const l of mine) out.push({ key: l.id, depth: r.depth + 1, anc: [...r.path, r.key], loc: l });
  }
  return out;
}

function WarehouseDialog({ row, code, cc, onClose }: { row: StorageLocation | null; code: number; cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const saveLists = useSaveLists(cc);
  const [note, setNote] = useState(row ? cc.lists.storeNotes?.[row.id] ?? "" : "");
  const [d, setD] = useState({ name: row?.name.ar ?? "", address: row?.address ?? "", mapUrl: row?.mapUrl ?? "", type: storeType(row?.type)?.id ?? "", keeperId: row?.keeperId ?? "", branchId: row?.branchId ?? (cc.branchById.has(cc.branchId) ? cc.branchId : cc.branches[0]?.id ?? "") });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const fields = { name: { ar: d.name.trim(), en: row?.name.en && row.name.en !== row.name.ar ? row.name.en : d.name.trim() }, address: d.address.trim(), mapUrl: d.mapUrl.trim(), type: d.type, keeperId: d.keeperId || null, code, branchId: d.branchId };
      let id = row?.id ?? "";
      if (row) {
        await db.update("storageLocations", row.id, fields);
        // what the warehouse holds follows it to its branch
        if (row.branchId !== d.branchId) {
          for (const l of cc.levels.filter((x) => x.locationId === row.id)) await db.update("stockLevels", l.id, { branchId: d.branchId });
        }
      } else id = (await db.insert("storageLocations", { ...fields, kind: "store", sort: code, active: true })).id;
      const notes = { ...(cc.lists.storeNotes ?? {}) };
      if (note.trim()) notes[id] = note.trim(); else delete notes[id];
      if ((cc.lists.storeNotes?.[id] ?? "") !== (notes[id] ?? "")) await saveLists({ storeNotes: notes });
      toast({ tone: "success", title: "تم حفظ المخزن" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const ask = useDialogChanges({ "اسم المخزن": d.name, الفرع: d.branchId, "نوع المخزن": d.type, العنوان: d.address, "اللوكيشن": d.mapUrl, "امين المخزن": d.keeperId, الوصف: note }, () => (d.name.trim() && d.type && d.branchId ? save() : undefined), onClose);
  return (
    <Dialog open onClose={ask.close} size="lg" title={row ? "تعديل مخزن" : "انشاء مخزن"}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={ask.close}>إلغاء</Button><Button loading={busy} disabled={!d.name.trim() || !d.type || !d.branchId} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="اسم المخزن" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <ReadOnly label="كود المخزن (ترقيم تلقائي)"><span className="num">{fmtCode("warehouse", code)}</span></ReadOnly>
        <Select label="الفرع الموجود فيه المخزن" value={d.branchId} onChange={(e) => setD({ ...d, branchId: e.target.value })} options={cc.branches.length ? cc.branches.map((b) => ({ value: b.id, label: b.name.ar })) : [{ value: "", label: "لا يوجد فرع" }]} />
        <Select label="نوع المخزن" value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })} options={[...(d.type ? [] : [{ value: "", label: "اختر نوع المخزن" }]), ...storeTypeOptions()]} />
        <Input label="عنوان المخزن" value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} />
        <Input label="موقع المخزن (لينك لوكيشن)" dir="ltr" placeholder="https://maps.google.com/…" value={d.mapUrl} onChange={(e) => setD({ ...d, mapUrl: e.target.value })} />
        <div className="sm:col-span-2"><Textarea label="وصف المخزن (بيظهر تحت اسمه في الشجرة والكرت)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <Select label="امين المخزن" value={d.keeperId} onChange={(e) => setD({ ...d, keeperId: e.target.value })} options={[{ value: "", label: "اختر من المستخدمين" }, ...cc.members.map((m) => ({ value: m.id, label: m.name }))]} />
      </div>
      {ask.el}
    </Dialog>
  );
}

/** بيانات المخزن وجدول رصيده */
function WarehouseView({ row, cc, onClose }: { row: StorageLocation; cc: Cc; onClose: () => void }) {
  // the newest move of every item in this warehouse
  const moves = useLive("stockMoves", { where: { locationId: row.id }, orderBy: [{ field: "at", dir: "desc" }], limit: 2000 }).data;
  const last = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of moves) if (!m.has(x.itemId)) m.set(x.itemId, x.at);
    return m;
  }, [moves]);
  const rows = useMemo(
    () => cc.levels.filter((l) => l.locationId === row.id && l.qty !== 0).map((l) => ({ level: l, item: cc.itemById.get(l.itemId) })).filter((x) => x.item).sort((a, b) => a.item!.sku.localeCompare(b.item!.sku, "en", { numeric: true })),
    [cc.levels, cc.itemById, row.id],
  );
  const info: [string, React.ReactNode][] = [
    ["كود المخزن", <span className="num">{fmtCode("warehouse", row.code) || "—"}</span>],
    ...(cc.lists.storeNotes?.[row.id] ? [["الوصف", cc.lists.storeNotes[row.id]] as [string, React.ReactNode]] : []),
    ["الفرع", cc.branchName(row.branchId)],
    ["نوع المخزن", <span className="inline-flex items-center gap-1.5"><StoreTypeIcon type={row.type} className="size-3.5" />{storeTypeName(row.type)}</span>],
    ["درجة الحرارة", <span className="num" dir="ltr">{storeTemp(row.type)}</span>],
    ["امين المخزن", cc.memberById.get(row.keeperId ?? "")?.name ?? "—"],
    ["عنوان المخزن", row.address || "—"],
    ["موقع المخزن", row.mapUrl ? <a className="inline-flex items-center gap-1 font-semibold text-primary" href={row.mapUrl} target="_blank" rel="noreferrer">لوكيشن <ExternalLink className="size-3.5" /></a> : "—"],
  ];
  return (
    <Dialog open onClose={onClose} size="xl" title={row.name.ar} footer={<div className="flex justify-end gap-2"><PrintCards list={[row]} cc={cc} label="اطبع كرت المخزن" /><Button onClick={onClose}>إغلاق</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-x-6 gap-y-1.5 rounded-2xl border border-line bg-surface-2 p-4 text-[13.5px] sm:grid-cols-2">
          {info.map(([k, v]) => <p key={k} className="flex justify-between gap-3"><span className="text-muted">{k}</span><span className="font-semibold">{v}</span></p>)}
        </div>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-bold">رصيد المخزن <span className="num text-muted">({rows.length})</span></h3>
          <ExportButton size="sm" file={`رصيد ${row.name.ar}`} head={["الكود", "المنتج", "الكمية", "وحدة الكمية", "تاريخ ووقت اخر حركة"]} rows={() => rows.map(({ level, item }) => [itemCode(item), item!.name.ar, toLine(level.qty, item!), lineUnit(item!).label, last.get(level.itemId) ? fmtAt(last.get(level.itemId)!) : ""])} />
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[560px] text-[14px]">
            <thead className="bg-surface-2 text-[12.5px] text-muted"><tr><th className="px-3 py-2 text-start font-semibold">الكود</th><th className="px-3 py-2 text-start font-semibold">المنتج</th><th className="px-3 py-2 text-end font-semibold">الكمية</th><th className="px-3 py-2 text-start font-semibold">وحدة الكمية</th><th className="px-3 py-2 text-start font-semibold">تاريخ ووقت اخر حركة</th></tr></thead>
            <tbody>
              {rows.map(({ level, item }) => (
                <tr key={level.id} className="border-t border-line">
                  <td className="num px-3 py-2 text-muted" dir="ltr">{itemCode(item)}</td>
                  <td className="px-3 py-2 font-semibold">{item!.name.ar}</td>
                  <td className="num px-3 py-2 text-end" dir="ltr">{num(toLine(level.qty, item!))}</td>
                  <td className="px-3 py-2 text-muted">{lineUnit(item!).label}</td>
                  <td className="num px-3 py-2 text-[13px] whitespace-nowrap">{last.get(level.itemId) ? fmtAt(last.get(level.itemId)!) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length ? null : <p className="px-3 py-6 text-center text-[14px] text-muted">المخزن فاضي</p>}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * حذف مخزن: a warehouse that holds stock stays. One that has movements leaves the list and its movements stay in
 * the records; one that was never used is removed. Both can be taken back from السجل والاسترجاع.
 */
function DeleteDialog({ row, cc, onClose }: { row: StorageLocation; cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState<boolean | null>(null);
  const stock = cc.levels.filter((l) => l.locationId === row.id && l.qty !== 0).length;
  useEffect(() => {
    let live = true;
    void (async () => {
      const moved = (await db.list("stockMoves", { where: { locationId: row.id }, limit: 1 })).length > 0;
      const asked = (await db.list("stockRequests")).some((r) => r.branchLocationId === row.id || r.toLocationId === row.id || r.lines.some((l) => l.locationId === row.id || l.toLocationId === row.id));
      const counted = (await db.list("stockCounts", { where: { locationId: row.id }, limit: 1 })).length > 0;
      if (live) setUsed(moved || asked || counted || cc.prod.settings?.productLocationId === row.id || cc.levels.some((l) => l.locationId === row.id));
    })().catch(() => live && setUsed(true));
    return () => { live = false; };
  }, [db, row.id, cc.levels, cc.prod.settings]);
  const remove = async () => {
    setBusy(true);
    try {
      if (used) await db.update("storageLocations", row.id, { active: false });
      else await db.remove("storageLocations", row.id).catch(() => db.update("storageLocations", row.id, { active: false }));
      toast({ tone: "success", title: `تم حذف ${row.name.ar}` });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحذف", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} size="sm" title={stock ? `${row.name.ar} فيه رصيد` : `حذف ${row.name.ar}؟`}
      description={stock ? `المخزن فيه ${stock} صنف له رصيد. انقل الرصيد لمخزن تاني أو سجله اتلاف أولاً، وبعدها احذف المخزن.` : used ? "المخزن عليه حركات: هيتشال من قائمة المخازن وتفضل حركاته في السجل. تقدر ترجع عن الحذف من السجل والاسترجاع." : "المخزن هيتحذف. تقدر ترجع عن الحذف من السجل والاسترجاع."}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={onClose}>{stock ? "تمام" : "إلغاء"}</Button>{stock ? null : <Button variant="danger" loading={busy} disabled={used === null} icon={<Trash2 />} onClick={remove}>حذف المخزن</Button>}</div>}>
      {null}
    </Dialog>
  );
}

/** نقل المخزن لفرع تاني (Saqr 2026-12-15 17:12): المخزن بكل رصيده بيروح للفرع الجديد، والحركات القديمة زي ما هي */
function MoveDialog({ row, cc, onClose }: { row: StorageLocation; cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const others = cc.branches.filter((b) => b.id !== row.branchId);
  const [to, setTo] = useState(others[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const held = cc.levels.filter((x) => x.locationId === row.id && x.qty !== 0).length;
  const save = async () => {
    setBusy(true);
    try {
      await db.update("storageLocations", row.id, { branchId: to });
      const levels = (await db.list("stockLevels")).filter((x) => x.locationId === row.id);
      for (const l of levels) await db.update("stockLevels", l.id, { branchId: to });
      toast({ tone: "success", title: `اتنقل «${row.name.ar}» لفرع ${cc.branchName(to)}` });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر النقل", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={`نقل «${row.name.ar}» لفرع تاني`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!to} icon={<ArrowLeftRight className="size-4" />} onClick={save}>نقل</Button></div>}>
      <div className="grid gap-3">
        <ReadOnly label="الفرع الحالي">{cc.branchName(row.branchId)}</ReadOnly>
        <Select label="ينتقل لفرع" value={to} onChange={(e) => setTo(e.target.value)} options={others.map((b) => ({ value: b.id, label: b.name.ar }))} />
        <p className="text-[13px] text-muted">{held ? `الرصيد اللي جواه (${held} صنف) بينتقل معاه.` : "المخزن فاضي."} الحركات القديمة بتفضل مسجلة على الفرع اللي حصلت فيه.</p>
      </div>
    </Dialog>
  );
}

/** اطبع الكرت: A6 (كرت صغير) أو A4 (صفحة كاملة)، والاختيار بيتحفظ على الجهاز (Saqr 2026-12-23) */
function PrintCards({ list, cc, label }: { list: StorageLocation[]; cc: Cc; label: string }) {
  const [open, setOpen] = useState(false);
  const go = (paper: "A6" | "A4") => {
    try { localStorage.setItem("westeros.cardPaper", paper); } catch { /* private mode */ }
    setOpen(false);
    printWarehouseCards(list, cardCtx(cc), paper);
  };
  let last = "A4";
  try { last = localStorage.getItem("westeros.cardPaper") ?? "A4"; } catch { /* private mode */ }
  return (
    <>
      <Button variant="secondary" icon={<Printer />} onClick={() => setOpen(true)}>{label}</Button>
      {open ? (
        <Dialog open onClose={() => setOpen(false)} size="sm" title="مقاس الورق" description="اختار نفس الورق اللي بالطابعة">
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant={last === "A4" ? "primary" : "secondary"} onClick={() => go("A4")}>A4<span className="block text-[12px] font-normal opacity-80">صفحة كاملة</span></Button>
            <Button size="lg" variant={last === "A6" ? "primary" : "secondary"} onClick={() => go("A6")}>A6<span className="block text-[12px] font-normal opacity-80">كرت صغير</span></Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
