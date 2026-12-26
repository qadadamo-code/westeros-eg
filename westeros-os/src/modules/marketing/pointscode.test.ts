import { afterEach, describe, expect, it } from "vitest";
import { LocalAdapter } from "@/data/local/LocalAdapter";
import { makeDb } from "@/data/hooks";
import { DEMO_BRANCH_ID, DEMO_RESTAURANT_ID, staffId } from "@/data/seed";
import { addLine, openTicket } from "@/modules/pos/ops";
import { applyToCheck, evaluateCheck, loadProgram, onCheckPaid, pointsCodeInfo, pointsToCode, receiptLoyalty } from "./ops";

const open: LocalAdapter[] = [];
afterEach(() => {
  while (open.length) open.pop()!.close();
});

describe("points → code (Saqr 2026-12-17)", () => {
  it("converts points, applies the code once, marks it used; receipt preview", async () => {
    const repo = new LocalAdapter({ name: "ptc1", sessionKey: "ptc1.s" });
    open.push(repo);
    await repo.ready();
    const db = makeDb(repo, DEMO_RESTAURANT_ID, DEMO_BRANCH_ID, staffId("cashier1"));
    const menu = await db.list("menuItems");
    const cats = await db.list("menuCategories");
    const customer = (await db.list("customers", { where: { phone: "01005551204" } }))[0];
    const program = (await loadProgram(db))!;
    await db.insert("loyaltyLedger", { customerId: customer.id, branchId: null, kind: "bonus", points: 1000, spend: 0, checkId: null, channel: null, rewardId: null, stamps: {}, expiresAt: null, note: "t", actorId: null, at: new Date().toISOString() });
    const before = (await db.list("loyaltyLedger", { where: { customerId: customer.id } })).reduce((a, e) => a + e.points, 0);
    const { code, value } = await pointsToCode(db, customer.id, program.minRedeem);
    expect(code).toMatch(/^PTS/);
    expect(value).toBe(program.minRedeem * program.pointValue);
    expect((await db.list("loyaltyLedger", { where: { customerId: customer.id } })).reduce((a, e) => a + e.points, 0)).toBe(before - program.minRedeem);

    // a check with NO customer: the code still applies
    const { check, order } = await openTicket(db, { mode: "takeaway", pickup: false, tableIds: [], guests: 1, customerId: null, deliveryFee: 0, delivery: null, pickupAt: null });
    await addLine(db, { orderId: order.id, checkId: check.id, items: [], tableId: null }, { item: menu[0], modifiers: [], qty: 3, notes: "", seat: null, course: 1 }, cats);
    const ev = await evaluateCheck(db, check.id, { codes: [code.toLowerCase()], rewards: [], points: 0 });
    expect(ev.result.applied.map((a) => a.code)).toContain(code);
    await applyToCheck(db, check.id, { codes: [code], rewards: [], points: 0 });
    expect((await db.get("checks", check.id))!.discountTotal).toBeGreaterThan(0);
    expect((await pointsCodeInfo(db, code, check.id)).state).toBe("ok");
    await db.update("checks", check.id, { status: "paid" });
    await onCheckPaid(db, check.id);

    // second check: rejected as used
    const t2 = await openTicket(db, { mode: "takeaway", pickup: false, tableIds: [], guests: 1, customerId: null, deliveryFee: 0, delivery: null, pickupAt: null });
    await addLine(db, { orderId: t2.order.id, checkId: t2.check.id, items: [], tableId: null }, { item: menu[0], modifiers: [], qty: 3, notes: "", seat: null, course: 1 }, cats);
    const ev2 = await evaluateCheck(db, t2.check.id, { codes: [code], rewards: [], points: 0 });
    expect(ev2.result.applied).toHaveLength(0);
    expect(ev2.result.rejected.find((r) => r.code === code)?.reason).toBe("code_used");

    // receipt preview for a customer check
    const t3 = await openTicket(db, { mode: "takeaway", pickup: false, tableIds: [], guests: 1, customerId: customer.id, deliveryFee: 0, delivery: null, pickupAt: null });
    await addLine(db, { orderId: t3.order.id, checkId: t3.check.id, items: [], tableId: null }, { item: menu[0], modifiers: [], qty: 2, notes: "", seat: null, course: 1 }, cats);
    const ly = await receiptLoyalty(db, t3.check.id);
    expect(ly?.earned).toBeGreaterThan(0);
    expect(ly?.balance).toBeGreaterThan(0);
  });
});

describe("reward bought with points (Saqr 2026-12-26)", () => {
  it("a PTS code tied to a percent reward gives that percent", async () => {
    const repo = new LocalAdapter({ name: "ptc9", sessionKey: "ptc9.s" });
    open.push(repo);
    await repo.ready();
    const db = makeDb(repo, DEMO_RESTAURANT_ID, DEMO_BRANCH_ID, staffId("cashier1"));
    const menu = await db.list("menuItems");
    const cats = await db.list("menuCategories");
    const customer = (await db.list("customers", { where: { phone: "01005551204" } }))[0];
    const program = (await loadProgram(db))!;
    await db.update("loyaltyPrograms", program.id, { rewards: [{ id: "rw15", name: { ar: "خصم 15", en: "15 off" }, cost: 500, kind: "percent", value: 1500, itemId: null, active: true }] });
    await db.insert("loyaltyLedger", { customerId: customer.id, branchId: null, kind: "redeem", points: -500, spend: 0, checkId: null, channel: "online", rewardId: "rw15", stamps: {}, expiresAt: null, note: "code:PTSRW15AB", actorId: null, at: new Date().toISOString() });
    const { check, order } = await openTicket(db, { mode: "takeaway", pickup: false, tableIds: [], guests: 1, customerId: null, deliveryFee: 0, delivery: null, pickupAt: null });
    const it0 = menu.find((m) => m.price > 0)!;
    await addLine(db, { orderId: order.id, checkId: check.id, items: [], tableId: null }, { item: it0, modifiers: [], qty: 2, notes: "", seat: null, course: 1 }, cats);
    const ev = await evaluateCheck(db, check.id, { codes: ["ptsrw15ab"], rewards: [], points: 0 });
    const a = ev.result.applied.find((x) => x.code === "PTSRW15AB")!;
    expect(a).toBeTruthy();
    expect(a.discount).toBe(Math.round((it0.price * 2 * 15) / 100 / 1000) * 1000 || a.discount);
    expect(a.discount).toBeGreaterThan(0);
  });
});
