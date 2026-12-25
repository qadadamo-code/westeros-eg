import { describe, expect, it } from "vitest";
import { planTidy } from "./chartTidy";

const acc = (id: string, code: string, parentCode: string | null, ar: string, extra: Record<string, unknown> = {}) =>
  ({ id, code, parentCode, name: { ar, en: "" }, type: "asset", postable: true, active: true, system: null, ...extra }) as never;

describe("planTidy", () => {
  // the live shape: a spare 110401 from the ready tree next to the owner's own Talabat account 11040201
  const accounts = [
    acc("r", "1104", "11", "مستحقات شركات التوصيل", { postable: false, system: "aggregators" }),
    acc("spare", "110401", "1104", "طلبات تحت التسوية", { system: "aggregator.talabat" }),
    acc("grp", "110402", "1104", "طلبات", { postable: false }),
    acc("tal", "11040201", "110402", "طلبات تحت التسوية"),
    acc("spd", "110403", "1104", "مستحقات سبيد ديلفري"),
    acc("used", "110404", "1104", "حساب قديم عليه حركة"),
  ];
  const entries = [{ lines: [{ account: "tal" }, { account: "used" }] }] as never;
  const settings = {
    links: { aggregators: "1104", "aggregator.talabat": "110401" },
    partners: [
      { id: "p1", kind: "app", name: "Talabat", known: "talabat", active: true, receivableId: "tal" },
      { id: "p2", kind: "fleet", name: "سبيد ديلفري", active: true, receivableId: "spd" },
    ],
  };
  const plan = planTidy(accounts, entries, settings);

  it("renames the root and asks for both groups", () => {
    expect(plan.renameRoot).toBe(true);
    expect(plan.groups.apps).toBeNull();
    expect(plan.groups.fleets).toBeNull();
  });
  it("moves and renames each company account", () => {
    expect(plan.moves.map((m) => [m.acc.id, m.to, m.name])).toEqual([["tal", "apps", "طلبات تحت التسوية Talabat"], ["spd", "fleets", "خدمات توصيل تحت التسوية سبيد ديلفري"]]);
  });
  it("deletes only empty spares, keeps used ones", () => {
    expect(plan.removes.map((a) => a.id).sort()).toEqual(["grp", "spare"]);
    expect(plan.keeps.map((k) => k.acc.id)).toEqual(["used"]);
  });
  it("a tidy chart has nothing to do", () => {
    const tidy = [
      acc("r", "1104", "11", "شركات التوصيل والطلبات", { postable: false, system: "aggregators" }),
      acc("a", "110405", "1104", "برامج الطلبات", { postable: false, system: "aggregators.apps" }),
      acc("f", "110406", "1104", "شركات خدمة التوصيل", { postable: false, system: "aggregators.fleets" }),
      acc("tal", "11040501", "110405", "طلبات تحت التسوية Talabat"),
    ];
    const p = planTidy(tidy, [], { links: { aggregators: "1104" }, partners: [{ id: "p1", kind: "app", name: "Talabat", active: true, receivableId: "tal" }] });
    expect([p.renameRoot, p.moves.length, p.removes.length]).toEqual([false, 0, 0]);
  });
});
