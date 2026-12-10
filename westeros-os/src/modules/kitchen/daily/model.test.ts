import { describe, expect, it } from "vitest";
import { dailyState, expiryOf, lifeText } from "./model";

describe("daily labels", () => {
  const made = "2026-12-10T09:00:00.000Z";
  it("expiry and state", () => {
    const exp = expiryOf(made, 12);
    expect(exp).toBe("2026-12-10T21:00:00.000Z");
    const log = { madeAt: made, expiresAt: exp };
    expect(dailyState(log, Date.parse("2026-12-10T19:00:00Z"))).toBe("ok");
    expect(dailyState(log, Date.parse("2026-12-10T20:30:00Z"))).toBe("soon");
    expect(dailyState(log, Date.parse("2026-12-10T21:00:00Z"))).toBe("expired");
    expect(dailyState(null, 0)).toBe("none");
  });
  it("life text", () => {
    expect(lifeText(48)).toBe("يومين");
    expect(lifeText(12)).toBe("12 ساعة");
  });
});
