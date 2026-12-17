/**
 * اسم النشاط ولوجوه من ملف الشركة في كل مكان (Saqr 2026-12-17): القائمة، الدخول، القفل، شاشات الزبون…
 * BrandSync بيملاه من ملف الشركة بعد الدخول، وبيتحفظ على الجهاز عشان شاشة الدخول والقفل تبان بنفس الشكل قبل الدخول.
 */
import { useSyncExternalStore } from "react";

export interface Brand { nameAr: string; nameEn: string; about: string; logo: string | null }
const KEY = "westeros.brand";
const EMPTY: Brand = { nameAr: "", nameEn: "", about: "", logo: null };
let cur: Brand = (() => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return EMPTY; } })();
const subs = new Set<() => void>();

export function setBrand(b: Partial<Brand>) {
  const next = { ...cur, ...b };
  if (JSON.stringify(next) === JSON.stringify(cur)) return;
  cur = next;
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}
export const getBrand = () => cur;
export function useBrand(): Brand {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => cur, () => cur);
}
