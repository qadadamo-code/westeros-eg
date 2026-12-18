import { describe, expect, it } from "vitest";
import type { FinAccount } from "@/data/financeTypes";
import { endedPlan } from "./endedStaff";

const acc = (id: string, code: string, linkId: string, x: Partial<FinAccount> = {}) => ({ id, code, parentCode: "1108", linkType: "employee", linkId, system: null, active: true, ...x }) as unknown as FinAccount;
const line = (account: string, debit: number, credit = 0) => ({ account, debit, credit });

describe("ended staff accounts", () => {
  it("removes unused, stops settled, keeps open balances; leaves active staff alone", () => {
    const accounts = [acc("a", "110801", "e1"), acc("b", "110802", "e2"), acc("c", "110803", "e3"), acc("d", "110804", "live")];
    const entries = [
      { status: "posted" as const, lines: [line("b", 500), line("x", 0, 500)] },
      { status: "posted" as const, lines: [line("b", 0, 500), line("x", 500)] },
      { status: "posted" as const, lines: [line("c", 300), line("x", 0, 300)] },
      { status: "posted" as const, lines: [line("d", 100), line("x", 0, 100)] },
    ];
    const p = endedPlan(accounts, entries as never, (id) => id !== "live");
    expect(p.remove.map((a) => a.id)).toEqual(["a"]);
    expect(p.stop.map((a) => a.id)).toEqual(["b"]);
    expect(p.open.map((o) => [o.account.id, o.balance])).toEqual([["c", 300]]);
  });
});
