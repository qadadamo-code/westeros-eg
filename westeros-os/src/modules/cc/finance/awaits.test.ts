import { describe, expect, it } from "vitest";
import { awaitsMoney } from "./sales";

const acc = (p: Partial<Parameters<typeof awaitsMoney>[0]>) => ({ id: "a", postable: true, active: true, kind: "wallet" as const, system: null, name: { ar: "", en: "" }, ...p });
describe("awaitsMoney (Saqr 2026-12-31)", () => {
  it("defaults: customers, card settlement, broker machines and partners wait; wallets that hold money don't", () => {
    expect(awaitsMoney(acc({ kind: "customer" }), {})).toBe(true);
    expect(awaitsMoney(acc({ system: "wallet.card" }), {})).toBe(true);
    expect(awaitsMoney(acc({ system: "wallet.vodafone", name: { ar: "فودافون كاش", en: "" } }), {})).toBe(false);
    expect(awaitsMoney(acc({ name: { ar: "انستاباي", en: "" } }), {})).toBe(false);
    expect(awaitsMoney(acc({ id: "m" }), { visaMachines: [{ accountId: "m", provider: "geidea" } as never] })).toBe(true);
    expect(awaitsMoney(acc({ id: "m", name: { ar: "فيزا", en: "" } }), { visaMachines: [{ accountId: "m", provider: "bank" } as never] })).toBe(false);
    expect(awaitsMoney(acc({ id: "t", kind: "general" as never }), { partners: [{ receivableId: "t" }] })).toBe(true);
    expect(awaitsMoney(acc({ kind: "bank" }), {})).toBe(false);
  });
  it("the account card's switch wins", () => {
    expect(awaitsMoney(acc({ kind: "customer" }), { awaiting: { a: false } })).toBe(false);
    expect(awaitsMoney(acc({ kind: "bank" }), { awaiting: { a: true } })).toBe(true);
  });
});
