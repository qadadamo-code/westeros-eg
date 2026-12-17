import { cn } from "@/lib/cn";
import { useBrand } from "@/lib/brand";
import { LOGO_GOLD, LOGO_PATHS, LOGO_VIEWBOX } from "./logoPaths";

/** The activity's logo from ملف الشركة (Saqr 2026-12-17); before it is set, the gold burger artwork on its black tile. */
export function Mark({ className, src }: { className?: string; /** a logo the page already has (guest pages) */ src?: string | null }) {
  const brand = useBrand();
  const logo = src || brand.logo;
  const [x, y, w, h] = LOGO_VIEWBOX.split(" ").map(Number);
  if (logo) return <img src={logo} alt="" aria-hidden className={cn("size-9 shrink-0 rounded-[22%] bg-black object-contain", className)} />;
  return (
    <svg viewBox={LOGO_VIEWBOX} className={cn("size-9 shrink-0", className)} aria-hidden>
      <rect x={x} y={y} width={w} height={h} rx={w * 0.22} fill="#000" />
      <g fill={LOGO_GOLD}>
        {LOGO_PATHS.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

export function Logo({ compact, className }: { compact?: boolean; className?: string }) {
  const brand = useBrand();
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark className="size-11" />
      {!compact ? (
        <span className="leading-none" dir="ltr">
          <span className="block font-sans text-[17px] font-extrabold tracking-[0.14em]">{(brand.nameEn || "WESTEROS").toUpperCase()}</span>
          <span className="mt-0.5 block text-[10.5px] font-bold tracking-[0.22em] text-brass-text">{brand.about || (brand.nameEn ? "" : "OS · BURGER & MORE")}</span>
        </span>
      ) : null}
    </span>
  );
}
