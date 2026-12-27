import { describe, expect, it } from "vitest";
import { DEFAULT_RATE, autoCredit, badWeekPeople, careState, catScore, pointsFor, questionsFor, rateSetupOf, ratingBoard, type FbLike } from "./model";

const fb = (x: Partial<FbLike>): FbLike => ({ id: "f", stars: 3, tags: ["delivery"], comment: "", createdAt: "2026-12-27T10:00:00Z", orderId: "o", branchId: "b", scores: [], care: {}, ...x });
const s = rateSetupOf(null);

describe("ratings", () => {
  it("questions per order type", () => {
    expect(questionsFor(s, "delivery").map((q) => q.k)).toEqual(["food", "service", "driver"]);
    expect(questionsFor(s, "pickup").map((q) => q.k)).toEqual(["food", "service"]);
  });
  it("points by category from the weights", () => {
    const f = fb({ scores: [{ k: "food", t: "", s: 1 }, { k: "service", t: "", s: 5 }, { k: "driver", t: "", s: 2 }] });
    expect(pointsFor(f, s, "kitchen")).toBe(-2);
    expect(pointsFor(f, s, "service")).toBe(2);
    expect(pointsFor(f, s, "driver")).toBe(-1);
    expect(pointsFor(f, s, null)).toBe(-1);
    expect(catScore(f, s, "driver")).toBe(2);
  });
  it("old ratings without scores count for every category", () => {
    expect(pointsFor(fb({ stars: 5, scores: null }), s, "kitchen")).toBe(2);
  });
  it("care state", () => {
    expect(careState(fb({ stars: 2 }), s)).toBe("need");
    expect(careState(fb({ stars: 5 }), s)).toBe("good");
    expect(careState(fb({ stars: 2, care: { contacts: [{ at: "", by: "", how: "call", note: "" }] } }), s)).toBe("doing");
    expect(careState(fb({ stars: 2, care: { blame: { status: "pending", none: false, people: [], reason: "", by: "", at: "" } } }), s)).toBe("wait");
    expect(careState(fb({ stars: 2, care: { status: "closed" } }), s)).toBe("closed");
  });
  it("auto credit: full points to each related person (shared, not divided), once", () => {
    const f = fb({ stars: 5, scores: [{ k: "food", t: "", s: 5 }, { k: "driver", t: "", s: 4 }] });
    const rel = [{ kind: "member" as const, id: "k1", name: "a", cat: "kitchen" as const }, { kind: "member" as const, id: "k2", name: "b", cat: "kitchen" as const }, { kind: "driver" as const, id: "d", name: "c", cat: "driver" as const }];
    expect(autoCredit(f, s, rel).map((p) => [p.id, p.pts])).toEqual([["k1", 2], ["k2", 2], ["d", 1]]);
    expect(autoCredit({ ...f, care: { credit: { at: "", people: [], pointIds: [] } } }, s, rel)).toEqual([]);
    expect(autoCredit(fb({ stars: 2 }), s, rel)).toEqual([]);
  });
  it("bad week and board", () => {
    const b = (id: string) => fb({ id, care: { blame: { status: "approved", none: false, people: [{ kind: "member", id: "x", name: "X", cat: "kitchen", pts: -2 }], reason: "", by: "", at: "" } } });
    const rows = [b("1"), b("2"), b("3")];
    expect(badWeekPeople(rows, s, new Date("2026-12-28T00:00:00Z"))).toEqual([{ id: "x", name: "X", n: 3 }]);
    expect(ratingBoard(rows)[0]).toMatchObject({ id: "x", pts: -6, bad: 3 });
  });
  it("defaults", () => expect(DEFAULT_RATE.needCareBelow).toBe(4));
});
