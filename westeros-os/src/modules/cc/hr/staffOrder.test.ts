import { describe, expect, it } from "vitest";
import { orderStaff } from "./staffOrder";
const P = [
  { id: "a", name: "علي", role: "cashier", createdAt: "2026-01-01" },
  { id: "o", name: "صاحب", role: "owner", createdAt: "2026-05-01" },
  { id: "b", name: "باسل", role: "cashier", createdAt: "2026-01-01" },
  { id: "c", name: "كريم", role: "cashier", createdAt: "2026-01-01" },
] as never[];
const hire: Record<string, string> = { a: "2024-03-01", b: "2021-07-10", c: "" };
const ctx = (manual: string[] = []) => ({ hireOf: (id: string) => hire[id], codeOf: (id: string) => ({ a: "3", b: "9", c: "1" } as Record<string, string>)[id], manual });
const ids = (l: { id: string }[]) => l.map((x) => x.id).join("");
describe("orderStaff", () => {
  it("owner first, then oldest hire (missing hire falls back to created date)", () => expect(ids(orderStaff(P, "seniority", ctx()))).toBe("obac"));
  it("newest first", () => expect(ids(orderStaff(P, "newest", ctx()))).toBe("ocab"));
  it("by code", () => expect(ids(orderStaff(P, "code", ctx()))).toBe("ocab"));
  it("manual, unknown ones after by seniority", () => expect(ids(orderStaff(P, "manual", ctx(["a"])))).toBe("oabc"));
});
