/**
 * نظام طابعات المطبخ (Saqr 2026-11-26): no one taps the kitchen screen, so each order gets a time when it enters the
 * kitchen and is marked ready by itself when the time is up.
 *   the first 3 orders in the kitchen take 12 minutes each; each order past them takes 3 minutes more than the one
 *   before (4th 15, 5th 18 …); every distinct menu category in the order adds 1 minute.
 * Pure.
 */
import type { KitchenTime } from "@/data/types";

/** مراجعة شاشة المطبخ (Saqr 2026-11-27): default minutes after send before review */
export const DEFAULT_REVIEW_MIN = 30;
export const DEFAULT_KITCHEN_TIME: KitchenTime = { baseMin: 12, baseOrders: 3, perOrder: 3, perCategory: 1, itemsEvery: 0, itemsMin: 0 };

export const kitchenTimeOf = (t: Partial<KitchenTime> | null | undefined): KitchenTime => ({ ...DEFAULT_KITCHEN_TIME, ...(t ?? {}) });

/** minutes for an order that is number `position` in the kitchen (1 = nothing else cooking) with `categories` distinct categories */
export function orderMinutes(position: number, categories: number, t: KitchenTime = DEFAULT_KITCHEN_TIME, base = t.baseMin, items = 0): number {
  return base + Math.max(0, position - t.baseOrders) * t.perOrder + Math.max(0, categories) * t.perCategory + itemsExtra(items, t);
}

/** عدد الأصناف (Saqr 2026-12-23): كل «itemsEvery» صنف في الأوردر (بالكمية) يزود «itemsMin» دقيقة */
export const itemsExtra = (items: number, t: KitchenTime): number => {
  const every = Math.max(0, Math.round(t.itemsEvery ?? 0)), min = Math.max(0, t.itemsMin ?? 0);
  return every && min ? Math.floor(Math.max(0, items) / every) * min : 0;
};

/**
 * وقت التجهيز لكل فئة (Saqr 2026-12-10, نظام الطابعات): the order's normal time is the longest prep time among its
 * categories; a category with no time of its own takes the normal order time.
 */
export function orderBase(catIds: (string | null | undefined)[], t: KitchenTime, catPrep: Record<string, number> | undefined): number {
  if (!catPrep || !catIds.length) return t.baseMin;
  return Math.max(...catIds.map((c) => (c && catPrep[c] != null && catPrep[c] > 0 ? catPrep[c] : t.baseMin)));
}
