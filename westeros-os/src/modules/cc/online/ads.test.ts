import { describe, expect, it } from "vitest";
import { adLive, blankAd, liveAds, popupDue } from "./ads";

const at = (s: string) => new Date(s);
const ad = (p: Partial<ReturnType<typeof blankAd>> = {}) => ({ ...blankAd("banner", 0), title: "عرض", ...p });
const ctx = { kind: "banner" as const, branchId: "b1", mode: "delivery" as const, known: false, now: at("2026-12-26T13:00:00") };

describe("site ads", () => {
  it("shows a plain banner", () => expect(adLive(ad(), ctx)).toBe(true));
  it("needs a title or a photo, and the right kind", () => {
    expect(adLive(ad({ title: "" }), ctx)).toBe(false);
    expect(adLive(ad({ title: "", media: "x.jpg" }), ctx)).toBe(true);
    expect(adLive(ad({ kind: "popup" }), ctx)).toBe(false);
  });
  it("respects branches, modes, dates, days and hours", () => {
    expect(adLive(ad({ branchIds: ["b2"] }), ctx)).toBe(false);
    expect(adLive(ad({ modes: ["takeaway"] }), ctx)).toBe(false);
    expect(adLive(ad({ from: "2026-12-27" }), ctx)).toBe(false);
    expect(adLive(ad({ to: "2026-12-25" }), ctx)).toBe(false);
    expect(adLive(ad({ days: [0] }), ctx)).toBe(false); // the 26th is a Saturday
    expect(adLive(ad({ days: [6] }), ctx)).toBe(true);
    expect(adLive(ad({ start: "14:00", end: "18:00" }), ctx)).toBe(false);
    expect(adLive(ad({ start: "22:00", end: "14:00" }), ctx)).toBe(true); // across midnight
  });
  it("audience and the cart threshold", () => {
    expect(adLive(ad({ audience: "members" }), ctx)).toBe(false);
    expect(adLive(ad({ audience: "new" }), { ...ctx, known: true })).toBe(false);
    const cart = { ...ad({ kind: "cart", under: 300 }) };
    expect(adLive(cart, { ...ctx, kind: "cart", cartTotal: 250 })).toBe(true);
    expect(adLive(cart, { ...ctx, kind: "cart", cartTotal: 300 })).toBe(false);
  });
  it("sorts and filters", () => expect(liveAds([ad({ id: "b", sort: 2 }), ad({ id: "a", sort: 1 }), ad({ id: "c", on: false })], ctx).map((a) => a.id)).toEqual(["a", "b"]));
  it("popup frequency", () => {
    const now = at("2026-12-26T20:00:00");
    expect(popupDue({ every: "day" }, null, now)).toBe(true);
    expect(popupDue({ every: "day" }, "2026-12-26T10:00:00", now)).toBe(false);
    expect(popupDue({ every: "day" }, "2026-12-25T10:00:00", now)).toBe(true);
    expect(popupDue({ every: "once" }, "2026-01-01T10:00:00", now)).toBe(false);
    expect(popupDue({ every: "visit" }, "2026-12-26T19:00:00", now)).toBe(true);
  });
});
