import { describe, expect, it } from "vitest";
import { applyMoves } from "@/modules/inventory/stock";
import { T } from "@/modules/production/testKitchen";
import { WESTEROS_BRANCH_ID as B } from "@/data/westeros/seed";
import { financeDb } from "@/modules/cc/finance/testDb";
import { splitOverMembers, syncBaseCosts } from "./bases";
import { suggestBases } from "@/modules/cc/catalog/baseOps";
import { DEFAULT_LISTS } from "@/modules/cc/lib";
import type { StockItem } from "@/data/types";

describe("الخامات الأساسية", () => {
  it("splits over the raw materials, old stock first, the rest on the first", () => {
    const have: Record<string, number> = { a: 300, b: 1000 };
    expect(splitOverMembers(500, ["a", "b"], (id) => have[id])).toEqual([{ itemId: "a", qty: 300 }, { itemId: "b", qty: 200 }]);
    expect(splitOverMembers(2000, ["a", "b"], (id) => have[id])).toEqual([{ itemId: "a", qty: 1000 }, { itemId: "b", qty: 1000 }]);
    expect(splitOverMembers(100, ["a", "b"], () => 0)).toEqual([{ itemId: "a", qty: 100 }]);
  });

  it("a sale on a base comes out of its raw materials, and the base price follows the stock used next", async () => {
    const db = await financeDb();
    const mayo = (await db.get("stockItems", T.mayo))!;
    const other = await db.insert("stockItems", { ...mayo, id: undefined as unknown as string, name: { ar: "مايونيز ب", en: "mayo b" }, sku: "9991" } as never) as StockItem;
    const base = await db.insert("stockItems", { ...mayo, id: undefined as unknown as string, name: { ar: "مايونيز", en: "mayo" }, sku: "B001", spec: { ...(mayo.spec ?? {}), base: true } } as never) as StockItem;
    await db.update("stockItems", mayo.id, { spec: { ...(mayo.spec ?? {} as never), baseId: base.id } as never });
    await db.update("stockItems", other.id, { spec: { ...(other.spec ?? {} as never), baseId: base.id } as never });
    await applyMoves(db, [{ itemId: mayo.id, locationId: T.fridge, branchId: B, kind: "opening", qty: 300, value: 3000, refType: "opening", refId: "o1", groupId: "o1", at: "2026-11-01T08:00:00.000Z" }]);
    await applyMoves(db, [{ itemId: other.id, locationId: T.fridge, branchId: B, kind: "opening", qty: 1000, value: 20000, refType: "opening", refId: "o2", groupId: "o2", at: "2026-11-05T08:00:00.000Z" }]);
    await syncBaseCosts(db, [base.id]);
    expect((await db.get("stockItems", base.id))!.lastCost).toBe(10);
    const moves = await applyMoves(db, [{ itemId: base.id, locationId: T.fridge, branchId: B, kind: "sale", qty: -500, refType: "order_item", refId: "l1", groupId: "g1" }]);
    expect(moves.map((m) => [m.itemId, m.qty])).toEqual([[mayo.id, -300], [other.id, -200]]);
    await syncBaseCosts(db, [base.id]);
    expect((await db.get("stockItems", base.id))!.lastCost).toBe(20);
    expect((await db.list("stockLevels", { where: { itemId: base.id } })).length).toBe(0);
  });

  it("suggests groups from the names", () => {
    const mk = (id: string, ar: string) => ({ id, name: { ar, en: ar }, active: true, baseUnit: "g", spec: { category: "خضار" } } as unknown as StockItem);
    const s = suggestBases([mk("1", "بطاطس مجمدة ماكين 9مم"), mk("2", "بطاطس مجمده فارم فريتس 9 مم"), mk("4", "بطاطس مجمدة 7مم"), mk("3", "جبنة شيدر")], DEFAULT_LISTS);
    expect(s).toHaveLength(1);
    expect(s[0].items.map((i) => i.id)).toEqual(["1", "2"]);
    expect(s[0].name).toBe("بطاطس مجمدة");
  });
});
