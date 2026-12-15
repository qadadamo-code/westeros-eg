import { describe, expect, it } from "vitest";
import { serviceSpan, serviceText } from "./model";

describe("serviceSpan", () => {
  it("counts years, months and days", () => {
    expect(serviceSpan("2024-08-23", "2026-12-15")).toEqual({ y: 2, m: 3, d: 22 });
    expect(serviceSpan("2026-01-31", "2026-03-01")).toEqual({ y: 0, m: 1, d: 1 });
    expect(serviceSpan("2026-12-15", "2026-12-15")).toEqual({ y: 0, m: 0, d: 0 });
  });
  it("reads in Arabic", () => {
    expect(serviceText("2024-08-23", "2026-12-15")).toBe("2 سنة، 3 شهور، 22 يوم");
    expect(serviceText("2025-12-15", "2026-12-15")).toBe("1 سنة");
    expect(serviceText("2026-12-15", "2026-12-15")).toBe("أول يوم");
  });
});
