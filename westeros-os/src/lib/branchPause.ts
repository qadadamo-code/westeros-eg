/** إغلاق الفرع مؤقتاً (Saqr 2026-12-25) */
import type { BranchPause } from "@/data/types";

export const PAUSE_REASONS: { id: BranchPause["reason"]; ar: string; en: string }[] = [
  { id: "maintenance", ar: "صيانة", en: "Maintenance" },
  { id: "emergency", ar: "ظرف طارئ", en: "Emergency" },
  { id: "holiday", ar: "إجازة", en: "Holiday" },
  { id: "other", ar: "سبب تاني", en: "Other" },
];

/** the pause in force now, or null (an ended pause counts as open again by itself) */
export function pauseOf(b: { openingHours?: { pause?: BranchPause | null } | null } | null | undefined, now = Date.now()): BranchPause | null {
  const p = b?.openingHours?.pause;
  if (!p) return null;
  if (p.until && Date.parse(p.until) <= now) return null;
  return p;
}

const when = (iso: string, lang: "ar" | "en") =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "Africa/Cairo", weekday: "long", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** «مقفول مؤقتاً للصيانة · لحد إشعار آخر» */
export function pauseText(p: BranchPause, lang: "ar" | "en" = "ar"): string {
  const r = PAUSE_REASONS.find((x) => x.id === p.reason);
  const why = p.reason === "other" ? (p.note?.trim() || (lang === "ar" ? "مقفول مؤقتاً" : "Temporarily closed")) : lang === "ar" ? `مقفول مؤقتاً (${r?.ar})` : `Temporarily closed (${r?.en})`;
  const till = p.until ? (lang === "ar" ? `بيرجع يفتح ${when(p.until, lang)}` : `Reopens ${when(p.until, lang)}`) : lang === "ar" ? "لحد إشعار آخر" : "Until further notice";
  return `${why} · ${till}`;
}

/**
 * the branch that serves instead of a closed one: the nearest open (by the branches' map points, else the first open);
 * the branch itself when it is not paused.
 */
export function openInstead<B extends { id: string; isCentral?: boolean | null; mapUrl?: string | null; openingHours?: { pause?: BranchPause | null } | null }>(
  branches: B[], branchId: string | null, point?: { lat: number; lng: number } | null, coords?: (b: B) => { lat: number; lng: number } | null,
): string | null {
  const b = branches.find((x) => x.id === branchId);
  if (!b || !pauseOf(b)) return branchId;
  const open = branches.filter((x) => !x.isCentral && x.id !== branchId && !pauseOf(x));
  if (!open.length) return branchId;
  const from = point ?? (coords ? coords(b) : null);
  if (!from || !coords) return open[0].id;
  const d = (x: B) => { const p = coords(x); return p ? (p.lat - from.lat) ** 2 + ((p.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180)) ** 2 : 1e9; };
  return [...open].sort((a, c) => d(a) - d(c))[0].id;
}

/** is the branch closed at this moment (ms)? for future times such as a booking slot */
export function closedAt(b: { openingHours?: { pause?: BranchPause | null } | null } | null | undefined, at: number): boolean {
  const p = b?.openingHours?.pause;
  if (!p) return false;
  if (p.from && Date.parse(p.from) > at) return false;
  return !p.until || at < Date.parse(p.until);
}
