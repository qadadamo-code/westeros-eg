import { describe, expect, it } from "vitest";
import { rolePatch } from "./perms";
import { accessKey, accessOf } from "./access";
import type { MfgUserType } from "@/data/types";

describe("رصيد أول المدة permissions", () => {
  it("survive saving a role and open their pages", () => {
    const patch = rolePatch(new Set(["opening.accounts", "opening.stock"]));
    expect(patch.perms).toContain("opening.accounts");
    expect(patch.perms).toContain("opening.stock");
    const set = accessOf({ id: "t", role: "staff", ...patch } as unknown as MfgUserType);
    expect(set.has(accessKey("finance.opening", "view"))).toBe(true);
    expect(set.has(accessKey("stores.moves", "view"))).toBe(true);
  });
});
