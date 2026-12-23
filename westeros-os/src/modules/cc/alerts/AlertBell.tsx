/**
 * مركز التنبيهات (Saqr 2026-12-14; Facebook-style redesign, Mohammed 2026-12-15 «زي سستم فيسبوك»): one place that
 * works the alerts out once for the whole app and hands them to the bell, the side menu counts, the page tabs and the
 * popup on opening.
 * - the bell: unread count, «الكل / غير المقروءة» tabs, «جديدة / قبل كده», each alert says WHERE it is
 *   (القسم › الصفحة) and since when, and opening it lands on the exact card/row (`?focus=` → FocusOnArrive).
 * - «شفتها» hides an alert on this device until it changes (a new item, a new count).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, Bell, BellRing, Building2, Check, CheckCheck, ChevronLeft, Landmark, MapPin, Thermometer, Truck, Users, Warehouse } from "lucide-react";
import { useSession } from "@/auth/session";
import { cn } from "@/lib/cn";
import { Button, Dialog, IconButton, Popover } from "@/ui";
import { LEVEL, useCenterAlerts, type CenterAlert } from "./useCenter";
import { ring } from "../hall/alert";

const KEY = "westeros.alertsSeen";
const FIRST = "westeros.alertsFirst";
type Seen = Record<string, string>;
type First = Record<string, { sig: string; at: number }>;
const read = <T,>(k: string): T => { try { return JSON.parse(localStorage.getItem(k) ?? "{}") as T; } catch { return {} as T; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

/** where each page lives in the menu, so an alert can say «المخازن › حدود المخزون» */
const WHERE: Record<string, string> = {
  "/constants/company": "ثوابت النظام › ملف الشركة",
  "/stores/expiry": "المخازن › هينتهي قريب",
  "/stores/levels": "المخازن › حدود المخزون",
  "/stores/supply": "المخازن › طلب توريد",
  "/stores/purchase": "المخازن › طلب شراء",
  "/stores/temps": "المخازن › حرارة الثلاجات",
  "/finance/pos-audit": "الحسابات › تدقيق البيع والورديات",
  "/finance/journal": "الحسابات › القيود",
  "/hr/devices": "الموارد البشرية › أجهزة الموظفين",
  "/hr/payslips": "الموارد البشرية › الرواتب",
};
export const whereOf = (a: CenterAlert) => WHERE[a.path] ?? a.group;
const ICON: Record<string, ReactNode> = {
  "/stores/expiry": <AlarmClock />, "/stores/levels": <Warehouse />, "/stores/supply": <Truck />, "/stores/purchase": <Truck />,
  "/stores/temps": <Thermometer />, "/constants/company": <Building2 />, "/finance/pos-audit": <Landmark />, "/finance/journal": <Landmark />,
};
const iconOf = (a: CenterAlert) => ICON[a.path] ?? (a.group === "الموظفين" ? <Users /> : <Bell />);

/** the link an alert opens: its page, plus the card/row to land on */
export const hrefOf = (a: CenterAlert) => (a.focus ? `${a.path}?focus=${encodeURIComponent(a.focus)}` : a.path);

function ago(at: number) {
  const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (m < 1) return "دلوقتي";
  if (m < 60) return `من ${m} د`;
  const h = Math.round(m / 60);
  if (h < 24) return `من ${h} س`;
  const d = Math.round(h / 24);
  return d === 1 ? "إمبارح" : `من ${d} يوم`;
}

interface Center {
  all: CenterAlert[];
  fresh: CenterAlert[];
  seen: Seen;
  isNew: (a: CenterAlert) => boolean;
  mark: (list: CenterAlert[]) => void;
  firstAt: (a: CenterAlert) => number;
  /** unread alerts that live on these pages (side menu rows, page tabs) */
  countFor: (paths: string[]) => number;
}
const Ctx = createContext<Center | null>(null);

export function AlertCenterProvider({ children }: { children: ReactNode }) {
  const all = useCenterAlerts();
  const { staff } = useSession();
  const who = staff?.id ?? "owner";
  const [seen, setSeen] = useState<Seen>(() => read<Seen>(`${KEY}.${who}`));
  const [first, setFirst] = useState<First>(() => read<First>(`${FIRST}.${who}`));
  useEffect(() => { setSeen(read<Seen>(`${KEY}.${who}`)); setFirst(read<First>(`${FIRST}.${who}`)); }, [who]);
  // remember when each alert (in its current form) first showed on this device: the «من 5 د» in the list
  useEffect(() => {
    const cur = read<First>(`${FIRST}.${who}`);
    let changed = false;
    for (const a of all) if (cur[a.id]?.sig !== a.sig) { cur[a.id] = { sig: a.sig, at: Date.now() }; changed = true; }
    if (changed) { write(`${FIRST}.${who}`, cur); setFirst(cur); }
  }, [all, who]);
  const mark = useCallback((list: CenterAlert[]) => {
    const next = { ...read<Seen>(`${KEY}.${who}`) };
    for (const a of list) next[a.id] = a.sig;
    write(`${KEY}.${who}`, next);
    setSeen(next);
  }, [who]);
  const value = useMemo<Center>(() => {
    const isNew = (a: CenterAlert) => seen[a.id] !== a.sig;
    const fresh = all.filter(isNew);
    return {
      all, fresh, seen, isNew, mark,
      firstAt: (a) => first[a.id]?.at ?? Date.now(),
      countFor: (paths) => fresh.filter((a) => paths.some((p) => a.path === p || a.path.startsWith(`${p}/`))).length,
    };
  }, [all, seen, first, mark]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAlertCenter() {
  return useContext(Ctx);
}
/** unread alerts on these pages; 0 outside the provider (the /full backup, kiosk screens) */
export function useAlertCount(paths: string[]) {
  const c = useContext(Ctx);
  return c ? c.countFor(paths) : 0;
}

function Row({ a, unread, at, onOpen, onAck }: { a: CenterAlert; unread: boolean; at: number; onOpen: () => void; onAck?: () => void }) {
  return (
    <li className={cn("group relative flex items-start gap-3 rounded-2xl px-2.5 py-2.5 transition-colors hover:bg-surface-3/70", unread && "bg-brass-soft/40")}>
      <span className="relative mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-surface-3 text-ink-2 [&_svg]:size-[18px]">
        {iconOf(a)}
        <span className="absolute -bottom-0.5 -end-0.5 size-3.5 rounded-full ring-2 ring-surface" style={{ background: LEVEL[a.level].color }} title={LEVEL[a.level].label} />
      </span>
      <button type="button" className="min-w-0 flex-1 text-start" onClick={onOpen}>
        <span className="flex items-start gap-2">
          <b className={cn("min-w-0 flex-1 text-[13.5px] leading-snug", unread ? "text-ink" : "font-semibold text-ink-2")}>{a.title}</b>
          <span className="num shrink-0 pt-0.5 text-[11px] text-muted">{ago(at)}</span>
        </span>
        {a.detail ? <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-muted">{a.detail}</span> : null}
        <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-2">
          <MapPin className="size-3 shrink-0 text-brass-text" />
          <span className="truncate">{whereOf(a)}</span>
          {a.focus ? <span className="truncate text-muted">› {a.focus}</span> : null}
        </span>
      </button>
      <span className="flex shrink-0 flex-col items-center gap-1 self-stretch">
        {unread ? <span className="mt-1.5 size-2.5 rounded-full bg-[#e0245e]" aria-label="جديد" /> : <span className="mt-1.5 size-2.5" />}
        {onAck ? (
          <button type="button" onClick={onAck} title="شفتها" aria-label="شفتها" className="grid size-7 place-items-center rounded-full text-muted opacity-70 transition hover:bg-surface hover:text-ink group-hover:opacity-100">
            <Check className="size-4" />
          </button>
        ) : null}
      </span>
    </li>
  );
}

function List({ title, items, c, open }: { title: string; items: CenterAlert[]; c: Center; open: (a: CenterAlert) => void }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-0.5">
      <p className="px-2.5 pb-1 pt-2 text-[11.5px] font-bold text-muted">{title}</p>
      <ul className="grid gap-0.5">
        {items.map((a) => <Row key={a.id} a={a} unread={c.isNew(a)} at={c.firstAt(a)} onOpen={() => open(a)} onAck={c.isNew(a) ? () => c.mark([a]) : undefined} />)}
      </ul>
    </div>
  );
}

export function CenterBell() {
  const c = useAlertCenter();
  const nav = useNavigate();
  const [tab, setTab] = useState<"unread" | "all">("unread");
  if (!c) return null;
  const { all, fresh } = c;
  const list = tab === "all" ? all : fresh;
  const dayAgo = Date.now() - 24 * 3_600_000;
  const recent = list.filter((a) => c.firstAt(a) >= dayAgo);
  const older = list.filter((a) => c.firstAt(a) < dayAgo);
  const Icon = fresh.length ? BellRing : Bell;
  return (
    <Popover
      align="end"
      width="w-[400px] max-w-[calc(100vw-24px)]"
      trigger={({ props }) => (
        <span className="relative inline-flex">
          <IconButton label="الإشعارات" {...props}>
            <motion.span key={fresh.length} initial={{ rotate: 0 }} animate={fresh.length ? { rotate: [0, -14, 12, -8, 5, 0] } : {}} transition={{ duration: 0.6 }} className="grid place-items-center">
              <Icon />
            </motion.span>
          </IconButton>
          <AnimatePresence>
            {fresh.length ? (
              <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }}
                className="num pointer-events-none absolute -end-1 -top-1 grid h-[19px] min-w-[19px] place-items-center rounded-full bg-[#e0245e] px-1 text-[11px] font-bold text-white shadow-[0_2px_8px_-2px_rgba(224,36,94,.7)] ring-2 ring-surface">
                {fresh.length > 99 ? "99+" : fresh.length}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </span>
      )}
    >
      {(close: () => void) => {
        const open = (a: CenterAlert) => { c.mark([a]); close(); nav(hrefOf(a)); };
        return (
          <div className="grid gap-1 p-2">
            <div className="flex items-center gap-2 px-2 pt-1.5">
              <p className="flex-1 text-[18px] font-extrabold">الإشعارات</p>
              {fresh.length ? (
                <button type="button" onClick={() => c.mark(fresh)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold text-ink-2 transition-colors hover:bg-surface-3">
                  <CheckCheck className="size-4" /> اعتبرهم كلهم اتشافوا
                </button>
              ) : null}
            </div>
            <div className="flex gap-1.5 px-2 pb-1">
              {([["unread", "غير المقروءة", fresh.length], ["all", "الكل", all.length]] as const).map(([k, label, n]) => (
                <button key={k} type="button" onClick={() => setTab(k)}
                  className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition-colors", tab === k ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-3")}>
                  {label}
                  <span className={cn("num rounded-full px-1.5 text-[11px]", tab === k ? "bg-bg/20" : "bg-surface-3")}>{n}</span>
                </button>
              ))}
            </div>
            {list.length ? (
              <div className="grid max-h-[65vh] gap-1 overflow-auto thin-scrollbar">
                <List title="جديدة" items={recent} c={c} open={open} />
                <List title="قبل كده" items={older} c={c} open={open} />
              </div>
            ) : (
              <div className="grid place-items-center gap-2 px-4 py-10 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-surface-3 text-faint"><Bell className="size-5" /></span>
                <b className="text-[14px]">{tab === "unread" ? "مفيش إشعارات جديدة" : "كله تمام"}</b>
                <span className="text-[12.5px] text-muted">أول ما يظهر حد أو تنبيه بيوصلك هنا لوحده.</span>
                {tab === "unread" && all.length ? <Button size="sm" variant="ghost" onClick={() => setTab("all")}>اعرض كل الإشعارات ({all.length})</Button> : null}
              </div>
            )}
          </div>
        );
      }}
    </Popover>
  );
}

/** الصلاحية والحد الأدنى كرسالة أول ما السيستم يفتح: مرة لكل تغيير، لحد «شفتها» */
export function CenterPopup() {
  const c = useAlertCenter();
  const nav = useNavigate();
  const pop = useMemo(() => (c ? c.all.filter((a) => a.popup && c.seen[`pop:${a.id}`] !== a.sig) : []), [c]);
  // Saqr 2026-12-18: تنبيه جديد بيطلع بصوت (زي تقرير مراجعة المطبخ للمدير)
  const popKey = pop.map((a) => `${a.id}:${a.sig}`).join("|");
  useEffect(() => {
    if (popKey) ring("bell", 2);
  }, [popKey]);
  if (!c || !pop.length) return null;
  const ack = () => c.mark(pop.map((a) => ({ ...a, id: `pop:${a.id}` })));
  return (
    <Dialog open onClose={ack} size="sm" title={pop.every((a) => a.group === "المخزن" || a.group === "المخازن") ? "⚠️ تنبيهات المخزن" : "⚠️ تنبيهات مهمة"} footer={<Button className="w-full" icon={<Check />} onClick={ack}>شفتها</Button>}>
      <ul className="grid gap-1">
        {pop.map((a) => <Row key={a.id} a={a} unread at={c.firstAt(a)} onOpen={() => { ack(); nav(hrefOf(a)); }} />)}
      </ul>
      <p className="mt-3 flex items-center gap-1 text-[12.5px] text-muted">التنبيهات دي موجودة دايما في الجرس فوق <ChevronLeft className="size-3.5" /></p>
    </Dialog>
  );
}
