import { describe, expect, it } from "vitest";
import { roadOrdersToSettle } from "./dayClose";

describe("day close settles road orders with a closed bill", () => {
  it("only picked-up orders whose bill is closed, opened before the close", () => {
    const o = (id: string, ds: string, checkId: string | null, openedAt = "2026-12-26T18:00:00Z") => ({ id, deliveryStatus: ds as never, checkId, openedAt });
    const orders = [o("a", "picked_up", "c1"), o("b", "picked_up", "c2"), o("c", "assigned", "c1"), o("d", "picked_up", null), o("e", "picked_up", "c1", "2026-12-28T01:00:00Z")];
    const checks = [{ id: "c1", status: "paid" as never }, { id: "c2", status: "open" as never }];
    expect(roadOrdersToSettle(orders, checks, "2026-12-27T01:30:00Z").map((x) => x.id)).toEqual(["a"]);
  });
});
