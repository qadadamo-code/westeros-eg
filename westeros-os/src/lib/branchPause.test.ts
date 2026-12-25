import { describe, expect, it } from "vitest";
import { closedAt, openInstead, pauseOf } from "./branchPause";

const at = (s: string) => Date.parse(s);
const pause = (from: string, until: string | null) => ({ openingHours: { pause: { reason: "maintenance" as const, from, until } } });

describe("branch pause", () => {
  it("closedAt covers [from, until)", () => {
    const b = pause("2026-12-26T13:00:00Z", "2026-12-26T16:00:00Z");
    expect(closedAt(b, at("2026-12-26T12:59:00Z"))).toBe(false);
    expect(closedAt(b, at("2026-12-26T13:00:00Z"))).toBe(true);
    expect(closedAt(b, at("2026-12-26T15:59:00Z"))).toBe(true);
    expect(closedAt(b, at("2026-12-26T16:00:00Z"))).toBe(false);
    expect(closedAt(pause("2026-12-26T13:00:00Z", null), at("2027-06-01T00:00:00Z"))).toBe(true);
    expect(closedAt({ openingHours: {} }, at("2026-12-26T14:00:00Z"))).toBe(false);
  });
  it("an ended pause is open again", () => {
    expect(pauseOf(pause("2026-12-26T13:00:00Z", "2026-12-26T16:00:00Z"), at("2026-12-26T17:00:00Z"))).toBeNull();
  });
  it("openInstead picks the nearest open branch", () => {
    const now = Date.now();
    const closed = { id: "a", ...pause(new Date(now - 1000).toISOString(), null), mapUrl: "30.0,31.0" };
    const near = { id: "b", mapUrl: "30.01,31.0" };
    const far = { id: "c", mapUrl: "30.5,31.5" };
    const central = { id: "k", isCentral: true, mapUrl: "30.0,31.0" };
    const coords = (x: { mapUrl?: string | null }) => { const [lat, lng] = (x.mapUrl ?? "").split(",").map(Number); return { lat, lng }; };
    expect(openInstead([closed, far, near, central], "a", null, coords)).toBe("b");
    expect(openInstead([closed, far, near], "b", null, coords)).toBe("b");
    expect(openInstead([closed], "a", null, coords)).toBe("a");
  });
});
