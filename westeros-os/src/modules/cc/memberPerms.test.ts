import { describe, expect, it } from "vitest";
import type { MfgLists, MfgUserType } from "@/data/types";
import { memberMay } from "./access";
import { memberCan, memberPermsDiff, permsOfRole } from "./perms";
import { DEFAULT_LISTS } from "./lib";

describe("a user's own permissions on top of their role", () => {
  const role = { id: "cash", name: "كاشير", role: "cashier", access: ["summary:view"], accessVer: 2, perms: [] } as unknown as MfgUserType;
  const base: MfgLists = { ...DEFAULT_LISTS, userTypes: [role], userTypeOf: { a: "cash", b: "cash" } };
  it("adds and removes for that user only", () => {
    const ids = permsOfRole(role);
    ids.add("acc:stores.warehouses:view");
    ids.delete("acc:summary:view");
    const lists = { ...base, memberPerms: { a: memberPermsDiff(role, ids) } };
    expect(memberMay({ id: "a", role: "cashier" }, lists, "stores.warehouses", "view")).toBe(true);
    expect(memberMay({ id: "a", role: "cashier" }, lists, "summary", "view")).toBe(false);
    expect(memberMay({ id: "b", role: "cashier" }, lists, "stores.warehouses", "view")).toBe(false);
    expect(memberMay({ id: "b", role: "cashier" }, lists, "summary", "view")).toBe(true);
    expect(memberCan({ id: "a", role: "cashier" }, lists, "supply.branch" as never)).toBe(false);
  });
});
