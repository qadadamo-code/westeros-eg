import { describe, expect, it } from "vitest";
import type { DeliveryMethod } from "@/data/financeTypes";
import { evaluatePromotions } from "@/lib/promo";
import { feeBasis, newMethod, promoCover } from "./delivery";
import { salesLines, type SalesInput } from "./sales";

const m = (p: Partial<DeliveryMethod>): DeliveryMethod => ({ ...newMethod("m"), name: "توصيل", ...p });
const day = (p: Partial<SalesInput> = {}): SalesInput => ({ shift: "", channels: { "sales.delivery": 1_000_000 }, fees: 0, discounts: 0, returns: 0, tips: 0, vatBp: 0, inclusive: false, payments: [], orders: 1, note: "", ...p });
const ids = { channel: (k: string) => k, fees: "fees", discounts: "x", returns: "x", vat: "vat", tips: "x", diff: "diff", feeParty: (i: number) => `party${i}`, promo: "mkt" };

describe("عروض التوصيل (Saqr 2026-12-27)", () => {
  it("the driver is paid on the full fee when the restaurant bears the discount", () => {
    const o = (by: string) => ({ deliveryFee: 10_000, delivery: { promo: { off: 30_000, by } } });
    expect(promoCover(o("restaurant"))).toBe(30_000);
    expect(feeBasis(o("restaurant"))).toBe(40_000);
    expect(feeBasis(o("driver"))).toBe(10_000);
    expect(feeBasis(o("half"))).toBe(25_000);
    expect(feeBasis({ deliveryFee: 40_000, delivery: null })).toBe(40_000);
  });
  it("a fixed delivery price takes off only the gap", () => {
    const promo = { id: "p", name: { ar: "", en: "" }, kind: "auto", type: "free_delivery", code: null, value: 10_000, channels: [], stackable: true, priority: 1, active: true, uses: 0 } as never;
    const cart = { lines: [{ id: "l", itemId: "i", categoryId: null, qty: 1, unitPrice: 1_000_000, discount: 0 }], channel: "pos" as const, mode: "delivery" as const, deliveryFee: 40_000, at: new Date() };
    expect(evaluatePromotions(cart, [promo], { customer: null, codes: [] }).deliveryDiscount).toBe(30_000);
    expect(evaluatePromotions({ ...cart, deliveryFee: 5_000 }, [promo], { customer: null, codes: [] }).deliveryDiscount).toBe(0);
  });
  it("free delivery: the driver's share is a marketing expense and the entry balances", () => {
    const methods = [m({ id: "a", beneficiary: "driver", sharePct: 100 })];
    const v = day({ delivery: [{ methodId: "a", driverId: "d", amount: 0, cover: 40_000 }], payments: [{ accountId: "cash", amount: 1_000_000 }] });
    const lines = salesLines(v, ids, null, methods);
    const s = lines.reduce((t, l) => ({ d: t.d + l.debit, c: t.c + l.credit }), { d: 0, c: 0 });
    expect(s.d).toBe(s.c);
    expect(lines.find((l) => l.account === "party0")?.credit).toBe(40_000);
    expect(lines.find((l) => l.account === "mkt")?.debit).toBe(40_000);
    expect(lines.find((l) => l.account === "fees")).toBeUndefined();
  });
  it("fixed price with a 50% share: the driver gets half the full fee, the restaurant pays the gap", () => {
    const methods = [m({ id: "a", beneficiary: "driver", sharePct: 50 })];
    const v = day({ delivery: [{ methodId: "a", driverId: "d", amount: 10_000, cover: 30_000 }], payments: [{ accountId: "cash", amount: 1_010_000 }] });
    const lines = salesLines(v, ids, null, methods);
    const s = lines.reduce((t, l) => ({ d: t.d + l.debit, c: t.c + l.credit }), { d: 0, c: 0 });
    expect(s.d).toBe(s.c);
    expect(lines.find((l) => l.account === "party0")?.credit).toBe(20_000);
    expect(lines.find((l) => l.account === "mkt")?.debit).toBe(15_000);
    expect(lines.find((l) => l.account === "fees")?.credit).toBe(5_000);
  });
});
