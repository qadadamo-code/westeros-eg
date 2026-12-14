import { describe, expect, it } from "vitest";
import { dupGroups, lookAlikes } from "./dups";

describe("dupGroups", () => {
  it("joins same name (alef spelling), same phone, same national id", () => {
    const g = dupGroups([
      { id: "a", name: "أحمد علي", phone: "01001234567" },
      { id: "b", name: "احمد علي", phone: null },
      { id: "c", name: "محمود", phone: "+201001234567" },
      { id: "d", name: "سارة", nationalId: "29501010112345" },
      { id: "e", name: "ساره محمد", nationalId: "29501010112345" },
      { id: "f", name: "كريم" },
    ]);
    expect(g.map((x) => x.map((p) => p.id).sort())).toEqual([["a", "b", "c"], ["d", "e"]]);
  });
  it("finds look-alikes for a new person", () => {
    expect(lookAlikes([{ id: "a", name: "مصطفى", phone: "01112223334" }], "مصطفي", "").map((p) => p.id)).toEqual(["a"]);
  });
});
