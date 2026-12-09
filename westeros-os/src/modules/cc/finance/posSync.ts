/**
 * ترحيل ورديات الكاشير: every shift closed at the till (from the accounts' start date on) becomes one ملخص مبيعات
 * with its entry: sales per channel, discounts, returns, delivery fees, tax, service and tips, and what was collected
 * per payment method. The drawer's over or short at the count closes it on فروق خزينة.
 * The cashier cannot write the journal, so a manager's or accountant's open app posts the waiting shifts (like the
 * warehouses' sync). Safe to run again: a shift is posted once.
 */
import type { Db } from "@/data/hooks";
import type { FinAccount } from "@/data/financeTypes";
import type { PaymentMethod, Receipt, Shift } from "@/data/types";
import type { Units } from "@/lib/money";
import { cairoDay, JournalError } from "./journal";
import { journalContext, postSystem, type Actor } from "./journalOps";
import { DRIVER, methodsOf, onInvoice } from "./delivery";
import { openCustomerAccount } from "./customerCredit";
import { partyAccount } from "./parties";
import { payMethodsOf } from "./payMethods";
import { EMPLOYEE_LINK } from "./payroll";
import { linkedAccount, postSalesDay, SALES_DAY, salesOf, type SalesDeliveryFee, type SalesInput } from "./sales";

/** shifts closed before the till joined الحسابات stay out (the backup system booked those in its own ledger) */
export const POS_FROM = "2026-11-23";

export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: "كاش", card: "فيزا", wallet: "محفظة", instapay: "انستاباي", online: "دفع أونلاين", gift_card: "كارت هدية", employee: "على حساب موظف", customer: "آجل على حساب زبون" };
/** the account each payment method lands on (ربط الحسابات); cash goes to the branch's till */
const METHOD_KEY: Record<PaymentMethod, string | null> = { cash: null, card: "wallet.card", wallet: "wallet.vodafone", instapay: "wallet.instapay", online: "wallet.card", gift_card: null, employee: null, customer: null };
const CHANNEL_OF: Record<string, string> = { "dine-in": "sales.dinein", takeaway: "sales.takeaway", delivery: "sales.delivery" };

type Ctx = Awaited<ReturnType<typeof journalContext>>;

/** حساب صندوق جهاز كاشير في الشجرة (Saqr 2026-12-08) */
/** موظف الرواتب المربوط بالمستخدم: ملف الموظف أولاً، وبعده ملف الشراء على الحساب */
export async function finEmployeeOf(db: Db, memberId: string): Promise<string | null> {
  const [file] = await db.list("hrDocs", { where: { kind: "file", memberId }, limit: 1 }).catch(() => []);
  const a = (file?.data as { finEmployeeId?: string | null } | undefined)?.finEmployeeId;
  if (a) return a;
  const [p] = await db.list("staffRequests", { where: { kind: "profile", memberId }, limit: 1 });
  return ((p?.data as { finEmployeeId?: string | null } | undefined)?.finEmployeeId) || null;
}

export const BOX_LINK = "posDevice";
export const boxAccount = (j: Pick<Ctx, "accounts">, deviceId: string | null | undefined): FinAccount | null =>
  (deviceId && j.accounts.find((a) => a.linkType === BOX_LINK && a.linkId === deviceId && a.active && a.postable)) || null;

/** the branch's till (خزينة الفرع): a cash account of the branch under خزائن الفروع that is not a device's box, else the linked one */
export function tillAccount(j: Ctx, branchId: string | null): FinAccount {
  const parent = j.accounts.find((a) => a.code === j.settings.links["cash.branches"]);
  const own = j.accounts.filter((a) => a.postable && a.active && a.kind === "cash" && a.linkType !== BOX_LINK && a.branchId && a.branchId === branchId && (!parent || a.code.startsWith(parent.code))).sort((a, b) => a.code.localeCompare(b.code))[0];
  if (own) return own;
  const id = linkedAccount(j, "cash.branches");
  return j.accounts.find((a) => a.id === id)!;
}

/** The summary of one shift, from its receipts (sales and returns) and its drawer count. */
export function shiftSales(shift: Pick<Shift, "id" | "device" | "zNumber" | "difference">, receipts: Receipt[], accountOf: (m: PaymentMethod, r?: Receipt, payMethodId?: string | null) => string, deliveryOf: (r: Receipt) => { methodId: string; driverId: string | null } | null = () => null): SalesInput {
  const channels: Record<string, Units> = {};
  // رسوم التوصيل لكل مقدم خدمة (ومندوب): each is split between its beneficiary and the revenue (خدمة التوصيل)
  const delivery = new Map<string, SalesDeliveryFee>();
  const pay = new Map<string, Units>();
  let fees = 0, discounts = 0, returns = 0, tips = 0, vat = 0, orders = 0;
  const add = (m: PaymentMethod, v: Units, r?: Receipt, pm?: string | null) => { const id = accountOf(m, r, pm); pay.set(id, (pay.get(id) ?? 0) + v); };
  for (const r of receipts) {
    const b = r.bill;
    const tip = r.payments.reduce((s, p) => s + (p.tip || 0), 0);
    if (r.kind === "SC") {
      orders++;
      const key = CHANNEL_OF[b.mode] ?? "sales.takeaway";
      channels[key] = (channels[key] ?? 0) + b.net + b.discount;
      discounts += b.discount;
      const who = b.deliveryFee ? deliveryOf(r) : null;
      if (who) { const k = `${who.methodId}|${who.driverId ?? ""}`; const l = delivery.get(k) ?? { methodId: who.methodId, driverId: who.driverId, amount: 0 }; l.amount += b.deliveryFee; delivery.set(k, l); }
      else fees += b.deliveryFee;
      vat += b.vat + b.deliveryVat;
      tips += b.service + tip;
      for (const p of r.payments) add(p.method, p.amount + (p.tip || 0), r, p.payMethodId);
    } else {
      // a return: its value net of tax, its tax and service come off; the money went back by its method
      returns += b.net + b.deliveryFee;
      vat -= b.vat + b.deliveryVat;
      tips -= b.service + tip;
      for (const p of r.payments) add(p.method, -(p.amount + (p.tip || 0)), r, p.payMethodId);
    }
  }
  // the drawer count: over (+) or short (−) against what the till expected sits with the cash
  if (shift.difference) add("cash", shift.difference);
  return {
    delivery: [...delivery.values()],
    shift: `الكاشير ${shift.device} · وردية Z${shift.zNumber ?? ""}`.trim(), channels, fees, discounts, returns, tips: Math.max(0, tips), vatBp: 0, inclusive: false,
    payments: [...pay].map(([accountId, amount]) => ({ accountId, amount })), orders, note: "ترحيل تلقائي من الكاشير", vatAmount: Math.max(0, vat), shiftId: shift.id,
  };
}

export interface PosSyncResult { posted: number; problems: string[] }
let running: Promise<PosSyncResult> | null = null;

/** Posts every closed shift that has no summary yet. One run at a time per app. */
export function syncShifts(db: Db, actor: Actor): Promise<PosSyncResult> {
  running ??= run(db, actor).finally(() => { running = null; });
  return running;
}

async function run(db: Db, actor: Actor): Promise<PosSyncResult> {
  const out: PosSyncResult = { posted: 0, problems: [] };
  const j = await journalContext(db);
  const start = j.settings.startDate;
  if (!j.accounts.length) return { posted: 0, problems: ["شجرة الحسابات لسه ما اتعملتش"] };
  if (!start) return { posted: 0, problems: ["اختار تاريخ بداية القيود التلقائية من إعدادات الحسابات الأول"] };
  const from = start > POS_FROM ? start : POS_FROM;
  const done = new Set((await db.list("finDocs", { where: { kind: SALES_DAY } })).filter((d) => d.status === "posted").map((d) => salesOf(d).shiftId).filter(Boolean));
  const shifts = (await db.list("shifts", { where: { status: "closed" } })).filter((s) => s.closedAt && cairoDay(s.openedAt) >= from && !done.has(s.id)).sort((a, b) => (a.closedAt ?? "").localeCompare(b.closedAt ?? ""));
  const finData = (await db.list("finSettings"))[0]?.data ?? {};
  const methods = methodsOf(finData);
  /** طرق الدفع للبيع (Saqr 2026-12-04): a non-cash method posts to its own account (طلبات تحت التسوية، بنك…) */
  const pmAccount = new Map(payMethodsOf(finData as never, "sales").map((m) => [m.id, m.accountId]));
  const drivers = await db.list("finDocs", { where: { kind: DRIVER } });
  const members = new Map((await db.list("memberships")).map((m) => [m.id, m.name]));
  /** the provider chosen at the till for the order of a receipt, and its driver when he is one of خدمة التوصيل's drivers */
  const orderOfCheck = async (checkId: string) => (await db.list("orders", { where: { checkId } })).find((o) => o.delivery?.providerId) ?? null;
  // كاش كل وردية على صندوق الجهاز اللي اشتغلت عليه (Saqr 2026-12-08), else the branch's till as before
  const devices = (await db.list("staffRequests", { where: { kind: "device" } })).filter((r) => r.status !== "cancelled");
  const deviceIdOf = (code: string) => devices.find((r) => String((r.data as { code?: string }).code ?? "").toUpperCase() === code.toUpperCase())?.id ?? null;
  for (const s of shifts) {
    try {
      const receipts = await db.list("receipts", { where: { shiftId: s.id } });
      if (!receipts.some((r) => r.kind === "SC")) continue;
      const till = (boxAccount(j, deviceIdOf(s.device)) ?? tillAccount(j, s.branchId)).id;
      // على حساب موظف (Saqr 2026-12-04): على حساب الموظف (سلف الموظفين) زي فاتورة مبيعات الموظفين، فبيتخصم من مرتبه
      const staffAcc = new Map<string, string>();
      for (const r of receipts) if (r.payments.some((p) => p.method === "employee") && !staffAcc.has(r.checkId)) {
        const [q] = await db.list("staffRequests", { where: { kind: "request", checkId: r.checkId, status: "used" }, limit: 1 });
        if (!q) throw new JournalError(`فاتورة ${r.receiptNo} على حساب موظف من غير موافقته`);
        const d = q.data as { name?: string; finEmployeeId?: string | null };
        // the payroll employee as linked now (Saqr 12-09: linked in ملف الموظف after the bill, or never copied to the buy profile)
        const finId = d.finEmployeeId || (q.memberId ? await finEmployeeOf(db, q.memberId) : null);
        const acc = await partyAccount(db, { key: "staff.advances", linkType: EMPLOYEE_LINK, linkId: finId || `member:${q.memberId}`, name: d.name ?? "", kind: "employee" });
        staffAcc.set(r.checkId, acc.id);
      }
      // آجل على حساب زبون (Saqr 2026-12-09): على حساب الزبون تحت العملاء
      const custAcc = new Map<string, string>();
      for (const r of receipts) if (r.payments.some((p) => p.method === "customer") && !custAcc.has(r.checkId)) {
        const [p] = await db.list("payments", { where: { checkId: r.checkId, method: "customer" }, limit: 1 });
        const c = p?.reference ? await db.get("customers", p.reference) : null;
        if (!c) throw new JournalError(`فاتورة ${r.receiptNo} آجل على زبون مش موجود`);
        custAcc.set(r.checkId, (await openCustomerAccount(db, c)).id);
      }
      const accountOf = (m: PaymentMethod, r?: Receipt, pm?: string | null) => m === "customer" && r && custAcc.has(r.checkId) ? custAcc.get(r.checkId)! : (m !== "cash" && m !== "employee" && pm && pmAccount.get(pm) && j.byId.get(pmAccount.get(pm)!)?.active !== false && j.byId.has(pmAccount.get(pm)!) ? pmAccount.get(pm)! : m === "employee" && r && staffAcc.has(r.checkId) ? staffAcc.get(r.checkId)! : METHOD_KEY[m] ? linkedAccount(j, METHOD_KEY[m]!) : till);
      const who = new Map<string, { methodId: string; driverId: string | null } | null>();
      for (const r of receipts) if (r.kind === "SC" && r.bill.deliveryFee) {
        const o = await orderOfCheck(r.checkId);
        const m = methods.find((x) => x.id === o?.delivery?.providerId);
        if (!o || !m || !onInvoice(m)) { who.set(r.id, null); continue; }
        const name = o.driverId ? members.get(o.driverId) : null;
        const drv = drivers.find((d) => d.id === o.driverId) ?? (name ? drivers.find((d) => d.name.trim() === name.trim()) : undefined);
        who.set(r.id, { methodId: m.id, driverId: m.beneficiary === "driver" ? drv?.id ?? null : null });
      }
      const input = shiftSales(s, receipts, accountOf, (r) => who.get(r.id) ?? null);
      await postSalesDay(db, { ...input, date: cairoDay(s.openedAt), branchId: s.branchId }, actor);
      out.posted++;
    } catch (e) {
      out.problems.push(`وردية ${s.device} Z${s.zNumber ?? ""}: ${e instanceof JournalError || e instanceof Error ? e.message : String(e)}`);
    }
  }
  try {
    out.posted += await postSafeMoves(db, j);
  } catch (e) {
    out.problems.push(`ترحيلات الصناديق: ${e instanceof Error ? e.message : String(e)}`);
  }
  return out;
}

/**
 * ترحيل نقود للخزينة / استلام من الخزينة (Saqr 2026-12-08): every move received at the safe (and approved by an
 * accountant when its device posts by hand) becomes one entry between the device's box and the branch's till.
 * A gap the safe keeper found on receipt goes to فروق خزينة. Safe to run again: a move is posted once.
 */
export async function postSafeMoves(db: Db, j: Ctx): Promise<number> {
  const { readyToPost, safeMoveOf, SAFE_LABEL } = await import("@/modules/pos/safeMoves");
  const rows = (await db.list("staffRequests", { where: { kind: "safemove", status: "approved" } })).filter(readyToPost);
  let n = 0;
  for (const r of rows) {
    const d = safeMoveOf(r);
    const box = boxAccount(j, d.deviceId);
    const safe = tillAccount(j, r.branchId);
    if (!box || !safe || box.id === safe.id) {
      if (d.postProblem !== "no-box") await db.update("staffRequests", r.id, { data: { ...r.data, postProblem: "no-box" } });
      continue;
    }
    const b = { branchId: r.branchId };
    const sent = d.amount;
    const got = d.dir === "toSafe" && d.receivedAmount != null ? d.receivedAmount : sent;
    const memo = `${SAFE_LABEL[d.dir]} وصل ${d.no} · ${d.deviceName} · بموافقة ${d.approvedByName}`;
    const lines = d.dir === "toSafe"
      ? [{ account: safe.id, debit: got, credit: 0 as Units, memo, ...b }, { account: box.id, debit: 0 as Units, credit: sent, memo, ...b }]
      : [{ account: box.id, debit: sent, credit: 0 as Units, memo, ...b }, { account: safe.id, debit: 0 as Units, credit: sent, memo, ...b }];
    if (got !== sent) {
      const diff = linkedAccount(j, "cash.diff");
      lines.push(got < sent ? { account: diff, debit: (sent - got) as Units, credit: 0 as Units, memo: "عجز استلام في الخزينة", ...b } : { account: diff, debit: 0 as Units, credit: (got - sent) as Units, memo: "زيادة استلام في الخزينة", ...b });
    }
    const e = await postSystem(db, { date: cairoDay(d.receivedAt ?? d.at), memo, lines, branchId: r.branchId, kind: "transfer", sourceType: "safemove", sourceId: r.id, meta: { voucherNo: `T${d.no}` } }, j);
    await db.update("staffRequests", r.id, { status: "used", data: { ...r.data, entryId: e?.id ?? null, postProblem: null } });
    n++;
  }
  return n;
}

/**
 * تعديل طريقة الدفع لفاتورة مقفولة (Saqr 2026-12-06): لو وردية الفاتورة اترحّلت للحسابات خلاص، قيد تصحيح بيحوّل المبلغ
 * من حساب الطريقة القديمة لحساب الطريقة الجديدة. لو لسه ما اترحّلتش، ترحيل الوردية بيقرا الطريقة الجديدة لوحده.
 */
export async function postPayMethodChange(
  db: Db,
  receipt: Pick<Receipt, "id" | "receiptNo" | "shiftId" | "branchId">,
  changes: { amount: Units; from: { method: PaymentMethod; payMethodId?: string | null }; to: { method: PaymentMethod; payMethodId?: string | null } }[],
): Promise<"posted" | "later" | "none"> {
  if (!receipt.shiftId || !changes.length) return "none";
  const posted = (await db.list("finDocs", { where: { kind: SALES_DAY } })).some((d) => d.status === "posted" && salesOf(d).shiftId === receipt.shiftId);
  if (!posted) return "later";
  const j = await journalContext(db);
  const finData = (await db.list("finSettings"))[0]?.data ?? {};
  const pmAccount = new Map(payMethodsOf(finData as never, "sales").map((m) => [m.id, m.accountId]));
  const till = tillAccount(j, receipt.branchId).id;
  const acc = (m: PaymentMethod, pm?: string | null) => (m !== "cash" && pm && pmAccount.get(pm) && j.byId.has(pmAccount.get(pm)!) && j.byId.get(pmAccount.get(pm)!)?.active !== false ? pmAccount.get(pm)! : METHOD_KEY[m] ? linkedAccount(j, METHOD_KEY[m]!) : till);
  const lines = changes.flatMap((c) => {
    const a = acc(c.to.method, c.to.payMethodId), b = acc(c.from.method, c.from.payMethodId);
    return a === b || !c.amount ? [] : [{ account: a, debit: c.amount, credit: 0, branchId: receipt.branchId }, { account: b, debit: 0, credit: c.amount, branchId: receipt.branchId }];
  });
  if (!lines.length) return "none";
  await postSystem(db, { date: cairoDay(new Date().toISOString()), memo: `تعديل طريقة دفع فاتورة ${receipt.receiptNo}`, lines, branchId: receipt.branchId, sourceType: "pos-pay-change", sourceId: `${receipt.id}:${Date.now()}` }, j);
  return "posted";
}
