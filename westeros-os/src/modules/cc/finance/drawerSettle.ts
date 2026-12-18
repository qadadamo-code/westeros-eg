/**
 * مدفوعات بدون فاتورة/سند (Saqr 2026-12-10): صرف درج الكاشير بيترحّل على «مدفوعات درج الكاشير تحت التسوية»، والإيداع على
 * «إيداعات درج الكاشير تحت التسوية»، وكل حركة تفضل معلقة لحد ما يتسجل لها مقابل بنفس المبلغ:
 *  - صرف: فاتورة شراء مدفوعة «من درج الكاشير» أو سند صرف مصروف (من حساب التسوية للمصروف)،
 *  - إيداع: سند قبض (من حساب الإيداعات للحساب اللي جت منه الفلوس).
 * The drawer move's own entry (posSync DRAWER_SRC) is the list; a voucher is an entry with sourceType DRAWER_SETTLE and
 * sourceId = the move, an invoice is a فاتورة شراء whose data carries drawerMoveId.
 */
import type { Db } from "@/data/hooks";
import type { FinDoc, FinEntry } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import { fiscalYear, JournalError } from "./journal";
import { journalContext, postSystem, type Actor } from "./journalOps";
import { DRAWER_SRC } from "./posSync";
import { PURCHASE, SUPPLIER, SUPPLIER_LINK } from "./purchases";
import { partyAccount } from "./parties";
import { nextVoucherNo, voucherLines, voucherProblem, type VoucherInput } from "./treasury";
import { linkedAccount } from "./sales";

export const DRAWER_SETTLE = "drawer-settle";

export interface DrawerMoveRow {
  /** the cash movement's id */
  id: string;
  kind: "in" | "out";
  amount: Units;
  date: string;
  memo: string;
  branchId: string | null;
  shiftId: string | null;
  entry: FinEntry;
  settled: { by: "invoice"; doc: FinDoc } | { by: "voucher"; entry: FinEntry } | null;
}

type Accts = { pending: string | null; deposits: string | null };

/** every posted drawer move with what settled it, newest first */
export function drawerMoves(entries: FinEntry[], docs: FinDoc[], acc: Accts): DrawerMoveRow[] {
  const vouchers = new Map<string, FinEntry>();
  for (const e of entries) if (e.sourceType === DRAWER_SETTLE && e.status === "posted" && !e.reversedBy && e.sourceId) vouchers.set(e.sourceId, e);
  const invoices = new Map<string, FinDoc>();
  for (const d of docs) { const m = d.kind === PURCHASE ? (d.data as { drawerMoveId?: string | null }).drawerMoveId : null; if (m) invoices.set(m, d); }
  const out: DrawerMoveRow[] = [];
  for (const e of entries) {
    if (e.sourceType !== DRAWER_SRC || e.status !== "posted" || e.reversedBy || !e.sourceId) continue;
    const pend = e.lines.find((l) => l.account === acc.pending && l.debit > 0);
    const dep = e.lines.find((l) => l.account === acc.deposits && l.credit > 0);
    const kind = pend ? "out" : dep ? "in" : null;
    if (!kind) continue;
    const inv = invoices.get(e.sourceId), v = vouchers.get(e.sourceId);
    out.push({
      id: e.sourceId, kind, amount: (pend ? pend.debit : dep!.credit) as Units, date: e.date, memo: e.memo, branchId: e.branchId,
      shiftId: (e.meta as { shiftId?: string }).shiftId ?? null, entry: e,
      settled: inv ? { by: "invoice", doc: inv } : v ? { by: "voucher", entry: v } : null,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.entry.no - a.entry.no);
}

/** whether the move already has an invoice or a voucher (checked again right before saving) */
export async function drawerMoveSettled(db: Db, moveId: string): Promise<boolean> {
  const [entries, docs] = await Promise.all([db.list("finEntries", { where: { sourceType: DRAWER_SETTLE, sourceId: moveId } }), db.list("finDocs", { where: { kind: PURCHASE } })]);
  return entries.some((e) => e.status === "posted" && !e.reversedBy) || docs.some((d) => (d.data as { drawerMoveId?: string | null }).drawerMoveId === moveId);
}

/**
 * سند صرف مصروف (صرف) أو سند قبض (إيداع) بنفس مبلغ الحركة: صرف = مدين الحساب المختار، دائن مدفوعات الدرج تحت التسوية؛
 * إيداع = مدين إيداعات الدرج تحت التسوية، دائن الحساب المختار.
 */
export async function settleDrawerMove(db: Db, row: Pick<DrawerMoveRow, "id" | "kind" | "amount" | "branchId" | "shiftId">, v: { accountId: string; date: string; memo: string; centreId?: string | null }, actor: Actor): Promise<FinEntry> {
  if (!v.accountId) throw new JournalError("اختر الحساب");
  if (await drawerMoveSettled(db, row.id)) throw new JournalError("الحركة دي اتسجل لها فاتورة أو سند قبل كده");
  const j = await journalContext(db);
  const clearing = linkedAccount(j, row.kind === "out" ? "drawer.pending" : "drawer.in");
  if (v.accountId === clearing) throw new JournalError("اختر حساب غير حساب التسوية نفسه");
  const memo = (v.memo.trim() || (row.kind === "out" ? "سند صرف مصروف من درج الكاشير" : "سند قبض لإيداع في درج الكاشير"));
  const b = { branchId: row.branchId, centreId: v.centreId || null };
  const lines = row.kind === "out"
    ? [{ account: v.accountId, debit: row.amount, credit: 0 as Units, memo, ...b }, { account: clearing, debit: 0 as Units, credit: row.amount, memo, ...b }]
    : [{ account: clearing, debit: row.amount, credit: 0 as Units, memo, ...b }, { account: v.accountId, debit: 0 as Units, credit: row.amount, memo, ...b }];
  const e = await postSystem(db, { date: v.date, memo, lines, branchId: row.branchId, kind: row.kind === "out" ? "expense" : "receipt", sourceType: DRAWER_SETTLE, sourceId: row.id, meta: { drawerMoveId: row.id, shiftId: row.shiftId, by: actor.name } }, j);
  if (!e) throw new JournalError("المبلغ صفر");
  return e;
}

/**
 * فاتورة مصروف لصرف من درج الكاشير (Saqr 2026-12-18): نفس شاشة المصروف (بنود، ضريبة، مستفيد/مورد، مرفقات)، والدفع
 * من «مدفوعات درج الكاشير تحت التسوية» بنفس مبلغ الحركة بالظبط، فالحركة تبقى متسوية.
 */
export async function settleDrawerExpense(db: Db, row: Pick<DrawerMoveRow, "id" | "kind" | "amount" | "branchId" | "shiftId">, v: Omit<VoucherInput, "type" | "moneyId" | "creditId" | "splits" | "fx">, actor: Actor): Promise<FinEntry> {
  if (row.kind !== "out") throw new JournalError("فاتورة المصروف لصرف من الدرج بس");
  if (await drawerMoveSettled(db, row.id)) throw new JournalError("الحركة دي اتسجل لها فاتورة أو سند قبل كده");
  const j = await journalContext(db);
  const clearing = linkedAccount(j, "drawer.pending");
  let input: VoucherInput = { ...v, type: "expense", moneyId: clearing };
  if (v.supplierId) {
    const s = await db.get("finDocs", v.supplierId);
    if (!s || s.kind !== SUPPLIER) throw new JournalError("المورد غير موجود");
    const acc = await partyAccount(db, { key: "suppliers", linkType: SUPPLIER_LINK, linkId: s.id, name: s.name, kind: "supplier" });
    input = { ...input, party: v.party.trim() || s.name, partyAccountId: acc.id };
  }
  const problem = voucherProblem(input);
  if (problem) throw new JournalError(problem);
  if (input.amount + (input.vat ?? 0) !== row.amount) throw new JournalError("إجمالي المصروف لازم يساوي مبلغ الصرف من الدرج");
  const vat = j.accounts.find((a) => a.code === j.settings.links["vat.input"]);
  if (input.vat && !vat) throw new JournalError("حساب ضريبة المدخلات غير موجود في ربط الحسابات");
  const year = fiscalYear(input.date, j.settings.yearStartMonth);
  const voucherNo = nextVoucherNo(j.entries, "expense", year);
  const what = j.byId.get(input.otherId)?.name.ar ?? "مصروف";
  const memo = input.memo.trim() || `${what}${input.party.trim() ? `: ${input.party.trim()}` : ""} (من درج الكاشير)`;
  const lines = voucherLines(input, vat?.id).map((l) => ({ ...l, branchId: l.branchId ?? row.branchId }));
  const e = await postSystem(db, {
    date: input.date, memo, lines, branchId: input.branchId ?? row.branchId, kind: "expense", attachments: input.attachments ?? [], sourceType: DRAWER_SETTLE, sourceId: row.id,
    meta: { voucherNo, party: input.party.trim(), ...(input.supplierId ? { supplierId: input.supplierId } : {}), method: "درج الكاشير", ref: input.ref?.trim() ?? "", drawerMoveId: row.id, shiftId: row.shiftId, by: actor.name },
  }, j);
  if (!e) throw new JournalError("المبلغ صفر");
  return e;
}
