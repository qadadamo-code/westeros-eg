/**
 * طلبات التوصيل (Saqr 2026-11-29): a fixed button at the top of the cashier opens every delivery order of the branch, short and simple.
 *   - invoice: open / closed;  delivery: في المطبخ → في التسليم (الباس) → الطيار في الطريق → تم التسليم
 *   - number, driver, customer, phone, order time and how long it has taken
 *   - search + filters (invoice, delivery state, driver); the total of what is shown
 *   - order: open in the kitchen, open at the pass, open on the road, open delivered, then closed on the road, at the pass, delivered
 */
import { useEffect, useMemo, useState } from "react";
import { Bike, CheckCheck, Search } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { Check, Customer, DispatchInfo, Order, OrderItem } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { nowIso, startOfDay } from "@/lib/time";
import { useT } from "@/i18n/i18n";
import { Badge, Button, Dialog, EmptyState, Input, Select, type Tone } from "@/ui";
import { cn } from "@/lib/cn";

export type DeliveryStage = "kitchen" | "pass" | "road" | "delivered";

export const STAGE_LABEL: Record<DeliveryStage, string> = { kitchen: "في المطبخ", pass: "في التسليم (الباس)", road: "الطيار في الطريق", delivered: "تم التسليم" };
const STAGE_TONE: Record<DeliveryStage, Tone> = { kitchen: "warn", pass: "info", road: "brass", delivered: "ok" };

/** where a delivery order is now (pure) */
export function stageOf(o: Pick<Order, "deliveryStatus">, items: Pick<OrderItem, "status">[]): DeliveryStage {
  if (o.deliveryStatus === "delivered") return "delivered";
  if (o.deliveryStatus === "picked_up") return "road";
  const live = items.filter((i) => i.status !== "void");
  return live.length && live.every((i) => i.status === "ready" || i.status === "served") ? "pass" : "kitchen";
}

const RANK: Record<string, number> = { "open:kitchen": 0, "open:pass": 1, "open:road": 2, "open:delivered": 3, "closed:road": 4, "closed:pass": 5, "closed:delivered": 6, "closed:kitchen": 7 };
/** the board's order (pure): open ones first by stage, oldest first; then closed ones, newest first */
export function rankOf(open: boolean, stage: DeliveryStage) {
  return RANK[`${open ? "open" : "closed"}:${stage}`] ?? 9;
}

const isOpen = (c: Check | undefined) => !!c && (c.status === "open" || c.status === "bill_requested");

export function DeliveryBoard({ open, onClose, customers, drivers, onPick }: {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  drivers: { id: string; name: string }[];
  onPick: (c: Check, open: boolean) => void;
}) {
  const { L, lang } = useT();
  const db = useDb();
  const { branchId } = useSession();
  const since = useMemo(() => startOfDay().toISOString(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const br = branchId ? { branchId } : {};
  const today = useLive("orders", { where: { mode: "delivery", ...br }, gte: { openedAt: since } }, { enabled: open }).data;
  // still open from before today (the driver settles before the day closes)
  const older = useLive("orders", { where: { mode: "delivery", status: "open", ...br } }, { enabled: open }).data;
  const orders = useMemo(() => {
    const m = new Map<string, Order>();
    for (const o of [...today, ...older]) if (o.status !== "void" && o.checkId) m.set(o.id, o);
    return [...m.values()];
  }, [today, older]);
  const checkIds = [...new Set(orders.map((o) => o.checkId!))];
  const checks = useLive("checks", { where: { id: checkIds.length ? checkIds : ["-"] } }, { enabled: open && checkIds.length > 0 }).data;
  const items = useLive("orderItems", { where: { orderId: orders.length ? orders.map((o) => o.id) : ["-"] } }, { enabled: open && orders.length > 0 }).data;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [open]);

  const [q, setQ] = useState("");
  const [inv, setInv] = useState("");
  const [st, setSt] = useState("");
  const [drv, setDrv] = useState("");

  const rows = useMemo(() => {
    const checkById = new Map(checks.map((c) => [c.id, c]));
    const custById = new Map(customers.map((c) => [c.id, c]));
    const drvById = new Map(drivers.map((d) => [d.id, d.name]));
    const list = orders.map((o) => {
      const c = checkById.get(o.checkId!);
      const cu = custById.get(o.customerId ?? c?.customerId ?? "");
      const stage = stageOf(o, items.filter((i) => i.orderId === o.id));
      const on = isOpen(c);
      const end = o.dispatch?.deliveredAt ?? (on ? null : c?.closedAt ?? null);
      return { o, c, on, stage, cust: cu?.name ?? "", phone: cu?.phone ?? "", driver: o.driverId ? drvById.get(o.driverId) ?? "" : "", total: (c?.total ?? 0) as Units, mins: Math.max(0, Math.round(((end ? Date.parse(end) : now) - Date.parse(o.openedAt)) / 60_000)) };
    });
    return list.sort((a, b) => rankOf(a.on, a.stage) - rankOf(b.on, b.stage) || (a.on ? a.o.openedAt.localeCompare(b.o.openedAt) : b.o.openedAt.localeCompare(a.o.openedAt)));
  }, [orders, checks, items, customers, drivers, now]);

  const term = q.trim().toLowerCase();
  const shown = rows.filter((r) =>
    (!inv || (inv === "open") === r.on) && (!st || r.stage === st) && (!drv || (drv === "-" ? !r.o.driverId : r.o.driverId === drv)) &&
    (!term || String(r.o.number).includes(term) || r.cust.toLowerCase().includes(term) || r.phone.includes(term) || r.driver.toLowerCase().includes(term)),
  );
  const total = shown.reduce((a, r) => a + r.total, 0) as Units;
  const filtered = !!(term || inv || st || drv);

  const move = (o: Order, to: "picked_up" | "delivered") => {
    const at = nowIso();
    const d = (o.dispatch ?? {}) as Partial<DispatchInfo>;
    void db.update("orders", o.id, { deliveryStatus: to, dispatch: { ...d, stage: to, ...(to === "picked_up" ? { pickedUpAt: at } : { deliveredAt: at }) } as DispatchInfo });
  };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });

  return (
    <Dialog open={open} onClose={onClose} size="xl" title={L("طلبات التوصيل", "Delivery orders")}>
      <div className="grid gap-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_9rem_11rem_10rem]">
          <Input aria-label={L("بحث", "Search")} icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("رقم الطلب، الزبون، التليفون أو المندوب", "Order, customer, phone or driver")} />
          <Select aria-label={L("حالة الفاتورة", "Invoice")} value={inv} onChange={(e) => setInv(e.target.value)} options={[{ value: "", label: L("كل الفواتير", "All invoices") }, { value: "open", label: L("مفتوحة", "Open") }, { value: "closed", label: L("مغلقة", "Closed") }]} />
          <Select aria-label={L("حالة التوصيل", "Delivery")} value={st} onChange={(e) => setSt(e.target.value)} options={[{ value: "", label: L("كل الحالات", "All states") }, ...(Object.keys(STAGE_LABEL) as DeliveryStage[]).map((k) => ({ value: k, label: STAGE_LABEL[k] }))]} />
          <Select aria-label={L("المندوب", "Driver")} value={drv} onChange={(e) => setDrv(e.target.value)} options={[{ value: "", label: L("كل المندوبين", "All drivers") }, { value: "-", label: L("من غير مندوب", "No driver") }, ...drivers.map((d) => ({ value: d.id, label: d.name }))]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13.5px]">
          <span className="text-muted">{filtered ? L(`${shown.length} من ${rows.length} طلب`, `${shown.length} of ${rows.length}`) : L(`${rows.length} طلب`, `${rows.length} orders`)}</span>
          <span className="font-semibold">{L("إجمالي الفواتير الظاهرة", "Total shown")}: <span className="num">{formatMoney(total, { lang })}</span></span>
        </div>
        {shown.length ? (
          <div className="grid gap-1.5">
            {shown.map((r) => (
              <div key={r.o.id} className={cn("grid items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 sm:grid-cols-[4rem_1fr_auto]", r.on ? "border-line bg-surface" : "border-line/60 bg-surface-2/60")}>
                <button type="button" onClick={() => r.c && onPick(r.c, r.on)} className="num text-start text-[17px] font-black hover:underline">#{r.o.number}</button>
                <button type="button" onClick={() => r.c && onPick(r.c, r.on)} className="grid min-w-0 gap-1 text-start">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Badge size="sm" tone={r.on ? "primary" : "neutral"}>{r.on ? L("مفتوحة", "Open") : L("مغلقة", "Closed")}</Badge>
                    <Badge size="sm" tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>
                    <span className="truncate text-[13.5px] font-semibold">{r.cust || L("زبون", "Customer")}</span>
                    {r.phone ? <span className="num text-[12.5px] text-muted" dir="ltr">{r.phone}</span> : null}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 text-[12.5px] text-muted">
                    <span className="inline-flex items-center gap-1"><Bike className="size-3.5" />{r.driver || L("من غير مندوب", "No driver")}</span>
                    <span className="num" dir="ltr">{time(r.o.openedAt)}</span>
                    <span className={cn("num", r.on && r.stage !== "delivered" && r.mins >= 45 && "font-semibold text-danger")}>{L(`${r.mins} دقيقة`, `${r.mins} min`)}</span>
                    <span className="num font-semibold text-ink">{formatMoney(r.total, { lang })}</span>
                  </span>
                </button>
                <span className="flex gap-1.5 justify-self-end">
                  {r.stage === "kitchen" || r.stage === "pass" ? (
                    <Button size="sm" variant="secondary" icon={<Bike />} onClick={() => move(r.o, "picked_up")}>{L("خرج مع الطيار", "Out")}</Button>
                  ) : r.stage === "road" ? (
                    <Button size="sm" variant="secondary" icon={<CheckCheck />} onClick={() => move(r.o, "delivered")}>{L("اتسلم", "Delivered")}</Button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState compact icon={<Bike />} title={rows.length ? L("مفيش طلبات بالفلتر ده", "Nothing matches") : L("مفيش طلبات توصيل النهارده", "No delivery orders today")} />
        )}
      </div>
    </Dialog>
  );
}
