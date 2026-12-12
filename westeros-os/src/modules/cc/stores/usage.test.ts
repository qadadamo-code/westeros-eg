import { describe, expect, it } from "vitest";
import { lossLevel, usageLines, weekStart } from "./usage";

describe("usage: should vs actual", () => {
  it("sums sales and batches as should, waste and count shortage as loss, ranks by loss", () => {
    const rows = usageLines([
      { itemId: "beef", kind: "sale", qty: -1000, value: -300 },
      { itemId: "beef", kind: "production_out", qty: -2000, value: -600 },
      { itemId: "beef", kind: "waste", qty: -100, value: -30 },
      { itemId: "beef", kind: "count_adjust", qty: -200, value: -60 },
      { itemId: "salt", kind: "sale", qty: -50, value: -1 },
      { itemId: "bun", kind: "count_adjust", qty: 5, value: 10 },
    ]);
    expect(rows.map((r) => r.itemId)).toEqual(["beef", "salt", "bun"]);
    const b = rows[0];
    expect(b.should).toBe(3000);
    expect(b.actual).toBe(3300);
    expect(b.lossValue).toBe(90);
    expect(b.lossPct).toBe(10);
    expect(b.counted).toBe(true);
    expect(lossLevel(b)).toBe("bad");
    expect(rows[1].counted).toBe(false);
    expect(lossLevel(rows[2])).toBe("gain");
  });
  it("weeks start on Saturday", () => {
    expect(weekStart("2026-12-12")).toBe("2026-12-12"); // Saturday
    expect(weekStart("2026-12-18")).toBe("2026-12-12"); // Friday
    expect(weekStart("2026-12-11")).toBe("2026-12-05");
  });
});
