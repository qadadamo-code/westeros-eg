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
