import { describe, expect, it } from "vitest";
import type { AdScreen, ScreenSlide } from "@/data/productionTypes";
import { inHours, screenSlides, slideLive, slideMs } from "./screens";

const at = (s: string) => new Date(s);
const sl = (p: Partial<ScreenSlide>): ScreenSlide => ({ id: "a", type: "text", on: true, title: "عرض", ...p });
const scr = (p: Partial<AdScreen>): AdScreen => ({ id: "s", name: "x", on: true, branchId: null, orient: "h", secs: 8, slides: [], ...p });

describe("screen slides", () => {
  it("hours wrap past midnight", () => {
    expect(inHours("18:00", "02:00", at("2026-12-29T23:30:00"))).toBe(true);
    expect(inHours("18:00", "02:00", at("2026-12-29T01:30:00"))).toBe(true);
    expect(inHours("18:00", "02:00", at("2026-12-29T12:00:00"))).toBe(false);
    expect(inHours(undefined, "02:00", at("2026-12-29T12:00:00"))).toBe(true);
  });
  it("slide needs content, dates and days", () => {
    const now = at("2026-12-29T12:00:00"); // Tuesday
    expect(slideLive(sl({}), now)).toBe(true);
    expect(slideLive(sl({ title: "" }), now)).toBe(false);
    expect(slideLive(sl({ type: "media" }), now)).toBe(false);
    expect(slideLive(sl({ to: "2026-12-28" }), now)).toBe(false);
    expect(slideLive(sl({ days: [2] }), now)).toBe(true);
    expect(slideLive(sl({ days: [5] }), now)).toBe(false);
    expect(slideLive(sl({ type: "item", itemId: "i1" }), now, new Set(["i2"]))).toBe(false);
  });
  it("screen off or outside its hours shows nothing", () => {
    const now = at("2026-12-29T12:00:00");
    expect(screenSlides(scr({ slides: [sl({})] }), now)).toHaveLength(1);
    expect(screenSlides(scr({ on: false, slides: [sl({})] }), now)).toHaveLength(0);
    expect(screenSlides(scr({ start: "18:00", end: "23:00", slides: [sl({})] }), now)).toHaveLength(0);
  });
  it("duration falls back to the screen, video 0 plays to the end", () => {
    expect(slideMs({ secs: 10 }, { type: "text" })).toBe(10000);
    expect(slideMs({ secs: 10 }, { type: "text", secs: 5 })).toBe(5000);
    expect(slideMs({ secs: 10 }, { type: "media", secs: 0 })).toBe(0);
  });
});
