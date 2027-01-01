import { describe, expect, it } from "vitest";
import { holdOf, isHeld, userNoteOf, withHold, withUserNote } from "./hold";

describe("order hold + note", () => {
  it("round-trips the hold time and the note", () => {
    const now = new Date(2027, 0, 1, 17, 0);
    const at = new Date(2027, 0, 1, 18, 30);
    const n = withUserNote(withHold("كول سنتر (علي)", at), "بدون بصل · كله");
    expect(holdOf(n, now)?.getTime()).toBe(at.getTime());
    expect(isHeld(n, now)).toBe(true);
    expect(isHeld(n, new Date(2027, 0, 1, 18, 31))).toBe(false);
    expect(userNoteOf(n)).toBe("بدون بصل - كله");
    expect(withHold(n, null)).not.toContain("⏰");
    expect(withUserNote(n, "")).not.toContain("📝");
  });
  it("reads a next-year date written on 31/12", () => {
    expect(holdOf(withHold("", new Date(2027, 0, 1, 1, 0)), new Date(2026, 11, 31, 23, 0))?.getFullYear()).toBe(2027);
  });
});
