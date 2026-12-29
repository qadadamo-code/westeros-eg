import { describe, expect, it } from "vitest";
import { isBirthdayWeek, monthSpentOf, tierPerkPromos } from "./ops";
import { eligibility } from "@/lib/promo";
import { DEFAULT_TIERS } from "@/lib/promo";

describe("tier perks + birthday (Saqr 2026-12-17)", () => {
  it("birthday week", () => {
    expect(isBirthdayWeek("1990-12-19", new Date("2026-12-17T10:00:00"))).toBe(true);
    expect(isBirthdayWeek("1990-12-25", new Date("2026-12-17T10:00:00"))).toBe(false);
    expect(isBirthdayWeek("1990-01-01", new Date("2026-12-30T10:00:00"))).toBe(true);
  });
  it("free delivery + monthly item once a month", async () => {
    const tiers = DEFAULT_TIERS.map((t, i) => (i === 0 ? { ...t, freeDelivery: true, monthlyItemId: "item1" } : t));
    const rules = { tiers } as never;
    const customer = { id: "c1", tierId: tiers[0].id, lifetimePoints: 0 } as never;
    const none = { list: async () => [] } as never;
    expect((await tierPerkPromos(none, customer, rules)).map((p) => p.id)).toEqual(["tier-delivery", "tier-monthly"]);
    const used = { list: async () => [{ status: "redeemed", checkId: "x", at: new Date().toISOString() }] } as never;
    expect((await tierPerkPromos(used, customer, rules, "y")).map((p) => p.id)).toEqual(["tier-delivery"]);
  });
  it("tier offers from the offers list (Saqr 2026-12-27)", async () => {
    const offer = { id: "o1", name: { ar: "خصم", en: "Off" }, kind: "coupon", code: null, type: "percent", value: 1000, channels: [], stackable: false, priority: 5, active: true, uses: 0, limits: { group: "loyalty" } } as never;
    const tiers = DEFAULT_TIERS.map((t, i) => (i === 0 ? { ...t, offerId: "o1", monthlyOfferId: "o1", monthlyItemId: "item1" } : t));
    const customer = { id: "c1", tierId: tiers[0].id, lifetimePoints: 0 } as never;
    const none = { list: async () => [] } as never;
    const out = await tierPerkPromos(none, customer, { tiers } as never, null, [offer]);
    expect(out.map((p) => [p.id, p.kind, p.type])).toEqual([["tier-offer", "auto", "percent"], ["tier-monthly", "auto", "percent"]]);
  });
  it("monthly budget stops the offer", async () => {
    const now = new Date();
    const db = { list: async () => [{ promotionId: "p", discount: 60, deliveryDiscount: 0, at: now.toISOString() }, { promotionId: "p", discount: 50, deliveryDiscount: 0, at: "2020-01-01T00:00:00Z" }] } as never;
    expect(await monthSpentOf(db, ["p"], now)).toEqual({ p: 60 });
    const p = { id: "p", kind: "auto", code: null, type: "amount", value: 10, channels: [], stackable: true, priority: 1, active: true, uses: 0, limits: { monthBudget: 60 }, monthSpent: 60 } as never;
    const cart = { lines: [], channel: "pos", mode: "dine_in", deliveryFee: 0, at: now } as never;
    expect(eligibility(p, cart, { customer: null, codes: [] }, 100)).toBe("budget");
    expect(eligibility({ ...(p as object), monthSpent: 59 } as never, cart, { customer: null, codes: [] }, 100)).toBe(null);
  });
});
