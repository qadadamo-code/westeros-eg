/**
 * Side menu with Planet CRM's layout and design (Mohammed 2026-12-12: «ترتيب القائمة الجانبية، خود كل شيء بالتفصيل
 * والتصميم من Planet CRM»), with Westeros's own sections and pages.
 * From Planet (components/layout/Sidebar.tsx): a 64px icon rail that widens to 256px on hover (pushing the page,
 * not floating over it) and can be pinned open; logo in a gradient ring; sticky page search; «الأكثر استخداماً»
 * personal pins (edit, reorder, reset); «كل الأقسام» with icon wells, sub-menus as accordions drawn as a tree
 * (TreeNav with the sliding pill), red count pills, the page-bubble toggle on each row; one row of footer icons.
 */
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Bell, ChevronDown, ChevronRight, CornerDownLeft, Languages, Lock, Moon, Search, Sparkles, Sun, X } from "lucide-react";
import type { ModuleDef } from "@/modules/types";
import { useT, type TKey } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { useReduced, spring } from "@/ui";
import { useTheme } from "@/theme/theme";
import { useSession } from "@/auth/session";
import { Mark } from "./Logo";
import { useBrand } from "@/lib/brand";
import { NavBadge } from "./NavBadge";
import { useAlertCount } from "@/modules/cc/alerts/AlertBell";
import { useNav } from "./nav";
import { RestaurantSwitcher } from "./Switchers";
import { SyncIndicator } from "./SyncIndicator";
import { UserMenu } from "./UserMenu";
import { TreeNav, type TreeNavItem } from "@planet/components/ui/tree-nav";
import { SidebarBubbleToggle } from "@planet/components/bubbles/SidebarBubbleToggle";

type Icon = ComponentType<{ className?: string; strokeWidth?: number }>;

/* ───── Planet's nav colours (lib/navTheme.ts): the amber theme, and its dark variant ───── */
const NAV_LIGHT: Record<string, string> = {
  "--nav-surface": "#fffdf7", "--nav-border": "#fde68a", "--nav-well": "#fffbeb", "--nav-well-fg": "#92400e",
  "--nav-hover": "#fef3c7", "--nav-hover-fg": "#b45309", "--nav-from": "#f59e0b", "--nav-to": "#f97316", "--nav-glow": "rgba(245,158,11,.75)",
};
const NAV_DARK: Record<string, string> = {
  ...NAV_LIGHT,
  "--nav-surface": "color-mix(in srgb, #f59e0b 7%, #1e293b)", "--nav-border": "color-mix(in srgb, #f59e0b 30%, #334155)",
  "--nav-well": "color-mix(in srgb, #f59e0b 12%, #273449)", "--nav-well-fg": "#cbd5e1",
  "--nav-hover": "color-mix(in srgb, #f59e0b 30%, #334155)", "--nav-hover-fg": "color-mix(in srgb, #f59e0b 40%, #ffffff)",
};

/* ───── a menu row, flattened from the Westeros nav ───── */
interface Row { href: string; label: string; Icon: Icon; module?: ModuleDef; paths: string[] }
const sameRows = (a: Row[] | undefined, b: Row[]) => !!a && a.length === b.length && a.every((x, i) => x.href === b[i].href && x.label === b[i].label && x.paths.join() === b[i].paths.join() && x.module === b[i].module);
const isUnder = (pathname: string, p: string) => pathname === p || pathname.startsWith(`${p}/`);

/** ONE badge per row (Saqr 2026-12-18: two pills side by side cut the menu name «المخازن ..»).
 *  Unread alerts win (bell + count); otherwise the menu's own pending count. Tooltip names both. */
function NotifCount({ module, paths }: { module?: ModuleDef; paths?: string[] }) {
  const alerts = useAlertCount(paths ?? []);
  const use = module?.nav?.useBadge;
  return use ? <WithPending use={use} alerts={alerts} /> : <OneBadge pending={0} alerts={alerts} />;
}
function WithPending({ use, alerts }: { use: () => number | null; alerts: number }) {
  return <OneBadge pending={use() || 0} alerts={alerts} />;
}
function OneBadge({ pending, alerts }: { pending: number; alerts: number }) {
  if (!pending && !alerts) return null;
  const n = alerts || pending;
  const tip = [pending ? `${pending} مستني` : "", alerts ? `${alerts} إشعار` : ""].filter(Boolean).join(" · ");
  return (
    <span title={tip} className={cn("num relative grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1.5 text-[0.625rem] font-extrabold text-white", alerts ? "bg-[#e0245e] shadow-[0_2px_8px_-2px_rgba(224,36,94,.7)]" : "bg-rose-500 shadow-[0_2px_8px_-2px_rgba(244,63,94,.7)]")}>
      <span className="inline-flex items-center gap-0.5">{alerts ? <Bell className="size-2.5" /> : null}{n > 99 ? "99+" : n}</span>
      {alerts && pending ? <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-amber-400 ring-2 ring-[var(--nav-surface)]" /> : null}
    </span>
  );
}

/** مركز التنبيهات على القائمة (Mohammed 2026-12-15, like Planet CRM): how many unread alerts live under this row */
function AlertPill({ paths, small }: { paths: string[]; small?: boolean }) {
  const n = useAlertCount(paths);
  if (!n) return null;
  return (
    <span title={`${n} إشعار`} className={cn("num grid place-items-center rounded-full bg-[#e0245e] font-extrabold text-white shadow-[0_2px_8px_-2px_rgba(224,36,94,.7)]", small ? "absolute start-0.5 top-0.5 h-4 min-w-4 px-1 text-[0.5625rem] ring-2 ring-[var(--nav-surface)]" : "h-[18px] min-w-[18px] px-1.5 text-[0.625rem]")}>
      <span className="inline-flex items-center gap-0.5"><Bell className="size-2.5" />{n > 99 ? "99+" : n}</span>
    </span>
  );
}

/** 🛰️ Planet's icon well: the icon sits in a small square that lights with the state */
function IconWell({ Icon, tone }: { Icon?: Icon; tone: "active" | "open" | "idle" }) {
  if (!Icon) return null;
  return (
    <span
      className={cn(
        "grid size-[30px] shrink-0 place-items-center rounded-[10px] transition-all duration-200",
        tone === "active" ? "text-white" : tone === "open" ? "bg-slate-100 text-slate-600" : "bg-[var(--nav-well)] text-[var(--nav-well-fg)] group-hover:bg-[var(--nav-hover)] group-hover:text-[var(--nav-hover-fg)]",
      )}
      style={tone === "active" ? { backgroundImage: "linear-gradient(to bottom left, var(--nav-from), var(--nav-to))", boxShadow: "0 4px 12px -4px var(--nav-glow)" } : undefined}
    >
      <Icon className="size-4" />
    </span>
  );
}

const ActiveCtx = createContext<string | null>(null);

/** rows drawn as Planet's tree (thread + sliding pill) */
const Tree = memo(function Tree({ rows, className }: { rows: Row[]; className?: string }) {
  const active = useContext(ActiveCtx);
  const iconOf = new Map(rows.map((r) => [r.href, r.Icon]));
  const items: TreeNavItem[] = rows.map((r) => ({
    href: r.href,
    label: r.label,
    badge: (
      <>
        <NotifCount module={r.module} paths={r.paths} />
        <SidebarBubbleToggle href={r.href} label={r.label} />
      </>
    ),
    dataAttributes: { "data-tour-nav": r.href },
  }));
  if (!items.length) return null;
  return (
    <TreeNav
      items={items}
      activeHref={rows.find((r) => r.href === active)?.href ?? null}
      className={className}
      pillClassName="nav-pill"
      accentClassName="bg-[var(--nav-from)]"
      activeIconClassName="text-[var(--nav-from)]"
      rowClassName="min-h-10 py-1 font-bold"
      renderIcon={(it, on) => <IconWell Icon={iconOf.get(it.href)} tone={on ? "active" : "idle"} />}
    />
  );
});

/** one icon on the narrow rail */
function RailItem({ row }: { row: Row }) {
  const active = useContext(ActiveCtx) === row.href;
  return (
    <Link to={row.href} title={row.label} className="group relative flex justify-center rounded-xl p-1.5 transition-colors duration-200 hover:bg-slate-50">
      <IconWell Icon={row.Icon} tone={active ? "active" : "idle"} />
      {row.module ? <NavBadge module={row.module} className="absolute end-0.5 top-0.5 !h-4 !min-w-4 rounded-full !bg-rose-500 px-1 text-[0.5625rem] font-extrabold !text-white ring-2 ring-[var(--nav-surface)]" /> : null}
      <AlertPill paths={row.paths} small />
    </Link>
  );
}

/** a menu with sub-pages (التشغيل، الحسابات…): Planet's accordion group */
function Group({ m, expanded, open, onToggle, onRows }: { m: ModuleDef; expanded: boolean; open: boolean; onToggle: () => void; onRows: (href: string, rows: Row[]) => void }) {
  const { loc } = useT();
  const sub = m.nav!.useSub!();
  const { pathname } = useLocation();
  const fresh: Row[] = sub.map((s) => ({ href: s.to, label: s.label, Icon: s.Icon as Icon, module: s.module, paths: s.paths.map((p) => p.to) }));
  // the sub-menu hook hands a new list every render: keep the same rows while their pages and names are the same
  const kept = useRef<Row[]>(fresh);
  if (!sameRows(kept.current, fresh)) kept.current = fresh;
  const rows = kept.current;
  useEffect(() => onRows(m.nav!.path, rows), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = rows.some((r) => r.paths.some((p) => isUnder(pathname, p))) || !!m.nav!.activePaths?.some((p) => isUnder(pathname, p));
  const label = loc(m.title);
  if (!expanded) {
    return (
      <Link to={m.nav!.path} title={label} className="group relative flex justify-center rounded-xl p-1.5 transition-colors duration-200 hover:bg-slate-50">
        <IconWell Icon={m.icon as Icon} tone={live ? "active" : "idle"} />
        <NavBadge module={m} className="absolute end-0.5 top-0.5 !h-4 !min-w-4 rounded-full !bg-rose-500 px-1 text-[0.5625rem] font-extrabold !text-white ring-2 ring-[var(--nav-surface)]" />
        <AlertPill paths={rows.flatMap((r) => r.paths)} small />
      </Link>
    );
  }
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "group relative flex w-full items-center gap-2.5 rounded-xl p-1.5 text-[0.8125rem] font-bold transition-colors duration-200",
          open || live ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50 hover:text-slate-900",
        )}
      >
        <IconWell Icon={m.icon as Icon} tone={open || live ? "open" : "idle"} />
        <span className="nav-label min-w-0 flex-1 break-words text-start leading-snug">{label}</span>
        {!open ? <NotifCount module={m} paths={rows.flatMap((r) => r.paths)} /> : null}
        <ChevronDown className={cn("size-3.5 shrink-0 text-slate-400 transition-transform duration-200", open ? "rotate-0 text-slate-500" : "rtl:-rotate-90 ltr:rotate-90")} />
      </button>
      {open ? <Tree rows={rows} className="ms-3 mt-0.5" /> : null}
    </div>
  );
}

/* ───── «الأكثر استخداماً»: personal pins, on this device, per person ───── */
const MAX_PINS = 8;
const pinsKey = (id: string) => `westeros.navPins.${id}`;
function loadPins(id: string): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(pinsKey(id)) || "null");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX_PINS) : null;
  } catch {
    return null;
  }
}

function PinsEditor({ pins, options, onChange, defaults }: { pins: string[]; options: Row[]; onChange: (next: string[]) => void; defaults: string[] }) {
  const byHref = new Map(options.map((o) => [o.href, o]));
  const [pick, setPick] = useState("");
  const rest = options.filter((o) => !pins.includes(o.href));
  const move = (h: string, d: -1 | 1) => {
    const i = pins.indexOf(h), j = i + d;
    if (j < 0 || j >= pins.length) return;
    const n = [...pins];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  return (
    <div className="space-y-1 px-1.5 pb-1" data-pins-editor>
      {pins.map((h, i) => {
        const o = byHref.get(h);
        const I = o?.Icon || Sparkles;
        return (
          <div key={h} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[0.75rem] font-bold text-slate-700">
            <I className="size-3.5 shrink-0 text-slate-400" />
            <span className="min-w-0 flex-1 break-words leading-snug">{o?.label || h}</span>
            <button type="button" disabled={i === 0} onClick={() => move(h, -1)} title="لأعلى" className="rounded px-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30">⇡</button>
            <button type="button" disabled={i === pins.length - 1} onClick={() => move(h, 1)} title="لأسفل" className="rounded px-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30">⇣</button>
            <button type="button" onClick={() => onChange(pins.filter((x) => x !== h))} title="ألغِ التثبيت" className="rounded px-1 text-rose-500 hover:bg-rose-50">✕</button>
          </div>
        );
      })}
      {!pins.length ? <p className="px-1 text-[0.6875rem] text-slate-400">لا صفحات مثبَّتة — أضف من القائمة أدناه.</p> : null}
      {pins.length < MAX_PINS && rest.length > 0 ? (
        <div className="flex items-center gap-1">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="صفحة لتثبيتها" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[0.6875rem] font-bold text-slate-600">
            <option value="">+ ثبّت صفحة…</option>
            {rest.map((o) => <option key={o.href} value={o.href}>{o.label}</option>)}
          </select>
          <button type="button" disabled={!pick} onClick={() => { onChange([...pins, pick]); setPick(""); }} className="rounded-lg bg-[var(--nav-from)] px-2 py-1 text-[0.6875rem] font-black text-white disabled:opacity-40">ثبّت</button>
        </div>
      ) : null}
      <button type="button" onClick={() => onChange(defaults)} className="text-[0.625rem] font-bold text-slate-400 hover:text-slate-600">↺ الافتراضي</button>
    </div>
  );
}

function SectionLine({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-1.5 pb-1.5 pt-3">
      <span className="whitespace-nowrap text-[0.625rem] font-black text-slate-400">{children}</span>
      <span className="h-px flex-1 from-slate-200 to-transparent rtl:bg-gradient-to-l ltr:bg-gradient-to-r" />
      {extra}
    </div>
  );
}

/** the menu itself — the desktop rail/panel and the phone drawer draw the same thing */
function PlanetNav({ expanded, onPick }: { expanded: boolean; onPick?: () => void }) {
  const { t, loc } = useT();
  const { grouped, mobile, home } = useNav();
  const { staff } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [editPins, setEditPins] = useState(false);
  const [subRows, setSubRows] = useState<Record<string, Row[]>>({});
  const onRows = useMemo(() => (href: string, rows: Row[]) => setSubRows((s) => (sameRows(s[href], rows) ? s : { ...s, [href]: rows })), []);

  // every page this person can open, flat (for search, pins and the active row)
  const flat: Row[] = useMemo(() => {
    const out: Row[] = [];
    const seen = new Set<string>();
    for (const g of grouped) for (const m of g.items) {
      const subs = subRows[m.nav!.path];
      const list: Row[] = m.nav!.useSub ? subs || [] : [{ href: m.nav!.path, label: loc(m.title), Icon: m.icon as Icon, module: m, paths: [m.nav!.path, ...(m.nav!.activePaths ?? [])] }];
      for (const r of list) if (!seen.has(r.href)) { seen.add(r.href); out.push(r); }
    }
    return out;
  }, [grouped, subRows, loc]);
  const groupOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of grouped) for (const m of g.items) if (m.nav!.useSub) for (const r of subRows[m.nav!.path] || []) map.set(r.href, loc(m.title));
    return map;
  }, [grouped, subRows, loc]);
  // the active row: the longest matching path
  const activeHref = useMemo(() => {
    let best: Row | null = null, len = -1;
    for (const r of flat) for (const p of r.paths) if (isUnder(pathname, p) && p.length > len) { best = r; len = p.length; }
    return best?.href ?? null;
  }, [flat, pathname]);

  // pins
  const defaults = useMemo(() => [...new Set([home, ...mobile.map((m) => m.nav!.path)])].filter(Boolean).slice(0, 5), [home, mobile]);
  const [pins, setPins] = useState<string[]>(() => (staff ? loadPins(staff.id) : null) ?? []);
  useEffect(() => { setPins((staff ? loadPins(staff.id) : null) ?? defaults); }, [staff?.id, defaults.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const savePins = (next: string[]) => {
    setPins(next);
    if (staff) try { localStorage.setItem(pinsKey(staff.id), JSON.stringify(next)); } catch { /* no storage: works, not remembered */ }
  };
  const byHref = new Map(flat.map((r) => [r.href, r]));
  const pinnedRows = pins.map((h) => byHref.get(h)).filter((r): r is Row => !!r);

  // groups open one at a time (Planet's accordion); the one you are in opens by itself
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const seenPath = useRef("");
  useEffect(() => {
    if (seenPath.current === pathname) return;
    for (const g of grouped) for (const m of g.items) {
      if (!m.nav!.useSub) continue;
      const rows = subRows[m.nav!.path];
      if (!rows) continue;
      if (rows.some((r) => r.paths.some((p) => isUnder(pathname, p))) || m.nav!.activePaths?.some((p) => isUnder(pathname, p))) {
        seenPath.current = pathname;
        return setOpenGroup(m.nav!.path);
      }
    }
  }, [pathname, subRows]); // eslint-disable-line react-hooks/exhaustive-deps

  const searching = expanded && q.trim().length > 0;
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return flat.filter((r) => r.label.toLowerCase().includes(s) || (groupOf.get(r.href) || "").toLowerCase().includes(s)).slice(0, 12);
  }, [q, flat, groupOf]);

  return (
    <ActiveCtx.Provider value={activeHref}>
      <nav
        className={cn("no-scrollbar relative flex-1 space-y-0.5 overflow-y-auto pb-3", expanded ? "px-3" : "px-2")}
        aria-label={t("shell.menu")}
        onClick={(e) => { if (onPick && (e.target as HTMLElement).closest("a")) onPick(); }}
      >
        {expanded ? (
          <div className="sticky top-0 z-10 -mx-1 bg-[var(--nav-surface)] px-1 pb-1.5 pt-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-[15px] -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { if (q) e.preventDefault(); setQ(""); searchRef.current?.blur(); }
                  if (e.key === "Enter" && hits[0]) { navigate(hits[0].href); setQ(""); onPick?.(); }
                }}
                placeholder="دوّر على صفحة…"
                aria-label="دوّر على صفحة"
                className="w-full rounded-xl border border-transparent bg-slate-100 py-1.5 pe-7 ps-8 text-[0.78125rem] font-bold text-slate-700 outline-none transition-colors placeholder:font-semibold placeholder:text-slate-400 focus:border-[var(--nav-from)] focus:bg-white"
              />
              {searching ? (
                <button type="button" onClick={() => { setQ(""); searchRef.current?.focus(); }} aria-label="مسح البحث" className="absolute end-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700">
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {searching ? (
          hits.length ? (
            <div className="space-y-0.5 pt-1">
              {hits.map((h) => (
                <Link key={h.href} to={h.href} onClick={() => setQ("")} className={cn("group flex items-center gap-2.5 rounded-xl p-1.5 transition-colors duration-200", h.href === activeHref ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800")}>
                  <IconWell Icon={h.Icon} tone={h.href === activeHref ? "active" : "idle"} />
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-[0.8125rem] font-bold">{h.label}</span>
                    {groupOf.get(h.href) ? <span className="block truncate text-[0.625rem] font-bold text-slate-400">{groupOf.get(h.href)}</span> : null}
                  </span>
                  <NotifCount module={h.module} />
                </Link>
              ))}
              <p className="flex items-center justify-center gap-1 pb-1 pt-2 text-[0.625rem] font-bold text-slate-400">
                <CornerDownLeft className="size-3" /> Enter يفتح الأولى · Esc يمسح
              </p>
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="text-[0.75rem] font-bold text-slate-500">مفيش صفحة بالاسم ده</p>
              <p className="mt-1 text-[0.65625rem] leading-5 text-slate-400">البحث بيدوّر في الصفحات اللي ليك صلاحية عليها بس</p>
            </div>
          )
        ) : (
          <>
            {expanded ? (
              <SectionLine
                extra={
                  <button type="button" onClick={() => setEditPins((v) => !v)} aria-pressed={editPins} title="ثبّت أو ألغِ صفحات «الأكثر استخداماً» — لك وحدك"
                    className={cn("rounded-md px-1.5 py-0.5 text-[0.625rem] font-black transition-colors", editPins ? "bg-[var(--nav-from)] text-white" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")}>
                    {editPins ? "تم" : "✎ تعديل"}
                  </button>
                }
              >
                الأكثر استخداماً
              </SectionLine>
            ) : null}
            {expanded && editPins ? (
              <PinsEditor pins={pins} options={flat} onChange={savePins} defaults={defaults} />
            ) : expanded ? (
              <Tree rows={pinnedRows} />
            ) : (
              pinnedRows.map((r) => <RailItem key={`pin-${r.href}`} row={r} />)
            )}

            {grouped.map((g) => {
              const nodes: ReactNode[] = [];
              let run: Row[] = [];
              const flush = () => { if (run.length) { nodes.push(<Tree key={`run:${run[0].href}`} rows={run} />); run = []; } };
              for (const m of g.items) {
                if (m.nav!.useSub) {
                  flush();
                  nodes.push(<Group key={m.id} m={m} expanded={expanded} open={openGroup === m.nav!.path} onToggle={() => setOpenGroup((o) => (o === m.nav!.path ? null : m.nav!.path))} onRows={onRows} />);
                  continue;
                }
                const row: Row = { href: m.nav!.path, label: loc(m.title), Icon: m.icon as Icon, module: m, paths: [m.nav!.path, ...(m.nav!.activePaths ?? [])] };
                if (expanded) run.push(row);
                else nodes.push(<RailItem key={m.id} row={row} />);
              }
              flush();
              return (
                <div key={g.group}>
                  {expanded ? <SectionLine>{t(`nav.group.${g.group}` as TKey)}</SectionLine> : <div className="mx-3 my-2 h-px bg-slate-200" />}
                  {nodes}
                </div>
              );
            })}
          </>
        )}
      </nav>
    </ActiveCtx.Provider>
  );
}

/** Planet's footer: one row of icons (a column on the narrow rail) */
function Footer({ expanded }: { expanded: boolean }) {
  const { t, toggleLang } = useT();
  const theme = useTheme();
  const { lock, deviceRestaurantId } = useSession();
  const btn = "grid size-9 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--nav-hover-fg)]";
  return (
    <div className={cn("relative pb-2.5 pt-2", expanded ? "px-3" : "px-2")}>
      <span aria-hidden className="absolute end-2 start-2 top-0 h-px bg-gradient-to-l from-transparent via-slate-200 to-transparent" />
      <div className={cn(expanded ? "flex items-center justify-between" : "grid justify-items-center gap-0.5")}>
        <button type="button" onClick={theme.toggle} title={t("shell.theme")} aria-label={t("shell.theme")} className={btn}>
          {theme.dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </button>
        <button type="button" onClick={toggleLang} title={t("shell.langLabel")} aria-label={t("shell.langLabel")} className={btn}>
          <Languages className="size-[18px]" />
        </button>
        {deviceRestaurantId ? (
          <button type="button" onClick={lock} title="اقفل الشاشة" aria-label="اقفل الشاشة" className={btn}>
            <Lock className="size-[18px]" />
          </button>
        ) : null}
        <SyncIndicator compact side="top" align="start" />
      </div>
    </div>
  );
}

function Panel({ expanded, pinned, onPin, onPick, close }: { expanded: boolean; pinned?: boolean; onPin?: () => void; onPick?: () => void; close?: () => void }) {
  const theme = useTheme();
  const brand = useBrand();
  const vars = (theme.dark ? NAV_DARK : NAV_LIGHT) as CSSProperties;
  return (
    <div style={vars} className="planet-ui glass-nav relative flex h-full w-full flex-col overflow-hidden border-e border-[var(--nav-border)] bg-[var(--nav-surface)]">
      {/* Planet's faint orbital glow at the top of the panel */}
      <span aria-hidden style={{ background: "var(--nav-from)" }} className="pointer-events-none absolute -start-16 -top-24 size-56 rounded-full opacity-[.07] blur-[70px]" />
      <span aria-hidden style={{ background: "var(--nav-to)" }} className="pointer-events-none absolute -end-20 top-40 size-44 rounded-full opacity-[.05] blur-[70px]" />

      {/* brand: the logo inside a gradient ring */}
      <div className={cn("relative flex items-center gap-2 px-3 pb-3 pt-4", !expanded && "justify-center px-2")}>
        <Link to="/" title="الصفحة الرئيسية" className={cn("group flex min-w-0 items-center gap-2.5", expanded && "flex-1")}>
          <span className="relative grid size-9 shrink-0 place-items-center transition-transform duration-300 group-hover:scale-105">
            <span className="absolute inset-0 rounded-[13px]" style={{ backgroundImage: "linear-gradient(to bottom left, var(--nav-from), var(--nav-to))" }} />
            <span className="absolute inset-[1.5px] rounded-[11.5px] bg-[var(--nav-surface)]" />
            <span className="relative grid size-[26px] place-items-center overflow-hidden rounded-[9px]">
              <Mark className="size-[26px]" />
            </span>
          </span>
          {expanded ? (
            <span className="min-w-0">
              <span className="block truncate text-[0.84375rem] font-extrabold text-slate-800 transition-colors group-hover:text-[var(--nav-from)]">{brand.nameAr || "وستروس"}</span>
              {brand.about || !brand.nameAr ? <span className="block truncate text-[0.625rem] font-bold text-slate-400">{brand.about || "Burger & more"}</span> : null}
            </span>
          ) : null}
        </Link>
        {expanded && onPin ? (
          <button type="button" onClick={onPin} title={pinned ? "إلغاء التثبيت" : "تثبيت القائمة مفتوحة"}
            className={cn("grid size-7 shrink-0 place-items-center rounded-lg transition-colors", pinned ? "bg-[var(--nav-hover)] text-[var(--nav-hover-fg)]" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")}>
            {pinned ? <X className="size-[15px]" /> : <ChevronRight className="size-[15px] rtl:rotate-180" />}
          </button>
        ) : null}
        {close ? (
          <button type="button" onClick={close} aria-label="إغلاق القائمة" className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="size-[15px]" />
          </button>
        ) : null}
      </div>

      {/* Westeros: the restaurant/branch and the signed-in person */}
      <div className={cn("grid gap-1.5 pb-1", expanded ? "px-3" : "px-2")}>
        <RestaurantSwitcher collapsed={!expanded} />
        <div className={cn(!expanded && "flex justify-center")}>
          <UserMenu side="bottom" align="start" full={expanded} />
        </div>
      </div>

      <PlanetNav expanded={expanded} onPick={onPick} />
      <Footer expanded={expanded} />
    </div>
  );
}

/** desktop: Planet's rail — 64px icons, 256px on hover (pushes the page) or when pinned open */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [hovered, setHovered] = useState(false);
  const pinned = !collapsed;
  const expanded = pinned || hovered;
  return (
    <aside
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn("sticky top-0 z-30 hidden h-dvh shrink-0 transition-[width] duration-300 ease-out md:block", expanded ? "w-64" : "w-16")}
      aria-label="القائمة"
    >
      <div className={cn("h-full", hovered && !pinned && "rtl:shadow-[-20px_0_46px_-26px_rgba(15,23,42,.35)] ltr:shadow-[20px_0_46px_-26px_rgba(15,23,42,.35)]")}>
        <Panel expanded={expanded} pinned={pinned} onPin={onToggle} />
      </div>
    </aside>
  );
}

/* ───── phone: the same panel slides in from ☰ (Saqr 2026-11-24, instead of a bottom bar) ───── */
let drawerOpen = false;
const drawerSubs = new Set<() => void>();
const setDrawer = (v: boolean) => { drawerOpen = v; drawerSubs.forEach((f) => f()); };
export const openMobileMenu = () => setDrawer(true);
function useDrawer() {
  return useSyncExternalStore((cb) => (drawerSubs.add(cb), () => void drawerSubs.delete(cb)), () => drawerOpen, () => false);
}

export function MobileMenu() {
  const { dir } = useT();
  const open = useDrawer();
  const reduced = useReduced();
  const { pathname } = useLocation();
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  const from = dir === "rtl" ? "100%" : "-100%";
  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="القائمة">
          <motion.button type="button" aria-label="إغلاق القائمة" className="absolute inset-0 bg-slate-900/45" onClick={() => setDrawer(false)}
            initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside className="absolute inset-y-0 start-0 w-64 pt-[env(safe-area-inset-top)] shadow-2xl"
            initial={reduced ? false : { x: from }} animate={{ x: 0 }} exit={{ x: from }} transition={reduced ? { duration: 0 } : spring.soft}>
            <Panel expanded onPick={() => setDrawer(false)} close={() => setDrawer(false)} />
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
