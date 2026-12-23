import { Package, Snowflake, Thermometer, Warehouse, Wrench } from "lucide-react";
import { storeType } from "../lib";

/** رمز ملون للمخزن حسب نوعه (Saqr 2026-12-23): fixed types keep their colour; added types get one from a palette by id. */
const FIXED: Record<string, { color: string; Icon: typeof Warehouse }> = {
  cold: { color: "#38bdf8", Icon: Thermometer },
  freezer: { color: "#6366f1", Icon: Snowflake },
  dry: { color: "#f59e0b", Icon: Package },
  supplies: { color: "#10b981", Icon: Wrench },
};
const PALETTE = ["#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#84cc16", "#06b6d4", "#e11d48"];
export function storeTypeLook(id: string | null | undefined): { color: string; Icon: typeof Warehouse } {
  const t = storeType(id);
  if (!t) return { color: "#8f8d88", Icon: Warehouse };
  if (FIXED[t.id]) return FIXED[t.id];
  let h = 0;
  for (const c of t.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { color: PALETTE[h % PALETTE.length], Icon: Warehouse };
}
export function StoreTypeIcon({ type, className = "size-4" }: { type: string | null | undefined; className?: string }) {
  const { color, Icon } = storeTypeLook(type);
  return (
    <span className="inline-grid size-6 shrink-0 place-items-center rounded-md" style={{ background: `${color}22`, color }}>
      <Icon className={className} aria-hidden />
    </span>
  );
}
