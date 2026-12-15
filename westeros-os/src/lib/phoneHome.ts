/**
 * الشاشة الرئيسية للجوال (Saqr 2026-12-15): the employee's own phone opens a home of big colored
 * buttons, built only from the screens their permissions open. Restaurant devices (registered in
 * إعدادات التشغيل) keep opening the work screens. Everything here is a per-device convenience.
 */
const PREF = "westeros.phoneHome";
const USE = "westeros.useCount";
const FAV = "westeros.homeFav";

const read = <T>(k: string, fb: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fb;
  } catch {
    return fb;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
};

/** "auto": personal phone opens home; "on": this device always opens home first; "off": never */
export type HomePref = "auto" | "on" | "off";
export const homePref = (): HomePref => read<HomePref>(PREF, "auto");
export const setHomePref = (p: HomePref) => write(PREF, p);

/** should this device open the home first? */
export function opensHome(opts: { phone: boolean; restaurantDevice: boolean }): boolean {
  const p = homePref();
  if (p === "on") return true;
  if (p === "off") return false;
  return opts.phone && !opts.restaurantDevice;
}

/** how often each screen was opened, per employee on this device (for «الأكثر استخدام») */
export function countsOf(staffId: string): Record<string, number> {
  return read<Record<string, Record<string, number>>>(USE, {})[staffId] ?? {};
}
export function countUse(staffId: string, path: string) {
  if (!path.startsWith("/") || path === "/" || path === "/home" || path.startsWith("/login")) return;
  const all = read<Record<string, Record<string, number>>>(USE, {});
  const mine = all[staffId] ?? {};
  mine[path] = (mine[path] ?? 0) + 1;
  // keep it small: the 60 most used paths
  const top = Object.entries(mine).sort((a, b) => b[1] - a[1]).slice(0, 60);
  all[staffId] = Object.fromEntries(top);
  write(USE, all);
}

export const favsOf = (staffId: string): string[] => read<Record<string, string[]>>(FAV, {})[staffId] ?? [];
export function setFavs(staffId: string, list: string[]) {
  write(FAV, { ...read<Record<string, string[]>>(FAV, {}), [staffId]: list });
}

/** one fixed color per menu, the same everywhere (stable by module id) */
const PALETTE = ["#F5B841", "#22C55E", "#38BDF8", "#A78BFA", "#FB7185", "#FB923C", "#2DD4BF", "#818CF8", "#A3E635", "#F472B6", "#22D3EE", "#F87171"];
const FIXED: Record<string, string> = {
  "cc-pos": "#F5B841",
  "cc-orders": "#FB923C",
  "cc-kitchen": "#F87171",
  "cc-stores": "#38BDF8",
  "cc-mfg": "#A78BFA",
  "cc-menu": "#F472B6",
  "cc-finance": "#22C55E",
  "cc-hr": "#2DD4BF",
  "cc-me": "#818CF8",
  "cc-summary": "#22D3EE",
  "cc-chat": "#A3E635",
  "cc-walkie": "#FB7185",
  "cc-approvals": "#F5B841",
};
export function colorOf(moduleId: string): string {
  if (FIXED[moduleId]) return FIXED[moduleId];
  let h = 0;
  for (const c of moduleId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** the tile a visited path belongs to: the longest tile path it starts with */
export function tileOfPath(path: string, tiles: readonly string[]): string | null {
  let best: string | null = null;
  for (const t of tiles) {
    const base = t.split("?")[0];
    if ((path === base || path.startsWith(base + "/") || path === t) && (!best || base.length > best.split("?")[0].length)) best = t;
  }
  return best;
}
