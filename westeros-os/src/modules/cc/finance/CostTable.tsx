/**
 * جدول التكلفة (Saqr 2026-12-29: كل التكاليف انتقلت من المنيو لهون):
 *   لكل صنف بالمنيو أقل / متوسط / أعلى تكلفة من مكوناته وخياراته، ونسبتها من السعر، وكارت لكل صنف فيه كل مكون وكل
 *   مجموعة خيارات بتكلفتها، وتنبيه للأصناف والخيارات اللي مالهاش مكونات.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Calculator, Settings2 } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, Input, Table, useToast, type Column } from "@/ui";
import { listsOf } from "../lib";
import { costText, useCostKit, type ItemCost } from "../menu/itemCost";
import { branchMenu, mainBranchOf } from "../menu/menuBranch";

const pctOf = (c: number | null, price: number) => (c == null || price <= 0 ? null : Math.round((c / price) * 1000) / 10);

/** the branch's menu with the cost kit (main branch when no branch is picked) */
export function useBranchCosts(branchId: string | null) {
  const catsAll = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data;
  const itemsLive = useLive("menuItems", { orderBy: [{ field: "sort" }] }).data;
  const groupsAll = useLive("modifierGroups", { orderBy: [{ field: "sort" }] }).data;
  const modsAll = useLive("modifiers", { orderBy: [{ field: "sort" }] }).data;
  const branches = useLive("branches").data;
  const lists = listsOf(useLive("mfgSettings").data[0]);
  const main = mainBranchOf(branches);
  const tills = branches.filter((b) => !b.isCentral);
  const mb = [branchId, main].find((id) => !!id && tills.some((b) => b.id === id)) ?? main;
  const menu = useMemo(() => {
    const gone = new Set(lists.deletedItems ?? []);
    return branchMenu({ cats: catsAll, items: itemsLive.filter((i) => !gone.has(i.id)), groups: groupsAll, mods: modsAll }, mb, main);
  }, [catsAll, itemsLive, groupsAll, modsAll, mb, main, lists.deletedItems]);
  const kit = useCostKit(menu.groups, menu.mods);
  return { ...menu, kit, warnPct: lists.menuCostWarnPct ?? 40 };
}

export function CostTable({ branchId }: { branchId: string | null }) {
  const { items, cats, groups, mods, kit, warnPct } = useBranchCosts(branchId);
  const { role } = useSession();
  const [open, setOpen] = useState<MenuItem | null>(null);
  const [set, setSet] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const rows = useMemo(() => items.filter((i) => i.active).map((i) => ({ i, c: kit.item(i) })), [items, kit]);
  const noParts = rows.filter((r) => r.c.base == null);
  const badOpts = [...new Map(rows.flatMap((r) => r.c.missing.map((o) => [o.id, o.name] as const))).values()];
  const shown = onlyMissing ? rows.filter((r) => r.c.base == null || r.c.missing.length) : rows;
  const cat = (id: string) => cats.find((c) => c.id === id)?.name.ar ?? "";
  const cell = (v: number | null, price: number, bold = false) => {
    if (v == null) return <span className="text-faint">—</span>;
    const p = pctOf(v, price);
    return <span className={cn("num", bold && "font-semibold")}>{costText(v)}{p != null ? <span className={cn("block text-[11.5px] font-normal", p > warnPct ? "text-danger" : "text-muted")}>{p}%</span> : null}</span>;
  };
  const cols: Column<(typeof rows)[number]>[] = [
    { key: "n", header: "الصنف", cell: ({ i, c }) => <div className="grid"><span className="font-semibold">{i.name.ar}</span><span className="text-[12px] text-muted">{cat(i.categoryId)}{c.groups.length || c.optional.length ? ` · ${c.groups.length + c.optional.length} مجموعة خيارات` : ""}</span></div> },
    { key: "p", header: "السعر", align: "end", cell: ({ i }) => <span className="num">{costText(i.price)}</span> },
    { key: "lo", header: "أقل", align: "end", cell: ({ i, c }) => cell(c.min, i.price) },
    { key: "av", header: "متوسط", align: "end", cell: ({ i, c }) => cell(c.total, i.price, true) },
    { key: "hi", header: "أعلى", align: "end", cell: ({ i, c }) => cell(c.max, i.price) },
    { key: "w", header: "", cell: ({ c }) => (c.base == null ? <Badge size="sm" tone="warn">مالوش مكونات</Badge> : c.missing.length ? <Badge size="sm" tone="warn">{c.missing.length} خيار بلا مكونات</Badge> : null) },
  ];
  return (
    <div className="grid gap-3">
      {noParts.length || badOpts.length ? (
        <Card className="flex flex-wrap items-center gap-2 border-brass/40 bg-brass/5 p-4 text-[14px]">
          <AlertTriangle className="size-4 text-brass" />
          <span className="flex-1">
            {noParts.length ? <><b className="num">{noParts.length}</b> صنف مالوش مكونات ({noParts.slice(0, 3).map((r) => r.i.name.ar).join("، ")}{noParts.length > 3 ? "…" : ""}). </> : null}
            {badOpts.length ? <><b className="num">{badOpts.length}</b> خيار مالوش مكونات ({badOpts.slice(0, 3).join("، ")}{badOpts.length > 3 ? "…" : ""}). </> : null}
            تكلفتهم ناقصة.
          </span>
          <Button size="sm" variant="ghost" onClick={() => setOnlyMissing((v) => !v)}>{onlyMissing ? "اعرض الكل" : "اعرضهم بس"}</Button>
          <Link to="/menu?view=sale" className="font-semibold text-brass hover:underline">أضف المكونات من أصناف البيع</Link>
        </Card>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-[13px] text-muted">المتوسط = مكونات الصنف + متوسط خيارات كل مجموعة إجبارية. الأقل والأعلى = أرخص وأغلى اختيار، والأعلى بيشمل أغلى الإضافات الاختيارية. النسبة بتتلون أحمر فوق {warnPct}%. اضغط على أي صنف تشوف كارت تكلفته.</p>
        {role === "owner" || role === "admin" ? <Button size="sm" variant="outline" icon={<Settings2 />} onClick={() => setSet(true)}>إعدادات التكلفة</Button> : null}
      </div>
      <Card className="overflow-hidden">
        <Table columns={cols} rows={shown} rowKey={(r) => r.i.id} dense onRowClick={(r) => setOpen(r.i)} empty={<EmptyState compact icon={<Calculator />} title="مافيش أصناف" />} />
      </Card>
      {open ? <ItemCostCard item={open} cost={kit.item(open)} groups={groups} mods={mods} warnPct={warnPct} onClose={() => setOpen(null)} /> : null}
      {set ? <CostSettings warn={warnPct} onClose={() => setSet(false)} /> : null}
    </div>
  );
}

/** كارت تكلفة الصنف: كل مكون، وكل مجموعة خيارات بأقل / متوسط / أعلى، وكل خيار بتكلفته */
export function ItemCostCard({ item, cost: c, warnPct, actual, onClose }: { item: MenuItem; cost: ItemCost; groups: ModifierGroup[]; mods: Modifier[]; warnPct: number; actual?: { unit: number; days: number } | null; onClose: () => void }) {
  const tile = (label: string, v: number | null, tone: string, sub?: string) => (
    <div className={cn("grid gap-0.5 rounded-2xl p-3 text-white", tone)}>
      <span className="text-[12.5px] opacity-90">{label}</span>
      <span className="num text-[22px] font-bold">{v == null ? "—" : costText(v)}</span>
      <span className="text-[12px] opacity-90">{sub ?? (v != null && item.price > 0 ? `${pctOf(v, item.price)}% من السعر` : "")}</span>
    </div>
  );
  const num = (v: number) => <span className="num">{costText(v)}</span>;
  return (
    <Dialog open onClose={onClose} size="xl" title={`تكلفة الصنف: ${item.name.ar}`} description={`سعر البيع ${costText(item.price)} ج.م · كل مكون وتكلفته، وكل مجموعة خيارات بأقل / متوسط / أعلى`}>
      <div className="grid gap-4">
        <div className={cn("grid grid-cols-2 gap-3", actual ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {tile("أقل تكلفة", c.min, "bg-emerald-700")}
          {tile("متوسط التكلفة", c.total, "bg-amber-600")}
          {tile("أعلى تكلفة", c.max, "bg-red-700")}
          {actual ? tile(`التكلفة الفعلية (الفترة)`, actual.unit, "bg-neutral-900", `${pctOf(actual.unit, item.price)}%${c.total != null ? ` · ${actual.unit >= c.total ? "+" : "−"}${costText(Math.abs(actual.unit - c.total))} عن المتوسط` : ""}`) : null}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[560px] text-[13.5px]">
            <thead className="bg-surface-2 text-muted">
              <tr><th className="p-2 text-start">المكون</th><th className="p-2 text-start">الكمية</th><th className="p-2 text-end">أقل</th><th className="p-2 text-end">متوسط</th><th className="p-2 text-end">أعلى</th><th className="p-2 text-start">ملاحظة</th></tr>
            </thead>
            <tbody>
              <tr className="bg-brass/10 font-semibold"><td className="p-2" colSpan={6}>مكونات الصنف نفسه</td></tr>
              {c.lines.length ? c.lines.map((l, k) => (
                <tr key={k} className="border-t border-line/60"><td className="p-2">{l.name}</td><td className="num p-2">{Math.round(l.qty * 100) / 100} {l.unit}</td><td className="p-2 text-end">{num(l.cost)}</td><td className="p-2 text-end">{num(l.cost)}</td><td className="p-2 text-end">{num(l.cost)}</td><td className="p-2 text-muted">{l.use === "pickup" ? "استلام وتوصيل بس" : l.use === "dine" ? "محلي بس" : ""}</td></tr>
              )) : <tr className="border-t border-line/60"><td className="p-2" colSpan={6}><Badge size="sm" tone="warn">مالوش مكونات</Badge> <span className="text-muted">تكلفته ناقصة</span></td></tr>}
              {[...c.groups.map((g) => ({ ...g, req: true })), ...c.optional.map((g) => ({ ...g, req: false, avg: 0 }))].map((g) => (
                <GroupRows key={g.id} g={g} />
              ))}
              <tr className="border-t-2 border-ink font-bold"><td className="p-2" colSpan={2}>الإجمالي</td><td className="p-2 text-end">{c.min == null ? "—" : num(c.min)}</td><td className="p-2 text-end">{c.total == null ? "—" : num(c.total)}</td><td className="p-2 text-end">{c.max == null ? "—" : num(c.max)}</td><td className="p-2">{c.total != null ? <span className={cn((pctOf(c.total, item.price) ?? 0) > warnPct && "text-danger")}>هامش الربح المتوسط {costText(item.price - c.total)}</span> : null}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}

function GroupRows({ g }: { g: { name: string; req: boolean; count: number; min: number; max: number; avg: number; options: { id: string; name: string; cost: number; missing: boolean }[] } }) {
  const n = (v: number) => <span className="num">{costText(v)}</span>;
  const top = [...g.options].map((o) => o.cost).sort((a, b) => b - a).slice(0, g.count).reduce((a, b) => a + b, 0);
  return (
    <>
      <tr className="border-t border-line/60 bg-brass/10 font-semibold">
        <td className="p-2">{g.name} <Badge size="sm" tone={g.req ? "danger" : "primary"}>{g.req ? `إجباري · ${g.count}` : "اختياري"}</Badge></td>
        <td className="p-2" />
        <td className="p-2 text-end">{n(g.req ? g.min * g.count : 0)}</td>
        <td className="p-2 text-end">{n(g.req ? g.avg * g.count : 0)}</td>
        <td className="p-2 text-end">{n(g.req ? g.max * g.count : top)}</td>
        <td className="p-2">{g.req ? `${g.options.length} خيارات` : "بتنحسب لما الزبون يختارها"}</td>
      </tr>
      {g.options.map((o) => (
        <tr key={o.id} className="border-t border-line/40">
          <td className="p-2 ps-6">{o.name}</td><td className="num p-2">1</td><td className="p-2" /><td className="p-2" />
          <td className="p-2 text-end">{o.missing ? <Badge size="sm" tone="warn">ما إله مكونات</Badge> : n(o.cost)}</td>
          <td className="p-2 text-muted">{o.missing ? "تكلفته ناقصة" : ""}</td>
        </tr>
      ))}
    </>
  );
}

/** إعدادات التكلفة للأدمن (Saqr 2026-12-06، انتقلت من المنيو 2026-12-29) */
function CostSettings({ warn, onClose }: { warn: number; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const row = useLive("mfgSettings").data[0];
  const [v, setV] = useState(String(warn));
  const n = Number(v);
  const ok = Number.isFinite(n) && n > 0 && n <= 100;
  const save = async () => {
    if (!row || !ok) return;
    await db.update("mfgSettings", row.id, { lists: { ...listsOf(row), menuCostWarnPct: n } });
    toast({ tone: "success", title: "اتحفظت إعدادات التكلفة" });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} size="sm" title="إعدادات التكلفة" description="بتظهر للأدمن بس."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!ok} onClick={() => void save()}>حفظ التعديلات</Button></div>}>
      <Input label="نسبة التكلفة من السعر اللي فوقها تتلون بالأحمر (%)" inputMode="decimal" dir="ltr" className="num" value={v} onChange={(e) => setV(e.target.value)} hint="مثلاً 35: أي صنف تكلفته أكتر من 35% من سعره بيظهر بالأحمر" />
    </Dialog>
  );
}
