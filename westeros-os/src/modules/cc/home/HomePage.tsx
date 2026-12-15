/**
 * الشاشة الرئيسية للجوال (Saqr 2026-12-15): design 4 (bento: الأكثر استخدام, اليوم, مهمتك الجاية, المفضلة)
 * on top of design 2 (every screen as a round colored icon, 4 per row, grouped by menu).
 * Tiles come only from what this employee may open, down to the tabs inside a menu: someone with just
 * «طلب شراء» gets a «طلب شراء» button that opens that screen straight away, not the whole المخازن.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpLeft, CalendarDays, CalendarClock, CheckCircle2, Fingerprint, Pencil, Search, Star, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useRoleTitle } from "@/auth/roleTitle";
import { useT } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { colorOf, favsOf, homePref, setFavs, setHomePref, tileOfPath, countsOf } from "@/lib/phoneHome";
import type { ModuleDef } from "@/modules/types";
import { useNav } from "@/shell/nav";
import { Switch } from "@/ui";
import { usePhoneHome } from "./usePhoneHome";

interface Tile {
  to: string;
  label: string;
  icon: ReactNode;
  color: string;
  count: number;
  groupId: string;
  group: string;
}

/** صفحتي's tabs, opened with ?tab= */
const ME_TILES = [
  { tab: "time", label: "حضوري", icon: <CalendarDays /> },
  { tab: "tasks", label: "مهامي", icon: <CheckCircle2 /> },
  { tab: "requests", label: "طلباتي", icon: <CalendarClock /> },
  { tab: "pay", label: "راتبي", icon: <Star /> },
];

/** runs one menu's own hooks (its permitted tabs and live counts) and reports its tiles */
function Collect({ m, put }: { m: ModuleDef; put: (id: string, tiles: Tile[]) => void }) {
  const { loc } = useT();
  // the hooks are fixed per menu, and each menu keeps its own <Collect key=id>, so the call order never changes
  const mob = m.nav?.useMobileSub?.();
  const sub = m.nav?.useSub?.();
  const badge = m.nav?.useBadge?.() ?? 0;
  const color = colorOf(m.id);
  const group = loc(m.title);
  const Icon = m.icon;
  let tiles: Tile[];
  if (m.id === "cc-me") tiles = ME_TILES.map((x) => ({ to: `/me?tab=${x.tab}`, label: x.label, icon: x.icon, color, count: 0, groupId: m.id, group }));
  else if (mob && mob.length > 1) tiles = mob.map((x) => ({ to: x.to, label: x.label, icon: x.icon, color, count: (x as { count?: number }).count ?? 0, groupId: m.id, group }));
  else if (sub && sub.length > 1) tiles = sub.map((x, i) => ({ to: x.to, label: x.label, icon: <x.Icon />, color, count: i === 0 ? badge : 0, groupId: m.id, group }));
  else {
    const one = mob?.[0] ?? sub?.[0];
    tiles = [{ to: one?.to ?? m.nav!.path, label: group, icon: <Icon />, color, count: badge, groupId: m.id, group }];
  }
  const sig = tiles.map((t) => `${t.to}|${t.label}|${t.count}`).join(";");
  useEffect(() => {
    put(m.id, tiles);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => put(m.id, []), [m.id, put]);
  return null;
}

const tint = (c: string, a: number) => `color-mix(in oklab, ${c} ${a}%, transparent)`;

function Bubble({ tile, size = "md", fav, editing, onClick }: { tile: Tile; size?: "md" | "lg"; fav?: boolean; editing?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group relative flex min-w-0 flex-col items-center gap-1.5 rounded-2xl p-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.96] transition-transform">
      <span
        className={cn("relative grid place-items-center rounded-[22px] border shadow-sm [&_svg]:size-6", size === "lg" ? "size-16 [&_svg]:size-7" : "size-14")}
        style={{ background: `linear-gradient(145deg, ${tint(tile.color, 34)}, ${tint(tile.color, 14)})`, borderColor: tint(tile.color, 45), color: tile.color } as CSSProperties}
      >
        {tile.icon}
        {tile.count > 0 ? (
          <span className="num absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-white shadow">{tile.count > 99 ? "99+" : tile.count}</span>
        ) : null}
        {editing ? (
          <span className={cn("absolute -bottom-1.5 -start-1.5 grid size-6 place-items-center rounded-full border border-line bg-surface shadow [&_svg]:size-3.5", fav ? "text-brass" : "text-faint")}>
            <Star fill={fav ? "currentColor" : "none"} />
          </span>
        ) : null}
      </span>
      <span className="line-clamp-2 w-full text-[12px] font-semibold leading-tight text-ink">{tile.label}</span>
    </button>
  );
}

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? "صباح الخير" : h < 18 ? "نهارك سعيد" : "مسا الخير";
}

export default function HomePage() {
  const { staff } = useSession();
  const roleTitle = useRoleTitle()(staff);
  const { grouped } = useNav();
  const nav = useNavigate();
  const [map, setMap] = useState<Record<string, Tile[]>>({});
  const put = useCallback((id: string, tiles: Tile[]) => setMap((cur) => (cur[id] === tiles ? cur : { ...cur, [id]: tiles })), []);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const staffId = staff?.id ?? "-";
  const [favs, setFavList] = useState<string[]>(() => favsOf(staffId));
  const auto = usePhoneHome();
  const [pref, setPref] = useState(homePref);
  const first = pref === "auto" ? auto.on : pref === "on";
  const counts = useMemo(() => countsOf(staffId), [staffId]);

  // every menu (التشغيل holds its own menus), in the sidebar's order
  const menus = useMemo(() => grouped.flatMap((g) => g.items).flatMap((m) => m.nav?.members ?? [m]), [grouped]);
  const tiles = useMemo(() => menus.flatMap((m) => map[m.id] ?? []), [menus, map]);
  const byTo = useMemo(() => new Map(tiles.map((t) => [t.to, t])), [tiles]);

  // الأكثر استخدام: each visited path goes to the most specific tile it belongs to
  const used = useMemo(() => {
    const score = new Map<string, number>();
    const paths = tiles.map((t) => t.to);
    for (const [p, n] of Object.entries(counts)) {
      const t = tileOfPath(p, paths);
      if (t) score.set(t, (score.get(t) ?? 0) + n);
    }
    return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([to]) => byTo.get(to)!).filter(Boolean);
  }, [counts, tiles, byTo]);
  const waiting = useMemo(() => tiles.filter((t) => t.count > 0).sort((a, b) => b.count - a.count), [tiles]);
  const pending = waiting.reduce((s, t) => s + t.count, 0);
  const top = used[0] ?? waiting[0] ?? tiles[0];
  const next = waiting[0];
  const favTiles = favs.map((f) => byTo.get(f)).filter((t): t is Tile => !!t);
  const quick = favTiles.length ? favTiles : used.slice(1, 6);
  const clock = byTo.get("/me?tab=time");

  const open = (t: Tile) => {
    if (editing) {
      const list = favs.includes(t.to) ? favs.filter((f) => f !== t.to) : [...favs, t.to];
      setFavList(list);
      setFavs(staffId, list);
      return;
    }
    nav(t.to);
  };

  const needle = q.trim();
  const shown = needle ? tiles.filter((t) => t.label.includes(needle) || t.group.includes(needle)) : tiles;
  const perMenu = menus.map((m) => ({ id: m.id, title: map[m.id]?.[0]?.group ?? "", color: colorOf(m.id), tiles: shown.filter((t) => t.groupId === m.id), many: (map[m.id]?.length ?? 0) > 1 }));
  // a menu that is one screen joins «الشاشات»; a menu with tabs gets its own row (keeps the page short)
  const singles = perMenu.filter((x) => !x.many).flatMap((x) => x.tiles);
  const sections = [
    ...(singles.length ? [{ id: "_screens", title: "الشاشات", color: "var(--color-primary, #F5B841)", tiles: singles }] : []),
    ...perMenu.filter((x) => x.many && x.tiles.length),
  ];
  const now = new Date();

  return (
    <div className="mx-auto grid w-full max-w-xl gap-5 pb-6">
      {menus.map((m) => <Collect key={m.id} m={m} put={put} />)}

      <header className="flex items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">{greeting(now)}</p>
          <h1 className="truncate text-[24px] font-extrabold leading-tight text-ink">{staff?.name}</h1>
          {roleTitle ? <p className="text-[12.5px] text-faint">{roleTitle}</p> : null}
        </div>
        <button type="button" onClick={() => setEditing((v) => !v)} className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold [&_svg]:size-4", editing ? "border-brass bg-brass text-brass-ink" : "border-line bg-surface-2 text-ink")}>
          {editing ? <X /> : <Pencil />}
          {editing ? "خلصت" : "المفضلة"}
        </button>
      </header>

      {editing ? <p className="-mt-2 rounded-2xl bg-surface-2 px-3 py-2 text-[12.5px] text-muted">اضغط على أي زر تحت عشان تضيفه للمفضلة أو تشيله.</p> : null}

      {/* design 4: bento */}
      {!needle && top ? (
        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => open(top)}
            className="relative row-span-2 flex min-h-[176px] flex-col justify-between overflow-hidden rounded-[26px] border p-4 text-start active:scale-[0.98] transition-transform [&_svg]:size-8"
            style={{ background: `linear-gradient(160deg, ${tint(top.color, 42)}, ${tint(top.color, 12)})`, borderColor: tint(top.color, 50) }}
          >
            <span className="text-[11.5px] font-semibold text-muted">{used[0] ? "الأكثر استخدام" : next ? "مستنيك" : "ابدأ من هنا"}</span>
            <span style={{ color: top.color }}>{top.icon}</span>
            <span>
              <span className="block text-[19px] font-extrabold leading-tight text-ink">{top.label}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">{top.group !== top.label ? top.group : "افتح"} <ArrowUpLeft className="!size-3.5" /></span>
            </span>
            {top.count > 0 ? <span className="num absolute top-3 end-3 rounded-full bg-danger px-2 py-0.5 text-[12px] font-bold text-white">{top.count}</span> : null}
          </button>

          <div className="flex flex-col justify-between gap-2 rounded-[22px] border border-line bg-surface-2 p-3.5">
            <span className="text-[11.5px] font-semibold text-muted">اليوم</span>
            <span className="text-[15px] font-bold leading-tight text-ink">{now.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" })}</span>
            {clock ? (
              <button type="button" onClick={() => open(clock)} className="flex items-center gap-1.5 self-start rounded-full bg-primary/15 px-2.5 py-1 text-[12px] font-semibold text-primary [&_svg]:size-4">
                <Fingerprint /> حضوري
              </button>
            ) : null}
          </div>

          <button
            type="button"
            disabled={!next}
            onClick={() => next && open(next)}
            className="flex flex-col justify-between gap-1 rounded-[22px] border border-line bg-surface-2 p-3.5 text-start active:scale-[0.98] transition-transform disabled:active:scale-100"
          >
            <span className="text-[11.5px] font-semibold text-muted">مهمتك الجاية</span>
            {next ? (
              <>
                <span className="text-[15px] font-bold leading-tight text-ink">{next.label}</span>
                <span className="text-[12px] text-muted"><span className="num font-bold text-danger">{next.count}</span> مستني{pending > next.count ? ` · ${pending} بالمجموع` : ""}</span>
              </>
            ) : (
              <span className="flex items-center gap-1.5 text-[14px] font-bold text-success [&_svg]:size-4"><CheckCircle2 /> مفيش حاجة مستنية</span>
            )}
          </button>

          {quick.length ? (
            <div className="col-span-2 rounded-[22px] border border-line bg-surface-2 p-3">
              <p className="mb-2 flex items-center gap-1.5 px-1 text-[12px] font-semibold text-muted [&_svg]:size-3.5">
                <Star className="text-brass" fill="currentColor" /> {favTiles.length ? "المفضلة" : "بتفتحها كتير"}
              </p>
              <div className="grid grid-cols-5 gap-1">
                {quick.slice(0, 5).map((t) => <Bubble key={t.to} tile={t} fav={favs.includes(t.to)} editing={editing} onClick={() => open(t)} />)}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* design 2: every screen, round icons */}
      <label className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2.5 [&_svg]:size-4 [&_svg]:text-faint">
        <Search />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على شاشة…" className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint" />
        {q ? <button type="button" aria-label="امسح" onClick={() => setQ("")}><X /></button> : null}
      </label>

      {sections.map((s) => (
        <section key={s.id} className="grid gap-2">
          <h2 className="flex items-center gap-2 px-1 text-[13px] font-bold text-ink">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            {s.title}
          </h2>
          <div className="grid grid-cols-4 gap-x-1 gap-y-3">
            {s.tiles.map((t) => <Bubble key={t.to} tile={t} fav={favs.includes(t.to)} editing={editing} onClick={() => open(t)} />)}
          </div>
        </section>
      ))}
      {needle && !sections.length ? <p className="py-6 text-center text-[13px] text-muted">مفيش شاشة بالاسم ده.</p> : null}

      <div className="rounded-2xl border border-line bg-surface-2 px-3 py-2">
        <Switch
          checked={first}
          onChange={(v) => {
            setPref(v ? "on" : "off");
            setHomePref(v ? "on" : "off");
          }}
          label="افتح الشاشة دي أول ما أدخل على الجهاز ده"
          description="أجهزة المطعم المتسجلة بتفتح على شاشات الشغل لوحدها."
        />
      </div>
    </div>
  );
}
