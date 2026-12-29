import { describe, expect, it } from "vitest";
import { makeAccess } from "./makeAccess";

const p = (id: string, category: string) => ({ id, category });
describe("makeAccess", () => {
  it("no central kitchen device yet: any device, any product", () => {
    const a = makeAccess({ mfgDeviceCount: 0, thisIsMfg: false, cats: undefined, staffId: "s1", owner: false, makers: undefined });
    expect(a.deviceOk).toBe(true);
    expect(a.allows(p("x", "burger"))).toBe(true);
  });
  it("a device is registered: other devices can't make", () => {
    const a = makeAccess({ mfgDeviceCount: 1, thisIsMfg: false, cats: undefined, staffId: "s1", owner: false, makers: undefined });
    expect(a.deviceOk).toBe(false);
    expect(a.allows(p("x", "burger"))).toBe(false);
  });
  it("device categories and user products intersect", () => {
    const a = makeAccess({ mfgDeviceCount: 1, thisIsMfg: true, cats: ["burger"], staffId: "s1", owner: false, makers: { on: true, by: { s1: ["b1", "c1"] } } });
    expect(a.allows(p("b1", "burger"))).toBe(true);
    expect(a.allows(p("b2", "burger"))).toBe(false);
    expect(a.allows(p("c1", "chicken"))).toBe(false);
  });
  it("makers on: users not listed can't make, [] = all products, owner always", () => {
    const m = { on: true, by: { s1: [] as string[] } };
    expect(makeAccess({ mfgDeviceCount: 0, thisIsMfg: false, cats: undefined, staffId: "s2", owner: false, makers: m }).userOk).toBe(false);
    expect(makeAccess({ mfgDeviceCount: 0, thisIsMfg: false, cats: undefined, staffId: "s1", owner: false, makers: m }).allows(p("z", "q"))).toBe(true);
    expect(makeAccess({ mfgDeviceCount: 0, thisIsMfg: false, cats: undefined, staffId: "o", owner: true, makers: m }).userOk).toBe(true);
  });
});

describe("makers «all products» marker (Saqr 2026-12-29)", () => {
  it("[\"*\"] allows every product like []", () => {
    const a = makeAccess({ mfgDeviceCount: 0, thisIsMfg: false, cats: undefined, staffId: "u1", owner: false, makers: { on: true, by: { u1: ["*"] } } });
    expect(a.userOk).toBe(true);
    expect(a.allows({ id: "p9", category: "c1" })).toBe(true);
  });
});
