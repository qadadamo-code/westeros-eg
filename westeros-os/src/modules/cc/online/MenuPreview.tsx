/** معاينة شكل المنيو في الإعدادات (Saqr 2026-12-26): أصناف حقيقية من المنيو بالتصميم وإعدادات العرض المختارة */
import type { MenuItem } from "@/data/types";
import type { MenuLook } from "@/data/productionTypes";
import { ItemCard, LookCtx, fontStyle, useMenuFont, type MenuDesign } from "./ShopPage";
import { cn } from "@/lib/cn";
import { useRef } from "react";
import { useDigits } from "./digits";

const money = (u: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(u / 100000)} ج.م`;
const t = (ar: string) => ar;

/** أول أصناف فيها صورة، ويفضّل واحد عليه خصم وواحد عليه وصف عشان الإعدادات تبان */
export function previewItems(items: MenuItem[], n: number): MenuItem[] {
  const ok = items.filter((i) => i.available !== false && i.price > 0);
  const pick: MenuItem[] = [];
  const add = (x?: MenuItem) => { if (x && !pick.includes(x) && pick.length < n) pick.push(x); };
  add(ok.find((i) => i.discount));
  add(ok.find((i) => i.description && (i.description as { ar?: string }).ar));
  ok.forEach((i) => add(i));
  // مفيش خصم في المنيو: صنف واحد بخصم تجريبي عشان شكل الخصم يبان
  if (pick.length && !pick.some((i) => i.discount)) pick[0] = { ...pick[0], discount: Math.round(pick[0].price * 0.15 / 100000) * 100000 };
  return pick;
}

export default function MenuPreview({ items, design, look, className, count }: { items: MenuItem[]; design: MenuDesign; look: MenuLook; className?: string; count?: number }) {
  useMenuFont(look.font);
  const box = useRef<HTMLDivElement>(null);
  useDigits(look.digits ?? "en", box);
  const list = previewItems(items, count ?? (design === "grid" ? 4 : design === "big" ? 1 : 2));
  if (!list.length) return <p className="p-3 text-center text-[12px] text-muted">ضيف أصناف للمنيو عشان المعاينة تظهر</p>;
  return (
    <LookCtx.Provider value={look}>
      <div ref={box} dir="rtl" lang="ar" style={fontStyle(look)} className={cn("pointer-events-none overflow-hidden rounded-xl border border-line bg-bg text-ink", className)} aria-hidden>
        <div className={design === "grid" ? "grid grid-cols-2 gap-2 p-2" : design === "big" ? "grid gap-2 p-2" : "divide-y divide-line"}>
          {list.map((i) => <ItemCard key={i.id} i={i} n={0} t={t as never} lang="ar" money={money} onPick={() => undefined} design={design} />)}
        </div>
      </div>
    </LookCtx.Provider>
  );
}
