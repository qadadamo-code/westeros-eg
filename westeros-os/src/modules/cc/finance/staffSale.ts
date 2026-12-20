/**
 * فاتورة مبيعات للموظفين (Mohammed 2026-11-24): بيع خامات أو منتجات مصنعة من المخزن لموظف بس.
 * الشاشة بتعرض تكلفة الصنف، وسعر البيع بيتكتب بإيد المحاسب. الخروج من المخزن بقيده (تكلفة المبيعات) زي أي بيع،
 * والفاتورة بقيد: من حساب الموظف (بيتخصم من المرتب) أو من الخزينة، إلى حساب الإيراد.
 */
import type { Db } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import { applyMoves, homeLocation, levelId } from "@/modules/inventory/stock";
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
    for (const l of menuLines) {
      const m = ctx.menuItems.get(l.menuId!);
      if (!m) throw new JournalError("صنف بيع في الفاتورة غير موجود");
      for (const [itemId, qty] of explodeLine({ itemId: m.id, qty: l.qty, modifiers: [] }, ctx)) {
        const loc = homeLocation(items.get(itemId), b, allLocs);
        if (loc) menuMoves.push({ itemId, locationId: loc.id, branchId: b, qty, name: m.name.ar });
      }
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
