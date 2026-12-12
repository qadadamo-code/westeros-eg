import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./model";
import { DEFAULT_MONTH_RULES } from "./lateness";
import { changedLines, latenessLines, payLines, policyOf, rulesArticle, unreadNotices, notice } from "./policy";
import { DEFAULT_PAY } from "./model";

describe("policy", () => {
  it("the live rules article follows the current rules (law 14/2025, Thursday, 25%)", () => {
    const a = rulesArticle(DEFAULT_SETTINGS, 15);
    expect(a.body).toContain("سماح التأخير 15 دقيقة");
    expect(a.body).toContain("من المرة 1 لـ 3");
    expect(a.body).toContain("من المرة 4 لـ 8: خصم 50%");
    expect(a.body).toContain("يوم الخميس بس");
    expect(a.body).toContain("25%");
    expect(policyOf(DEFAULT_SETTINGS).law).toContain("14 لسنة 2025");
  });
  it("a change gives only the new lines; nothing changed gives none", () => {
    const before = latenessLines(DEFAULT_MONTH_RULES, 15, 30);
    expect(changedLines(before, latenessLines(DEFAULT_MONTH_RULES, 15, 30))).toEqual([]);
    const after = latenessLines({ ...DEFAULT_MONTH_RULES, lateBands: [{ from: 4, to: 8, pct: 40 }] }, 15, 30);
    expect(changedLines(before, after)).toEqual(["- التأخير من المرة 4 لـ 8: خصم 40% من أجر اليوم عن كل يوم تأخير."]);
    expect(changedLines(payLines(DEFAULT_PAY), payLines({ ...DEFAULT_PAY, advancePct: 30 }))[0]).toContain("30%");
  });
  it("unread notices skip the ones already read", () => {
    const a = notice("x", ["1"], "", "2026-12-12T10:00:00Z"), b = notice("y", ["2"], "", "2026-12-12T11:00:00Z");
    const p = { ...policyOf(DEFAULT_SETTINGS), notices: [a, b] };
    expect(unreadNotices(p, new Set([a.id]), null).map((x) => x.title)).toEqual(["y"]);
  });
});
