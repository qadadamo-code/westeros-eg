/** الكاشير ← الحسابات: a closed shift is posted once as a sales summary whose entry balances and lands on the right accounts. */
import { afterAll, describe, expect, it } from "vitest";
import { LocalAdapter } from "@/data/local/LocalAdapter";
import { makeDb } from "@/data/hooks";
import { DEMO_BRANCH_ID, DEMO_RESTAURANT_ID, staffId } from "@/data/seed";
import { major } from "@/lib/money";
import { addLine, loadTicket, openTicket } from "@/modules/pos/ops";
import { cashMove, closeCheck, closeShift, openShift, refundSale, takePayment } from "@/modules/pos/sale";
import { newMethod, saveMethod } from "./delivery";
import { loadDefaultChart, saveSettings } from "./ops";
import { CREDIT_SRC, DRAWER_SRC, postedReceipts, SALE_DAY_SRC, SALE_SRC, SHIFT_DIFF_SRC, shiftSales, syncShifts } from "./posSync";
import { cairoDay } from "./journal";
import { SALES_DAY, salesOf } from "./sales";

const repo = new LocalAdapter({ name: "pos-sync-test", memory: true, sessionKey: "pos-sync-test.session" });
afterAll(() => repo.close());
const db = makeDb(repo, DEMO_RESTAURANT_ID, DEMO_BRANCH_ID, staffId("cashier1"));
const boss = { id: null, name: "م", canApprove: true };

async function sell(mode: "dine_in" | "takeaway" | "delivery", lines: [number, number][], providerId: string | null = null, fee = 0) {
  const cats = await db.list("menuCategories");
  const items = (await db.list("menuItems")).filter((i) => i.price > 0);
  const delivery = mode === "delivery" ? { address: "ش 1", area: "مدينة نصر", notes: "", lat: null, lng: null, providerId, zoneId: null } : null;
  const { check, order } = await openTicket(db, { mode, pickup: false, tableIds: [], guests: 2, customerId: null, deliveryFee: fee, delivery, pickupAt: null });
  for (const [ix, qty] of lines) {
    const t = (await loadTicket(db, check.id))!;
    await addLine(db, { orderId: order.id, checkId: check.id, items: t.items, tableId: null }, { item: items[ix], modifiers: [], qty, notes: "", seat: null, course: 1 }, cats);
  }
  return (await loadTicket(db, check.id))!.check;
}

/** «إقفال اليوم» from `fromAt` to now */
const closeDay = (fromAt: string) => db.insert("staffRequests", { branchId: DEMO_BRANCH_ID, kind: "dayclose", memberId: null, checkId: null, status: "active", amount: 0, data: { day: cairoDay(new Date().toISOString()), fromAt, toAt: new Date(Date.now() + 1000).toISOString(), auto: false }, createdBy: null } as never);
const balanced = (e: { lines: { debit: number; credit: number }[] }) => e.lines.reduce((t, l) => t + l.debit, 0) === e.lines.reduce((t, l) => t + l.credit, 0);

describe("till shifts in الحسابات", () => {
  it("posts a closed shift once, balanced, and the drawer's short on the shift owner", async () => {
    await repo.ready();
    await loadDefaultChart(db);
    await saveSettings(db, { startDate: "2026-11-01", costing: "average" });
    const t0 = new Date(Date.now() - 1000).toISOString();
    const shift = await openShift(db, "SYNC1", major(500));
    const a = await sell("dine_in", [[0, 2], [1, 1]]);
    await takePayment(db, a, { method: "card", amount: a.total, tip: major(10), tendered: null });
    const ra = await closeCheck(db, a.id, { shift, device: "SYNC1" });
    const b = await sell("takeaway", [[2, 1]]);
    await takePayment(db, b, { method: "cash", amount: b.total, tip: 0, tendered: b.total });
    await closeCheck(db, b.id, { shift, device: "SYNC1" });
    await refundSale(db, ra.receipt, [{ lineId: ra.receipt.bill.lines[0].id, qty: 1 }], "card", { shift, device: "SYNC1", approvedBy: null, reason: "test" });
    const { z } = await closeShift(db, shift, major(500) + b.total - major(5));

    // closing the shift posts only its short; the bills wait for «إقفال اليوم»
    const r1 = await syncShifts(db, boss);
    expect(r1.problems).toEqual([]);
    expect(r1.posted).toBe(1);
    const short = (await db.list("finEntries")).find((e) => e.sourceType === SHIFT_DIFF_SRC && e.sourceId === shift.id)!;
    const accounts = await db.list("finAccounts");
    // the drawer was 5 short: on the account of the cashier who opened the shift (under سلف وعهد الموظفين), not فروق خزينة
    const staff = accounts.find((x) => x.linkType === "employee" && x.linkId === `member:${shift.openedBy}`)!;
    expect(short.lines.find((l) => l.account === staff.id)?.debit).toBe(major(5));
    expect((await db.list("finEntries")).some((e) => e.sourceType === SALE_SRC)).toBe(false);

    // after the day closes (Saqr 2026-12-14): the day's bills (2 sales and the return) in ONE balanced entry, dated the work day, once
    await closeDay(t0);
    const r2 = await syncShifts(db, boss);
    expect(r2.problems).toEqual([]);
    expect(r2.posted).toBe(1);
    expect((await syncShifts(db, boss)).posted).toBe(0);
    const all = await db.list("finEntries");
    expect(all.some((e) => e.sourceType === SALE_SRC)).toBe(false);
    const sales = all.filter((e) => e.sourceType === SALE_DAY_SRC);
    expect(sales).toHaveLength(1);
    expect(sales.every(balanced)).toBe(true);
    expect(sales[0].meta.shiftIds).toEqual([shift.id]);
    expect(postedReceipts(all).size).toBe(3);
    expect(postedReceipts(all).has(ra.receipt.id)).toBe(true);
    expect((await db.list("finDocs", { where: { kind: SALES_DAY } })).length).toBe(0);
    // one line per account: the card money and the till cash are separate debits
    const debits = sales[0].lines.filter((l) => l.debit > 0).map((l) => l.account);
    expect(new Set(debits).size).toBe(debits.length);
    expect(debits.length).toBeGreaterThan(1);
    // a payment method changed after the posting: a correction dated today, the day's entry untouched
    const { postPayMethodChange } = await import("./posSync");
    expect(await postPayMethodChange(db, ra.receipt, [{ amount: major(10), from: { method: "card" }, to: { method: "cash" } }])).toBe("posted");
    expect((await db.list("finEntries")).filter((e) => e.sourceType === "pos-pay-change")).toHaveLength(1);
    void z;
  });

  it("posts drawer moves and customer credit sales right away, and the shift's surplus on فائض الورديات", async () => {
    const shift = await openShift(db, "SYNC3", major(100));
    await cashMove(db, shift, "out", major(30), "ثلج", null);
    await cashMove(db, shift, "in", major(50), "فكة", null);
    const cust = await db.insert("customers", { name: "شركة", phone: "0100", addresses: [], notes: "", tags: [], creditOn: true, creditLimit: null } as never);
    const c = await sell("takeaway", [[0, 1]]);
    await takePayment(db, c, { method: "customer", amount: c.total, tip: 0, tendered: null, reference: cust.id });
    const rc = await closeCheck(db, c.id, { shift, device: "SYNC3" });
    const r = await syncShifts(db, boss);
    expect(r.problems).toEqual([]);
    const entries = await db.list("finEntries");
    expect(entries.filter((e) => e.sourceType === DRAWER_SRC)).toHaveLength(2);
    // مدفوعات بدون فاتورة/سند: both pending, the صرف settles by an expense voucher and its clearing account comes to zero
    {
      const { drawerMoves, settleDrawerMove } = await import("./drawerSettle");
      const { settingsOf } = await import("./ops");
      const accs = await db.list("finAccounts");
      const links = settingsOf((await db.list("finSettings"))[0]).links;
      const idOf = (k: string) => accs.find((a) => a.code === links[k])!.id;
      const moves = drawerMoves(entries, await db.list("finDocs"), { pending: idOf("drawer.pending"), deposits: idOf("drawer.in") });
      expect(moves.map((m) => [m.kind, m.amount, !!m.settled]).sort()).toEqual([["in", major(50), false], ["out", major(30), false]]);
      const out = moves.find((m) => m.kind === "out")!;
      const exp = accs.find((a) => a.code === "6405")!.id;
      await settleDrawerMove(db, out, { accountId: exp, date: out.date, memo: "" }, boss);
      await expect(settleDrawerMove(db, out, { accountId: exp, date: out.date, memo: "" }, boss)).rejects.toThrow();
      const after = await db.list("finEntries");
      const bal = (id: string) => after.flatMap((e) => e.lines).filter((l) => l.account === id).reduce((t, l) => t + l.debit - l.credit, 0);
      expect(bal(idOf("drawer.pending"))).toBe(0);
      expect(drawerMoves(after, await db.list("finDocs"), { pending: idOf("drawer.pending"), deposits: idOf("drawer.in") }).find((m) => m.kind === "out")!.settled?.by).toBe("voucher");
    }
    const sale = entries.find((e) => e.sourceType === CREDIT_SRC && e.sourceId === rc.receipt.id)!;
    expect(sale.lines.reduce((t, l) => t + l.debit, 0)).toBe(sale.lines.reduce((t, l) => t + l.credit, 0));
    // closing the shift 10 over: the credit sale is not in the summary again, the surplus goes to فائض الورديات
    await closeShift(db, shift, major(100) - major(30) + major(50) + major(10));
    const r2 = await syncShifts(db, boss);
    expect(r2.problems).toEqual([]);
    const accounts = await db.list("finAccounts");
    const surplus = accounts.find((x) => x.name.ar === "فائض الورديات")!;
    const over = (await db.list("finEntries")).find((e) => e.sourceType === SHIFT_DIFF_SRC && e.sourceId === shift.id)!;
    expect(over.lines.find((l) => l.account === surplus.id)?.credit).toBe(major(10));
    expect((await db.list("finDocs", { where: { kind: SALES_DAY } })).some((d) => salesOf(d).shiftId === shift.id)).toBe(false);
  });

  it("splits the delivery fee by the provider chosen at the till", async () => {
    await saveMethod(db, { ...newMethod("own"), name: "طيارين المطعم", beneficiary: "driver", sharePct: 40 });
    await saveMethod(db, { ...newMethod("ext"), name: "مرسول", type: "external", company: "مرسول", beneficiary: "company", sharePct: 100 });
    const t0 = new Date(Date.now() - 1000).toISOString();
    const shift = await openShift(db, "SYNC2", major(0));
    let cash = 0;
    for (const [prov, fee] of [["own", major(20)], ["ext", major(30)], [null, major(10)]] as const) {
      const c = await sell("delivery", [[0, 1]], prov, fee);
      await takePayment(db, c, { method: "cash", amount: c.total, tip: 0, tendered: c.total });
      await closeCheck(db, c.id, { shift, device: "SYNC2" });
      cash += c.total;
    }
    await closeShift(db, shift, cash);
    await closeDay(t0);
    const r = await syncShifts(db, boss);
    expect(r.problems).toEqual([]);
    const entries = (await db.list("finEntries")).filter((e) => e.sourceType === SALE_DAY_SRC && (e.meta.shiftIds as string[]).includes(shift.id));
    expect(entries).toHaveLength(1);
    expect(entries.every(balanced)).toBe(true);
    const accounts = await db.list("finAccounts");
    const credit = (pred: (n: string) => boolean) => entries.flatMap((e) => e.lines).filter((l) => pred(accounts.find((a) => a.id === l.account)?.name.ar ?? "")).reduce((t, l) => t + l.credit, 0);
    expect(credit((n) => n.includes("مرسول"))).toBe(major(30));
    // no driver known at the till: his 40% waits on the method's payable account. The order with no provider is on the
    // branch's own method too (Saqr 2026-12-22): 40% of 20 + 40% of 10
    expect(credit((n) => n.includes("طيارين المطعم"))).toBe(major(12));
  });

  it("works the summary out of the receipts", () => {
    const bill = { mode: "takeaway" as const, lines: [], gross: 1000, discount: 100, net: 900, service: 0, vat: 126, deliveryFee: 0, deliveryVat: 0, total: 1026, payable: 1026, rounding: 0 };
    const r = (kind: "SC" | "RC", method: "cash" | "card") => ({ kind, bill, payments: [{ method, amount: 1026, tip: 0 }] }) as never;
    const v = shiftSales({ id: "s", device: "P1", zNumber: 3, difference: -50 }, [r("SC", "cash"), r("SC", "card"), r("RC", "card")], (m) => m);
    expect(v.channels["sales.takeaway"]).toBe(2000);
    expect(v.discounts).toBe(200);
    expect(v.returns).toBe(900);
    expect(v.vatAmount).toBe(126);
    expect(v.payments).toEqual([{ accountId: "cash", amount: 976 }, { accountId: "card", amount: 0 }]);
  });
});


describe("كروت الهدايا في الحسابات", () => {
  it("books a sold card as owed to the guest (cash through the drawer, card from its account) and a bill paid by it against that", async () => {
    await repo.ready();
    const { sellGiftCardAtTill } = await import("../marketing/gift");
    const { settingsOf } = await import("./ops");
    const t0 = new Date(Date.now() - 1000).toISOString();
    const shift = await openShift(db, "GIFT1", major(100));
    const cash = await sellGiftCardAtTill(db, { amount: major(300), how: "cash", shift, days: 365, buyer: null, recipient: null });
    await sellGiftCardAtTill(db, { amount: major(200), how: "card", shift, days: 0, buyer: { name: "س", phone: "0100" }, recipient: null });
    await expect(sellGiftCardAtTill(db, { amount: major(50), how: "cash", shift: null, days: 0, buyer: null, recipient: null })).rejects.toThrow();
    const c = await sell("takeaway", [[0, 1]]);
    const pay = Math.min(c.total, major(300));
    await takePayment(db, c, { method: "gift_card", amount: pay, tip: 0, tendered: null, reference: cash.code });
    if (c.total > pay) await takePayment(db, c, { method: "cash", amount: c.total - pay, tip: 0, tendered: c.total - pay });
    await closeCheck(db, c.id, { shift, device: "GIFT1" });
    await closeDay(t0);
    const r = await syncShifts(db, boss);
    expect(r.problems).toEqual([]);
    const accs = await db.list("finAccounts");
    const links = settingsOf((await db.list("finSettings"))[0]).links;
    const liab = accs.find((a) => a.code === links.giftcards)!;
    expect(liab.name.ar).toBe("كروت هدايا مستحقة");
    const entries = await db.list("finEntries");
    expect(entries.every(balanced)).toBe(true);
    const bal = (id: string) => entries.flatMap((e) => e.lines).filter((l) => l.account === id).reduce((t, l) => t + l.credit - l.debit, 0);
    expect(bal(liab.id)).toBe(major(500) - pay);
    // the cash card is not a pending drawer deposit
    const deposits = accs.find((a) => a.code === links["drawer.in"]);
    const giftIn = entries.find((e) => e.sourceType === DRAWER_SRC && e.memo.includes(cash.code))!;
    expect(giftIn.lines.some((l) => l.account === deposits?.id)).toBe(false);
    expect((await syncShifts(db, boss)).posted).toBe(0);
  });
});
