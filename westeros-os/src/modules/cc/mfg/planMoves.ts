/** the stock moves خطة اليوم needs (Saqr 2026-12-18 «بتضلها تحمل»): only the manufactured products' own items and only
 *  the consumption kinds, filtered in the database, not every sale line of 35 days */
import { useMemo } from "react";
import { useLive } from "@/data/hooks";
import type { StockMove } from "@/data/types";
import type { useProduction } from "@/modules/production/useProduction";

const KINDS: StockMove["kind"][] = ["sale", "sale_reversal", "production_out", "staff_meal", "transfer_out", "transfer_in"];

export function usePlanMoves(prod: ReturnType<typeof useProduction>) {
  const since = useMemo(() => new Date(Date.now() - 35 * 86_400_000).toISOString().slice(0, 10), []);
  const ids = useMemo(() => [...new Set(prod.products.filter((p) => p.active && p.stockItemId).map((p) => p.stockItemId))].sort(), [prod.products]);
  return useLive(
    "stockMoves",
    { where: { itemId: ids, kind: KINDS, ...(prod.branchId ? { branchId: prod.branchId } : {}) } as never, gte: { at: since } },
    { enabled: !prod.loading && ids.length > 0 },
  );
}
