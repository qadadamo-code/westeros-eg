/** 2.3 جرد المخزن: previous counts, a new count, and its result (surplus / deficit) once saved. */
import { useArea } from "../useAccess";
import { itemCode, itemHit } from "@/lib/codes";
import { useMemo, useState } from "react";
import { CheckCircle2, Circle, ClipboardCheck, Eye, EyeOff, Layers, ListChecks, Plus, Rows3, Star, Zap } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { CountLine, StockCount, StockItem, StorageLocation } from "@/data/types";
import { cn } from "@/lib/cn";
import { nowIso } from "@/lib/time";
import { approveCount } from "@/modules/inventory/stock";
import { Badge, Button, Card, Dialog, EmptyState, Input, Segmented, Select, Switch, Table, useToast, type Column } from "@/ui";
import { fmtAt, lineUnit, num, toBaseQty, toLine } from "../lib";
import { ReadOnly, StockLines, type QtyLine } from "../ui";
import { useCc, type Cc } from "../useCc";

const diff = (l: CountLine) => Math.round(((l.counted ?? l.expected) - l.expected) * 1000) / 1000;

export default function Counts() {
  const cc = useCc();
  const { can } = useSession();
  const area = useArea();
  const counts = useLive("stockCounts", { orderBy: [{ field: "startedAt", dir: "desc" }] }).data;
  const [add, setAdd] = useState(false);
  const [show, setShow] = useState<StockCount | null>(null);
  const columns: Column<StockCount>[] = [
    { key: "at", header: "التاريخ والوقت", cell: (c) => <span className="num whitespace-nowrap text-[13px]">{fmtAt(c.startedAt)}</span> },
    { key: "loc", header: "المخزن", cell: (c) => <span className="font-semibold">{cc.locations.find((l) => l.id === c.locationId)?.name.ar ?? "كل المخازن"}</span> },
    { key: "n", header: "عدد الأصناف", align: "end", cell: (c) => <span className="num">{c.lines.length}</span> },
    { key: "keeper", header: "امين المخزن", hideOnMobile: true, cell: (c) => cc.memberById.get(c.startedBy ?? "")?.name ?? "—" },
    { key: "kind", header: "النوع", hideOnMobile: true, cell: (c) => <span className="flex flex-wrap gap-1"><Badge tone={c.note === "جرد سريع يومي" ? "brass" : "neutral"} size="sm">{c.note === "جرد سريع يومي" ? "سريع يومي" : c.kind === "full" ? "كامل" : "أصناف"}</Badge>{c.blind ? <Badge tone="info" size="sm">أعمى</Badge> : null}</span> },
    { key: "res", header: "نتيجة الجرد", cell: (c) => <ResultBadges lines={c.lines} /> },
  ];
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">قائمة عمليات الجرد السابقة</h2>
        {can("inventory.count") && area.add ? <Button icon={<Plus />} onClick={() => setAdd(true)}>اضافة عملية جرد</Button> : null}
      </div>
      <Card className="overflow-hidden">
        <Table columns={columns} rows={counts.filter((c) => cc.inView(c.branchId))} rowKey={(c) => c.id} onRowClick={(c) => setShow(c)} empty={<EmptyState compact icon={<ClipboardCheck />} title="لا توجد عمليات جرد" />} />
      </Card>
      {add ? <CountDialog cc={cc} onClose={() => setAdd(false)} onSaved={(c) => (setAdd(false), setShow(c))} /> : null}
      {show ? <CountResult cc={cc} count={show} onClose={() => setShow(null)} /> : null}
    </div>
  );
}

function ResultBadges({ lines }: { lines: CountLine[] }) {
  const up = lines.filter((l) => diff(l) > 0).length;
  const down = lines.filter((l) => diff(l) < 0).length;
  if (!up && !down) return <Badge tone="ok" size="sm">مطابق</Badge>;
  return <span className="flex flex-wrap gap-1">{up ? <Badge tone="info" size="sm">فائض {up}</Badge> : null}{down ? <Badge tone="danger" size="sm">عجز {down}</Badge> : null}</span>;
}

type CountMode = "full" | "quick" | "pick";
const MODE_HINT: Record<CountMode, string> = {
  full: "كل الأصناف اللي في المخزن، مترتبة حسب الرف",
  quick: "الأصناف الغالية اللي بتتعد كل يوم (بتختارها من «الرفوف والجرد السريع»)",
  pick: "تختار الأصناف بنفسك",
};
/** رف 1 < رف 2 < رف 10, no shelf last */
const shelfSort = (a: string, b: string) => (a ? (b ? a.localeCompare(b, "ar", { numeric: true }) : -1) : b ? 1 : 0);

/** `fixed` locks the warehouse and forces a blind count (the warehouse card QR, Saqr 2026-12-22). */
export function CountDialog({ cc, onClose, onSaved, fixed }: { cc: Cc; onClose: () => void; onSaved: (c: StockCount) => void; fixed?: StorageLocation }) {
  const db = useDb();
  const { toast } = useToast();
  const [at] = useState(() => nowIso());
  const [where, setWhere] = useState(fixed?.id ?? cc.viewWarehouses[0]?.id ?? "");
  const [mode, setMode] = useState<CountMode>("full");
  const [blindPick, setBlind] = useState(true);
  const blind = fixed ? true : blindPick;
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<QtyLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const loc = fixed ?? cc.viewWarehouses.find((l) => l.id === where);
  const items = useMemo(() => (loc ? cc.all.filter((i) => i.active && cc.fits(loc, i)) : []), [cc, loc]);
  const shelves = cc.lists.shelves?.[where] ?? {};
  const quick = new Set(cc.lists.quickCount ?? []);
  // the sheet: every item of the warehouse (full) or the quick list, grouped by shelf in order
  const sheet = useMemo(() => {
    const list = mode === "quick" ? items.filter((i) => quick.has(i.id)) : items;
    const groups = new Map<string, typeof list>();
    for (const i of list) { const sh = shelves[i.id] ?? ""; groups.set(sh, [...(groups.get(sh) ?? []), i]); }
    return [...groups.entries()].sort((x, y) => shelfSort(x[0], y[0])).map(([sh, l]) => [sh, l.sort((a, b) => a.name.ar.localeCompare(b.name.ar, "ar"))] as const);
  }, [mode, items, shelves, quick]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = sheet.reduce((a, [, l]) => a + l.length, 0);
  const done = sheet.reduce((a, [, l]) => a + l.filter((i) => (typed[i.id] ?? "").trim() !== "").length, 0);
  const save = async () => {
    if (!loc) return;
    setBusy(true);
    try {
      const picked = mode === "pick"
        ? lines.map((l) => ({ itemId: l.itemId, qty: l.qty }))
        : Object.entries(typed).filter(([, v]) => v.trim() !== "" && Number.isFinite(Number(v))).map(([itemId, v]) => ({ itemId, qty: Number(v) }));
      const rows: CountLine[] = picked.map((l) => {
        const it = cc.itemById.get(l.itemId)!;
        return { itemId: l.itemId, locationId: where, expected: cc.onHand(l.itemId, where), counted: toBaseQty(Math.max(0, l.qty), it), unitCost: it.lastCost };
      });
      const c = await db.insert("stockCounts", {
        branchId: loc.branchId, locationId: where, kind: mode === "full" ? "full" : "partial", blind, status: "submitted", lines: rows, startedBy: db.actorId, startedAt: at,
        submittedAt: at, approvedBy: null, approvedAt: null, varianceValue: 0, note: mode === "quick" ? "جرد سريع يومي" : "",
      });
      // saving the count sets the warehouse to what was counted
      const result = await approveCount(db, c.id, db.actorId);
      onSaved({ ...result, lines: rows });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const ready = mode === "pick" ? lines.length > 0 : done > 0;
  if (setup && loc) return <ShelfSetup cc={cc} loc={loc} items={items} onClose={() => setSetup(false)} />;
  return (
    <Dialog open onClose={onClose} size="xl" title="اضافة عملية جرد"
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{mode !== "pick" ? <span className="me-auto text-[13px] text-muted">الأصناف اللي ما اتكتبش لها رقم مش بتدخل في الجرد</span> : null}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!loc || !ready} onClick={save}>حفظ الجرد</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <ReadOnly label="التاريخ والوقت الحاليين"><span className="num">{fmtAt(at)}</span></ReadOnly>
          {fixed ? <ReadOnly label="المخزن">{fixed.name.ar}</ReadOnly> : <Select label="المخزن" value={where} onChange={(e) => (setWhere(e.target.value), setLines([]), setTyped({}))} options={cc.viewWarehouses.map((l) => ({ value: l.id, label: l.name.ar }))} />}
          <ReadOnly label="اسم امين المخزن">{cc.memberById.get(loc?.keeperId ?? "")?.name ?? cc.staff?.name ?? "—"}</ReadOnly>
        </div>
        <div className="grid gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="grid gap-1.5">
            <Segmented<CountMode> label="نوع الجرد" value={mode} onChange={(m) => (setMode(m), setTyped({}))}
              options={[{ value: "full", label: "جرد كامل", icon: <Layers /> }, { value: "quick", label: "جرد سريع يومي", icon: <Zap /> }, { value: "pick", label: "أصناف أختارها", icon: <ListChecks /> }]} />
            <span className="text-[12.5px] text-muted">{MODE_HINT[mode]}</span>
          </div>
          <div className="grid gap-2">
            {fixed ? <Badge tone="info"><EyeOff className="size-4" />جرد أعمى</Badge> : <Switch checked={blind} onChange={setBlind} label={<span className="inline-flex items-center gap-1.5">{blind ? <EyeOff className="size-4" /> : <Eye className="size-4" />}جرد أعمى</span>} description="رصيد النظام مش بيظهر لأمين المخزن" />}
            {loc && !fixed ? <Button variant="secondary" size="sm" icon={<Rows3 />} onClick={() => setSetup(true)}>الرفوف والجرد السريع</Button> : null}
          </div>
        </div>
        {mode === "pick" ? (
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-bold">جرد المخزون</h3>
              <Button variant="secondary" size="sm" onClick={() => setLines(items.filter((i) => cc.onHand(i.id, where) !== 0).map((i) => ({ itemId: i.id, qty: 0 })))}>أضف كل مخزون هذا المخزن</Button>
            </div>
            <StockLines items={items} itemById={cc.itemById} lines={lines} onChange={setLines} available={blind ? undefined : (id) => cc.onHand(id, where)} qtyLabel="الكمية" placeholder="أضف المخزون الموجود من مواد الخام أو المنتجات المصنعة: اكتب الاسم أو الكود" />
          </div>
        ) : total ? (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-[13px]"><span className="font-semibold">اتعد <span className="num">{done}</span> من <span className="num">{total}</span></span><span className="num text-muted">{Math.round((done / total) * 100)}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-ok transition-all" style={{ width: `${(done / total) * 100}%` }} /></div>
            </div>
            {sheet.map(([sh, list]) => (
              <section key={sh || "-"} className="grid gap-1.5">
                <h4 className="flex items-center gap-2 text-[13.5px] font-bold text-brass-text"><Rows3 className="size-4" />{sh || "بدون رف"}<span className="num font-normal text-muted">· {list.length}</span></h4>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {list.map((it) => {
                    const v = typed[it.id] ?? "";
                    const counted = v.trim() !== "";
                    return (
                      <li key={it.id} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors", counted ? "border-ok/40 bg-ok/5" : "border-line bg-surface")}>
                        {counted ? <CheckCircle2 className="size-4 shrink-0 text-ok" /> : <Circle className="size-4 shrink-0 text-line-strong" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{it.name.ar}{quick.has(it.id) ? <Zap className="ms-1 inline size-3.5 text-brass-text" /> : null}</span>
                          <span className="num block text-[12px] text-muted">{itemCode(it)}{blind ? "" : ` · النظام: ${num(toLine(cc.onHand(it.id, where), it))}`}</span>
                        </span>
                        <Input aria-label={`كمية ${it.name.ar}`} inputMode="decimal" dir="ltr" wrapClassName="w-24" className="num text-center font-bold" placeholder="—"
                          value={v} onChange={(e) => { const t = e.target.value.replace(",", ".").replace(/[^\d.]/g, ""); setTyped((p) => ({ ...p, [it.id]: t })); }} />
                        <span className="w-12 text-[12px] text-muted">{lineUnit(it).label}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState compact icon={mode === "quick" ? <Zap /> : <ClipboardCheck />} title={mode === "quick" ? "لسه ما اخترتش أصناف الجرد السريع" : "مفيش أصناف في المخزن ده"}
            body={mode === "quick" ? "اضغط «الرفوف والجرد السريع» وعلّم على الأصناف الغالية (لحم، جبنة، صوصات)." : "أصناف المخزن بتظهر حسب نوعه."} />
        )}
      </div>
    </Dialog>
  );
}

/** رف كل صنف في المخزن ده + الأصناف اللي في الجرد السريع اليومي */
function ShelfSetup({ cc, loc, items, onClose }: { cc: Cc; loc: { id: string; name: { ar: string } }; items: StockItem[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [shelf, setShelf] = useState<Record<string, string>>(() => ({ ...(cc.lists.shelves?.[loc.id] ?? {}) }));
  const [quick, setQuick] = useState<Set<string>>(() => new Set(cc.lists.quickCount ?? []));
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = items.filter((i) => !q.trim() || i.name.ar.includes(q.trim()) || i.sku.includes(q.trim()) || itemHit(q, i));
  const save = async () => {
    if (!cc.prod.settings) return;
    setBusy(true);
    try {
      const clean = Object.fromEntries(Object.entries(shelf).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
      await db.update("mfgSettings", cc.prod.settings.id, { lists: { ...cc.lists, shelves: { ...(cc.lists.shelves ?? {}), [loc.id]: clean }, quickCount: [...quick] } });
      toast({ tone: "success", title: "اتحفظ ترتيب الرفوف" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="xl" title={`الرفوف والجرد السريع · ${loc.name.ar}`} description="اكتب مكان كل صنف (رف 1، رف 2، ثلاجة أ) علشان الجرد يمشي بالترتيب. وعلّم بالنجمة على الأصناف الغالية اللي بتتعد كل يوم."
      footer={<div className="flex items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">الجرد السريع: <span className="num font-semibold">{quick.size}</span> صنف{quick.size > 10 ? " · الأحسن 10 بس" : ""}</span><Button variant="ghost" onClick={onClose}>رجوع</Button><Button loading={busy} disabled={!cc.prod.settings} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-3">
        <Input aria-label="بحث" placeholder="ابحث باسم الصنف أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {shown.map((it) => {
            const on = quick.has(it.id);
            return (
              <li key={it.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5">
                <button type="button" aria-pressed={on} aria-label="جرد سريع يومي" title="جرد سريع يومي" onClick={() => setQuick((p) => { const n = new Set(p); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; })}
                  className={cn("grid size-9 shrink-0 place-items-center rounded-lg transition-colors", on ? "bg-brass/15 text-brass-text" : "text-line-strong hover:bg-surface-2")}>
                  <Star className={cn("size-[18px]", on && "fill-current")} />
                </button>
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{it.name.ar}</span>
                <Input aria-label={`رف ${it.name.ar}`} wrapClassName="w-28" placeholder="الرف" value={shelf[it.id] ?? ""} onChange={(e) => setShelf((p) => ({ ...p, [it.id]: e.target.value }))} />
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}

function CountResult({ cc, count, onClose }: { cc: Cc; count: StockCount; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} size="xl" title="نتيجة الجرد" description={`${cc.locations.find((l) => l.id === count.locationId)?.name.ar ?? ""} · ${fmtAt(count.startedAt)}`}
      footer={<div className="flex justify-end"><Button onClick={onClose}>إغلاق</Button></div>}>
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[520px] text-[14px]">
          <thead className="bg-surface-2 text-[12.5px] text-muted">
            <tr><th className="px-3 py-2 text-start font-semibold">المخزون</th><th className="px-3 py-2 text-end font-semibold">رصيد النظام</th><th className="px-3 py-2 text-end font-semibold">الكمية بالجرد</th><th className="px-3 py-2 text-end font-semibold">الفرق</th><th className="px-3 py-2 text-start font-semibold">النتيجة</th></tr>
          </thead>
          <tbody>
            {count.lines.map((l) => {
              const it = cc.itemById.get(l.itemId);
              if (!it) return null;
              const d = diff(l);
              return (
                <tr key={l.itemId + l.locationId} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{it.name.ar}</td>
                  <td className="num px-3 py-2 text-end">{num(toLine(l.expected, it))}</td>
                  <td className="num px-3 py-2 text-end">{num(toLine(l.counted ?? l.expected, it))}</td>
                  <td className="num px-3 py-2 text-end" dir="ltr">{num(toLine(d, it))}</td>
                  <td className="px-3 py-2">{d > 0 ? <Badge tone="info" size="sm">فائض</Badge> : d < 0 ? <Badge tone="danger" size="sm">عجز</Badge> : <Badge tone="ok" size="sm">مطابق</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
