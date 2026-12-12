import { describe, expect, it } from "vitest";
import type { MfgBatch } from "@/data/types";
import type { FinDoc } from "@/data/financeTypes";
import { batchYields, buysOf, suggestedCardYield, supplierYields } from "./yieldTest";

const batch = (day: string, main: number, net: number) => ({ status: "done", method: "chicken", mainItemId: "chk", mainWeightKg: main, netWeightKg: net, day, madeAt: `${day}T10:00:00Z` }) as unknown as MfgBatch;
const buy = (date: string, supplierId: string) => ({ kind: "purchase", status: "posted", date, data: { supplierId, lines: [{ type: "item", itemId: "chk" }] } }) as unknown as FinDoc;

describe("yield test per supplier", () => {
  it("links each batch to the last supplier before it and flags a drop", () => {
    const buys = buysOf([buy("2026-12-01", "A"), buy("2026-12-05", "B")]);
    const rows = batchYields([batch("2026-12-02", 10, 7.5), batch("2026-12-06", 10, 7), batch("2026-12-07", 10, 7.2), batch("2026-12-08", 10, 6.5), batch("2026-12-09", 10, 6.4), batch("2026-12-10", 10, 6.3)], buys);
    expect(rows[0].supplierId).toBe("A");
    expect(rows[1].supplierId).toBe("B");
    const s = supplierYields(rows);
    const b = s.find((x) => x.supplierId === "B")!;
    expect(b.n).toBe(5);
    expect(b.avgBp).toBe(6680);
    expect(b.recentBp).toBe(6400);
    expect(b.dropping).toBe(false);
    expect(suggestedCardYield(rows, "chk", 10_000)).toBe(6820);
    expect(suggestedCardYield(rows, "chk", 6800)).toBe(null);
  });
  it("drop when the last three fall 3 points under the average", () => {
    const rows = batchYields([8, 8, 8, 8, 8, 6.5, 6.5, 6.5].map((n, i) => batch(`2026-12-0${i + 1}`, 10, n)), []);
    expect(supplierYields(rows)[0].dropping).toBe(true);
  });
});
