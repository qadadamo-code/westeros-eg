/**
 * عروض الأسعار وأوامر الشراء (Saqr 2027-01-01):
 *   عرض سعر  المورد، الخامات وسعر الوحدة، لحد إمتى صالح، وصورة العرض. بيتقارن بين الموردين لكل خامة.
 *   أمر شراء  من عرض (أو جديد): الكميات، المخزن، ميعاد توريد كل خامة. العربون سند صرف للمورد (دفعة مقدمة) مربوط بالأمر،
 *            وكل توريد فاتورة شراء على الأمر بتنخصم من رصيد المورد. الأمر بيبين كم وصل وكم باقي.
 * محفوظين في finDocs (من غير جداول جديدة).
 */
import type { Db } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import { JournalError } from "./journal";
import { PURCHASE, purchaseOf } from "./purchases";

export const QUOTE = "purchase_quote";
export const ORDER = "purchase_order";

export interface QuoteLine { itemId: string; /** سعر الوحدة (وحدة الطلب) بالقروش */ price: number; qty?: number | null }
export interface QuoteData { supplierId: string; lines: QuoteLine[]; validUntil: string; note: string; attachments: { name: string; url: string }[]; requestId: string | null; by: string }
export interface OrderLine { itemId: string; qty: number; price: number; locationId: string; due: string }
export interface OrderData { supplierId: string; quoteId: string | null; requestId: string | null; lines: OrderLine[]; deposits: { entryId: string; amount: number; date: string }[]; note: string; by: string }

export const quoteOf = (d: FinDoc) => d.data as unknown as QuoteData;
export const orderOf = (d: FinDoc) => d.data as unknown as OrderData;
export const orderTotal = (o: OrderData) => o.lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0);
export const depositTotal = (o: OrderData) => o.deposits.reduce((a, x) => a + x.amount, 0);

/** the quote's state on a day: ordered and rejected stay, an open one past its date is expired */
export function quoteState(d: FinDoc, day: string): "open" | "expired" | "ordered" | "rejected" {
  if (d.status === "ordered" || d.status === "rejected") return d.status;
  const q = quoteOf(d);
  return q.validUntil && q.validUntil < day ? "expired" : "open";
}
export const QUOTE_STATE: Record<ReturnType<typeof quoteState>, { ar: string; tone: "ok" | "neutral" | "brass" | "danger" }> = {
  open: { ar: "ساري", tone: "ok" }, expired: { ar: "منتهي", tone: "neutral" }, ordered: { ar: "اتعمل له أمر شراء", tone: "brass" }, rejected: { ar: "مرفوض", tone: "danger" },
};

/** كم وصل من كل خامة: فواتير الشراء المسجلة على الأمر */
export function delivered(orderId: string, docs: FinDoc[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of docs) {
    if (d.kind !== PURCHASE || d.status === "cancelled" || (d.data as { orderId?: string }).orderId !== orderId) continue;
    for (const l of purchaseOf(d).lines) if (l.type === "item" && l.itemId) m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.qty);
  }
  return m;
}
export function remaining(o: OrderData, got: Map<string, number>) {
  return o.lines.map((l) => ({ ...l, got: got.get(l.itemId) ?? 0, left: Math.max(0, Math.round((l.qty - (got.get(l.itemId) ?? 0)) * 1000) / 1000) }));
}
export const orderInvoices = (orderId: string, docs: FinDoc[]) => docs.filter((d) => d.kind === PURCHASE && d.status !== "cancelled" && (d.data as { orderId?: string }).orderId === orderId);

const nextNo = (docs: FinDoc[]) => String(Math.max(0, ...docs.map((d) => Number(d.code) || 0)) + 1);

export async function saveQuote(db: Db, row: FinDoc | null, v: Omit<QuoteData, "by">, by: string): Promise<FinDoc> {
  const supplier = await db.get("finDocs", v.supplierId);
  if (!supplier) throw new JournalError("اختر المورد");
  const lines = v.lines.filter((l) => l.itemId && l.price > 0);
  if (!lines.length) throw new JournalError("أضف خامة بسعرها");
  if (!v.validUntil) throw new JournalError("اكتب العرض صالح لحد إمتى");
  const data: QuoteData = { ...v, lines, by: row ? quoteOf(row).by : by };
  if (row) return db.update("finDocs", row.id, { name: supplier.name, data: data as unknown as Record<string, unknown> });
  const all = await db.list("finDocs", { where: { kind: QUOTE } });
  return db.insert("finDocs", { kind: QUOTE, code: nextNo(all), name: supplier.name, branchId: null, status: "open", date: new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }), data: data as unknown as Record<string, unknown> });
}

export async function saveOrder(db: Db, row: FinDoc | null, v: Omit<OrderData, "by" | "deposits">, by: string, branchId: string | null): Promise<FinDoc> {
  const supplier = await db.get("finDocs", v.supplierId);
  if (!supplier) throw new JournalError("اختر المورد");
  const lines = v.lines.filter((l) => l.itemId && l.qty > 0);
  if (!lines.length) throw new JournalError("أضف خامة بكميتها");
  if (lines.some((l) => !l.locationId)) throw new JournalError("اختر المخزن لكل خامة");
  if (row) return db.update("finDocs", row.id, { name: supplier.name, branchId, data: { ...row.data, ...v, lines } as unknown as Record<string, unknown> });
  const all = await db.list("finDocs", { where: { kind: ORDER } });
  const doc = await db.insert("finDocs", { kind: ORDER, code: nextNo(all), name: supplier.name, branchId, status: "open", date: new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }), data: { ...v, lines, deposits: [], by } as unknown as Record<string, unknown> });
  if (v.quoteId) await db.update("finDocs", v.quoteId, { status: "ordered" });
  return doc;
}

export async function addDeposit(db: Db, orderId: string, dep: { entryId: string; amount: number; date: string }) {
  const o = await db.get("finDocs", orderId);
  if (!o) return null;
  return db.update("finDocs", orderId, { data: { ...o.data, deposits: [...orderOf(o).deposits, dep] } });
}

/** closes the order when everything arrived (called after an invoice on it) */
export async function settleOrder(db: Db, orderId: string) {
  const o = await db.get("finDocs", orderId);
  if (!o || o.status !== "open") return;
  const docs = await db.list("finDocs", { where: { kind: PURCHASE } });
  if (remaining(orderOf(o), delivered(orderId, docs)).every((l) => l.left <= 0)) await db.update("finDocs", orderId, { status: "done" });
}
