/**
 * تسويات الشركات (Saqr 2026-12-11): the orders of a company in a period (for the expected commission and the statement
 * matching), and the one-click entry of a payout / collection:
 *  - تطبيق: Dr البنك (الصافي) / Dr عمولة X (+ ضريبة العمولة على ضريبة المدخلات) / Dr خصومات X / Cr مستحقات X
 *  - شركة توصيل: Dr الخزينة أو البنك (اللي ورّدوه) / Dr مصروف توصيل X (رسومهم لو بتتخصم) / Cr مستحقات X
 */
import type { Db } from "@/data/hooks";
import type { FinLine } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import { uuid } from "@/lib/id";
import { journalContext, postSystem } from "../finance/journalOps";
import { linkedAccount } from "../finance/sales";
import type { Partner } from "./model";

export const SETTLE_SRC = "partner-settle";

const cairoDay = (iso: string) => new Date(Date.parse(iso) + 2 * 3_600_000).toISOString().slice(0, 10);
const startOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 2 * 3_600_000).toISOString();

export interface PartnerOrder { orderId: string; code: string; number: number; day: string; total: number; deliveryFee: number; feeAtTill?: number }

/** طلبات الشركة في الفترة: تطبيق = طلبات قناته، شركة توصيل = الطلبات اللي اتسلمت لها */
export async function partnerOrders(db: Db, p: Partner, from: string, to: string): Promise<PartnerOrder[]> {
  const rows = await db.list("orders", { gte: { createdAt: startOf(from) }, lte: { createdAt: startOf(addDay(to)) } });
  const mine = rows.filter((o) => o.status !== "void" && (p.kind === "app" ? !!p.channelId && o.channelId === p.channelId : !!p.deliveryMethodId && o.delivery?.providerId === p.deliveryMethodId));
  const checkIds = [...new Set(mine.map((o) => o.checkId).filter((x): x is string => !!x))];
  const checks = checkIds.length ? await db.list("checks", { where: { id: checkIds } }) : [];
  const byId = new Map(checks.map((c) => [c.id, c]));
  return mine.map((o) => {
    const c = o.checkId ? byId.get(o.checkId) : undefined;
    return { orderId: o.id, code: (o.externalRef ?? "").trim() || String(o.number), number: o.number, day: cairoDay(o.createdAt), total: c?.status === "void" ? 0 : c?.total ?? 0, deliveryFee: o.deliveryFee ?? 0, feeAtTill: o.delivery?.feeAtTill ?? 0 };
  }).sort((a, b) => a.day.localeCompare(b.day) || a.number - b.number);
}

function addDay(day: string) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

export interface SettleInput {
  date: string;
  /** الحساب اللي الفلوس دخلته (بنك / خزينة) */
  moneyId: string;
  /** اللي وصل فعلاً */
  received: Units;
  commission: Units;
  vat: Units;
  discounts: Units;
  /** رسوم شركة التوصيل اللي اتخصمت */
  fees: Units;
  note: string;
  branchId: string | null;
}

/** المبلغ اللي بيتشال من مديونية الشركة = اللي وصل + كل اللي اتخصم */
export const settledTotal = (x: Pick<SettleInput, "received" | "commission" | "vat" | "discounts" | "fees">) => (x.received + x.commission + x.vat + x.discounts + x.fees) as Units;

export async function recordSettlement(db: Db, p: Partner, x: SettleInput): Promise<void> {
  if (!p.receivableId) throw new Error("الشركة مالهاش حساب مستحقات: فعّلها الأول");
  if (!x.moneyId && x.received > 0) throw new Error("اختار الحساب اللي الفلوس دخلته");
  const total = settledTotal(x);
  if (total <= 0) throw new Error("اكتب المبلغ");
  const j = await journalContext(db);
  const memo = `${p.kind === "app" ? "تحويل" : "توريد"} ${p.name}${x.note.trim() ? `: ${x.note.trim()}` : ""}`.slice(0, 480);
  const vatAcc = x.vat > 0 ? (() => { try { return linkedAccount(j, "vat.input"); } catch { return p.commissionId ?? ""; } })() : "";
  const L = (account: string | null | undefined, debit: number, credit: number): FinLine | null => (account && (debit || credit) ? { account, debit: debit as Units, credit: credit as Units, memo } : null);
  const lines = [
    L(x.moneyId, x.received, 0),
    L(p.commissionId ?? p.expenseId, x.commission, 0),
    L(vatAcc, x.vat, 0),
    L(p.discountId ?? p.commissionId, x.discounts, 0),
    L(p.expenseId ?? p.commissionId, x.fees, 0),
    L(p.receivableId, 0, total),
  ].filter((l): l is FinLine => !!l);
  if (lines.some((l) => !j.byId.has(l.account))) throw new Error("فيه حساب من حسابات الشركة مش موجود في شجرة الحسابات");
  const e = await postSystem(db, { date: x.date, memo, lines, branchId: x.branchId, kind: "auto", sourceType: SETTLE_SRC, sourceId: `${p.id}:${uuid()}`, meta: { partnerId: p.id } }, j);
  if (!e) throw new Error("القيد ما اتعملش");
  void db.audit("partner.settle", "finEntries", e.id, { partner: p.name, total });
}
