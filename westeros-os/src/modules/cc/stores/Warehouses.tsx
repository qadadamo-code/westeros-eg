/**
 * 2.1 المخازن: the list of warehouses with edit and delete; opening one shows its data and what it holds now
 * (the products, the quantity with its unit, and when each last moved), with an Excel export.
 */
import { useArea } from "../useAccess";
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, MoveRight, Pencil, Plus, Trash2, Warehouse } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { StorageLocation } from "@/data/types";
import { Button, Card, Dialog, EmptyState, Input, Select, Table, useToast, type Column } from "@/ui";
import { fmtAt, lineUnit, num, storeTypeOptions, storeTemp, storeType, storeTypeName, toLine } from "../lib";
import { ExportButton, ReadOnly } from "../ui";
import { useCc, type Cc } from "../useCc";
import { gid, GroupIcon, MoveDialog, storeGroupOptions, storeNodeName, storeNodes, storeRows, TreeName, useSaveLists, type StoreGroup, type StoreRow } from "./branchTree";
import { MAX_DEPTH, pathText } from "./tree";

/** set or clear the parent of a warehouse */
const withParent = (cc: Cc, id: string, parent: string) => {
  const { [id]: _, ...rest } = cc.lists.storeParent ?? {};
  return parent ? { ...rest, [id]: parent } : rest;
};

export default function Warehouses() {
  const cc = useCc();
  const { can } = useSession();
  const [edit, setEdit] = useState<StorageLocation | "new" | null>(null);
  const [show, setShow] = useState<StorageLocation | null>(null);
  const [del, setDel] = useState<StorageLocation | null>(null);
  const manage = can("inventory.manage");
  const area = useArea();
  const nextCode = Math.max(0, ...cc.locations.map((l) => l.code ?? 0)) + 1;
  // شجرة المخازن (Saqr 2026-12-12): مستويات أسماء بس (من غير حركات) جوه كل فرع، والمخازن تحتها، لحد 5 مستويات
  const [move, setMove] = useState<StoreRow | null>(null);
  const [group, setGroup] = useState<StoreGroup | "new" | null>(null);
  const [delGroup, setDelGroup] = useState<StoreGroup | null>(null);
  const saveLists = useSaveLists(cc);
  const rows = storeRows(cc, cc.viewWarehouses);
  const nameOf = (id: string) => storeNodeName(cc, id);
  const dash = <span className="text-muted">—</span>;
  const columns: Column<StoreRow>[] = [
    { key: "code", header: "كود المخزن", cell: ({ loc: l }) => <span className="num text-muted">{l?.code ?? ""}</span> },
    { key: "name", header: "اسم المخزن", cell: (r) => <TreeName depth={r.depth} path={pathText(r.path, nameOf)} icon={r.group ? <GroupIcon /> : <Warehouse />}>{r.group ? <>{r.group.name} <span className="text-[11.5px] font-normal text-muted">(مستوى، من غير حركات)</span></> : r.loc!.name.ar}</TreeName> },
    { key: "branch", header: "الفرع", cell: (r) => cc.branchName(r.branchId) },
    { key: "type", header: "نوع المخزن", cell: ({ loc: l }) => (!l ? dash : storeType(l.type) ? `${storeTypeName(l.type)}${storeType(l.type)!.temp != null ? ` ${storeTemp(l.type)}` : ""}` : <span className="text-warn">غير محدد</span>) },
    { key: "address", header: "عنوان المخزن", hideOnMobile: true, cell: ({ loc: l }) => l?.address || dash },
    { key: "map", header: "موقع المخزن", hideOnMobile: true, cell: ({ loc: l }) => (l?.mapUrl ? <a className="inline-flex items-center gap-1 font-semibold text-primary" href={l.mapUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>لوكيشن <ExternalLink className="size-3.5" /></a> : dash) },
    { key: "keeper", header: "امين المخزن", hideOnMobile: true, cell: ({ loc: l }) => (l ? cc.memberById.get(l.keeperId ?? "")?.name ?? "—" : dash) },
    ...(manage && (area.edit || area.delete)
      ? [{ key: "act", header: "", align: "end" as const, cell: (r: StoreRow) => (
          <span className="inline-flex gap-2" onClick={(e) => e.stopPropagation()}>
            {area.edit ? <Button size="sm" variant="outline" icon={<Pencil className="size-4" />} onClick={() => (r.group ? setGroup(r.group) : setEdit(r.loc!))}>تعديل</Button> : null}
            {area.edit ? <Button size="sm" variant="outline" icon={<MoveRight className="size-4" />} onClick={() => setMove(r)}>نقل</Button> : null}
            {area.delete ? <Button size="sm" variant="outline" className="text-danger" icon={<Trash2 className="size-4" />} onClick={() => (r.group ? setDelGroup(r.group) : setDel(r.loc!))}>حذف</Button> : null}
          </span>
        ) }]
      : []),
  ];
  const moveSave = async (r: StoreRow, p: string) => {
    if (r.group) await saveLists({ storeGroups: (cc.lists.storeGroups ?? []).map((g) => (g.id === r.group!.id ? { ...g, parentId: p ? p.slice(2) : null } : g)) });
    else await saveLists({ storeParent: withParent(cc, r.loc!.id, p) });
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">قائمة المخازن الحالية</h2>
        {manage && area.add ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<GroupIcon />} onClick={() => setGroup("new")}>إضافة مستوى</Button>
            <Button icon={<Plus />} onClick={() => setEdit("new")}>انشاء مخزن</Button>
          </div>
        ) : null}
      </div>
      <p className="-mt-2 text-[13px] text-muted">المستوى اسم بيجمع مخازن تحته جوه الفرع (مثلاً «غرفة التبريد» وتحتها «ثلاجة 1» و«ثلاجة 2»). المستوى مش مخزن ومش بيقبل حركات. لحد {MAX_DEPTH} مستويات.</p>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={rows} rowKey={(r) => r.key} onRowClick={(r) => (r.loc ? setShow(r.loc) : undefined)} empty={<EmptyState compact icon={<Warehouse />} title="لا توجد مخازن" />} />
      </Card>
      {edit ? <WarehouseDialog key={edit === "new" ? "new" : edit.id} row={edit === "new" ? null : edit} code={edit === "new" ? nextCode : (edit.code ?? nextCode)} cc={cc} onClose={() => setEdit(null)} /> : null}
      {show ? <WarehouseView key={show.id} row={cc.locations.find((l) => l.id === show.id) ?? show} cc={cc} onClose={() => setShow(null)} /> : null}
      {del ? <DeleteDialog row={del} cc={cc} onClose={() => setDel(null)} /> : null}
      {group ? <StoreGroupDialog key={group === "new" ? "new" : group.id} cc={cc} row={group === "new" ? null : group} onClose={() => setGroup(null)} /> : null}
      {delGroup ? <DeleteStoreGroup cc={cc} row={delGroup} onClose={() => setDelGroup(null)} /> : null}
      {move ? <MoveDialog key={move.key} title={`نقل ${nameOf(move.key)}`} value={storeNodes(cc, cc.warehouses.filter((l) => l.branchId === move.branchId), new Set([move.branchId])).find((n) => n.id === move.key)?.parentId ?? ""} options={storeGroupOptions(cc, move.branchId, move.key)} onSave={(p) => moveSave(move, p)} onClose={() => setMove(null)} /> : null}
    </div>
  );
}

/** مستوى في شجرة المخازن: اسم بس جوه فرع */
function StoreGroupDialog({ cc, row, onClose }: { cc: Cc; row: StoreGroup | null; onClose: () => void }) {
  const save = useSaveLists(cc);
  const { toast } = useToast();
  const [name, setName] = useState(row?.name ?? "");
  const [branchId, setBranchId] = useState(row?.branchId ?? (cc.branchById.has(cc.branchId) ? cc.branchId : cc.branches[0]?.id ?? ""));
  const [parent, setParent] = useState(row?.parentId ? gid(row.parentId) : "");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const groups = cc.lists.storeGroups ?? [];
      const g: StoreGroup = { id: row?.id ?? crypto.randomUUID(), name: name.trim(), parentId: parent ? parent.slice(2) : null, branchId };
      await save({ storeGroups: row ? groups.map((x) => (x.id === row.id ? g : x)) : [...groups, g] });
      toast({ tone: "success", title: "تم الحفظ" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={row ? `تعديل ${row.name}` : "إضافة مستوى للمخازن"}
      description="اسم بيجمع مخازن تحته جوه الفرع. مش مخزن، ومش بيقبل حركات ولا رصيد."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!name.trim() || !branchId} onClick={() => void go()}>حفظ</Button></div>}>
      <div className="grid gap-3">
        <Input label="الاسم" placeholder="مثلاً: غرفة التبريد" value={name} onChange={(e) => setName(e.target.value)} />
        {row ? <ReadOnly label="الفرع">{cc.branchName(branchId)}</ReadOnly> : <Select label="الفرع" value={branchId} onChange={(e) => (setBranchId(e.target.value), setParent(""))} options={cc.branches.map((b) => ({ value: b.id, label: b.name.ar }))} />}
        <Select label="تابع لـ" value={parent} onChange={(e) => setParent(e.target.value)} options={storeGroupOptions(cc, branchId, row ? gid(row.id) : null)} />
      </div>
    </Dialog>
  );
}

/** حذف مستوى: اللي تحته يطلع لفوق، ومفيش مخزن بيتحذف */
function DeleteStoreGroup({ cc, row, onClose }: { cc: Cc; row: StoreGroup; onClose: () => void }) {
  const save = useSaveLists(cc);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const up = row.parentId ? gid(row.parentId) : null;
      const storeParent = Object.fromEntries(Object.entries(cc.lists.storeParent ?? {}).flatMap(([k, v]) => (v === gid(row.id) ? (up ? [[k, up]] : []) : [[k, v]])));
      await save({ storeGroups: (cc.lists.storeGroups ?? []).filter((g) => g.id !== row.id).map((g) => (g.parentId === row.id ? { ...g, parentId: row.parentId } : g)), storeParent });
      toast({ tone: "success", title: `تم حذف ${row.name}` });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحذف", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={`حذف ${row.name}؟`} description="المخازن والمستويات اللي تحته هتطلع مستوى لفوق، ومش هيتحذف أي مخزن."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="danger" loading={busy} onClick={() => void go()}>حذف</Button></div>}>
      {null}
    </Dialog>
  );
}

function WarehouseDialog({ row, code, cc, onClose }: { row: StorageLocation | null; code: number; cc: Cc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const saveLists = useSaveLists(cc);
  const [parent, setParent] = useState(() => (row ? storeNodes(cc).find((n) => n.id === row.id)?.parentId ?? "" : ""));
  // مستوى فوق المخزن: أسماء بس (Saqr 19:12). مخزن قديم تحت مخزن بيفضل زي ما هو لحد ما يتنقل
  const [d, setD] = useState({ name: row?.name.ar ?? "", address: row?.address ?? "", mapUrl: row?.mapUrl ?? "", type: storeType(row?.type)?.id ?? "", keeperId: row?.keeperId ?? "", branchId: row?.branchId ?? (cc.branchById.has(cc.branchId) ? cc.branchId : cc.branches[0]?.id ?? "") });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const fields = { name: { ar: d.name.trim(), en: row?.name.en && row.name.en !== row.name.ar ? row.name.en : d.name.trim() }, address: d.address.trim(), mapUrl: d.mapUrl.trim(), type: d.type, keeperId: d.keeperId || null, code, branchId: d.branchId };
      let id = row?.id ?? "";
      let tree = cc.lists.storeParent ?? {};
      if (row) {
        await db.update("storageLocations", row.id, fields);
        // what the warehouse holds follows it to its branch
        if (row.branchId !== d.branchId) {
          for (const l of cc.levels.filter((x) => x.locationId === row.id)) await db.update("stockLevels", l.id, { branchId: d.branchId });
          // the warehouses under it stay in the old branch, under its old parent
          const up = tree[row.id];
          tree = Object.fromEntries(Object.entries(tree).flatMap(([k, v]) => (v === row.id ? (up ? [[k, up]] : []) : [[k, v]])));
        }
      } else id = (await db.insert("storageLocations", { ...fields, kind: "store", sort: code, active: true })).id;
      const { [id]: _, ...rest } = tree;
      const next = parent ? { ...rest, [id]: parent } : rest;
      if (JSON.stringify(next) !== JSON.stringify(cc.lists.storeParent ?? {})) await saveLists({ storeParent: next });
      toast({ tone: "success", title: "تم حفظ المخزن" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={row ? "تعديل مخزن" : "انشاء مخزن"}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!d.name.trim() || !d.type || !d.branchId} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="اسم المخزن" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <ReadOnly label="كود المخزن (ترقيم تلقائي)"><span className="num">{code}</span></ReadOnly>
        <Select label="الفرع الموجود فيه المخزن" value={d.branchId} onChange={(e) => (setD({ ...d, branchId: e.target.value }), setParent(""))} options={cc.branches.length ? cc.branches.map((b) => ({ value: b.id, label: b.name.ar })) : [{ value: "", label: "لا يوجد فرع" }]} />
        <Select label="تابع لـ" value={parent} onChange={(e) => setParent(e.target.value)} options={[...storeGroupOptions(cc, d.branchId, row?.id ?? null), ...(parent && !parent.startsWith("g:") ? [{ value: parent, label: storeNodeName(cc, parent) }] : [])]} hint="مثلاً: ثلاجة 1 تابعة لمستوى «غرفة التبريد». اعمل المستويات من «إضافة مستوى»" />
        <Select label="نوع المخزن" value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })} options={[...(d.type ? [] : [{ value: "", label: "اختر نوع المخزن" }]), ...storeTypeOptions()]} />
        <Input label="عنوان المخزن" value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} />
        <Input label="موقع المخزن (لينك لوكيشن)" dir="ltr" placeholder="https://maps.google.com/…" value={d.mapUrl} onChange={(e) => setD({ ...d, mapUrl: e.target.value })} />
        <Select label="امين المخزن" value={d.keeperId} onChange={(e) => setD({ ...d, keeperId: e.target.value })} options={[{ value: "", label: "اختر من المستخدمين" }, ...cc.members.map((m) => ({ value: m.id, label: m.name }))]} />
      </div>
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
    ["كود المخزن", <span className="num">{row.code ?? "—"}</span>],
    ["الفرع", cc.branchName(row.branchId)],
    ["نوع المخزن", storeTypeName(row.type)],
    ["درجة الحرارة", <span className="num" dir="ltr">{storeTemp(row.type)}</span>],
    ["امين المخزن", cc.memberById.get(row.keeperId ?? "")?.name ?? "—"],
    ["عنوان المخزن", row.address || "—"],
    ["موقع المخزن", row.mapUrl ? <a className="inline-flex items-center gap-1 font-semibold text-primary" href={row.mapUrl} target="_blank" rel="noreferrer">لوكيشن <ExternalLink className="size-3.5" /></a> : "—"],
  ];
  return (
    <Dialog open onClose={onClose} size="xl" title={row.name.ar} footer={<div className="flex justify-end"><Button onClick={onClose}>إغلاق</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-x-6 gap-y-1.5 rounded-2xl border border-line bg-surface-2 p-4 text-[13.5px] sm:grid-cols-2">
          {info.map(([k, v]) => <p key={k} className="flex justify-between gap-3"><span className="text-muted">{k}</span><span className="font-semibold">{v}</span></p>)}
        </div>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-bold">رصيد المخزن <span className="num text-muted">({rows.length})</span></h3>
          <ExportButton size="sm" file={`رصيد ${row.name.ar}`} head={["الكود", "المنتج", "الكمية", "وحدة الكمية", "تاريخ ووقت اخر حركة"]} rows={() => rows.map(({ level, item }) => [item!.sku, item!.name.ar, toLine(level.qty, item!), lineUnit(item!).label, last.get(level.itemId) ? fmtAt(last.get(level.itemId)!) : ""])} />
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[560px] text-[14px]">
            <thead className="bg-surface-2 text-[12.5px] text-muted"><tr><th className="px-3 py-2 text-start font-semibold">الكود</th><th className="px-3 py-2 text-start font-semibold">المنتج</th><th className="px-3 py-2 text-end font-semibold">الكمية</th><th className="px-3 py-2 text-start font-semibold">وحدة الكمية</th><th className="px-3 py-2 text-start font-semibold">تاريخ ووقت اخر حركة</th></tr></thead>
            <tbody>
              {rows.map(({ level, item }) => (
                <tr key={level.id} className="border-t border-line">
                  <td className="num px-3 py-2 text-muted">{item!.sku}</td>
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
  const saveLists = useSaveLists(cc);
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
      // the warehouses under it go up to its parent (Saqr 2026-12-12)
      const tree = cc.lists.storeParent ?? {};
      if (Object.values(tree).includes(row.id) || tree[row.id]) {
        const up = tree[row.id];
        await saveLists({ storeParent: Object.fromEntries(Object.entries(tree).flatMap(([k, v]) => (k === row.id ? [] : v === row.id ? (up ? [[k, up]] : []) : [[k, v]]))) });
      }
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
