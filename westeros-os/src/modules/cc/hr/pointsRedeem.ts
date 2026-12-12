/**
 * تحويل النقاط لكارت هدية (Mohammed 2026-12-12): رصيد الموظف = نقاط الشهور اللي اتقفلت (فوق البداية) ناقص اللي حوّله.
 * الموظف بيطلب من «نقاطي» (staff_requests kind 'redeem')، والكاشير بيصدر الكارت من «كارت هدية» بنفس كروت الهدايا
 * بتاعة الزباين، ومن غير فلوس في الدرج: بيترحّل من «حوافز ومكافآت» لـ«كروت هدايا مستحقة».
 */
import type { Db } from "@/data/hooks";
import type { GiftCard, StaffRequest } from "@/data/types";
import type { HrDoc } from "@/data/hrDocTypes";
import { giftCardCode } from "@/lib/promo";
import { major, roundMinor, type Units } from "@/lib/money";
import { nowIso } from "@/lib/time";

export const REDEEM = "redeem" as const;
export const POINTS_NOTE = "points:";
export interface RedeemData { name: string; pts: number; pointValue: number; cardId?: string | null; cardCode?: string | null; issuedBy?: string | null; issuedAt?: string | null }
export const redeemOf = (r: Pick<StaffRequest, "data">) => r.data as unknown as RedeemData;

export function pointsBalance(bank: HrDoc[], redeems: StaffRequest[], memberId: string): number {
  const earned = bank.filter((b) => b.memberId === memberId && b.status !== "cancelled").reduce((a, b) => a + Number((b.data as { pts?: number }).pts ?? 0), 0);
  const spent = redeems.filter((r) => r.memberId === memberId && r.kind === REDEEM && r.status !== "cancelled" && r.status !== "declined").reduce((a, r) => a + redeemOf(r).pts, 0);
  return earned - spent;
}

export async function askRedeem(db: Db, x: { memberId: string; branchId: string | null; name: string; pts: number; pointValue: number }): Promise<StaffRequest> {
  return db.insert("staffRequests", { kind: REDEEM, memberId: x.memberId, checkId: null, branchId: x.branchId, status: "pending", amount: major(x.pts * x.pointValue), data: { name: x.name, pts: x.pts, pointValue: x.pointValue } as unknown as Record<string, unknown>, createdBy: db.actorId } as never);
}

/** the cashier issues the card: same gift cards as the customers', no cash in the drawer */
export async function issueRedeem(db: Db, r: StaffRequest, by: string): Promise<GiftCard> {
  const fresh = await db.get("staffRequests", r.id);
  if (!fresh || fresh.status !== "pending") throw new Error("الطلب ده اتصرف أو اتلغى");
  const d = redeemOf(fresh);
  const amount = roundMinor(fresh.amount as Units);
  const card = await db.insert("giftCards", {
    code: giftCardCode(), initial: amount, balance: amount, status: "active", expiresAt: null,
    purchaser: { name: "مكافأة نقاط الموظفين", phone: "" }, recipient: { name: d.name, phone: "", message: `${d.pts} نقطة` }, soldVia: "pos", soldBy: db.actorId, paymentRef: null, customerId: null,
  });
  await db.insert("giftCardTxns", { giftCardId: card.id, kind: "issue", amount, balanceAfter: amount, checkId: null, paymentId: null, actorId: db.actorId, note: `${POINTS_NOTE}${r.id}` });
  await db.update("staffRequests", r.id, { status: "used", data: { ...fresh.data, cardId: card.id, cardCode: card.code, issuedBy: by, issuedAt: nowIso() } });
  return card;
}
