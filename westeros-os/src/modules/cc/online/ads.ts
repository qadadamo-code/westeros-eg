/** إعلانات الموقع (Saqr 2026-12-26): مين يظهر فين وإمتى. منطق صافي من غير واجهة عشان يتختبر. */
import type { ShopAd, ShopAdKind } from "@/data/productionTypes";

export type AdCtx = { kind: ShopAdKind; branchId: string | null; mode: "delivery" | "takeaway"; known: boolean; now?: Date; cartTotal?: number };

const hm = (s: string | undefined) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? ""); return m ? +m[1] * 60 + +m[2] : null; };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** الإعلان شغّال دلوقتي للزبون ده؟ */
export function adLive(a: ShopAd, c: AdCtx): boolean {
  const now = c.now ?? new Date();
  if (!a.on || a.kind !== c.kind) return false;
  if (!a.title.trim() && !a.media) return false;
  if (a.branchIds?.length && (!c.branchId || !a.branchIds.includes(c.branchId))) return false;
  if (a.modes?.length && !a.modes.includes(c.mode)) return false;
  const day = ymd(now);
  if (a.from && day < a.from) return false;
  if (a.to && day > a.to) return false;
  if (a.days?.length && !a.days.includes(now.getDay())) return false;
  const s = hm(a.start), e = hm(a.end), m = now.getHours() * 60 + now.getMinutes();
  if (s != null && e != null) { if (s <= e ? m < s || m >= e : m < s && m >= e) return false; }
  if (a.audience === "new" && c.known) return false;
  if (a.audience === "members" && !c.known) return false;
  if (a.kind === "cart" && a.under && c.cartTotal != null && c.cartTotal >= a.under) return false;
  return true;
}

export const liveAds = (ads: ShopAd[] | undefined, c: AdCtx) => (ads ?? []).filter((a) => adLive(a, c)).sort((x, y) => x.sort - y.sort);

/** البوب أب: يتعرض تاني ولا لأ حسب «كل زيارة / مرة في اليوم / مرة واحدة». seen = آخر مرة اتعرض (ISO) */
export function popupDue(a: Pick<ShopAd, "every">, seen: string | null, now = new Date()): boolean {
  if (!seen) return true;
  const every = a.every ?? "day";
  if (every === "visit") return true;
  if (every === "once") return false;
  return ymd(new Date(seen)) !== ymd(now);
}

export const blankAd = (kind: ShopAdKind, sort: number): ShopAd => ({
  id: `ad_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, on: true, name: "", title: "", body: "", cta: "", link: { type: "none" },
  audience: "all", every: "day", delay: 2, sort,
});
