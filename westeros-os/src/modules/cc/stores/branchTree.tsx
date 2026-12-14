/**
 * شجرة الفروع والمخازن (Saqr 2026-12-12): the levels above the branches (جمهورية مصر ← القاهرة ← مدينة نصر 1)
 * and warehouses inside warehouses, up to 5 levels, with a move button on every row.
 */
import { useState, type ReactNode } from "react";
import { CornerDownLeft, FolderTree, MoveRight } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { Branch, MfgLists, StorageLocation } from "@/data/types";
import { Badge, Button, Dialog, Input, Select, useToast } from "@/ui";
import type { Cc } from "../useCc";
import { canMoveUnder, flatten, MAX_DEPTH, type TreeNode } from "./tree";

export type BranchGroup = NonNullable<MfgLists["branchGroups"]>[number];
export const gid = (id: string) => `g:${id}`;
export const bid = (id: string) => `b:${id}`;

/** groups and branches as one tree: only a group may hold children */
export function branchNodes(cc: Cc): TreeNode[] {
  const groups = cc.lists.branchGroups ?? [];
  const ids = new Set(groups.map((g) => g.id));
  const up = cc.lists.branchParent ?? {};
  return [
    ...groups.map((g) => ({ id: gid(g.id), parentId: g.parentId && ids.has(g.parentId) ? gid(g.parentId) : null })),
    ...cc.branches.map((b) => ({ id: bid(b.id), parentId: up[b.id] && ids.has(up[b.id]) ? gid(up[b.id]) : null })),
  ];
}

export interface BranchRow { key: string; depth: number; path: string[]; group?: BranchGroup; branch?: Branch }
export function branchRows(cc: Cc): BranchRow[] {
  const groups = new Map((cc.lists.branchGroups ?? []).map((g) => [gid(g.id), g]));
  return flatten(branchNodes(cc), (n) => n).map((r) => ({ key: r.item.id, depth: r.depth, path: r.path, group: groups.get(r.item.id), branch: r.item.id.startsWith("b:") ? cc.branchById.get(r.item.id.slice(2)) : undefined }));
}
export const nodeName = (cc: Cc, key: string) => (key.startsWith("g:") ? (cc.lists.branchGroups ?? []).find((g) => gid(g.id) === key)?.name ?? "" : cc.branchById.get(key.slice(2))?.name.ar ?? "");

export type StoreGroup = NonNullable<MfgLists["storeGroups"]>[number];
/** warehouses with the levels above them (أسماء بس), per branch; a parent in another branch (or deleted) is ignored */
export function storeNodes(cc: Cc, list: StorageLocation[] = cc.warehouses, only?: Set<string>): TreeNode[] {
  // Saqr 2026-12-14: المخازن كلها تحت فرعها مباشرة (من غير مستويات أو مخزن جوه مخزن)؛ القديم في lists بيفضل محفوظ بس مش مستخدم
  void only;
  return list.map((l) => ({ id: l.id, parentId: null }));
}
/** the older nesting (12-12), kept for reference only */
export function storeNodesNested(cc: Cc, list: StorageLocation[] = cc.warehouses, only?: Set<string>): TreeNode[] {
  const up = cc.lists.storeParent ?? {};
  const branches = only ?? new Set(list === cc.warehouses ? cc.branches.map((b) => b.id) : list.map((l) => l.branchId));
  const groups = (cc.lists.storeGroups ?? []).filter((g) => branches.has(g.branchId));
  const gBy = new Map(groups.map((g) => [g.id, g]));
  const byId = new Map(list.map((l) => [l.id, l]));
  const parentOf = (key: string | undefined, branchId: string) => {
    if (!key) return null;
    if (key.startsWith("g:")) return gBy.get(key.slice(2))?.branchId === branchId ? key : null;
    return byId.get(key)?.branchId === branchId ? key : null;
  };
  return [
    ...groups.map((g) => ({ id: gid(g.id), parentId: g.parentId ? parentOf(gid(g.parentId), g.branchId) : null })),
    ...list.map((l) => ({ id: l.id, parentId: parentOf(up[l.id], l.branchId) })),
  ];
}
export interface StoreRow { key: string; depth: number; path: string[]; loc?: StorageLocation; group?: StoreGroup; branchId: string }
/** every warehouse and level in the order of the branch tree, then its own tree */
export function storeRows(cc: Cc, list: StorageLocation[]): StoreRow[] {
  const order = new Map(branchRows(cc).filter((r) => r.branch).map((r, i) => [r.branch!.id, i]));
  const groups = (cc.lists.storeGroups ?? []).filter((g) => cc.branchById.has(g.branchId) && cc.inView(g.branchId));
  const nodes = storeNodes(cc, list, new Set([...list.map((l) => l.branchId), ...groups.map((g) => g.branchId)]));
  const byId = new Map(list.map((l) => [l.id, l]));
  const gBy = new Map(groups.map((g) => [gid(g.id), g]));
  const branchOf = (id: string) => byId.get(id)?.branchId ?? gBy.get(id)?.branchId ?? "";
  const branches = [...new Set([...list.map((l) => l.branchId), ...groups.map((g) => g.branchId)])].sort((x, y) => (order.get(x) ?? 1e9) - (order.get(y) ?? 1e9));
  const keep = nodes.filter((n) => byId.has(n.id) || gBy.has(n.id));
  return branches.flatMap((b) => flatten(keep.filter((n) => branchOf(n.id) === b), (n) => n).map((r) => ({ key: r.item.id, loc: byId.get(r.item.id), group: gBy.get(r.item.id), depth: r.depth, path: r.path, branchId: b })));
}
/** the name of a warehouse or a level in the warehouse tree */
export const storeNodeName = (cc: Cc, key: string) => (key.startsWith("g:") ? (cc.lists.storeGroups ?? []).find((g) => gid(g.id) === key)?.name ?? "" : cc.locations.find((l) => l.id === key)?.name.ar ?? "");
/** what a warehouse sits under, top first: ["غرفة التبريد", "ثلاجات"] */
export function storePath(cc: Cc, l: { id?: string; branchId: string }): string[] {
  if (!l.id) return [];
  const nodes = storeNodes(cc, cc.locations.filter((x) => x.branchId === l.branchId), new Set([l.branchId]));
  const parent = new Map(nodes.map((n) => [n.id, n.parentId]));
  const out: string[] = [];
  const seen = new Set([l.id]);
  for (let p = parent.get(l.id); p && !seen.has(p) && out.length < MAX_DEPTH; p = parent.get(p)) { seen.add(p); out.unshift(storeNodeName(cc, p)); }
  return out;
}
/** the levels (أسماء بس) of a branch a warehouse / level may sit under */
export function storeGroupOptions(cc: Cc, branchId: string, self: string | null) {
  const list = cc.warehouses.filter((l) => l.branchId === branchId);
  const nodes = storeNodes(cc, list, new Set([branchId]));
  const rows = flatten(nodes, (n) => n).filter((r) => r.item.id.startsWith("g:") && (cc.lists.storeGroups ?? []).find((g) => gid(g.id) === r.item.id)?.branchId === branchId);
  return [{ value: "", label: "أعلى مستوى في الفرع" }, ...rows.filter((r) => canMoveUnder(nodes, self, r.item.id)).map((r) => ({ value: r.item.id, label: `${"— ".repeat(r.depth - 1)}${storeNodeName(cc, r.item.id)}` }))];
}

/** the name with its level: indented, with the parents written small under it */
export function TreeName({ depth, path, icon, children }: { depth: number; path: string; icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5" style={{ paddingInlineStart: (depth - 1) * 18 }}>
      {depth > 1 ? <CornerDownLeft className="mt-1 size-3.5 shrink-0 text-muted" /> : null}
      <span className="mt-0.5 shrink-0 text-muted [&>svg]:size-4">{icon}</span>
      <span className="min-w-0">
        <span className="font-semibold">{children}</span>
        {depth > 1 ? <Badge tone="neutral" size="sm" className="ms-1.5">مستوى {depth}</Badge> : null}
        {path ? <span className="block truncate text-[11.5px] text-muted">{path}</span> : null}
      </span>
    </span>
  );
}

export function useSaveLists(cc: Cc) {
  const db = useDb();
  return async (patch: Partial<MfgLists>) => {
    const s = cc.prod.settings;
    if (!s) throw new Error("ثوابت النظام لسه ما اتحملتش، حاول تاني");
    await db.update("mfgSettings", s.id, { lists: { ...cc.lists, ...patch } });
  };
}

/** the groups a branch / group may sit under */
export function groupOptions(cc: Cc, self: string | null) {
  const nodes = branchNodes(cc);
  return [{ value: "", label: "أعلى مستوى (بدون أب)" }, ...branchRows(cc).filter((r) => r.group && canMoveUnder(nodes, self, r.key)).map((r) => ({ value: r.group!.id, label: `${"— ".repeat(r.depth - 1)}${r.group!.name}` }))];
}

/** مستوى جديد / تعديل مستوى (جمهورية مصر، القاهرة …) */
export function GroupDialog({ cc, row, onClose }: { cc: Cc; row: BranchGroup | null; onClose: () => void }) {
  const save = useSaveLists(cc);
  const { toast } = useToast();
  const [name, setName] = useState(row?.name ?? "");
  const [parent, setParent] = useState(row?.parentId ?? "");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const groups = cc.lists.branchGroups ?? [];
      const g = { id: row?.id ?? crypto.randomUUID(), name: name.trim(), parentId: parent || null };
      await save({ branchGroups: row ? groups.map((x) => (x.id === row.id ? g : x)) : [...groups, g] });
      toast({ tone: "success", title: "تم الحفظ" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={row ? `تعديل ${row.name}` : "إضافة مستوى"}
      description="مستوى بيجمع فروع تحته، زي «جمهورية مصر» وتحتها «القاهرة» وتحتها الفروع. لحد 5 مستويات."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!name.trim()} onClick={() => void go()}>حفظ</Button></div>}>
      <div className="grid gap-3">
        <Input label="الاسم" placeholder="مثلاً: القاهرة" value={name} onChange={(e) => setName(e.target.value)} />
        <Select label="تابع لـ" value={parent} onChange={(e) => setParent(e.target.value)} options={groupOptions(cc, row ? gid(row.id) : null)} />
      </div>
    </Dialog>
  );
}

/** حذف مستوى: what was under it goes up to its parent */
export function DeleteGroup({ cc, row, onClose }: { cc: Cc; row: BranchGroup; onClose: () => void }) {
  const save = useSaveLists(cc);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const up = row.parentId;
      const branchParent = Object.fromEntries(Object.entries(cc.lists.branchParent ?? {}).flatMap(([b, g]) => (g === row.id ? (up ? [[b, up]] : []) : [[b, g]])));
      await save({ branchGroups: (cc.lists.branchGroups ?? []).filter((g) => g.id !== row.id).map((g) => (g.parentId === row.id ? { ...g, parentId: up } : g)), branchParent });
      toast({ tone: "success", title: `تم حذف ${row.name}` });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحذف", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={`حذف ${row.name}؟`} description="الفروع والمستويات اللي تحته هتطلع مستوى لفوق، ومش هيتحذف أي فرع."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="danger" loading={busy} onClick={() => void go()}>حذف</Button></div>}>
      {null}
    </Dialog>
  );
}

/** نقل: pick the new parent; only places that keep the tree within 5 levels are offered */
export function MoveDialog({ title, value, options, onSave, onClose }: { title: string; value: string; options: { value: string; label: string }[]; onSave: (parent: string) => Promise<void>; onClose: () => void }) {
  const { toast } = useToast();
  const [parent, setParent] = useState(value);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await onSave(parent);
      toast({ tone: "success", title: "تم النقل" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر النقل", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={title} description={`اختار المكان الجديد. اللي تحته بينتقل معاه. أقصى عمق ${MAX_DEPTH} مستويات.`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} icon={<MoveRight />} disabled={parent === value} onClick={() => void go()}>نقل</Button></div>}>
      <Select label="ينقل تحت" value={parent} onChange={(e) => setParent(e.target.value)} options={options} />
    </Dialog>
  );
}

export const GroupIcon = FolderTree;
