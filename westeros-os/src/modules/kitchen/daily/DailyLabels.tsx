/** ستيكرات الأعمال اليومية في شاشة المطبخ (Saqr 2026-12-10): a basket of item cards, printed in one go on the sticker printer. */
import { useMemo, useState } from "react";
import { Minus, Plus, Printer, Sticker, Trash2 } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { MfgLists, StaffRequest } from "@/data/types";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/service-calls";
import { LABEL_SIZES, printStickers } from "@/modules/production/Label";
import { printOf } from "@/modules/cc/print/setup";
import { queuePrint, stickerBytesAny, viaStation, type DailyPayload } from "@/modules/cc/print/station";
import { btReady, btSend, btWanted } from "@/modules/cc/print/bluetooth";
import { BtPrinter } from "@/modules/cc/print/BtPrinter";
import { Badge, Button, Dialog, EmptyState, IconButton, Segmented, useToast } from "@/ui";
import { DailyLabel, type DailySticker } from "./DailyLabel";
import { dailyItems, dailyState, expiryOf, hm, lifeText, type DailyItem, type DailyLog, type DailyState } from "./model";

const SIZE = LABEL_SIZES[0]; // 50×25, the sticker printer's label
const logOf = (r: StaffRequest) => r.data as unknown as DailyLog;

/** the label log of the branch (newest first) and each item's latest sticker */
export function useDailyLabels(lists: MfgLists) {
  const { branchId } = useSession();
  const items = dailyItems(lists);
  const [limit, setLimit] = useState(300);
  const rows = useLive("staffRequests", { where: { kind: "label", ...(branchId ? { branchId } : {}) }, orderBy: [{ field: "createdAt", dir: "desc" }], limit }, { enabled: items.length > 0 }).data;
  const latest = useMemo(() => {
    const m = new Map<string, StaffRequest>();
    for (const r of rows) if (r.kind === "label" && !m.has(logOf(r).itemId)) m.set(logOf(r).itemId, r);
    return m;
  }, [rows]);
  /** أقدم من اللي اتحمل (Saqr 2027-01-01 22:09) */
  const more = rows.length >= limit ? () => setLimit((n) => n + 300) : null;
  return { items, rows, latest, more };
}

/** an item's alert: its latest sticker, unless someone marked it as finished */
export const alertOf = (r: StaffRequest | undefined, now: number): DailyState => (r && r.status === "active" ? dailyState(logOf(r), now) : "none");

/** the button on the kitchen toolbar, with a dot when a sticker is close to expiry or expired */
export function DailyLabelsButton({ lists }: { lists: MfgLists }) {
  const d = useDailyLabels(lists);
  const now = useNow(30_000);
  const [open, setOpen] = useState(false);
  if (!d.items.length) return null;
  const states = d.items.map((i) => alertOf(d.latest.get(i.id), now));
  const dot = states.includes("expired") ? "bg-danger" : states.includes("soon") ? "bg-warn" : null;
  return (
    <>
      <Button variant="secondary" icon={<Sticker className="size-4.5" />} onClick={() => setOpen(true)} className="relative">
        <span className="max-sm:sr-only">ستيكرات</span>
        {dot ? <span className={cn("absolute -top-1 -end-1 size-3.5 rounded-full ring-2 ring-bg", dot, "animate-pulse")} aria-label="فيه أصناف قربت تنتهي" /> : null}
      </Button>
      {open ? <DailyLabelsDialog lists={lists} d={d} now={now} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DailyLabelsDialog({ lists, d, now, onClose }: { lists: MfgLists; d: ReturnType<typeof useDailyLabels>; now: number; onClose: () => void }) {
  const [shownLog, setShownLog] = useState(150);
  const db = useDb();
  const { toast } = useToast();
  const { staff, branchId } = useSession();
  const [tab, setTab] = useState<"items" | "log">("items");
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const design = lists.dailyLabelDesign ?? 2;
  const add = (id: string, n: number) => setBasket((b) => { const q = Math.max(0, Math.min(50, (b[id] ?? 0) + n)); const x = { ...b }; if (q) x[id] = q; else delete x[id]; return x; });
  const total = Object.values(basket).reduce((a, n) => a + n, 0);
  const by = staff?.name ?? "";

  const finish = async (r: StaffRequest) => { await db.update("staffRequests", r.id, { status: "used" }); };

  const print = async () => {
    if (!total) return;
    const bt = btWanted() ? btReady() : null;
    bt?.catch(() => undefined);
    setBusy(true);
    const at = new Date().toISOString();
    const picked = d.items.filter((i) => basket[i.id]);
    const logs: (DailyLog & { hours: number })[] = picked.map((i) => ({ itemId: i.id, name: i.name, qty: basket[i.id], madeAt: at, expiresAt: expiryOf(at, i.hours), by, afterOpen: !!i.afterOpen, hours: i.hours }));
    const stickers: DailySticker[] = logs.flatMap((l) => Array.from({ length: l.qty }, () => l));
    try {
      const pset = printOf(lists, branchId);
      const station = viaStation(pset, pset.stickerPrinterId);
      if (bt) {
        await btSend(await stickerBytesAny({ daily: stickers, size: SIZE, design }), bt);
        toast({ tone: "success", title: `اتبعتت ${stickers.length} ستيكر لطابعة البلوتوث`, duration: 2000 });
      } else if (station) {
        const payload: DailyPayload = { daily: stickers, size: SIZE, design };
        await queuePrint(db, { printer: station, kind: "sticker", payload: payload as unknown as Record<string, unknown> }, staff?.id ?? null, pset);
        toast({ tone: "success", title: `اتبعتت ${stickers.length} ستيكر لـ ${station.name}`, duration: 2000 });
      } else await printStickers(SIZE, stickers.map((s, i) => <DailyLabel key={i} s={s} size={SIZE} design={design} fit />));
      for (const l of logs) {
        const prev = d.latest.get(l.itemId);
        if (prev && prev.status === "active") await db.update("staffRequests", prev.id, { status: "used" });
        const { hours: _h, ...data } = l;
        await db.insert("staffRequests", { kind: "label", memberId: staff?.id ?? null, checkId: null, branchId: branchId ?? null, status: "active", amount: 0, data: data as unknown as Record<string, unknown>, createdBy: staff?.id ?? null });
      }
      setBasket({});
    } catch (e) {
      toast({ tone: "error", title: "تعذر الطباعة", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const tone: Record<DailyState, string> = { none: "border-line", ok: "border-line", soon: "border-warn bg-warn-soft", expired: "border-danger bg-danger-soft" };
  return (
    <Dialog open onClose={onClose} size="xl" title="ستيكرات الأعمال اليومية"
      footer={tab === "items" ? <>
        {total ? <Button variant="ghost" icon={<Trash2 />} onClick={() => setBasket({})}>فضّي السلة</Button> : null}
        <Button size="lg" icon={<Printer />} loading={busy} disabled={!total} onClick={() => void print()}>اطبع {total ? `(${total})` : ""}</Button>
      </> : undefined}>
      <div className="grid gap-3">
        <BtPrinter />
        <Segmented size="sm" label="القائمة" value={tab} onChange={setTab} options={[{ value: "items", label: "الأصناف" }, { value: "log", label: "السجل" }]} />
        {tab === "items" ? (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {d.items.map((i: DailyItem) => {
              const r = d.latest.get(i.id);
              const st = alertOf(r, now);
              const q = basket[i.id] ?? 0;
              const l = r ? logOf(r) : null;
              return (
                <li key={i.id} className={cn("grid gap-1.5 rounded-2xl border-2 p-2.5", tone[st], q && "ring-2 ring-primary")}>
                  <button type="button" className="grid gap-0.5 text-start" onClick={() => add(i.id, 1)}>
                    <b className="text-[17px] leading-snug">{i.name}</b>
                    <span className="text-[12.5px] text-muted">صلاحية {lifeText(i.hours)}{i.afterOpen ? " من الفتح" : ""}</span>
                    {l ? <span className="text-[12px] text-muted">آخر طباعة: {hm(l.madeAt)} · {l.by}</span> : <span className="text-[12px] text-muted">لسه ماتطبعش</span>}
                    {st === "soon" ? <Badge tone="warn" size="sm">قرّب ينتهي {l ? hm(l.expiresAt) : ""}</Badge> : st === "expired" ? <Badge tone="danger" size="sm">انتهى {l ? hm(l.expiresAt) : ""}</Badge> : null}
                  </button>
                  <div className="flex items-center gap-1">
                    <IconButton size="sm" label="أقل" disabled={!q} onClick={() => add(i.id, -1)}><Minus /></IconButton>
                    <span className="num w-7 text-center text-[17px] font-bold">{q}</span>
                    <IconButton size="sm" label="أكتر" onClick={() => add(i.id, 1)}><Plus /></IconButton>
                    <span className="flex-1" />
                    {r && (st === "soon" || st === "expired") ? <Button size="sm" variant="ghost" onClick={() => void finish(r)}>اتشال</Button> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          d.rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead className="text-muted"><tr><th className="p-1.5 text-start">الوقت</th><th className="p-1.5 text-start">الصنف</th><th className="p-1.5 text-start">العدد</th><th className="p-1.5 text-start">المسؤول</th><th className="p-1.5 text-start">ينتهي</th></tr></thead>
                <tbody>
                  {d.rows.slice(0, shownLog).map((r) => { const l = logOf(r); return (
                    <tr key={r.id} className="border-t border-line">
                      <td className="p-1.5 num">{new Date(l.madeAt).toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" })} {hm(l.madeAt)}</td>
                      <td className="p-1.5 font-semibold">{l.name}</td>
                      <td className="p-1.5 num">{l.qty}</td>
                      <td className="p-1.5">{l.by}</td>
                      <td className="p-1.5 num">{hm(l.expiresAt)}{r.status === "used" ? <span className="ms-1 text-muted">(اتشال/اتجدد)</span> : null}</td>
                    </tr>
                  ); })}
                </tbody>
              </table>
              {d.rows.length > shownLog || d.more ? <div className="flex justify-center py-2"><button type="button" className="rounded-xl border border-line px-4 py-2 text-[13.5px] font-semibold text-ink-2 hover:bg-surface-2" onClick={() => (d.rows.length > shownLog ? setShownLog((n) => n + 150) : d.more?.())}>عرض أقدم</button></div> : null}
            </div>
          ) : <EmptyState compact icon={<Sticker />} title="لسه مفيش طباعة" />
        )}
      </div>
    </Dialog>
  );
}
