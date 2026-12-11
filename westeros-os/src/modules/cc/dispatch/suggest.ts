/**
 * التوزيع الذكي (Saqr 2026-12-11، التوصيل مرحلة 3): لكل طلب من غير مندوب، مين أنسب مندوب؟
 *  1) تجميع: مندوب عنده طلب لسه ما خرجش (في المطبخ أو جاهز) وبابه قريب من باب الطلب ده (في حدود batchKm) → يطلعوا سوا.
 *  2) فاضي: مندوب ما معاهوش طلبات، والأقرب للفرع (من آخر موقع)، وبعدين الأقل طلبات النهارده (عدل في التوزيع).
 *  3) راجع: مندوب في الطريق بطلب واحد، بيتحسب بعد الفاضيين.
 * المندوب اللي عدّى حد الكاش ما بيتقترحش.
 */
import { straightKm } from "../finance/delivery";
import type { LatLng } from "./rules";

export interface SuggestOrder { id: string; driverId: string | null; stage: "new" | "kitchen" | "pass" | "road" | "delivered"; door: LatLng | null; number: number }
export interface SuggestDriver { id: string; name: string; at: LatLng | null; over: boolean; doneToday: number }
export interface Suggestion { driverId: string; name: string; why: string; batchWith: number | null }

export function suggestDriver(order: SuggestOrder, orders: SuggestOrder[], drivers: SuggestDriver[], shop: LatLng | null, batchKm = 1.5): Suggestion | null {
  const ok = drivers.filter((d) => !d.over);
  if (!ok.length) return null;
  const busy = (id: string) => orders.filter((o) => o.driverId === id && o.id !== order.id && o.stage !== "delivered");
  // 1) تجميع مع طلب لسه في الفرع وبابه قريب
  if (order.door) {
    let best: { d: SuggestDriver; km: number; with: SuggestOrder } | null = null;
    for (const d of ok) for (const o of busy(d.id)) {
      if (o.stage === "road" || !o.door) continue;
      const km = straightKm(order.door, o.door);
      if (km <= batchKm && (!best || km < best.km)) best = { d, km, with: o };
    }
    if (best) return { driverId: best.d.id, name: best.d.name, why: `مع طلب ${best.with.number} (${best.km.toFixed(1)} كم)`, batchWith: best.with.number };
  }
  const near = (d: SuggestDriver) => (d.at && shop ? straightKm(d.at, shop) : 99);
  const byFit = (a: SuggestDriver, b: SuggestDriver) => near(a) - near(b) || a.doneToday - b.doneToday;
  // 2) فاضي
  const free = ok.filter((d) => busy(d.id).length === 0).sort(byFit);
  if (free.length) {
    const d = free[0];
    const km = near(d);
    return { driverId: d.id, name: d.name, why: km < 99 ? `فاضي، على بعد ${km.toFixed(1)} كم` : `فاضي، ${d.doneToday} طلب النهارده`, batchWith: null };
  }
  // 3) راجع بطلب واحد في الطريق
  const back = ok.filter((d) => { const b = busy(d.id); return b.length === 1 && b[0].stage === "road"; }).sort(byFit);
  if (back.length) return { driverId: back[0].id, name: back[0].name, why: "هيرجع قريب", batchWith: null };
  return null;
}
