/**
 * ستيكرات الأعمال اليومية (Saqr 2026-12-10): prep items of the day (tomato, lettuce, sauces...) with a shelf life in
 * hours, defined in اعدادات التشغيل > المطبخ. The kitchen screen prints their expiry stickers in one go (a basket), keeps
 * a log (staff_requests kind 'label'), and warns on the item's card when its last sticker is close to expiry (yellow)
 * or expired (red), with a dot on the stickers button.
 */
import type { MfgLists } from "@/data/types";

export type DailyItem = NonNullable<MfgLists["dailyLabels"]>[number];
export interface DailyLog { itemId: string; name: string; qty: number; madeAt: string; expiresAt: string; by: string; afterOpen?: boolean }
export type DailyState = "none" | "ok" | "soon" | "expired";

export const dailyItems = (lists: MfgLists, all = false): DailyItem[] => (lists.dailyLabels ?? []).filter((x) => all || x.active !== false);

export const expiryOf = (madeAt: string, hours: number) => new Date(Date.parse(madeAt) + Math.max(0, hours) * 3600_000).toISOString();

/** close to expiry: the last hour, or the last quarter of a life shorter than 4 hours */
export const soonMs = (hours: number) => Math.min(3600_000, Math.max(0, hours) * 3600_000 * 0.25);

export function dailyState(log: Pick<DailyLog, "madeAt" | "expiresAt"> | null | undefined, now: number): DailyState {
  if (!log) return "none";
  const end = Date.parse(log.expiresAt);
  if (now >= end) return "expired";
  const life = (end - Date.parse(log.madeAt)) / 3600_000;
  return now >= end - soonMs(life) ? "soon" : "ok";
}

const DAYS = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const DAYS_FULL = ["الأحد", "الاتنين", "التلات", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const dayName = (iso: string, full = false) => (full ? DAYS_FULL : DAYS)[new Date(iso).getDay()];
export const dm = (iso: string) => { const d = new Date(iso); return `${d.getDate()}/${d.getMonth() + 1}`; };
export const hm = (iso: string) => { const d = new Date(iso); const h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`; };
export const lifeText = (hours: number) => {
  if (hours >= 24 && hours % 24 === 0) { const d = hours / 24; return d === 1 ? "يوم" : d === 2 ? "يومين" : `${d} أيام`; }
  return `${hours} ساعة`;
};
