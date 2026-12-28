/**
 * شاشة الباس/التسليم (Saqr 2026-12-12): بسيطة وخفيفة وسهلة. فوق الطلبات الجاهزة بكروت كبيرة، وتحت اللي لسه بيتحضر.
 * على كل طلب جاهز: «نادي الزبون» (صوت على الجهاز برقم الطلب أو البيجر)، «نادي الويتر» لطلبات الصالة، «سلّم للمندوب» للتوصيل،
 * و«اتسلم» يقفله من الباس.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ring } from "@/modules/cc/hall/alert";
import { createPortal } from "react-dom";
import { BellRing, Check, ChefHat, ChevronDown, Maximize2, Megaphone, Minimize2, ShoppingBag, Truck, UtensilsCrossed } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { callPickupGuest, pushReadyOf } from "@/modules/cc/hall/PushRelay";
import type { Order } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { pingWaiter, unlockAudio, useNow } from "@/lib/service-calls";
import { Button, Dialog, EmptyState, useToast } from "@/ui";
import { useKitchen } from "@/modules/kitchen/useKitchen";
import { ageLevel, ageMinutes, buildTickets, type Ticket } from "@/modules/kitchen/kds";
import { useChannelName } from "@/modules/pos/channelName";
import { applyAction } from "@/modules/kitchen/ops";
import { listsOf } from "../lib";
import { hallOf } from "../hall/setup";
import { printOf } from "../print/setup";
import { useCallWaiter } from "../hall/staffUi";
import { DRIVER, driverOf } from "../finance/delivery";
import { assignDriver, callDriverAt, pickUp, undoPickUp } from "../dispatch/ops";
import { notifyMembers } from "../hall/staffPush";
import { shownMods } from "@/modules/cc/menu/optShow";


export default function PassPage() {
  const { L } = useT();
  const db = useDb();
  const { toast } = useToast();
  const { branchId, restaurant } = useSession();
  const repo = useRepo();
  const data = useKitchen();
  const now = useNow(10_000);
  const chName = useChannelName();
  // شاشة كاملة (Saqr 2026-12-14): the page over the whole screen, and the browser's full screen where allowed
  const [full, setFull] = useState(false);
  useEffect(() => {
    const off = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("fullscreenchange", off);
    return () => document.removeEventListener("fullscreenchange", off);
  }, []);
  const toggleFull = () => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    } else {
      setFull(true);
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  };
  const lists = listsOf(useLive("mfgSettings").data[0]);
  const hallStaff = hallOf(lists, branchId).system !== "self";
  // no KDS kitchen screen (the kitchen works on printers), whatever the hall system: the pickup staff say when an order
  // is ready, from here (Saqr 2026-12-14 19:35, widened 19:57)
  const passReady = !!printOf(lists, branchId).kitchenPrint;
  const callWaiter = useCallWaiter();
  const drivers = useLive("finDocs", { where: { kind: DRIVER } }).data.filter((d) => d.kind === DRIVER && d.status === "active" && driverOf(d).role === "driver" && (!branchId || !d.branchId || d.branchId === branchId));
  const [pick, setPick] = useState<Ticket | null>(null);

  const tickets = useMemo(() => buildTickets(data.orders, data.items, { includeReady: true, now }), [data.orders, data.items, now]);
  const ready = tickets.filter((t) => t.state === "ready");
  const cooking = tickets.filter((t) => t.state !== "ready");
  const readyRef = useRef<Set<string>>(new Set());
  readyRef.current = new Set(ready.map((t) => t.key));
  // موبايل الزبون عليه التنبيه ولا لأ: لو لأ، الموظف يناديه بالصوت أو بالاسم (Saqr 2026-12-18 20:19)
  const [pushOn, setPushOn] = useState<Set<string>>(() => new Set());
  const readyIds = ready.filter((t) => t.kind !== "delivery").map((t) => t.order.id).sort().join(",");
  useEffect(() => {
    let on = true;
    const load = () => void pushReadyOf(repo, readyIds ? readyIds.split(",") : []).then((s) => on && setPushOn(s)).catch(() => undefined);
    load();
    const t = setInterval(load, 30_000);
    return () => { on = false; clearInterval(t); };
  }, [repo, readyIds]);
  // a clear ring when an order becomes ready (Saqr 2026-12-14 19:07); the first tap anywhere opens the sound
  const seen = useRef<Set<string> | null>(null);
  /** orders this pass device marked ready itself */
  const mine = useRef<Set<string>>(new Set());
  useEffect(() => {
    const on = () => unlockAudio();
    document.addEventListener("pointerdown", on, { once: true });
    return () => document.removeEventListener("pointerdown", on);
  }, []);
  useEffect(() => {
    const keys = new Set(ready.map((t) => t.key));
    // جاهز من شاشة المطبخ بس اللي يرن؛ اللي ضغط «جاهز» من جهاز التسليم نفسه ما يرنش (Saqr 2026-12-15 15:51)
    if (seen.current && ready.some((t) => !seen.current!.has(t.key) && !mine.current.has(t.order.id))) ring("bell", 3);
    if (data.orders.length || seen.current) seen.current = keys;
  }, [ready.map((t) => t.key).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  // جاهز وما حدا نادى عليه (Saqr 2026-12-14 19:21): the pass device rings again every 30 seconds until the staff call
  // the customer, the waiter or the driver (or hand it over)
  const [called, setCalled] = useState<Set<string>>(() => new Set());
  const mark = (t: Ticket) => setCalled((s) => new Set(s).add(t.key));
  const waitingCall = ready.filter((t) => !called.has(t.key) && !mine.current.has(t.order.id)).length;
  /** كروت مفتوحة لعرض الأصناف (Saqr 2026-12-15 15:33) */
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const nm = (n: unknown) => (typeof n === "string" ? n : ((n as { ar?: string; en?: string } | null)?.ar ?? (n as { en?: string } | null)?.en ?? ""));
  const lines = (t: Ticket) => (
    <ul className="grid gap-1.5 px-3 pb-2 text-[14px]">
      {t.items.map((i) => (
        <li key={i.id} className="flex items-start gap-2">
          <b className="num min-w-[2ch] text-ink" dir="ltr">{i.qty}×</b>
          <span className="min-w-0 flex-1">
            <span className={cn("font-semibold", i.status === "ready" ? "text-ok" : "text-ink")}>{nm(i.name)}</span>
            {i.modifiers?.length && shownMods(i.modifiers, "kitchen").length ? <span className="block text-[12.5px] text-ink-2">{shownMods(i.modifiers, "kitchen").map((m) => nm(m.name)).join("، ")}</span> : null}
            {i.notes ? <span className="block text-[12.5px] font-semibold text-warn">{i.notes}</span> : null}
          </span>
          {i.status === "ready" ? <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-label={L("جاهز", "Ready")} /> : null}
        </li>
      ))}
    </ul>
  );
  const summary = (t: Ticket) => t.items.map((i) => `${i.qty}× ${nm(i.name)}`).join("، ");
  const fold = (t: Ticket, cls: string) => (
    <button type="button" aria-expanded={open.has(t.key)} onClick={() => toggle(t.key)} className={cn("flex w-full items-start gap-2 text-start", cls)}>
      <span className={cn("min-w-0 flex-1", open.has(t.key) ? "font-semibold text-ink" : "line-clamp-2")}>{open.has(t.key) ? L(`الأصناف (${t.items.length})`, `Items (${t.items.length})`) : summary(t)}</span>
      <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted transition-transform", open.has(t.key) && "rotate-180")} aria-hidden />
    </button>
  );
  useEffect(() => {
    if (!waitingCall) return;
    const t = setInterval(() => ring("bell", 2), 30_000);
    return () => clearInterval(t);
  }, [waitingCall]);

  // طلبات التطبيقات بكودها، والمحلي/التيك أواي برقم البيجر لو متسجل (Saqr 2026-12-20)
  const head = (t: Ticket): { big: string; tag: string | null; sub: string | null } => {
    const ext = (t.order.externalRef ?? "").trim();
    if (t.order.source === "aggregator" && ext) return { big: ext, tag: "كود", sub: `#${t.order.number}` };
    if (t.order.pager) return { big: String(t.order.pager), tag: "بيجر", sub: `#${t.order.number}` };
    return { big: `#${t.order.number}`, tag: null, sub: null };
  };
  const where = (t: Ticket) => {
    const pager = "";
    if (t.kind === "delivery") return `توصيل${t.order.delivery?.area ? ` · ${t.order.delivery.area}` : ""}`;
    if (t.kind === "takeaway") return `تيك أواي${pager}`;
    const tb = t.order.tableIds.map((x) => data.tableLabel.get(x) ?? "?").join("+");
    return `${tb ? `ترابيزة ${tb}` : "صالة"}${pager}`;
  };
  /** محلي / استلام / توصيل / طلبات… (اسم قناة البيع لو موجود) */
  const typeOf = (t: Ticket) => chName(t.order) || (t.kind === "delivery" ? "توصيل" : t.kind === "takeaway" ? "استلام" : "محلي");
  const forDriver = (t: Ticket) => t.kind === "delivery" || t.order.source === "aggregator";
  /** الوقت المتبقي للتجهيز: لحد وقت الجاهزية لو محسوب، وإلا لحد حد التأخير في إعدادات المطبخ */
  const timing = (t: Ticket) => {
    const dues = t.items.map((i) => (i.dueAt ? Date.parse(i.dueAt) : 0)).filter(Boolean);
    const start = Date.parse(t.firedAt);
    const due = dues.length ? Math.max(...dues) : start + data.settings.redMin * 60_000;
    const left = Math.round((due - now) / 60_000);
    const level = dues.length ? (left < 0 ? "red" : left <= 2 ? "amber" : "ok") : ageLevel(ageMinutes(t.firedAt, now), data.settings);
    return { left, level, text: left < 0 ? `متأخر ${-left} د` : left === 0 ? "دلوقتي" : `باقي ${left} د` };
  };
  const icon = (t: Ticket) => (t.kind === "delivery" ? <Truck /> : t.kind === "takeaway" ? <ShoppingBag /> : <UtensilsCrossed />);

  const markReady = async (t: Ticket) => {
    mine.current.add(t.order.id);
    await applyAction(db, t.items.filter((i) => i.status === "sent" || i.status === "preparing"), "bump");
  };
  const serve = async (t: Ticket) => {
    await applyAction(db, t.items.filter((i) => i.status === "ready"), "serve");
  };
  const callGuest = (t: Ticket) => {
    const again = called.has(t.key);
    mark(t);
    if (restaurant) {
      const rid = restaurant.id;
      void callPickupGuest(repo, rid, t.order.id, t.order.number, t.order.pager ?? null, again);
      // تذكير على موبايل الزبون بعد دقيقة ودقيقتين لو لسه ما استلمش (Saqr 2026-12-18 20:19)
      if (!again) for (const ms of [60_000, 120_000]) window.setTimeout(() => {
        if (readyRef.current.has(t.key)) void callPickupGuest(repo, rid, t.order.id, t.order.number, t.order.pager ?? null, true);
      }, ms);
    }
    // النداء ما بيرنش على جهاز التسليم نفسه لكل قنوات البيع (Saqr 2026-12-22): بيوصل لموبايل الزبون وشاشة الاستلام بس
    toast({ title: L(`اتنادى على طلب #${t.order.number}`, `Called order #${t.order.number}`), tone: "success", duration: 1500 });
  };
  // «نادي المندوب» بيرن على موبايل المندوب مش على جهاز التسليم (Saqr 2026-12-21): المندوب المختار، أو كل مناديب الفرع لو لسه محدش اتحدد.
  // طلبات شركات التوصيل (مالهاش مندوب عندنا) أو مندوب مش مربوط بمستخدم: النداء بالصوت هنا زي الأول.
  const callDriver = async (t: Ticket) => {
    mark(t);
    const drv = t.order.driverId ? drivers.find((d) => d.id === t.order.driverId) : null;
    const own = t.kind === "delivery" && t.order.source !== "aggregator";
    const to = (drv ? [drv] : own ? drivers : []).map((d) => driverOf(d).memberId).filter((x): x is string => !!x);
    if (!to.length) {
      // من غير صوت على جهاز التسليم نفسه (Saqr 2026-12-22)
      toast({ title: L(`اتنادى على المندوب: طلب #${t.order.number}`, "Driver called"), tone: "success", duration: 1500 });
      return;
    }
    try {
      await callDriverAt(db, t.order);
      if (restaurant) void notifyMembers(repo, restaurant.id, to, { title: `طلب #${t.order.number} جاهز`, body: drv ? `${drv.name}، تعال استلم الطلب` : "طلب توصيل جاهز، تعال استلمه", url: `${location.origin}/app/driver`, tag: `drv-call-${t.order.id}` });
      toast({ title: drv ? L(`اتبعت النداء لموبايل ${drv.name}`, `Called ${drv.name}'s phone`) : L("اتبعت النداء لموبايلات المناديب", "Called the drivers' phones"), tone: "success", duration: 1800 });
    } catch (e) {
      toast({ title: L("تعذر النداء", "Call failed"), description: String((e as Error)?.message ?? e), tone: "error" });
    }
  };
  const callW = async (t: Ticket) => {
    mark(t);
    if (hallStaff) await callWaiter(t.order);
    else await pingWaiter(db, t.order);
    toast({ title: L(`اتبعت نداء للويتر: طلب #${t.order.number}`, "Waiter called"), tone: "success", duration: 1500 });
  };
  const handTo = async (t: Ticket, driverId: string) => {
    let o: Order = t.order;
    if (o.driverId !== driverId) {
      await assignDriver(db, o, driverId);
      o = { ...o, driverId, deliveryStatus: "assigned" } as Order;
    }
    const readyAt = t.items.reduce((m, i) => (i.readyAt && i.readyAt > m ? i.readyAt : m), "") || null;
    await pickUp(db, o, readyAt);
    await serve(t);
    setPick(null);
    const name = drivers.find((d) => d.id === driverId)?.name ?? "";
    // اتسلم بالغلط (Saqr 2026-12-23): تراجع يرجّعه جاهز هنا
    toast({ title: L(`طلب #${t.order.number} اتسلم للمندوب ${name}`, "Handed to the driver"), tone: "success", duration: 10_000, action: { label: L("تراجع", "Undo"), onClick: () => void (async () => {
      await undoPickUp(db, o);
      const served = (await db.list("orderItems", { where: { orderId: o.id } })).filter((i) => i.status === "served");
      if (served.length) await applyAction(db, served, "recall");
    })() } });
  };

  const body = (
    <div className="flex flex-col gap-4" onPointerDown={unlockAudio}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex min-w-0 flex-1 items-center gap-2 text-[22px] font-bold">
          <Check className="size-6 text-ok" aria-hidden /> {L("جاهز للتسليم", "Ready")} <span className="num text-muted">({ready.length})</span>
        </h1>
        <Button variant="secondary" icon={full ? <Minimize2 /> : <Maximize2 />} onClick={toggleFull}>{full ? L("خروج من الشاشة الكاملة", "Exit full screen") : L("شاشة كاملة", "Full screen")}</Button>
      </div>
      {ready.length ? (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr))]">
          {ready.map((t) => {
            const drv = t.order.driverId ? drivers.find((d) => d.id === t.order.driverId) : null;
            return (
              <li key={t.key} className="flex flex-col rounded-[18px] border-2 border-ok bg-surface shadow-sf-sm">
                <div className="flex items-center gap-2 rounded-t-[16px] bg-ok px-3 py-2 text-white">
                  {(() => { const h = head(t); return (
                    <span className="flex shrink-0 flex-col items-center leading-none">
                      {h.tag ? <span className="text-[11px] font-bold opacity-90">{h.tag}</span> : null}
                      <span className="font-display text-[30px] font-bold leading-none" dir="ltr">{h.big}</span>
                      {h.sub ? <span className="num text-[11px] font-semibold opacity-90" dir="ltr">{h.sub}</span> : null}
                    </span>
                  ); })()}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {/* اسم قناة البيع بخط كبير وواضح (Saqr 2026-12-20) */}
                    <span className="flex min-w-0 items-center gap-1.5 text-[21px] font-extrabold leading-tight [&_svg]:size-5">{icon(t)}<span className="truncate">{typeOf(t)}</span></span>
                    {where(t) ? <span className="truncate text-[13px] font-semibold opacity-90">{where(t)}</span> : null}
                  </span>
                </div>
                {!forDriver(t) && (t.kind !== "dine_in" || !hallStaff) ? (
                  <p className={cn("mx-3 mt-2 rounded-lg px-2 py-1 text-[12.5px] font-semibold", pushOn.has(t.order.id) ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn")}>
                    {pushOn.has(t.order.id) ? L("🔔 التنبيه مفعّل على موبايل الزبون", "Guest phone alerts on") : L("📵 الزبون ما فعّلش التنبيه: ناديه بالصوت أو بالرقم", "No phone alert: call out")}
                  </p>
                ) : null}
                {fold(t, "px-3 py-2 text-[13.5px] text-ink-2")}
                {open.has(t.key) ? lines(t) : null}
                <div className="mt-auto grid gap-2 border-t border-line p-2">
                  {forDriver(t) ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="lg" variant="brass" className="min-w-[8.5rem] flex-1 !whitespace-normal leading-tight" icon={<Megaphone className="size-5" />} onClick={() => void callDriver(t)}>{L("نادي المندوب", "Call driver")}</Button>
                      {t.kind === "delivery" ? (
                        <Button size="lg" className="min-w-[8.5rem] flex-1 !whitespace-normal leading-tight" icon={<Truck className="size-5" />} onClick={() => (drv ? void handTo(t, drv.id) : setPick(t))}>
                          {drv ? L(`سلّم لـ ${drv.name}`, `Hand to ${drv.name}`) : L("سلّم للمندوب", "Hand to driver")}
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {/* نادي الزبون: الخدمة الذاتية أو طلب استلام. نادي الجرسون: الخدمة الكاملة أو شبه الذاتية (Saqr 2026-12-14) */}
                      {t.kind !== "dine_in" || !hallStaff ? <Button size="lg" variant="brass" className="min-w-[8.5rem] flex-1 !whitespace-normal leading-tight" icon={<Megaphone className="size-5" />} onClick={() => callGuest(t)}>{called.has(t.key) ? L("نادي تاني", "Call again") : L("نادي الزبون", "Call guest")}</Button> : null}
                      {t.kind === "dine_in" && hallStaff ? (
                        <Button size="lg" variant="secondary" className="min-w-[8.5rem] flex-1 !whitespace-normal leading-tight" icon={<BellRing className="size-5" />} onClick={() => void callW(t)}>{L("نادي الجرسون", "Call waiter")}</Button>
                      ) : null}
                    </div>
                  )}
                  <Button size="lg" variant="ghost" icon={<Check className="size-5" />} onClick={() => void serve(t)}>{L("اتسلم", "Handed over")}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Check />} title={L("مفيش طلبات جاهزة دلوقتي", "Nothing ready yet")} />
      )}

      <h2 className="mt-2 flex items-center gap-2 text-[17px] font-bold">
        <ChefHat className="size-5 text-muted" aria-hidden /> {L("بيتحضر", "Cooking")} <span className="num text-muted">({cooking.length})</span>
      </h2>
      {cooking.length ? (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))]">
          {cooking.map((t) => {
            const done = t.items.filter((i) => i.status === "ready").length;
            const tm = timing(t);
            return (
              <li key={t.key} className={cn("grid gap-1 rounded-2xl border-2 bg-surface px-3 py-2", tm.level === "red" ? "border-danger" : tm.level === "amber" ? "border-warn" : "border-line")}>
                <div className="flex items-center gap-2 [&_svg]:size-4">
                  {(() => { const h = head(t); return <b className="num text-[20px]" dir="ltr">{h.tag ? <span className="text-[12px] font-semibold text-muted">{h.tag} </span> : null}{h.big}{h.sub ? <span className="text-[12px] font-semibold text-muted"> {h.sub}</span> : null}</b>; })()}
                  <span className="flex min-w-0 flex-1 items-center gap-1 text-[17px] font-extrabold text-ink [&_svg]:size-5">{icon(t)}<span className="truncate">{typeOf(t)}</span></span>
                  <span className="num text-[12.5px] text-muted">{done}/{t.items.length}</span>
                </div>
                {fold(t, "text-[12.5px] text-ink-2")}
                {open.has(t.key) ? <div className="-mx-3">{lines(t)}</div> : null}
                <span className={cn("num text-[14px] font-bold", tm.level === "red" ? "text-danger" : tm.level === "amber" ? "text-warn" : "text-ok")}>
                  {tm.text}{tm.level === "amber" && tm.left >= 0 ? " · قرب يتأخر" : ""}
                </span>
                {passReady ? (
                  <Button size="md" variant="brass" block icon={<Check className="size-4" />} onClick={() => void markReady(t)}>{L("جاهز", "Ready")}</Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="text-[13.5px] text-muted">{L("مفيش طلبات بتتحضر", "Nothing cooking")}</p>}

      <Dialog open={!!pick} onClose={() => setPick(null)} size="sm" title={pick ? L(`سلّم طلب #${pick.order.number} لمين؟`, "Which driver?") : ""}>
        {drivers.length ? (
          <div className="grid grid-cols-2 gap-2">
            {drivers.map((d) => (
              <Button key={d.id} size="lg" variant="secondary" onClick={() => pick && void handTo(pick, d.id)}>{d.name}</Button>
            ))}
          </div>
        ) : (
          <p className="text-[14px] text-muted">{L("مفيش مندوبين متعرفين للفرع ده.", "No drivers for this branch.")}</p>
        )}
      </Dialog>
    </div>
  );
  return full ? createPortal(<FullScreen>{body}</FullScreen>, document.body) : body;
}

const FullScreen = ({ children }: { children: ReactNode }) => <div className="fixed inset-0 z-[60] overflow-y-auto bg-bg p-4 sm:p-6">{children}</div>;
