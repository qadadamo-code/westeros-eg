/**
 * ترحيل الكاشير للحسابات. Saqr 2026-12-09: bills on an employee's or customer's account and the drawer's paid in / paid out
 * post right away; the shift's short goes on its owner's account, its over on فائض الورديات; every other closed bill
 * posts after «إقفال اليوم», each bill its own entry (sales, discount, delivery fee, tax, service) against the account
 * of how it was paid, dated the work day. Shifts posted before as one ملخص مبيعات stay as they are.
 * The cashier cannot write the journal, so a manager's or accountant's open app posts the waiting shifts (like the
 * warehouses' sync). Safe to run again: a shift is posted once.
 */
import { postPartnerMonthly } from "../partners/settle";
import { partnersOf } from "../partners/model";
import type { Db } from "@/data/hooks";
import type { FinAccount, FinEntry, FinLine } from "@/data/financeTypes";
import type { PaymentMethod, Receipt, Shift } from "@/data/types";
import type { Units } from "@/lib/money";
import { cairoDay, JournalError } from "./journal";
import { journalContext, postSystem, type Actor } from "./journalOps";
import { DRIVER, methodOfOrder, methodsOf, onInvoice, promoCover } from "./delivery";
import { countToleranceOf } from "./currency";
import { openCustomerAccount } from "./customerCredit";
import { partyAccount } from "./parties";
import { payMethodsOf } from "./payMethods";
import { EMPLOYEE_LINK } from "./payroll";
import { deliveryParties, linkedAccount, SALES_DAY, salesIds, salesLines, salesOf, type SalesDeliveryFee, type SalesInput } from "./sales";
import { ensureKeyAccounts } from "./keyAccounts";

/** shifts closed before the till joined الحسابات stay out (the backup system booked those in its own ledger) */
export const POS_FROM = "2026-11-23";

export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: "كاش", card: "فيزا", wallet: "محفظة", instapay: "انستاباي", online: "دفع أونلاين", gift_card: "كارت هدية", employee: "على حساب موظف", customer: "آجل على حساب زبون" };
/** the account each payment method lands on (ربط الحسابات); cash goes to the branch's till */
const METHOD_KEY: Record<PaymentMethod, string | null> = { cash: null, card: "wallet.card", wallet: "wallet.vodafone", instapay: "wallet.instapay", online: "wallet.card", gift_card: "giftcards", employee: null, customer: null };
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
export function shiftSales(shift: Pick<Shift, "id" | "device" | "zNumber" | "difference">, receipts: Receipt[], accountOf: (m: PaymentMethod, r?: Receipt, payMethodId?: string | null) => string, deliveryOf: (r: Receipt) => { methodId: string; driverId: string | null; cover?: Units } | null = () => null): SalesInput {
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
      const who = deliveryOf(r);
      if (who && (b.deliveryFee || who.cover)) { const k = `${who.methodId}|${who.driverId ?? ""}`; const l = delivery.get(k) ?? { methodId: who.methodId, driverId: who.driverId, amount: 0, cover: 0 }; l.amount += b.deliveryFee; l.cover = ((l.cover ?? 0) + (who.cover ?? 0)) as Units; delivery.set(k, l); }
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
/** the readable text of any thrown thing (a database error is a plain object with message/details) */
export const errText = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object") { const o = e as { message?: string; details?: string; hint?: string }; return [o.message, o.details].filter(Boolean).join(" · ") || JSON.stringify(e); }
  return String(e);
};
let running: Promise<PosSyncResult> | null = null;

/** Posts every closed shift that has no summary yet. One run at a time per app. */
export function syncShifts(db: Db, actor: Actor): Promise<PosSyncResult> {
  running ??= run(db, actor).finally(() => { running = null; });
  return running;
}

export const CREDIT_SRC = "pos-credit";
export const SHIFT_DIFF_SRC = "pos-shift-diff";
export const DRAWER_SRC = "pos-drawer";
/** فاتورة بيع مقفولة بتترحّل لوحدها بعد إقفال اليوم (Saqr 2026-12-09) */
export const SALE_SRC = "pos-sale";
/** مبيعات يوم بقيد واحد لكل فرع (Saqr 2026-12-14): sourceId = `${dayclose id}:${branch}:${first receipt}`, meta.receiptIds = its bills */
export const SALE_DAY_SRC = "pos-sale-day";
type EntryLike = Pick<FinEntry, "id" | "sourceType" | "sourceId" | "reversedBy" | "meta">;
/** the bills that are in الحسابات: one entry per bill (credit, older days) or inside a day's entry */
export function postedReceipts(entries: EntryLike[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of entries) {
    if (e.reversedBy) continue;
    if ((e.sourceType === SALE_SRC || e.sourceType === CREDIT_SRC) && e.sourceId) m.set(e.sourceId, e.id);
    else if (e.sourceType === SALE_DAY_SRC) for (const id of (e.meta?.receiptIds as string[] | undefined) ?? []) m.set(id, e.id);
  }
  return m;
}
/** lines on the same account and branch become one line (a day's bills in one entry) */
export function mergeLines(lines: FinLine[]): FinLine[] {
  const by = new Map<string, FinLine & { net: number }>();
  for (const l of lines) {
    const k = `${l.account}|${l.branchId ?? ""}|${l.centreId ?? ""}`;
    const cur = by.get(k);
    if (cur) cur.net += l.debit - l.credit;
    else by.set(k, { ...l, net: l.debit - l.credit });
  }
  return [...by.values()].filter((l) => l.net).map(({ net, ...l }) => ({ ...l, debit: Math.max(0, net) as Units, credit: Math.max(0, -net) as Units }));
}
/** بيع كارت هدية بطريقة دفع غير الكاش (التسويق 2026-12-11): sourceId = the issue's giftCardTxns id */
export const GIFT_SRC = "gift-sale";
/** the reason of the drawer's paid-in when a gift card is sold for cash: its entry goes to «كروت هدايا مستحقة» */
export const GIFT_REASON = "بيع كارت هدية";
export const isGiftReason = (r: string | null | undefined) => !!r && r.startsWith(GIFT_REASON);
/** the shifts whose sales are in الحسابات: per-receipt entries (meta.shiftId) or the older shift summary */
export const postedShiftEntries = (entries: Pick<FinEntry, "id" | "sourceType" | "reversedBy" | "meta">[]) => {
  const m = new Map<string, string>();
  for (const e of entries) {
    if (e.reversedBy) continue;
    if ((e.sourceType === SALE_SRC || e.sourceType === CREDIT_SRC) && typeof e.meta?.shiftId === "string" && !m.has(e.meta.shiftId)) m.set(e.meta.shiftId, e.id);
    if (e.sourceType === SALE_DAY_SRC) for (const id of (e.meta?.shiftIds as string[] | undefined) ?? []) if (!m.has(id)) m.set(id, e.id);
  }
  return m;
};
const CREDIT_METHODS: PaymentMethod[] = ["employee", "customer"];
const isCredit = (r: Pick<Receipt, "payments">) => r.payments.some((p) => CREDIT_METHODS.includes(p.method));

async function run(db: Db, actor: Actor): Promise<PosSyncResult> {
  const out: PosSyncResult = { posted: 0, problems: [] };
  let j = await journalContext(db);
  const start = j.settings.startDate;
  if (!j.accounts.length) return { posted: 0, problems: ["شجرة الحسابات لسه ما اتعملتش"] };
  if (!start) return { posted: 0, problems: ["اختار تاريخ بداية القيود التلقائية من إعدادات الحسابات الأول"] };
  const from = start > POS_FROM ? start : POS_FROM;
  // كروت الهدايا: البيع التزام والدفع بالكارت بيقلله (مش كاش في الدرج)
  const giftIssues = (await db.list("giftCardTxns", { where: { kind: "issue" } })).filter((t) => cairoDay(t.createdAt) >= from);
  if (giftIssues.length) { await ensureKeyAccounts(db, ["giftcards"]); j = await journalContext(db); }
  const done = new Set((await db.list("finDocs", { where: { kind: SALES_DAY } })).filter((d) => d.status === "posted").map((d) => salesOf(d).shiftId).filter(Boolean));
  const finData = (await db.list("finSettings"))[0]?.data ?? {};
  const methods = methodsOf(finData);
  /** طرق الدفع للبيع (Saqr 2026-12-04): a non-cash method posts to its own account (طلبات تحت التسوية، بنك…) */
  const pmAccount = new Map(payMethodsOf(finData as never, "sales").map((m) => [m.id, m.accountId]));
  const tol = countToleranceOf(finData);
  const drivers = await db.list("finDocs", { where: { kind: DRIVER } });
  const memberRows = await db.list("memberships");
  const members = new Map(memberRows.map((m) => [m.id, m.name]));
  /** the provider chosen at the till for the order of a receipt, and its driver when he is one of خدمة التوصيل's drivers */
  const orderOfCheck = async (checkId: string) => { const os = await db.list("orders", { where: { checkId } }); return os.find((o) => o.delivery?.providerId) ?? os.find((o) => o.mode === "delivery") ?? null; };
  // كاش كل وردية على صندوق الجهاز اللي اشتغلت عليه (Saqr 2026-12-08), else the branch's till as before
  const devices = (await db.list("staffRequests", { where: { kind: "device" } })).filter((r) => r.status !== "cancelled");
  const deviceIdOf = (code: string) => devices.find((r) => String((r.data as { code?: string }).code ?? "").toUpperCase() === code.toUpperCase())?.id ?? null;
  const tillOf = (s: Pick<Shift, "device" | "branchId">) => (boxAccount(j, deviceIdOf(s.device)) ?? tillAccount(j, s.branchId)).id;
  const posted = (src: string) => new Set(j.entries.filter((e) => e.sourceType === src && !e.reversedBy).map((e) => e.sourceId));

  /** the accounts the money of these receipts goes to, and the delivery provider of each */
  const receiptAccounts = async (s: Pick<Shift, "device" | "branchId">, receipts: Receipt[]) => {
    const till = tillOf(s);
    // على حساب موظف (Saqr 2026-12-04): على حساب الموظف (سلف الموظفين) زي فاتورة مبيعات الموظفين، فبيتخصم من مرتبه
    const staffAcc = new Map<string, string>();
    for (const r of receipts) if (r.payments.some((p) => p.method === "employee") && !staffAcc.has(r.checkId)) {
      // «used» normally; «approved» = the employee said yes and the payment was taken but marking it used did not reach the server (Saqr 12-27 POS2-000069)
      const q = (await db.list("staffRequests", { where: { kind: "request", checkId: r.checkId }, limit: 20 })).find((x) => x.status === "used") ?? (await db.list("staffRequests", { where: { kind: "request", checkId: r.checkId, status: "approved" }, limit: 1 }))[0];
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
    const who = new Map<string, { methodId: string; driverId: string | null; cover: Units } | null>();
    for (const r of receipts) if (r.kind === "SC" && (r.bill.deliveryFee || r.bill.mode === "delivery")) {
      const o = await orderOfCheck(r.checkId);
      const m = o ? methodOfOrder(methods, o) : undefined;
      if (!o || !m || !onInvoice(m)) { who.set(r.id, null); continue; }
      const name = o.driverId ? members.get(o.driverId) : null;
      const drv = drivers.find((d) => d.id === o.driverId) ?? (name ? drivers.find((d) => d.name.trim() === name.trim()) : undefined);
      const cover = promoCover(o);
      if (!r.bill.deliveryFee && !cover) { who.set(r.id, null); continue; }
      who.set(r.id, { methodId: m.id, driverId: m.beneficiary === "driver" ? drv?.id ?? null : null, cover });
    }
    return { accountOf, deliveryOf: (r: Receipt) => who.get(r.id) ?? null };
  };

  // ١) البيع على حساب موظف أو آجل على زبون بيترحّل فوراً (Saqr 2026-12-09)، مش مستني إقفال الوردية
  const credit = posted(CREDIT_SRC);
  const recent = (await db.list("receipts", { gte: { issuedAt: `${from}T00:00:00.000Z` } })).filter((r) => cairoDay(r.issuedAt) >= from).sort((x, y) => x.issuedAt.localeCompare(y.issuedAt));
  if (!giftIssues.length && recent.some((r) => r.payments.some((p) => p.method === "gift_card"))) { await ensureKeyAccounts(db, ["giftcards"]); j = await journalContext(db); }
  const creditSc = new Set(recent.filter((r) => r.kind === "SC" && isCredit(r)).map((r) => r.id));
  const shiftCache = new Map<string, Shift | null>();
  const recentShiftIds = [...new Set(recent.map((r) => r.shiftId).filter((x): x is string => !!x))];
  const recentShifts = recentShiftIds.length ? await db.list("shifts", { where: { id: recentShiftIds } }) : [];
  const shiftDev = new Map(recentShifts.map((x) => [x.id, x.device ?? ""]));
  const shiftClosed = new Map(recentShifts.map((x) => [x.id, x.closedAt ?? ""]));
  for (const r of recent) {
    if (credit.has(r.id) || !r.shiftId || done.has(r.shiftId)) continue;
    if (!(isCredit(r) || (r.kind === "RC" && r.refundOf && (creditSc.has(r.refundOf) || credit.has(r.refundOf))))) continue;
    try {
      if (!shiftCache.has(r.shiftId)) shiftCache.set(r.shiftId, await db.get("shifts", r.shiftId));
      const s = shiftCache.get(r.shiftId);
      if (!s) continue;
      const { accountOf, deliveryOf } = await receiptAccounts(s, [r]);
      const input = shiftSales({ ...s, difference: 0 }, [r], accountOf, deliveryOf);
      const { partyIds } = await deliveryParties(db, { ...input, shiftId: s.id }, methods);
      // accounts opened just now (the customer's, the employee's) are in a fresh read of the chart
      j = await journalContext(db);
      const lines = salesLines(input, salesIds(j, partyIds), s.branchId, methods);
      const how = [...new Set(r.payments.map((p) => METHOD_LABEL[p.method]))].join(" + ");
      await postSystem(db, { date: cairoDay(r.issuedAt), memo: `${r.kind === "RC" ? "مرتجع" : "فاتورة"} ${r.receiptNo} · ${how}`, lines, branchId: s.branchId, kind: "auto", sourceType: CREDIT_SRC, sourceId: r.id, meta: { shiftId: s.id, receiptNo: r.receiptNo } }, j);
      credit.add(r.id);
      out.posted++;
    } catch (e) {
      out.problems.push(`فاتورة ${r.receiptNo}: ${errText(e)}`);
    }
  }

  // ٢) إيداع وصرف الدرج بيترحّلوا فوراً (ترحيل وإستلام الخزينة ليهم قيدهم في postSafeMoves)
  try {
    out.posted += await postDrawerMoves(db, from, tillOf);
  } catch (e) {
    out.problems.push(`إيداع وصرف الدرج: ${errText(e)}`);
  }
  j = await journalContext(db);

  // ٢ب) كارت هدية اتباع بفيزا أو محفظة: من حساب طريقة الدفع لـ«كروت هدايا مستحقة» (الكاش بييجي من إيداع الدرج فوق)
  const gifts = posted(GIFT_SRC);
  for (const t of giftIssues) {
    const how = t.note.startsWith("pm:") ? t.note.slice(3) : t.note;
    if (gifts.has(t.id) || !how || how === "cash" || how === "online") continue;
    try {
      const card = await db.get("giftCards", t.giftCardId);
      // نقاط الموظفين اتحوّلت لكارت (Mohammed 2026-12-12): مصروف «حوافز ومكافآت» مش فلوس دخلت
      const points = how.startsWith("points:");
      if (points && !j.settings.links.bonuses) { await ensureKeyAccounts(db, ["bonuses"]); j = await journalContext(db); }
      const acc = points ? linkedAccount(j, "bonuses") : pmAccount.get(how) && j.byId.has(pmAccount.get(how)!) ? pmAccount.get(how)! : METHOD_KEY[how as PaymentMethod] ? linkedAccount(j, METHOD_KEY[how as PaymentMethod]!) : null;
      if (!acc) throw new JournalError("طريقة الدفع مش مربوطة بحساب");
      const memo = (points ? `كارت هدية من نقاط ${card?.recipient?.name ?? "موظف"} ${card?.code ?? ""}` : `بيع كارت هدية ${card?.code ?? ""}`).trim();
      await postSystem(db, { date: cairoDay(t.createdAt), memo, lines: [{ account: acc, debit: t.amount, credit: 0 as Units, memo }, { account: linkedAccount(j, "giftcards"), debit: 0 as Units, credit: t.amount, memo }], branchId: null, kind: "auto", sourceType: GIFT_SRC, sourceId: t.id }, j);
      gifts.add(t.id);
      out.posted++;
    } catch (e) {
      out.problems.push(`كارت هدية: ${errText(e)}`);
    }
  }
  j = await journalContext(db);

  // ٣) العجز والفائض عند إقفال الوردية: العجز على صاحب الوردية والفائض لحساب فائض الورديات
  const shifts = (await db.list("shifts", { where: { status: "closed" } })).filter((s) => s.closedAt && cairoDay(s.openedAt) >= from).sort((a, b) => (a.closedAt ?? "").localeCompare(b.closedAt ?? ""));
  const diffs = posted(SHIFT_DIFF_SRC);
  for (const s of shifts) {
    if (done.has(s.id)) continue;
    const owner = memberRows.find((m) => m.id === s.openedBy) ?? null;
    if (s.difference && !diffs.has(s.id)) {
      try {
        await postShiftDiff(db, s, tillOf(s), owner, undefined, tol);
        out.posted++;
      } catch (e) {
        out.problems.push(`وردية ${s.device} Z${s.zNumber ?? ""}: ${errText(e)}`);
      }
    }
    // عدّ طرق الدفع التانية (Saqr 2026-12-12): عجز أي طريقة على الموظف، والفائض على «فائض الورديات»
    for (const m of ((s.zReport as { methodCounts?: { key: string; label: string; payMethodId: string | null; difference: number }[] } | null)?.methodCounts ?? [])) {
      const src = `${s.id}:${m.key}`;
      if (!m.difference || diffs.has(src)) continue;
      // وردية قديمة اتعدّت فيها «card» من غير طريقة معرفة (قبل 2026-12-17): على أول طريقة معرفة من نفس النوع
      const pmId = m.payMethodId ?? payMethodsOf(finData as never, "sales").find((x) => x.active && (x.base ?? "cash") === m.key)?.id ?? null;
      const acc = pmId ? pmAccount.get(pmId) : null;
      if (!acc) { out.problems.push(`وردية ${s.device} Z${s.zNumber ?? ""}: طريقة ${m.label} من غير حساب`); continue; }
      try {
        await postShiftDiff(db, { ...s, difference: m.difference as Units }, acc, owner, { src, label: m.label }, tol);
        out.posted++;
      } catch (e) {
        out.problems.push(`وردية ${s.device} Z${s.zNumber ?? ""} ${m.label}: ${errText(e)}`);
      }
    }
  }
  j = await journalContext(db);

  // ٤) فواتير البيع المقفولة بتترحّل بعد إقفال اليوم (Saqr 2026-12-09)، على حساب طريقة الدفع بتاعة كل فاتورة، بتاريخ يوم الشغل.
  // Saqr 2026-12-14: قيد واحد لليوم لكل فرع (الفواتير جواه في meta.receiptIds) بدل قيد لكل فاتورة
  const sold = new Set(postedReceipts(j.entries).keys());
  const closes = (await db.list("staffRequests", { where: { kind: "dayclose" } })).filter((r) => r.kind === "dayclose" && r.status !== "cancelled").map((r) => ({ id: r.id, branchId: r.branchId, ...(r.data as { day: string; fromAt: string; toAt: string; device?: string }) })).filter((c) => c.day >= from && c.fromAt && c.toAt);
  for (const c of closes.sort((a, b) => a.toAt.localeCompare(b.toAt))) {
    // فاتورة اتعملت من جهاز مساعد (إدخال طلبات) على وردية الكاشير بتتبع جهاز الوردية (Saqr 2026-12-23: ورديات فضلت مستنية الترحيل)
    const devOk = (r: Receipt) => !c.device || (r.device ?? "").toUpperCase() === c.device.toUpperCase() || (!!r.shiftId && (shiftDev.get(r.shiftId) ?? "").toUpperCase() === c.device.toUpperCase());
    // فاتورة برّه وقت اليوم بس ورديتها اتقفلت جواه بتترحّل معاه (Saqr 2026-12-23: وردية POS2 فضلت مستنية)
    const inDay = (r: Receipt) => (r.issuedAt >= c.fromAt && r.issuedAt < c.toAt) || (!!r.shiftId && !!shiftClosed.get(r.shiftId) && shiftClosed.get(r.shiftId)! >= c.fromAt && shiftClosed.get(r.shiftId)! <= c.toAt);
    const rows = recent.filter((r) => inDay(r) && (!c.branchId || r.branchId === c.branchId) && devOk(r))
      .filter((r) => !sold.has(r.id) && !credit.has(r.id) && !(r.shiftId && done.has(r.shiftId)));
    const branches = [...new Set(rows.map((r) => r.branchId ?? ""))];
    for (const branch of branches) {
      const mine = rows.filter((r) => (r.branchId ?? "") === branch);
      const lines: FinLine[] = [], ids: string[] = [], shiftIds = new Set<string>();
      let sales = 0, returns = 0;
      for (const r of mine) {
        try {
          if (r.shiftId && !shiftCache.has(r.shiftId)) shiftCache.set(r.shiftId, await db.get("shifts", r.shiftId));
          const s = (r.shiftId ? shiftCache.get(r.shiftId) : null) ?? { id: "", device: "", zNumber: null, branchId: r.branchId, difference: 0 };
          const { accountOf, deliveryOf } = await receiptAccounts(s, [r]);
          const input = shiftSales({ ...s, difference: 0 }, [r], accountOf, deliveryOf);
          const { partyIds } = await deliveryParties(db, { ...input, shiftId: s.id || undefined }, methods);
          if (partyIds.some((id) => id && !j.byId.has(id))) j = await journalContext(db);
          lines.push(...salesLines(input, salesIds(j, partyIds), r.branchId, methods));
          ids.push(r.id);
          if (s.id) shiftIds.add(s.id);
          if (r.kind === "RC") returns++; else sales++;
        } catch (e) {
          out.problems.push(`فاتورة ${r.receiptNo}: ${errText(e)}`);
        }
      }
      if (!ids.length) continue;
      try {
        const memo = `مبيعات يوم ${c.day} · ${sales} فاتورة${returns ? ` و${returns} مرتجع` : ""}${c.device ? ` · ${c.device}` : ""}`;
        await postSystem(db, { date: c.day, memo, lines: mergeLines(lines), branchId: branch || null, kind: "auto", sourceType: SALE_DAY_SRC, sourceId: `${c.id}:${branch}:${ids[0]}`, meta: { day: c.day, receiptIds: ids, shiftIds: [...shiftIds], closeId: c.id } }, j);
        for (const id of ids) sold.add(id);
        out.posted++;
        j = await journalContext(db);
      } catch (e) {
        out.problems.push(`مبيعات يوم ${c.day}: ${errText(e)}`);
      }
    }
  }
  try {
    out.posted += await postSafeMoves(db, j);
  } catch (e) {
    out.problems.push(`ترحيلات الصناديق: ${errText(e)}`);
  }
  // الاشتراك الشهري لشركات التوصيل (Saqr 2026-12-23)
  try {
    out.posted += await postPartnerMonthly(db, partnersOf(finData as never));
  } catch (e) {
    out.problems.push(`اشتراك شركات التوصيل: ${errText(e)}`);
  }
  return out;
}

/**
 * عجز وفائض الوردية (Saqr 2026-12-09): العجز بيتقيد على حساب صاحب الوردية (سلف وعهد الموظفين، فبيتخصم من مرتبه)،
 * والفائض على «فائض الورديات» في الإيرادات الأخرى. Safe to run again: one entry per shift.
 */
async function postShiftDiff(db: Db, s: Shift, till: string, owner: { id: string; name: string } | null, method?: { src: string; label: string }, tol = 0): Promise<void> {
  const d = s.difference ?? 0;
  if (!d) return;
  const b = { branchId: s.branchId };
  const label = `${method ? `${method.label} ` : ""}وردية ${s.device} Z${s.zNumber ?? ""}`.trim();
  let other: string;
  // عجز أقل من الفرق المسموح (Saqr 2026-12-15 16:58): ما بيتحسبش على الموظف، بيروح «فروق خزينة»
  const small = d < 0 && -d < tol;
  if (small) other = linkedAccount(await journalContext(db), "cash.diff");
  else if (d < 0) {
    const finId = owner ? await finEmployeeOf(db, owner.id) : null;
    other = owner
      ? (await partyAccount(db, { key: "staff.advances", linkType: EMPLOYEE_LINK, linkId: finId || `member:${owner.id}`, name: owner.name, kind: "employee" })).id
      : linkedAccount(await journalContext(db), "cash.diff");
  } else {
    await ensureKeyAccounts(db, ["shift.surplus"]);
    other = linkedAccount(await journalContext(db), "shift.surplus");
  }
  const memo = small ? `عجز بسيط ${label} (في حدود المسموح)` : d < 0 ? `عجز ${label}${owner ? ` على ${owner.name}` : ""}` : `فائض ${label}`;
  const lines = d < 0
    ? [{ account: other, debit: -d as Units, credit: 0 as Units, memo, ...b }, { account: till, debit: 0 as Units, credit: -d as Units, memo, ...b }]
    : [{ account: till, debit: d as Units, credit: 0 as Units, memo, ...b }, { account: other, debit: 0 as Units, credit: d as Units, memo, ...b }];
  await postSystem(db, { date: cairoDay(s.closedAt ?? s.openedAt), memo, lines, branchId: s.branchId, kind: "auto", sourceType: SHIFT_DIFF_SRC, sourceId: method?.src ?? s.id }, await journalContext(db));
}

/** إيداع وصرف درج الكاشير بيترحّلوا فوراً (Saqr 2026-12-09): الصرف على «مدفوعات درج الكاشير تحت التسوية» لحد ما تتسجل له فاتورة أو سند (Saqr 2026-12-10)، والإيداع على «إيداعات درج الكاشير تحت التسوية». */
async function postDrawerMoves(db: Db, from: string, tillOf: (s: Pick<Shift, "device" | "branchId">) => string): Promise<number> {
  const { isSafeReason } = await import("@/modules/pos/safeMoves");
  let j = await journalContext(db);
  const done = new Set(j.entries.filter((e) => e.sourceType === DRAWER_SRC && !e.reversedBy).map((e) => e.sourceId));
  const moves = (await db.list("cashMovements", { gte: { createdAt: `${from}T00:00:00.000Z` } }))
    .filter((m) => (m.kind === "in" || m.kind === "out") && m.amount > 0 && !done.has(m.id) && !isSafeReason(m.reason) && cairoDay(m.createdAt) >= from);
  if (!moves.length) return 0;
  await ensureKeyAccounts(db, ["drawer.in", "drawer.pending"]);
  j = await journalContext(db);
  const shifts = new Map<string, Shift | null>();
  // سلفة موظف من الدرج (Mohammed 2026-12-12): على حساب سلف الموظف بدل «مدفوعات الدرج تحت التسوية»
  const advances = new Map((await db.list("staffRequests", { where: { kind: "advance", status: "used" } }).catch(() => [])).map((r) => [String((r.data as { moveId?: string }).moveId ?? ""), r]));
  let n = 0;
  for (const m of moves) {
    if (!shifts.has(m.shiftId)) shifts.set(m.shiftId, await db.get("shifts", m.shiftId));
    const s = shifts.get(m.shiftId);
    if (!s) continue;
    const till = tillOf(s);
    const gift = m.kind === "in" && isGiftReason(m.reason);
    if (gift && !j.settings.links.giftcards) { await ensureKeyAccounts(db, ["giftcards"]); j = await journalContext(db); }
    const adv = m.kind === "out" ? advances.get(m.id) : undefined;
    const advName = adv ? String((adv.data as { name?: string }).name ?? "") : "";
    const other = adv
      ? (await partyAccount(db, { key: "staff.advances", linkType: EMPLOYEE_LINK, linkId: String((adv.data as { finEmployeeId?: string | null }).finEmployeeId || "") || (adv.memberId ? (await finEmployeeOf(db, adv.memberId)) : null) || `member:${adv.memberId}`, name: advName, kind: "employee" })).id
      : linkedAccount(j, gift ? "giftcards" : m.kind === "out" ? "drawer.pending" : "drawer.in");
    if (adv) j = await journalContext(db);
    const memo = adv ? `سلفة ${advName} من درج الكاشير ${s.device}` : gift ? `${m.reason} · درج ${s.device}` : `${m.kind === "out" ? "صرف من" : "إيداع في"} درج الكاشير ${s.device}${m.reason ? ` · ${m.reason}` : ""}`;
    const b = { branchId: m.branchId };
    const lines = m.kind === "out"
      ? [{ account: other, debit: m.amount, credit: 0 as Units, memo, ...b }, { account: till, debit: 0 as Units, credit: m.amount, memo, ...b }]
      : [{ account: till, debit: m.amount, credit: 0 as Units, memo, ...b }, { account: other, debit: 0 as Units, credit: m.amount, memo, ...b }];
    await postSystem(db, { date: cairoDay(m.createdAt), memo, lines, branchId: m.branchId, kind: "auto", sourceType: DRAWER_SRC, sourceId: m.id, meta: { shiftId: s.id } }, j);
    n++;
  }
  return n;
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
 * تعديل طريقة الدفع لفاتورة مقفولة (Saqr 2026-12-06): لو الفاتورة اترحّلت للحسابات خلاص (قيدها لوحدها، أو جوا قيد
 * مبيعات اليوم، أو ملخص ورديتها القديم)، قيد تصحيح بتاريخ النهارده بيحوّل المبلغ من حساب الطريقة القديمة للجديدة
 * (Saqr 2026-12-14: الفاتورة نفسها ما بتتعدلش في الحسابات). لو لسه ما اترحّلتش، الترحيل بيقرا الطريقة الجديدة لوحده.
 */
export async function postPayMethodChange(
  db: Db,
  receipt: Pick<Receipt, "id" | "receiptNo" | "shiftId" | "branchId"> & { device?: string | null },
  changes: { amount: Units; from: { method: PaymentMethod; payMethodId?: string | null }; to: { method: PaymentMethod; payMethodId?: string | null } }[],
): Promise<"posted" | "later" | "none"> {
  if (!changes.length) return "none";
  const old = !!receipt.shiftId && (await db.list("finDocs", { where: { kind: SALES_DAY } })).some((d) => d.status === "posted" && salesOf(d).shiftId === receipt.shiftId);
  const mine = old ? [] : await db.list("finEntries", { where: { sourceType: [SALE_SRC, CREDIT_SRC, SALE_DAY_SRC] } });
  if (!old && !postedReceipts(mine).has(receipt.id)) return "later";
  const j = await journalContext(db);
  const finData = (await db.list("finSettings"))[0]?.data ?? {};
  const pmAccount = new Map(payMethodsOf(finData as never, "sales").map((m) => [m.id, m.accountId]));
  const devices = receipt.device ? (await db.list("staffRequests", { where: { kind: "device" } })).filter((r) => r.status !== "cancelled") : [];
  const deviceId = devices.find((r) => String((r.data as { code?: string }).code ?? "").toUpperCase() === (receipt.device ?? "").toUpperCase())?.id ?? null;
  const till = (boxAccount(j, deviceId) ?? tillAccount(j, receipt.branchId)).id;
  const acc = (m: PaymentMethod, pm?: string | null) => (m !== "cash" && pm && pmAccount.get(pm) && j.byId.has(pmAccount.get(pm)!) && j.byId.get(pmAccount.get(pm)!)?.active !== false ? pmAccount.get(pm)! : METHOD_KEY[m] ? linkedAccount(j, METHOD_KEY[m]!) : till);
  const lines = changes.flatMap((c) => {
    const a = acc(c.to.method, c.to.payMethodId), b = acc(c.from.method, c.from.payMethodId);
    return a === b || !c.amount ? [] : [{ account: a, debit: c.amount, credit: 0, branchId: receipt.branchId }, { account: b, debit: 0, credit: c.amount, branchId: receipt.branchId }];
  });
  if (!lines.length) return "none";
  await postSystem(db, { date: cairoDay(new Date().toISOString()), memo: `تعديل طريقة دفع فاتورة ${receipt.receiptNo}`, lines, branchId: receipt.branchId, sourceType: "pos-pay-change", sourceId: `${receipt.id}:${Date.now()}` }, j);
  return "posted";
}
