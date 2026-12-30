/**
 * فاتورة مبيعات للموظفين (Mohammed 2026-11-24): بيع خامات أو منتجات مصنعة من المخزن لموظف بس.
 * الشاشة بتعرض تكلفة الصنف، وسعر البيع بيتكتب بإيد المحاسب. الخروج من المخزن بقيده (تكلفة المبيعات) زي أي بيع،
 * والفاتورة بقيد: من حساب الموظف (بيتخصم من المرتب) أو من الخزينة، إلى حساب الإيراد.
 */
import type { Db } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import { applyMoves, levelId } from "@/modules/inventory/stock";
import { saleSources, type SaleDeduct } from "@/modules/inventory/deduct";
import { explodeContext, explodeLine } from "@/modules/inventory/explode";
import { toBaseQty } from "../lib";
import { cairoDay, JournalError } from "./journal";
import { journalContext, postSystem, type Actor } from "./journalOps";
import { partyAccount } from "./parties";
import { EMPLOYEE, EMPLOYEE_LINK } from "./payroll";
import { SUPPLIER, SUPPLIER_LINK } from "./purchases";
import { CUSTOMER_LINK } from "./customerCredit";
import { syncStock } from "./sync";

export const STAFF_SALE = "staff-sale";
export const STAFF_SALE_REF = "fin_staff_sale";

/**
 * Saqr 2026-12-20: نفس الفاتورة لأي مستفيد: موظف أو مورد أو زبون. الآجل بيتسجل على حساب المستفيد نفسه
 * (سلف الموظف، حساب المورد بيقل اللي علينا له، حساب الزبون تحت العملاء).
 */
export type SaleParty = "employee" | "supplier" | "customer";
export const PARTY_LABEL: Record<SaleParty, string> = { employee: "موظف", supplier: "مورد", customer: "زبون" };
export interface StaffSaleLine { /** صنف بيع من المنيو (Saqr 2026-12-20): المخزن بيطلع بالوصفة من مخازن الفرع */ menuId?: string; itemId: string; locationId: string; /** in the item's line unit (كيلو، كرتونة…) */ qty: number; /** per line unit */ price: Units; /** ضريبة القيمة المضافة، basis points */ vatBp?: number }
export interface StaffSaleInput {
  /** older invoices: employee only */ party?: SaleParty;
  /** the employee (legacy name) or, with party, the supplier/customer id */ employeeId: string;
  date: string; payment: "employee" | "credit" | "cash"; moneyId: string | null; revenueId: string; lines: StaffSaleLine[]; note: string;
  discount?: Units; branchId?: string | null;
}
export interface StaffSaleData extends StaffSaleInput { total: Units; net?: Units; vat?: Units; cost: Units; entryId: string | null; by: string }
export const staffSaleOf = (d: FinDoc) => d.data as unknown as StaffSaleData;
export const partyOf = (v: Pick<StaffSaleInput, "party">): SaleParty => v.party ?? "employee";
export const onAccount = (v: Pick<StaffSaleInput, "payment">) => v.payment !== "cash";

export const saleTotal = (lines: Pick<StaffSaleLine, "qty" | "price">[]) => lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
export function saleTotals(lines: StaffSaleLine[], discount: Units = 0) {
  const gross = saleTotal(lines);
  const vat = lines.reduce((s, l) => s + Math.round((Math.round(l.qty * l.price) * (l.vatBp ?? 0)) / 10000), 0);
  const net = gross - discount;
  return { gross, discount, net, vat, total: net + vat };
}

export function staffSaleProblem(v: StaffSaleInput): string {
  const party = partyOf(v);
  if (!v.employeeId) return party === "employee" && !v.party ? "اختر الموظف (البيع للموظفين بس)" : `اختر ال${PARTY_LABEL[party]}`;
  if (!v.date) return "اختر التاريخ";
  if (!v.lines.length) return "ضيف صنف";
  for (const l of v.lines) {
    if (l.menuId ? false : !l.itemId || !l.locationId) return "اختر الصنف والمخزن في كل سطر";
    if (!(l.qty > 0)) return "اكتب الكمية في كل سطر";
    if (!(l.price > 0)) return "اكتب سعر البيع في كل سطر";
  }
  if (!v.revenueId) return "اختر حساب الإيراد";
  if ((v.discount ?? 0) < 0 || (v.discount ?? 0) > saleTotal(v.lines)) return "الخصم أكبر من قيمة الفاتورة";
  if (v.payment === "cash" && !v.moneyId) return "اختر الخزينة أو البنك";
  return "";
}

const momentOf = (date: string) => (date === cairoDay(new Date().toISOString()) ? undefined : `${date}T10:00:00.000Z`);

export async function postStaffSale(db: Db, v: StaffSaleInput, actor: Actor): Promise<FinDoc> {
  const problem = staffSaleProblem(v);
  if (problem) throw new JournalError(problem);
  const party = partyOf(v);
  let who: { id: string; name: string; branchId: string | null };
  if (party === "customer") {
    const c = await db.get("customers", v.employeeId);
    if (!c) throw new JournalError("الزبون غير موجود");
    who = { id: c.id, name: c.name || c.phone, branchId: null };
  } else {
    const d = await db.get("finDocs", v.employeeId);
    if (!d || d.kind !== (party === "supplier" ? SUPPLIER : EMPLOYEE)) throw new JournalError(`ال${PARTY_LABEL[party]} غير موجود`);
    who = { id: d.id, name: d.name, branchId: d.branchId ?? null };
  }
  const branchId = v.branchId ?? who.branchId;
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const locs = new Map((await db.list("storageLocations")).map((l) => [l.id, l]));
  // nothing leaves a warehouse that does not hold it
  const need = new Map<string, number>();
  const stockLines = v.lines.filter((l) => !l.menuId), menuLines = v.lines.filter((l) => l.menuId);
  for (const l of stockLines) {
    const item = items.get(l.itemId), loc = locs.get(l.locationId);
    if (!item || !loc) throw new JournalError("صنف أو مخزن في الفاتورة غير موجود");
    const k = levelId(db.restaurantId, loc.id, item.id);
    need.set(k, (need.get(k) ?? 0) + toBaseQty(l.qty, item));
  }
  for (const l of stockLines) {
    const item = items.get(l.itemId)!, loc = locs.get(l.locationId)!;
    const k = levelId(db.restaurantId, loc.id, item.id);
    const have = (await db.get("stockLevels", k))?.qty ?? 0;
    if ((need.get(k) ?? 0) > have + 1e-6) throw new JournalError(`الكمية المتوفرة من ${item.name.ar} في ${loc.name.ar} أقل من المطلوب`);
  }
  // أصناف البيع: مكوناتها بالوصفة من مخزن كل مكون في الفرع، زي البيع من الكاشير
  const menuMoves: { itemId: string; locationId: string; branchId: string; qty: number; name: string }[] = [];
  if (menuLines.length) {
    const b = branchId ?? db.branchId;
    if (!b) throw new JournalError("اختر الفرع (أصناف البيع بتطلع من مخازن الفرع)");
    const [menuItems, recipes, modifiers] = await Promise.all([db.list("menuItems"), db.list("recipes"), db.list("modifiers")]);
    const ctx = explodeContext(menuItems, [...items.values()], recipes, modifiers);
    const allLocs = [...locs.values()];
    // نفس قاعدة «خصم البيع» في اعدادات التشغيل ← المخازن (Saqr 2026-12-30)
    const rule = ((await db.list("mfgSettings"))[0]?.lists as { saleDeduct?: SaleDeduct } | undefined)?.saleDeduct;
    const onHand = new Map<string, number>();
    if (rule?.from === "stock") for (const x of await db.list("stockLevels", { where: { branchId: b } })) onHand.set(`${x.locationId}|${x.itemId}`, x.qty);
    for (const l of menuLines) {
      const m = ctx.menuItems.get(l.menuId!);
      if (!m) throw new JournalError("صنف بيع في الفاتورة غير موجود");
      for (const [itemId, qty] of explodeLine({ itemId: m.id, qty: l.qty, modifiers: [] }, ctx))
        for (const [locationId, q] of saleSources(items.get(itemId), itemId, qty, b, allLocs, rule, onHand)) menuMoves.push({ itemId, locationId, branchId: b, qty: q, name: m.name.ar });
    }
  }
  const t = saleTotals(v.lines, v.discount ?? 0);
  const total = t.total;
  const docs = await db.list("finDocs", { where: { kind: STAFF_SALE } });
  const code = String(Math.max(0, ...docs.map((d) => Number(d.code) || 0)) + 1);
  const data: StaffSaleData = { ...v, party, branchId, moneyId: v.payment === "cash" ? v.moneyId : null, note: v.note.trim(), total, net: t.net, vat: t.vat, cost: 0, entryId: null, by: actor.name };
  const doc = await db.insert("finDocs", { kind: STAFF_SALE, code, name: who.name, branchId, status: "posted", date: v.date, data: data as unknown as Record<string, unknown> });
  const memo = `فاتورة مبيعات ${code} لل${PARTY_LABEL[party]} ${who.name}`;
  const moves = await applyMoves(db, [
    ...stockLines.map((l) => { const item = items.get(l.itemId)!, loc = locs.get(l.locationId)!; return { itemId: item.id, locationId: loc.id, branchId: loc.branchId, kind: "sale" as const, qty: -toBaseQty(l.qty, item), refType: STAFF_SALE_REF, refId: doc.id, groupId: doc.id, note: memo, at: momentOf(v.date) }; }),
    ...menuMoves.map((m) => ({ itemId: m.itemId, locationId: m.locationId, branchId: m.branchId, kind: "sale" as const, qty: -m.qty, refType: STAFF_SALE_REF, refId: doc.id, groupId: doc.id, note: `${memo} · ${m.name}`, at: momentOf(v.date) })),
  ], { items });
  await syncStock(db);
  const cost = moves.reduce((s, m) => s - m.value, 0);
  const acc = party === "customer" ? await partyAccount(db, { key: "customers", linkType: CUSTOMER_LINK, linkId: who.id, name: who.name, kind: "customer" })
    : party === "supplier" ? await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: who.id, name: who.name, kind: "supplier" })
      : await partyAccount(db, { key: "staff.advances", linkType: EMPLOYEE_LINK, linkId: who.id, name: who.name, kind: "employee" });
  const j = await journalContext(db);
  const vatId = t.vat ? j.accounts.find((a) => a.code === j.settings.links["vat.output"])?.id : undefined;
  if (t.vat && !vatId) throw new JournalError("ربط الحسابات ناقص: حساب ضريبة المبيعات (vat.output)");
  // نقدي: the party's account is debited and credited the total too, so the invoice shows in its statement
  const lines = [
    { account: acc.id, debit: total, credit: 0 },
    { account: v.revenueId, debit: 0, credit: t.net, branchId },
    ...(t.vat ? [{ account: vatId!, debit: 0, credit: t.vat, branchId }] : []),
    ...(onAccount(v) ? [] : [{ account: acc.id, debit: 0, credit: total }, { account: v.moneyId!, debit: total, credit: 0 }]),
  ];
  const e = await postSystem(db, {
    date: v.date, memo, branchId, kind: "auto", sourceType: STAFF_SALE, sourceId: doc.id, meta: { [party === "employee" ? "employeeId" : `${party}Id`]: who.id, party: who.name },
    lines,
  });
  return db.update("finDocs", doc.id, { data: { ...data, cost, entryId: e?.id ?? null } as unknown as Record<string, unknown> });
}

/* ───────── مرتجع وإلغاء (Saqr 2026-12-20) ───────── */
export const STAFF_SALE_RETURN = "staff-sale-return";
export const STAFF_SALE_RETURN_REF = "fin_staff_sale_return";
export interface SaleReturnInput { ofId: string; date: string; refund: "credit" | "cash"; moneyId: string | null; /** by line index of the invoice, in the line's unit */ lines: { index: number; qty: number }[]; note: string; /** إلغاء: كل الباقي ويتقفل الأصل */ cancel?: boolean }
export interface SaleReturnData extends SaleReturnInput { party: SaleParty; partyId: string; net: Units; vat: Units; total: Units; cost: Units; entryId: string | null; by: string }
export const saleReturnOf = (d: FinDoc) => d.data as unknown as SaleReturnData;

/** what is still returnable of each line of the invoice */
export function returnable(doc: FinDoc, returns: FinDoc[]): number[] {
  const x = staffSaleOf(doc);
  const back = x.lines.map(() => 0);
  for (const r of returns) if (r.kind === STAFF_SALE_RETURN && r.status !== "cancelled" && saleReturnOf(r).ofId === doc.id) for (const l of saleReturnOf(r).lines) back[l.index] = (back[l.index] ?? 0) + l.qty;
  return x.lines.map((l, i) => Math.max(0, Math.round((l.qty - back[i]) * 1000) / 1000));
}

/** money of a part of the invoice: the lines' share after the invoice discount, and their VAT */
export function returnMoney(x: Pick<StaffSaleData, "lines" | "discount">, lines: { index: number; qty: number }[]) {
  const gross = saleTotal(x.lines);
  let g = 0, vat = 0;
  for (const r of lines) {
    const l = x.lines[r.index];
    if (!l || !(l.qty > 0)) continue;
    const part = Math.round(r.qty * l.price);
    g += part;
    vat += Math.round((part * (l.vatBp ?? 0)) / 10000);
  }
  const disc = gross ? Math.round(((x.discount ?? 0) * g) / gross) : 0;
  return { net: g - disc, vat, total: g - disc + vat };
}

export async function returnStaffSale(db: Db, v: SaleReturnInput, actor: Actor): Promise<FinDoc> {
  const doc = await db.get("finDocs", v.ofId);
  if (!doc || doc.kind !== STAFF_SALE) throw new JournalError("الفاتورة غير موجودة");
  if (doc.status === "cancelled") throw new JournalError("الفاتورة ملغاة");
  const x = staffSaleOf(doc);
  const party = partyOf(x);
  const returns = await db.list("finDocs", { where: { kind: STAFF_SALE_RETURN } });
  const left = returnable(doc, returns);
  const lines = (v.cancel ? left.map((qty, index) => ({ index, qty })) : v.lines).filter((l) => l.qty > 0);
  if (!lines.length) throw new JournalError(v.cancel ? "الفاتورة كلها مرتجعة" : "اكتب الكمية المرتجعة");
  for (const l of lines) if (l.qty > (left[l.index] ?? 0) + 1e-6) throw new JournalError("الكمية المرتجعة أكبر من الباقي في الفاتورة");
  const refund = v.cancel ? (onAccount(x) ? "credit" : "cash") : v.refund;
  const moneyId = refund === "cash" ? (v.cancel ? x.moneyId : v.moneyId) : null;
  if (refund === "cash" && !moneyId) throw new JournalError("اختر الخزينة أو البنك");
  const m = returnMoney(x, lines);
  // the stock comes back at what it went out for
  const items = new Map((await db.list("stockItems")).map((i) => [i.id, i]));
  const out = (await db.list("stockMoves", { where: { refType: STAFF_SALE_REF, refId: doc.id } })).filter((mv) => mv.qty < 0);
  const memoOf = (d: FinDoc) => `فاتورة مبيعات ${d.code} لل${PARTY_LABEL[party]} ${d.name}`;
  const base = memoOf(doc);
  const inputs: { itemId: string; locationId: string; branchId: string; qty: number; value: number }[] = [];
  const share = (mv: typeof out[number], qty: number) => ({ itemId: mv.itemId, locationId: mv.locationId, branchId: mv.branchId, qty, value: Math.round((-mv.value / -mv.qty) * qty) });
  for (const r of lines) {
    const l = x.lines[r.index];
    const ratio = r.qty / l.qty;
    if (l.menuId) {
      const note = `${base} · ${(await db.get("menuItems", l.menuId))?.name.ar ?? ""}`;
      for (const mv of out.filter((y) => y.note === note)) inputs.push(share(mv, Math.round(-mv.qty * ratio * 1000) / 1000));
    } else {
      const item = items.get(l.itemId);
      let need = item ? toBaseQty(r.qty, item) : 0;
      for (const mv of out.filter((y) => y.itemId === l.itemId && y.locationId === l.locationId && y.note === base)) { if (need <= 1e-9) break; const q = Math.min(need, -mv.qty); inputs.push(share(mv, q)); need -= q; }
    }
  }
  const all = await db.list("finDocs", { where: { kind: STAFF_SALE_RETURN } });
  const code = String(Math.max(0, ...all.map((d) => Number(d.code) || 0)) + 1);
  const data: SaleReturnData = { ...v, lines, refund, moneyId, party, partyId: x.employeeId, note: v.note.trim(), net: m.net, vat: m.vat, total: m.total, cost: 0, entryId: null, by: actor.name };
  const ret = await db.insert("finDocs", { kind: STAFF_SALE_RETURN, code, name: doc.name, branchId: doc.branchId, status: "posted", date: v.date, data: data as unknown as Record<string, unknown> });
  const memo = `${v.cancel ? "إلغاء" : "مرتجع"} ${code} من فاتورة مبيعات ${doc.code} لل${PARTY_LABEL[party]} ${doc.name}`;
  const moves = inputs.length ? await applyMoves(db, inputs.filter((i) => i.qty > 0).map((i) => ({ ...i, kind: "sale_reversal" as const, refType: STAFF_SALE_RETURN_REF, refId: ret.id, groupId: ret.id, note: memo, at: momentOf(v.date) })), { items }) : [];
  await syncStock(db);
  const cost = moves.reduce((s, mv) => s + mv.value, 0);
  const j = await journalContext(db);
  const entry = x.entryId ? j.entries.find((e) => e.id === x.entryId) : undefined;
  // the same accounts the invoice used
  const accId = entry?.lines[0]?.account;
  const revenueId = x.revenueId;
  const vatId = m.vat ? entry?.lines.find((l) => l.account !== accId && l.account !== revenueId && l.credit > 0)?.account ?? j.accounts.find((a) => a.code === j.settings.links["vat.output"])?.id : undefined;
  if (!accId) throw new JournalError("قيد الفاتورة الأصلية مش موجود");
  const jl = [
    { account: revenueId, debit: m.net, credit: 0, branchId: doc.branchId },
    ...(m.vat && vatId ? [{ account: vatId, debit: m.vat, credit: 0, branchId: doc.branchId }] : []),
    { account: accId, debit: 0, credit: m.total },
    ...(refund === "cash" ? [{ account: accId, debit: m.total, credit: 0 }, { account: moneyId!, debit: 0, credit: m.total }] : []),
  ];
  const e = await postSystem(db, { date: v.date, memo, branchId: doc.branchId, kind: "auto", sourceType: STAFF_SALE_RETURN, sourceId: ret.id, meta: { ofInvoice: doc.id, party: doc.name }, lines: jl });
  if (v.cancel) await db.update("finDocs", doc.id, { status: "cancelled" });
  await db.audit(v.cancel ? "finance.saleCancel" : "finance.saleReturn", "finDocs", doc.id, { returnId: ret.id, total: m.total });
  return db.update("finDocs", ret.id, { data: { ...data, cost, entryId: e?.id ?? null } as unknown as Record<string, unknown> });
}
