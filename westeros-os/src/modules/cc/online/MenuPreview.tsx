/** معاينة شكل المنيو في الإعدادات (Saqr 2026-12-26): أصناف حقيقية من المنيو بالتصميم وإعدادات العرض المختارة */
import type { MenuItem } from "@/data/types";
import type { MenuLook } from "@/data/productionTypes";
import { CatChip, ItemCard, LookCtx, Ticker, fontStyle, useMenuFont, type MenuDesign } from "./ShopPage";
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

export default function MenuPreview({ items, design, look, className, count, chrome, name, cats }: { items: MenuItem[]; design: MenuDesign; look: MenuLook; className?: string; count?: number; chrome?: boolean; name?: string; cats?: string[] }) {
  useMenuFont(look.font);
  const box = useRef<HTMLDivElement>(null);
  useDigits(look.digits ?? "en", box);
  const list = previewItems(items, count ?? (design === "grid" ? 4 : design === "big" ? 1 : 2));
  if (!list.length) return <p className="p-3 text-center text-[12px] text-muted">ضيف أصناف للمنيو عشان المعاينة تظهر</p>;
  return (
    <LookCtx.Provider value={look}>
      <div ref={box} dir="rtl" lang="ar" style={fontStyle(look)} className={cn("pointer-events-none overflow-hidden rounded-xl border border-line bg-bg text-ink", className)} aria-hidden>
        {chrome ? (
          <>
            {look.ticker?.on && look.ticker.text?.trim() ? <Ticker text={look.ticker.text.trim()} /> : null}
            {look.header === "none" ? null : (
              <div className={cn("w-full bg-surface-3", look.header === "small" ? "aspect-[3/1]" : "aspect-[16/9]")}
                style={{ background: "linear-gradient(135deg, var(--sf-brass), color-mix(in srgb, var(--sf-brass) 55%, #000))" }} />
            )}
            <div className="border-b border-line bg-surface px-3 py-2">
              <p className="text-[18px] font-black">{name || "اسم المطعم"}</p>
              <div className="no-scrollbar mt-1 flex gap-1 overflow-hidden">
                {(cats?.length ? cats : ["الأكثر طلباً", "برجر", "ساندوتشات", "مشروبات"]).slice(0, 5).map((c, k) => <CatChip key={c} id={c} name={c} on={k === 0} style={look.catBar} onGo={() => undefined} />)}
              </div>
            </div>
          </>
        ) : null}
        <div className={design === "grid" ? "grid grid-cols-2 gap-2 p-2" : design === "big" ? "grid gap-2 p-2" : "divide-y divide-line"}>
          {list.map((i) => <ItemCard key={i.id} i={i} n={0} t={t as never} lang="ar" money={money} onPick={() => undefined} design={design} />)}
        </div>
      </div>
    </LookCtx.Provider>
  );
}
