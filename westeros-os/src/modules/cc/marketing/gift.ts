/**
 * كروت الهدايا في الكاشير (التسويق، المرحلة الأولى، 2026-12-11). Selling a card is not a sale: it is money owed to the
 * card's holder («كروت هدايا مستحقة»), spent later as a payment at the till.
 *  - كاش: a paid-in on the shift's drawer with reason «بيع كارت هدية <الكود>», so the drawer count expects it, and
 *    posSync books it on the liability instead of «إيداعات درج الكاشير».
 *  - طريقة دفع تانية (فيزا، محفظة…): the issue's note is `pm:<pay method id>` and posSync books it from that
 *    method's account to the liability.
 * Paying a bill with a card (tender gift_card) posts against the liability too (posSync METHOD_KEY).
 */
import type { Db } from "@/data/hooks";
import type { GiftCard, Shift } from "@/data/types";
import { giftCardCode, GiftCardError } from "@/lib/promo";
import { roundMinor, type Units } from "@/lib/money";
import { cashMove } from "@/modules/pos/sale";
import { GIFT_REASON } from "../finance/posSync";

export interface GiftSale {
  amount: Units;
  /** "cash" or the id of a sales pay method */
  how: string;
  shift: Shift | null;
  buyer: { name: string; phone: string } | null;
  recipient: { name: string; phone: string; message: string } | null;
  /** صلاحية الكارت بالأيام (0 = مفتوح) */
  days: number;
}

export async function sellGiftCardAtTill(db: Db, x: GiftSale): Promise<GiftCard> {
  if (x.amount <= 0) throw new GiftCardError("bad_amount");
  if (x.how === "cash" && !x.shift) throw new Error("افتح وردية الأول عشان الكاش يدخل الدرج");
  const amount = roundMinor(x.amount);
  const card = await db.insert("giftCards", {
    code: giftCardCode(), initial: amount, balance: amount, status: "active",
    expiresAt: x.days > 0 ? new Date(Date.now() + x.days * 86_400_000).toISOString() : null,
    purchaser: x.buyer, recipient: x.recipient, soldVia: "pos", soldBy: db.actorId, paymentRef: null, customerId: null,
  });
  await db.insert("giftCardTxns", { giftCardId: card.id, kind: "issue", amount, balanceAfter: amount, checkId: null, paymentId: null, actorId: db.actorId, note: x.how === "cash" ? "cash" : `pm:${x.how}` });
  if (x.how === "cash" && x.shift) await cashMove(db, x.shift, "in", amount, `${GIFT_REASON} ${card.code}`, null);
  await db.audit("giftcard.sell", "giftCards", card.id, { amount, how: x.how });
  return card;
}

/** what is still owed on the cards: the balance of the active, unexpired ones */
export const outstanding = (cards: Pick<GiftCard, "balance" | "status" | "expiresAt">[], now = Date.now()) =>
  cards.filter((c) => c.status === "active" && (!c.expiresAt || Date.parse(c.expiresAt) > now)).reduce((t, c) => t + c.balance, 0);
