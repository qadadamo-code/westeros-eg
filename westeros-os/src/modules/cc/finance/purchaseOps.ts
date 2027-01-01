/** What the purchases screens write: suppliers, purchase invoices (stock in + entry), returns and payments. */
import type { Db } from "@/data/hooks";
import type { FinDoc, FinEntry } from "@/data/financeTypes";
import { applyMoves, levelId } from "@/modules/inventory/stock";
import { basesTouched, syncBaseCosts } from "@/modules/inventory/bases";
import { toBaseQty } from "../lib";
import { cairoDay, cashProblem, cleanLines, entryProblem, fiscalYear, JournalError } from "./journal";
import { journalContext, postSystem, reverseEntry, submitEntry, type Actor } from "./journalOps";
import { partyAccount } from "./parties";
import { baseOf, currencyOf, fx } from "./currency";
import { payLines, paySplit, PURCHASE, PURCHASE_REF, PURCHASE_RETURN, purchaseLines, purchaseProblem, purchaseTotals, NO_CREDIT_WHY, RETURN_REF, returnLines, SUPPLIER, SUPPLIER_LINK, supplierOf, type PayInput, type PaySplit, type PurchaseData, type PurchaseLine, type SupplierData } from "./purchases";
import { STOCK_SOURCE, syncStock } from "./sync";
import { nextVoucherNo } from "./treasury";
import { linkInvoice } from "../stores/purchase";
import { lineUnit } from "../lib";
import { readBuyStock, stockFromRequest, type BuyStock } from "../stores/buyStock";

export async function saveSupplier(db: Db, row: FinDoc | null, f: { name: string; active: boolean; data: Omit<SupplierData, "accountId"> }): Promise<FinDoc> {
  const name = f.name.trim();
  if (!name) throw new JournalError("اكتب اسم المورد");
  const all = await db.list("finDocs", { where: { kind: SUPPLIER } });
  if (all.some((d) => d.id !== row?.id && d.name.trim() === name)) throw new JournalError("يوجد مورد بنفس الاسم");
  const fields = { kind: SUPPLIER, name, branchId: null, status: f.active ? "active" : "stopped", date: null };
  const doc = row ? await db.update("finDocs", row.id, { ...fields, data: { ...row.data, ...f.data } }) : await db.insert("finDocs", { ...fields, code: String(Math.max(0, ...all.map((d) => Number(d.code) || 0)) + 1), data: { ...f.data, accountId: "" } });
  const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: doc.id, name, kind: "supplier" });
  return supplierOf(doc).accountId === acc.id ? doc : db.update("finDocs", doc.id, { data: { ...doc.data, accountId: acc.id } });
}

const codeOf = (j: Awaited<ReturnType<typeof journalContext>>, key: string) => {
  const a = j.accounts.find((x) => x.code === j.settings.links[key]);
  if (!a) throw new JournalError(`ربط الحسابات ناقص: لا يوجد حساب للبند "${key}"`);
  return a.id;
};
/** noon of the invoice day in Cairo, or now for today's invoice */
const momentOf = (date: string) => (date === cairoDay(new Date().toISOString()) ? undefined : `${date}T10:00:00.000Z`);
const nextNo = (docs: FinDoc[]) => String(Math.max(0, ...docs.map((d) => Number(d.code) || 0)) + 1);

export interface PurchaseInput { supplierId: string; date: string; invoiceNo: string; due: string; payment: "credit" | "cash"; moneyId: string | null; splits?: PaySplit[]; lines: PurchaseLine[]; discount: number; note: string; branchId: string | null; attachments?: { name: string; url: string }[]; /** طلب شراء whose received quantities this invoice enters */ requestId?: string | null; /** صرف من درج الكاشير this invoice settles (paid from مدفوعات الدرج تحت التسوية) */ drawerMoveId?: string | null; /** نقدي من خزينة بعملة تانية: 1 من عملتها = كام بالعملة الأساسية */ payRate?: number; /** تعديل (Saqr 2026-12-14): the invoice this one replaces (its supplier invoice number may repeat) */ replaces?: string | null; /** the caller posts more and syncs the stock entry itself */ skipSync?: boolean; /** أمر شراء (Saqr 2027-01-01) */ orderId?: string | null; /** دخول المخزن (Saqr 2027-01-01): من غيره بيتقري من اعدادات التشغيل؛ صرف الدرج دايماً بالفاتورة */ stockBy?: BuyStock }

/** فاتورة شراء: the goods enter their warehouses at the invoice price, the last price of each item follows, and the entry is posted. */
export async function postPurchase(db: Db, v: PurchaseInput, actor: Actor): Promise<FinDoc> {
  // everything the invoice needs, read at once (Saqr 2026-12-14: الحفظ كان بطيء)
  const [j, supplier, itemRows, locRows, docs] = await Promise.all([journalContext(db), db.get("finDocs", v.supplierId), db.list("stockItems"), db.list("storageLocations"), db.list("finDocs", { where: { kind: PURCHASE } })]);
  const problem = purchaseProblem(v, j.settings);
  if (problem) throw new JournalError(problem);
  if (!supplier || supplier.kind !== SUPPLIER) throw new JournalError("المورد غير موجود");
  if (v.drawerMoveId) {
    const { drawerMoveSettled } = await import("./drawerSettle");
    if (await drawerMoveSettled(db, v.drawerMoveId)) throw new JournalError("صرف الدرج ده اتسجل له فاتورة أو سند قبل كده");
  }
  if (v.payment === "credit" && supplierOf(supplier).credit === false) throw new JournalError(NO_CREDIT_WHY);
  const lines = v.lines.filter((l) => l.itemId || l.accountId);
  const t = purchaseTotals(lines, v.discount);
  // نقدي: the till or bank must hold the invoice total (النقدية لا تمشي بالسالب)
  const splits = (v.splits ?? []).filter((x) => x.moneyId && x.amount > 0);
  const rest = t.total - splits.reduce((a, x) => a + x.amount, 0);
  if (v.payment === "credit" && rest > 0 && supplierOf(supplier).credit === false) throw new JournalError(NO_CREDIT_WHY);
  { const short = cashProblem([...(v.payment === "cash" && rest ? [{ account: v.moneyId!, debit: 0, credit: rest }] : []), ...splits.map((x) => ({ account: x.moneyId, debit: 0, credit: x.amount }))], j.entries, j.byId); if (short) throw new JournalError(short); }
  const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: supplier.id, name: supplier.name, kind: "supplier" });
  const items = new Map(itemRows.map((i) => [i.id, i]));
  const locs = new Map(locRows.map((l) => [l.id, l]));
  for (const l of lines) if (l.type === "item" && (!items.get(l.itemId!) || !locs.get(l.locationId!))) throw new JournalError("صنف أو مخزن في الفاتورة غير موجود");
  if (v.invoiceNo.trim() && docs.some((d) => d.id !== v.replaces && d.status !== "cancelled" && (d.data as { supplierId?: string; invoiceNo?: string }).supplierId === v.supplierId && (d.data as { invoiceNo?: string }).invoiceNo === v.invoiceNo.trim())) throw new JournalError("فاتورة بنفس الرقم مسجلة لهذا المورد");
  const data: PurchaseData = { supplierId: v.supplierId, invoiceNo: v.invoiceNo.trim(), due: v.due || v.date, payment: v.payment, moneyId: v.payment === "cash" ? v.moneyId : null, ...(splits.length ? { splits } : {}), lines, discount: v.discount, net: t.net, vat: t.vat, total: t.total, entryId: null, note: v.note.trim(), attachments: v.attachments ?? [], by: actor.name, requestId: v.requestId ?? null, ...(v.drawerMoveId ? { drawerMoveId: v.drawerMoveId } : {}), ...(v.replaces ? { editOf: v.replaces } : {}), ...(v.orderId ? { orderId: v.orderId } : {}) };
  const doc = await db.insert("finDocs", { kind: PURCHASE, code: nextNo(docs), name: supplier.name, branchId: v.branchId, status: "posted", date: v.date, data: data as unknown as Record<string, unknown> });
  const stock = lines.map((l, i) => ({ l, net: t.nets[i] })).filter((x) => x.l.type === "item");
  let mode: BuyStock = v.stockBy ?? (v.drawerMoveId ? "invoice" : await readBuyStock(db));
  // طلب أصنافه دخلت المخزن بالاستلام: الفاتورة ما بتدخلها مرة تانية مهما كان الإعداد
  if (mode === "invoice" && v.requestId && (await db.get("stockRequests", v.requestId))?.lines.some((l) => l.stocked)) mode = "both";
  // بالاستلام أو بالاثنين: الفاتورة ما بتحرك المخزن، الحركة بتيجي من توثيق الاستلام على طلب الشراء
  const held = mode !== "invoice" && stock.length > 0;
  if (held) {
    (data as PurchaseData).stockBy = "receipt";
    await Promise.all(stock.map(({ l, net }) => { const item = items.get(l.itemId!)!, q = toBaseQty(l.qty, item); const cost = q > 0 ? Math.round(net / q) : 0; return cost > 0 && cost !== item.lastCost ? db.update("stockItems", item.id, { lastCost: cost }) : null; }));
  } else if (stock.length) {
    await applyMoves(db, stock.map(({ l, net }) => { const item = items.get(l.itemId!)!, loc = locs.get(l.locationId!)!; return { itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "receive" as const, qty: toBaseQty(l.qty, item), value: net, refType: PURCHASE_REF, refId: doc.id, groupId: doc.id, note: `فاتورة شراء ${doc.code}: ${supplier.name}`, at: momentOf(v.date) }; }), { items });
    // آخر سعر شراء follows the invoice, so recipes and the next movements are costed at it
    await Promise.all(stock.map(({ l, net }) => { const item = items.get(l.itemId!)!, q = toBaseQty(l.qty, item); const cost = q > 0 ? Math.round(net / q) : 0; return cost > 0 && cost !== item.lastCost ? db.update("stockItems", item.id, { lastCost: cost }) : null; }));
    await syncBaseCosts(db, basesTouched(stock.map(({ l }) => l.itemId!), items)).catch(() => undefined);
  }
  // العملة (Saqr 2026-12-10): الخزينة بعملة تانية → المبلغ اللي خرج بعملتها بالسعر ده
  const payCur = v.payment === "cash" && v.moneyId ? currencyOf(j.byId.get(v.moneyId), j.settings) : baseOf(j.settings);
  const foreignPay = payCur !== baseOf(j.settings);
  if (foreignPay && splits.length) throw new JournalError("التوزيع على أكتر من طريقة مش متاح مع خزينة بعملة تانية");
  if (foreignPay && !((v.payRate ?? 0) > 0)) throw new JournalError(`اكتب سعر ${payCur}`);
  const pLines = purchaseLines({ lines, discount: v.discount, accruedId: codeOf(j, "purchases.accrued"), vatInputId: codeOf(j, "vat.input"), creditId: v.payment === "cash" ? v.moneyId! : acc.id, branchId: v.branchId, splits, ...(v.payment === "cash" ? { viaId: acc.id } : {}) })
    .map((l) => (foreignPay && l.account === v.moneyId && l.credit > 0 ? { ...l, fx: fx(payCur, Math.round(l.credit / v.payRate!), v.payRate!) } : l));
  const e = await postSystem(db, {
    date: v.date, memo: `فاتورة شراء ${doc.code}${data.invoiceNo ? ` (${data.invoiceNo})` : ""}: ${supplier.name}`, branchId: v.branchId, kind: "auto", sourceType: PURCHASE, sourceId: doc.id, attachments: data.attachments,
    lines: pLines, meta: { supplierId: supplier.id, due: data.due, invoiceNo: data.invoiceNo, ...(foreignPay ? { fx: { from: payCur, to: null, rate: v.payRate!, amount: Math.round(t.total / v.payRate!) } } : {}) },
  });
  if (v.orderId) await import("./orders").then(({ settleOrder }) => settleOrder(db, v.orderId!)).catch(() => undefined);
  if (v.requestId) await linkInvoice(db, v.requestId, doc.id, lines.filter((l) => l.type === "item").map((l) => l.itemId!), actor);
  if (held && !v.replaces) {
    // فاتورة من غير طلب شراء: بيتعمل طلب «تم الشراء» عشان أمين المخزن يوصله ويوثق الاستلام
    const reqId = v.requestId ?? (await requestFromInvoice(db, doc, stock.map((x) => x.l), items, locs, actor)).id;
    await stockFromRequest(db, reqId, mode);
  }
  // the stock entry posts in the background after the invoice's own entry (it reads every movement); the save doesn't wait for it
  if (stock.length && !held && !v.skipSync) void syncStock(db).catch(() => undefined);
  return db.update("finDocs", doc.id, { data: { ...data, entryId: e?.id ?? null } as unknown as Record<string, unknown> });
}

/**
 * تعديل فاتورة شراء بعد الترحيل (Saqr 2026-12-14، بصلاحية «docs.edit»): الفاتورة الجديدة تتسجل، وبعدين القديمة تتلغي:
 * قيدها يتعكس بنفس تاريخها (أو النهارده لو الشهر مقفول)، وأصنافها تخرج من المخازن، وأي فرق تكلفة يروح فروق الأسعار.
 */
async function replacePurchase(db: Db, oldId: string, v: PurchaseInput, actor: Actor, today: string): Promise<FinDoc> {
  const old = await db.get("finDocs", oldId);
  if (!old || old.kind !== PURCHASE) throw new JournalError("الفاتورة غير موجودة");
  if (old.status !== "posted") throw new JournalError("الفاتورة دي اتلغت أو اتعدلت قبل كده");
  const p = old.data as unknown as PurchaseData;
  const rets = await db.list("finDocs", { where: { kind: PURCHASE_RETURN } });
  if (rets.some((r) => r.status === "posted" && (r.data as { ofInvoice?: string | null }).ofInvoice === old.id)) throw new JournalError("على الفاتورة دي مرتجع: الغي المرتجع الأول أو سجل مرتجع جديد بدل التعديل");
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const locs = new Map((await db.list("storageLocations")).map((l) => [l.id, l]));
  const t0 = purchaseTotals(p.lines, p.discount);
  // الأصناف اللي دخلت بالاستلام (مش بالفاتورة) ما بتطلع من المخزن بالتعديل: التعديل بيغير الحساب والسعر بس
  const byReceipt = p.stockBy === "receipt";
  const out = byReceipt ? [] : p.lines.map((l, i) => ({ l, net: t0.nets[i] })).filter((x) => x.l.type === "item" && items.get(x.l.itemId!) && locs.get(x.l.locationId!));
  // what the new invoice puts back in the same place counts, so only a real shortfall blocks
  const back = new Map<string, number>();
  for (const l of v.lines) if (l.type === "item" && l.itemId && l.locationId && items.get(l.itemId)) back.set(`${l.locationId}|${l.itemId}`, (back.get(`${l.locationId}|${l.itemId}`) ?? 0) + toBaseQty(l.qty, items.get(l.itemId)!));
  const need = new Map<string, number>();
  for (const { l } of out) need.set(`${l.locationId}|${l.itemId}`, (need.get(`${l.locationId}|${l.itemId}`) ?? 0) + toBaseQty(l.qty, items.get(l.itemId!)!));
  for (const [k, q] of need) {
    const [locId, itemId] = k.split("|");
    const have = (await db.get("stockLevels", levelId(db.restaurantId, locId, itemId)))?.qty ?? 0;
    if (q > have + (back.get(k) ?? 0) + 1e-6) throw new JournalError(`«${items.get(itemId)?.name.ar ?? "صنف"}» اتصرف منه بعد الفاتورة في ${locs.get(locId)?.name.ar ?? "المخزن"}، فمينفعش تقل كميته بالتعديل. سجل مرتجع بالفرق.`);
  }
  const fresh = await postPurchase(db, { ...v, requestId: null, drawerMoveId: null, replaces: old.id, skipSync: true, orderId: v.orderId ?? p.orderId ?? null, ...(byReceipt ? { stockBy: "both" as const } : {}) }, actor);
  if (byReceipt) {
    // طلبات الشراء المربوطة بالقديمة بتتربط بالجديدة، وفرق السعر بيتسوى
    const reqs = (await db.list("stockRequests")).filter((r) => r.kind === "purchase" && r.lines.some((l) => l.invoiceId === old.id));
    const mode = await readBuyStock(db);
    for (const r of reqs) {
      await db.update("stockRequests", r.id, { lines: r.lines.map((l) => (l.invoiceId === old.id ? { ...l, invoiceId: fresh.id } : l)) });
      await stockFromRequest(db, r.id, mode === "invoice" ? "both" : mode);
    }
  }
  const boss = { ...actor, canApprove: true };
  let rev: FinEntry | null = null;
  if (p.entryId) {
    const memo = `تعديل فاتورة شراء ${old.code} (اتسجلت بدلها ${fresh.code})`;
    try { rev = await reverseEntry(db, p.entryId, { date: old.date ?? today, memo }, boss); }
    catch (e) { if (!/مقفول|مقفل/.test(String((e as Error).message))) throw e; rev = await reverseEntry(db, p.entryId, { date: today, memo }, boss); }
  }
  if (out.length) {
    const moves = await applyMoves(db, out.map(({ l }) => { const item = items.get(l.itemId!)!, loc = locs.get(l.locationId!)!; return { itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "receive" as const, qty: -toBaseQty(l.qty, item), refType: EDIT_REF, refId: old.id, groupId: old.id, note: `تعديل فاتورة شراء ${old.code}: ${old.name}` }; }), { items });
    const diff = out.reduce((s, x) => s + x.net, 0) + moves.reduce((s, m) => s + m.value, 0);
    if (diff) {
      const j = await journalContext(db);
      const accruedId = codeOf(j, "purchases.accrued"), varianceId = codeOf(j, "price.variance");
      await postSystem(db, { date: today, memo: `فرق تكلفة تعديل فاتورة شراء ${old.code}`, branchId: old.branchId, kind: "auto", sourceType: `${PURCHASE}-edit`, sourceId: old.id, meta: {},
        lines: diff > 0 ? [{ account: accruedId, debit: diff, credit: 0, branchId: old.branchId }, { account: varianceId, debit: 0, credit: diff, branchId: old.branchId }] : [{ account: varianceId, debit: -diff, credit: 0, branchId: old.branchId }, { account: accruedId, debit: 0, credit: -diff, branchId: old.branchId }] }, j);
    }
  }
  void syncStock(db).catch(() => undefined);
  await db.update("finDocs", old.id, { status: "cancelled", data: { ...old.data, cancelEntryId: rev?.id ?? null, editedTo: fresh.id, editedBy: actor.name } });
  return fresh;
}
export const EDIT_REF = "fin_purchase_edit";

/** one change in a purchase invoice's edit log (سجل التعديلات) */
export interface PurchaseEdit { at: string; by: string; before: { date: string | null; supplier: string; invoiceNo: string; payment: "credit" | "cash"; total: number; lines: { name: string; qty: number; price: number }[] } }

/**
 * تعديل فاتورة شراء على نفس الفاتورة (Saqr 2026-12-21: «التعديل يكون على نفس العملية بدون عملية جديدة، عليها كلمة معدلة
 * وسجل التعديلات، والقيود تتعدل مش تتلغي أو تضاف»): the invoice keeps its number, its entry is edited in place (same
 * number), the stock moves only for the lines whose quantity or value changed, and any cost difference sits in the same
 * entry. A closed month (or a date moved to another fiscal year) falls back to the old way: a new invoice + reversal.
 */
export async function editPurchase(db: Db, oldId: string, v: PurchaseInput, actor: Actor, today: string): Promise<FinDoc> {
  const [old, j, supplier, itemRows, locRows, rets, docs] = await Promise.all([db.get("finDocs", oldId), journalContext(db), db.get("finDocs", v.supplierId), db.list("stockItems"), db.list("storageLocations"), db.list("finDocs", { where: { kind: PURCHASE_RETURN } }), db.list("finDocs", { where: { kind: PURCHASE } })]);
  if (!old || old.kind !== PURCHASE) throw new JournalError("الفاتورة غير موجودة");
  if (old.status !== "posted") throw new JournalError("الفاتورة دي اتلغت أو اتعدلت قبل كده");
  const p = old.data as unknown as PurchaseData & { edits?: PurchaseEdit[] };
  if (rets.some((r) => r.status === "posted" && (r.data as { ofInvoice?: string | null }).ofInvoice === old.id)) throw new JournalError("على الفاتورة دي مرتجع: الغي المرتجع الأول أو سجل مرتجع جديد بدل التعديل");
  const entry = p.entryId ? j.entries.find((e) => e.id === p.entryId) : undefined;
  const lockMsg = entry ? entryProblem({ date: entry.date, lines: entry.lines }, j.byId, j.settings) : "";
  const sameYear = !entry || fiscalYear(entry.date, j.settings.yearStartMonth) === fiscalYear(v.date, j.settings.yearStartMonth);
  if (!entry || entry.status !== "posted" || entry.reversedBy || /مقفول|مقفل/.test(lockMsg) || !sameYear) return replacePurchase(db, oldId, v, actor, today);

  const problem = purchaseProblem(v, j.settings);
  if (problem) throw new JournalError(problem);
  if (!supplier || supplier.kind !== SUPPLIER) throw new JournalError("المورد غير موجود");
  const lines = v.lines.filter((l) => l.itemId || l.accountId);
  const t = purchaseTotals(lines, v.discount);
  const splits = (v.splits ?? []).filter((x) => x.moneyId && x.amount > 0);
  const rest = t.total - splits.reduce((a, x) => a + x.amount, 0);
  if (v.payment === "credit" && rest > 0 && supplierOf(supplier).credit === false) throw new JournalError(NO_CREDIT_WHY);
  if (v.invoiceNo.trim() && docs.some((d) => d.id !== old.id && d.status !== "cancelled" && (d.data as { supplierId?: string }).supplierId === v.supplierId && (d.data as { invoiceNo?: string }).invoiceNo === v.invoiceNo.trim())) throw new JournalError("فاتورة بنفس الرقم مسجلة لهذا المورد");
  const items = new Map(itemRows.map((i) => [i.id, i]));
  const locs = new Map(locRows.map((l) => [l.id, l]));
  for (const l of lines) if (l.type === "item" && (!items.get(l.itemId!) || !locs.get(l.locationId!))) throw new JournalError("صنف أو مخزن في الفاتورة غير موجود");

  // the stock: per warehouse and item, what the invoice brought in before and now; only the changed ones move
  const t0 = purchaseTotals(p.lines, p.discount);
  const sum = (ls: PurchaseLine[], nets: number[]) => {
    const m = new Map<string, { qty: number; net: number }>();
    ls.forEach((l, i) => { if (l.type !== "item" || !items.get(l.itemId!) || !locs.get(l.locationId!)) return; const k = `${l.locationId}|${l.itemId}`; const c = m.get(k) ?? { qty: 0, net: 0 }; m.set(k, { qty: c.qty + toBaseQty(l.qty, items.get(l.itemId!)!), net: c.net + nets[i] }); });
    return m;
  };
  const before = sum(p.lines, t0.nets), after = sum(lines, t.nets);
  // دخلت بالاستلام (Saqr 2027-01-01): التعديل بيغير الحساب والسعر بس، المخزن زي ما استلمه أمين المخزن
  const byReceipt = p.stockBy === "receipt";
  const changed = byReceipt ? [] : [...new Set([...before.keys(), ...after.keys()])].filter((k) => { const a = before.get(k), b = after.get(k); return !a || !b || Math.abs(a.qty - b.qty) > 1e-6 || a.net !== b.net; });
  for (const k of changed) {
    const [locId, itemId] = k.split("|");
    const out = before.get(k)?.qty ?? 0, back = after.get(k)?.qty ?? 0;
    if (out <= back) continue;
    const have = (await db.get("stockLevels", levelId(db.restaurantId, locId, itemId)))?.qty ?? 0;
    if (out > have + back + 1e-6) throw new JournalError(`«${items.get(itemId)?.name.ar ?? "صنف"}» اتصرف منه بعد الفاتورة في ${locs.get(locId)?.name.ar ?? "المخزن"}، فمينفعش تقل كميته بالتعديل. سجل مرتجع بالفرق.`);
  }
  const at = momentOf(v.date);
  const outMoves = changed.filter((k) => before.get(k)?.qty).map((k) => { const [locId, itemId] = k.split("|"); const loc = locs.get(locId)!; return { itemId, locationId: locId, branchId: loc.branchId, kind: "receive" as const, qty: -before.get(k)!.qty, refType: EDIT_REF, refId: old.id, groupId: old.id, note: `تعديل فاتورة شراء ${old.code}: ${supplier.name}` }; });
  const inMoves = changed.filter((k) => after.get(k)?.qty).map((k) => { const [locId, itemId] = k.split("|"); const loc = locs.get(locId)!; return { itemId, locationId: locId, branchId: loc.branchId, kind: "receive" as const, qty: after.get(k)!.qty, value: after.get(k)!.net, refType: PURCHASE_REF, refId: old.id, groupId: old.id, note: `فاتورة شراء ${old.code} (معدلة): ${supplier.name}`, at }; });
  let variance = 0;
  if (outMoves.length) {
    const moved = await applyMoves(db, outMoves, { items });
    // what left the warehouse at its cost now vs what the invoice had put in: the difference goes to فروق الأسعار
    variance = changed.reduce((a, k) => a + (before.get(k)?.qty ? before.get(k)!.net : 0), 0) + moved.reduce((a, m) => a + m.value, 0);
  }
  if (inMoves.length) await applyMoves(db, inMoves, { items });
  if (changed.length) await Promise.all(lines.map((l, i) => ({ l, net: t.nets[i] })).filter((x) => x.l.type === "item").map(({ l, net }) => { const item = items.get(l.itemId!)!, q = toBaseQty(l.qty, item); const cost = q > 0 ? Math.round(net / q) : 0; return cost > 0 && cost !== item.lastCost ? db.update("stockItems", item.id, { lastCost: cost }) : null; }));
  if (changed.length) await syncBaseCosts(db, basesTouched(lines.filter((l) => l.type === "item").map((l) => l.itemId!), items)).catch(() => undefined);

  // the entry, edited in place: same number, new lines (and the cost difference, if any)
  const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: supplier.id, name: supplier.name, kind: "supplier" });
  const payCur = v.payment === "cash" && v.moneyId ? currencyOf(j.byId.get(v.moneyId), j.settings) : baseOf(j.settings);
  const foreignPay = payCur !== baseOf(j.settings);
  if (foreignPay && splits.length) throw new JournalError("التوزيع على أكتر من طريقة مش متاح مع خزينة بعملة تانية");
  if (foreignPay && !((v.payRate ?? 0) > 0)) throw new JournalError(`اكتب سعر ${payCur}`);
  const accruedId = codeOf(j, "purchases.accrued");
  const pLines = purchaseLines({ lines, discount: v.discount, accruedId, vatInputId: codeOf(j, "vat.input"), creditId: v.payment === "cash" ? v.moneyId! : acc.id, branchId: v.branchId, splits, ...(v.payment === "cash" ? { viaId: acc.id } : {}) })
    .map((l) => (foreignPay && l.account === v.moneyId && l.credit > 0 ? { ...l, fx: fx(payCur, Math.round(l.credit / v.payRate!), v.payRate!) } : l));
  if (variance) {
    const varianceId = codeOf(j, "price.variance");
    pLines.push(...(variance > 0 ? [{ account: accruedId, debit: variance, credit: 0, branchId: v.branchId }, { account: varianceId, debit: 0, credit: variance, branchId: v.branchId }] : [{ account: varianceId, debit: -variance, credit: 0, branchId: v.branchId }, { account: accruedId, debit: 0, credit: -variance, branchId: v.branchId }]));
  }
  const clean = cleanLines(pLines);
  const bad = entryProblem({ date: v.date, lines: clean }, j.byId, j.settings) || cashProblem(clean, j.entries.filter((e) => e.id !== entry.id), j.byId);
  if (bad) throw new JournalError(bad);
  const data: PurchaseData = { supplierId: v.supplierId, invoiceNo: v.invoiceNo.trim(), due: v.due || v.date, payment: v.payment, moneyId: v.payment === "cash" ? v.moneyId : null, ...(splits.length ? { splits } : {}), lines, discount: v.discount, net: t.net, vat: t.vat, total: t.total, entryId: entry.id, note: v.note.trim(), attachments: v.attachments ?? p.attachments ?? [], by: p.by, requestId: p.requestId ?? null, ...(p.drawerMoveId ? { drawerMoveId: p.drawerMoveId } : {}), ...(byReceipt ? { stockBy: "receipt" as const } : {}), ...(p.orderId ? { orderId: p.orderId } : {}) };
  const edit: PurchaseEdit = { at: new Date().toISOString(), by: actor.name, before: { date: old.date, supplier: old.name, invoiceNo: p.invoiceNo, payment: p.payment, total: p.total, lines: p.lines.map((l) => ({ name: l.type === "item" ? items.get(l.itemId!)?.name.ar ?? "صنف" : l.memo || "مصروف", qty: l.qty, price: l.price })) } };
  const memo = `فاتورة شراء ${old.code}${data.invoiceNo ? ` (${data.invoiceNo})` : ""}: ${supplier.name} (معدلة)`;
  await db.update("finEntries", entry.id, { date: v.date, memo, lines: clean, branchId: v.branchId, attachments: data.attachments, meta: { ...entry.meta, supplierId: supplier.id, due: data.due, invoiceNo: data.invoiceNo, edited: (Number((entry.meta as { edited?: number }).edited) || 0) + 1, ...(foreignPay ? { fx: { from: payCur, to: null, rate: v.payRate!, amount: Math.round(t.total / v.payRate!) } } : {}) } });
  if (changed.length) void syncStock(db).catch(() => undefined);
  const saved = await db.update("finDocs", old.id, { name: supplier.name, branchId: v.branchId, date: v.date, data: { ...data, edits: [...(p.edits ?? []), edit] } as unknown as Record<string, unknown> });
  if (byReceipt) {
    const mode = await readBuyStock(db);
    for (const r of (await db.list("stockRequests")).filter((x) => x.kind === "purchase" && x.lines.some((l) => l.invoiceId === old.id))) await stockFromRequest(db, r.id, mode === "invoice" ? "both" : mode);
  }
  return saved;
}


export interface ReturnInput { supplierId: string; date: string; lines: PurchaseLine[]; refund: "credit" | "cash"; moneyId: string | null; note: string; branchId: string | null; ofInvoice?: string | null }
/** مرتجع مشتريات: the goods leave their warehouses and the supplier's balance (or the till) takes the value back. */
export async function postReturn(db: Db, v: ReturnInput, actor: Actor): Promise<FinDoc> {
  const j = await journalContext(db);
  const lines = v.lines.filter((l) => l.itemId);
  const problem = purchaseProblem({ supplierId: v.supplierId, date: v.date, payment: v.refund, moneyId: v.moneyId, lines: lines.map((l) => ({ ...l, type: "item" as const })) }, j.settings);
  if (problem) throw new JournalError(problem);
  const supplier = await db.get("finDocs", v.supplierId);
  if (!supplier || supplier.kind !== SUPPLIER) throw new JournalError("المورد غير موجود");
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const locs = new Map((await db.list("storageLocations")).map((l) => [l.id, l]));
  for (const l of lines) {
    const item = items.get(l.itemId!), loc = locs.get(l.locationId!);
    if (!item || !loc) throw new JournalError("صنف أو مخزن في المرتجع غير موجود");
    const have = (await db.get("stockLevels", levelId(db.restaurantId, loc.id, item.id)))?.qty ?? 0;
    if (toBaseQty(l.qty, item) > have + 1e-6) throw new JournalError(`الكمية المتوفرة من ${item.name.ar} في ${loc.name.ar} أقل من المرتجع`);
  }
  const t = purchaseTotals(lines, 0);
  const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: supplier.id, name: supplier.name, kind: "supplier" });
  const docs = await db.list("finDocs", { where: { kind: PURCHASE_RETURN } });
  const data = { supplierId: v.supplierId, invoiceNo: "", due: v.date, payment: v.refund, moneyId: v.refund === "cash" ? v.moneyId : null, lines, discount: 0, net: t.net, vat: t.vat, total: t.total, entryId: null as string | null, note: v.note.trim(), attachments: [], by: actor.name, ofInvoice: v.ofInvoice ?? null };
  const doc = await db.insert("finDocs", { kind: PURCHASE_RETURN, code: nextNo(docs), name: supplier.name, branchId: v.branchId, status: "posted", date: v.date, data: data as unknown as Record<string, unknown> });
  const moves = await applyMoves(db, lines.map((l) => { const item = items.get(l.itemId!)!, loc = locs.get(l.locationId!)!; return { itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "receive" as const, qty: -toBaseQty(l.qty, item), refType: RETURN_REF, refId: doc.id, groupId: doc.id, note: `مرتجع مشتريات ${doc.code}: ${supplier.name}`, at: momentOf(v.date) }; }), { items });
  await syncStock(db);
  // what the movement's own entry took off stock under the costing method; the warehouse's figure when it was not posted
  const accruedId = codeOf(j, "purchases.accrued");
  const stockEntry = (await db.list("finEntries")).find((e) => e.sourceType === `${STOCK_SOURCE}${RETURN_REF}` && (e.sourceId ?? "").split("#")[0] === doc.id);
  const cost = stockEntry ? stockEntry.lines.filter((l) => l.account === accruedId).reduce((s, l) => s + l.debit - l.credit, 0) : moves.reduce((s, m) => s - m.value, 0);
  const e = await postSystem(db, {
    date: v.date, memo: `مرتجع مشتريات ${doc.code}: ${supplier.name}`, branchId: v.branchId, kind: "auto", sourceType: PURCHASE_RETURN, sourceId: doc.id, meta: { supplierId: supplier.id },
    lines: returnLines({ net: t.net, vat: t.vat, cost, accruedId, vatInputId: codeOf(j, "vat.input"), varianceId: codeOf(j, "price.variance"), debitId: v.refund === "cash" ? v.moneyId! : acc.id }),
  });
  return db.update("finDocs", doc.id, { data: { ...data, entryId: e?.id ?? null } as unknown as Record<string, unknown> });
}

/** سداد لمورد: a payment voucher on the supplier's account, with tax withheld at source and any discount earned. */
export async function paySupplier(db: Db, v: PayInput, actor: Actor): Promise<FinEntry> {
  if (!v.supplierId) throw new JournalError("اختر المورد");
  if (!v.moneyId) throw new JournalError("اختر الخزينة أو البنك");
  if (!(v.amount > 0) && !((v.discount ?? 0) > 0)) throw new JournalError("اكتب المبلغ");
  const supplier = await db.get("finDocs", v.supplierId);
  if (!supplier || supplier.kind !== SUPPLIER) throw new JournalError("المورد غير موجود");
  const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: supplier.id, name: supplier.name, kind: "supplier" });
  const j = await journalContext(db);
  const s = paySplit(v);
  const year = fiscalYear(v.date, j.settings.yearStartMonth);
  const voucherNo = nextVoucherNo(j.entries, "payment", year);
  return submitEntry(db, null, {
    date: v.date, memo: v.memo.trim() || `سداد للمورد ${supplier.name}`, branchId: v.branchId, kind: "payment", sourceType: "voucher", sourceId: `payment:${year}:${voucherNo}`,
    lines: payLines(v, { supplierAccountId: acc.id, withholdId: s.withheld ? codeOf(j, "tax.withholding") : undefined, discountId: s.discount ? codeOf(j, "discount.received") : undefined }),
    meta: { voucherNo, party: supplier.name, method: v.method ?? "", ref: v.ref?.trim() ?? "", supplierId: supplier.id, withheld: s.withheld, discount: s.discount, ...(v.applied?.length ? { applied: v.applied } : {}), ...(v.paidIn ? { paidIn: v.paidIn } : {}) },
  }, actor);
}

/** طلب شراء «تم الشراء» لفاتورة اتسجلت قبل الاستلام (Saqr 2027-01-01): أمين المخزن يوثق استلامه */
async function requestFromInvoice(db: Db, doc: FinDoc, lines: PurchaseLine[], items: Map<string, import("@/data/types").StockItem>, locs: Map<string, import("@/data/types").StorageLocation>, actor: Actor) {
  const all = await db.list("stockRequests", { where: { kind: "purchase" } });
  const by = new Map<string, { itemId: string; qty: number; locationId: string }>();
  for (const l of lines) { const k = l.itemId!; const g = by.get(k); if (g) g.qty += l.qty; else by.set(k, { itemId: k, qty: l.qty, locationId: l.locationId! }); }
  const first = locs.get(lines[0]?.locationId ?? "");
  const now = new Date().toISOString();
  return db.insert("stockRequests", {
    kind: "purchase", number: Math.max(0, ...all.map((r) => r.number)) + 1, at: now, dueDate: doc.date ?? null, branchLocationId: null, branchId: first?.branchId ?? doc.branchId ?? null,
    lines: [...by.values()].map((g) => { const it = items.get(g.itemId)!; return { itemId: g.itemId, name: it.name, qty: Math.round(g.qty * 1000) / 1000, unit: lineUnit(it).label, kind: "raw" as const, locationId: g.locationId, invoiceId: doc.id, stocked: false }; }),
    keeperId: first?.keeperId ?? null, keeperName: "", status: "sent", note: `من فاتورة شراء ${doc.code}: ${doc.name}`, toLocationId: first?.id ?? null, receivedAt: null, sentAt: now,
    history: [{ at: now, by: actor.id ?? null, name: actor.name, action: "invoiced", note: `فاتورة شراء ${doc.code} اتسجلت قبل الاستلام` }],
  });
}
