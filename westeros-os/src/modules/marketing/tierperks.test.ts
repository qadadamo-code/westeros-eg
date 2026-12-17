import { describe, expect, it } from "vitest";
import { isBirthdayWeek, tierPerkPromos } from "./ops";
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
});
