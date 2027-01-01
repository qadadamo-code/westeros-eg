import { describe, expect, it } from "vitest";
import type { StockRequest } from "@/data/types";
import { boughtLate, qtyDiffs, requestsFor } from "./purchase";

const line = (itemId: string, qty: number, extra: Record<string, unknown> = {}) => ({ itemId, name: { ar: itemId, en: itemId }, qty, unit: "كجم", ...extra });
const req = (p: Partial<StockRequest>): StockRequest => ({ id: "r1", kind: "purchase", number: 1, at: "2027-01-01T08:00:00Z", dueDate: null, branchLocationId: null, lines: [], keeperId: null, keeperName: "", status: "new", note: "", toLocationId: null, receivedAt: null, sentAt: null, history: [], ...p } as StockRequest);

describe("purchase request alerts", () => {
  it("late after 24h of تم الشراء", () => {
    const now = Date.parse("2027-01-02T10:00:00Z");
    expect(boughtLate(req({ status: "sent", sentAt: "2027-01-01T09:00:00Z" }), now)).toBe(true);
    expect(boughtLate(req({ status: "sent", sentAt: "2027-01-01T11:00:00Z" }), now)).toBe(false);
    expect(boughtLate(req({ status: "done", sentAt: "2027-01-01T09:00:00Z" }), now)).toBe(false);
  });
  it("finds requests for invoice items", () => {
    const open = req({ id: "a", number: 2, status: "sent", lines: [line("x", 5)] as never });
    const got = req({ id: "b", number: 3, status: "done", receivedAt: "2027-01-01T10:00:00Z", lines: [line("y", 2, { receivedQty: 2 })] as never });
    const billed = req({ id: "c", number: 4, status: "done", receivedAt: "2027-01-01T10:00:00Z", lines: [line("x", 2, { receivedQty: 2, invoiceId: "i" })] as never });
    expect(requestsFor([open, got, billed], ["x"]).map((r) => r.id)).toEqual(["a"]);
    expect(requestsFor([open, got, billed], ["y", "x"]).map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("quantity differences", () => {
    const r = req({ status: "done", receivedAt: "2027-01-01T10:00:00Z", lines: [line("x", 5, { receivedQty: 4 }), line("y", 2, { receivedQty: 2, invoiceId: "i" }), line("z", 1, { receivedQty: 1, invoiceId: "i" })] as never });
    const d = qtyDiffs([r], (_i, item) => (item === "y" ? 3 : 1), "2026-12-01");
    expect(d.map((x) => x.name)).toEqual(["x", "y"]);
  });
});
