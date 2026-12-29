/** إعلانات الشاشات (Saqr 2026-12-29): أي شريحة تظهر دلوقتي على شاشة المطعم. منطق صافي من غير واجهة عشان يتختبر. */
import type { AdScreen, ScreenSlide } from "@/data/productionTypes";
import { guestBase } from "@/lib/site";

const hm = (s: string | undefined) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? ""); return m ? +m[1] * 60 + +m[2] : null; };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** جوا مدى الساعات (بيعدّي نص الليل لو البداية بعد النهاية)؛ ناقص = طول اليوم */
export function inHours(start: string | undefined, end: string | undefined, now: Date): boolean {
  const s = hm(start), e = hm(end);
  if (s == null || e == null || s === e) return true;
  const m = now.getHours() * 60 + now.getMinutes();
  return s < e ? m >= s && m < e : m >= s || m < e;
}

export function slideLive(x: ScreenSlide, now = new Date(), itemIds?: Set<string>): boolean {
  if (!x.on) return false;
  if (x.type === "media" && !x.media) return false;
  if (x.type === "item" && (!x.itemId || (itemIds && !itemIds.has(x.itemId)))) return false;
  if (x.type === "text" && !x.title?.trim() && !x.body?.trim()) return false;
  const day = ymd(now);
  if (x.from && day < x.from) return false;
  if (x.to && day > x.to) return false;
  if (x.days?.length && !x.days.includes(now.getDay())) return false;
  return inHours(x.start, x.end, now);
}

/** الشرايح اللي هتلف على الشاشة دلوقتي؛ فاضية لو الشاشة مقفولة أو برا وقتها */
export function screenSlides(s: AdScreen, now = new Date(), itemIds?: Set<string>): ScreenSlide[] {
  if (!s.on || !inHours(s.start, s.end, now)) return [];
  return s.slides.filter((x) => slideLive(x, now, itemIds));
}

/** مدة الشريحة بالملّي؛ 0 = فيديو بيكمل لآخره */
export const slideMs = (s: Pick<AdScreen, "secs">, x: Pick<ScreenSlide, "secs" | "type">) =>
  x.secs === 0 && x.type === "media" ? 0 : Math.max(3, x.secs || s.secs || 8) * 1000;

const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const blankScreen = (n: number): AdScreen => ({ id: rid("scr"), name: `شاشة ${n}`, on: true, branchId: null, orient: "h", secs: 8, fx: "fade", logo: true, slides: [] });
export const blankSlide = (type: ScreenSlide["type"]): ScreenSlide => ({ id: rid("sl"), type, on: true, price: type === "item" ? true : undefined, color: type === "text" ? "#111111" : undefined });

export const screenUrl = (slug: string, id: string, origin = typeof location !== "undefined" ? location.origin : "") => `${origin}${guestBase()}r/${slug}/tv/${id}`;
