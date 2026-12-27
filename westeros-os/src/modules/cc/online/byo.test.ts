import { describe, expect, it } from "vitest";
import type { Modifier, ModifierGroup } from "@/data/types";
import { byoMax, guessKind, stackOf } from "./byo";

const g = (id: string, ar: string): ModifierGroup => ({ id, name: { ar, en: "" }, min: 0, max: 0, sort: 0 } as unknown as ModifierGroup);
const m = (id: string, groupId: string, ar: string): Modifier => ({ id, groupId, name: { ar, en: "" }, price: 0, isDefault: false, available: true, sort: 0 } as unknown as Modifier);

describe("build your own burger", () => {
  it("guesses the layer kind from the option name", () => {
    expect(guessKind(m("a", "g", "عيش بريوش"))).toBe("bun");
    expect(guessKind(m("a", "g", "شريحة شيدر"))).toBe("cheese");
    expect(guessKind(m("a", "g", "صوص الجبنة"))).toBe("sauce");
    expect(guessKind(m("a", "g", "برجر فراخ كرسبي"))).toBe("chicken");
    expect(guessKind(m("a", "g", "سماش بيف"))).toBe("patty");
    expect(guessKind(m("a", "g", "بطاطس بالجبنة"))).toBe("none");
    expect(guessKind(m("a", "g", "Pickles"))).toBe("pickle");
    expect(guessKind(m("a", "g", "زيادة"), g("g", "اختار الصوص"))).toBe("sauce");
  });
  it("stacks bun at the bottom, then groups in item order, repeating by quantity", () => {
    const groups = [g("b", "العيش"), g("p", "اللحمة"), g("t", "الإضافات"), g("d", "المشروب")];
    const mods = [m("bun1", "b", "عيش بريوش"), m("p1", "p", "لحمة"), m("c1", "t", "جبنة شيدر"), m("l1", "t", "خس"), m("d1", "d", "بيبسي")];
    const s = stackOf(groups, { b: { bun1: 1 }, p: { p1: 2 }, t: { l1: 1, c1: 1 }, d: { d1: 1 } }, mods, undefined);
    expect(s.bun?.modId).toBe("bun1");
    expect(s.layers.map((l) => l.kind)).toEqual(["patty", "patty", "lettuce", "cheese"]);
  });
  it("uses the uploaded picture and chosen kind", () => {
    const groups = [g("t", "الإضافات")];
    const mods = [m("x", "t", "حاجة")];
    const s = stackOf(groups, { t: { x: 1 } }, mods, { items: [], layers: { x: { img: "https://p/x.png", kind: "egg" } } });
    expect(s.layers[0]).toMatchObject({ kind: "egg", img: "https://p/x.png" });
    expect(byoMax(undefined)).toBe(12);
    expect(byoMax({ items: [], max: 1 })).toBe(3);
  });
});
