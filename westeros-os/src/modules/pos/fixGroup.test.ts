import { describe, expect, it } from "vitest";
import { fixGroup } from "./requiredOptions";

const mods = [{ groupId: "g" }, { groupId: "g" }, { groupId: "x" }];
describe("fixGroup", () => {
  it("single choice with max 0 picks one", () => expect(fixGroup({ id: "g", max: 0, multi: false }, mods).max).toBe(1));
  it("multi with max 0 = number of options", () => expect(fixGroup({ id: "g", max: 0, multi: true }, mods).max).toBe(2));
  it("keeps a real max", () => expect(fixGroup({ id: "g", max: 3, multi: true }, mods).max).toBe(3));
  it("old rows without multi and max 0 stay multi (all options)", () => expect(fixGroup({ id: "g", max: 0 }, mods).max).toBe(2));
});
