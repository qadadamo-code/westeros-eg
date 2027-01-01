/**
 * عمولة الدفع (Saqr 2027-01-01): لما ندفع من إنستاباي أو فودافون كاش أو البنك والجهة تخصم عمولة.
 * كارت الحساب بيحدد القاعدة (نسبة + حد أدنى + حد أقصى أو مبلغ ثابت)، وأي شاشة دفع بتطلع خانة «العمولة المخصومة»
 * معبّاة لحالها وبتتعدل. القيد: مدين «عمولات بنوك وفيزا»، دائن نفس الحساب، والمورد/المصروف بالمبلغ الأصلي.
 */
import { useEffect, useMemo, useState } from "react";
import type { FinSettingsData } from "@/data/financeTypes";
import type { Db } from "@/data/hooks";
import { postSystem } from "./journalOps";
import { Input } from "@/ui";
import { fmt, fromText, toText } from "./ui";
import type { Fin } from "./useFinance";

export type PayFee = NonNullable<FinSettingsData["payFees"]>[string];
export const hasFee = (r: PayFee | null | undefined): r is PayFee => !!r && (r.pct > 0 || r.fixed > 0 || r.min > 0);
export const feeRuleOf = (s: Pick<FinSettingsData, "payFees">, id: string | null | undefined): PayFee | null => (id && hasFee(s.payFees?.[id]) ? s.payFees![id] : null);

/** the fee for paying `amount` (Units) from an account with rule r */
export function feeFor(r: PayFee | null | undefined, amount: number): number {
  if (!hasFee(r) || !(amount > 0)) return 0;
  let f = (r.fixed || 0) + Math.round((amount * (r.pct || 0)) / 100);
  if (r.min > 0 && f < r.min) f = r.min;
  if (r.max > 0 && f > r.max) f = r.max;
  return Math.max(0, Math.round(f));
}

export const ruleText = (r: PayFee) => [r.pct ? `${r.pct}%` : "", r.fixed ? `${fmt(r.fixed as never)} ثابت` : "", r.min ? `أدنى ${fmt(r.min as never)}` : "", r.max ? `أقصى ${fmt(r.max as never)}` : ""].filter(Boolean).join(" · ");

export function feeAccountId(fin: Fin): string {
  return fin.accounts.find((a) => a.code === fin.settings.links["exp.bankfees"] && a.postable)?.id ?? "";
}

/** خانة «العمولة المخصومة»: shows only when the paying account has a fee rule; auto until the user types. */
export function usePayFee(fin: Fin, moneyId: string | null | undefined, amount: number, opts: { off?: boolean } = {}) {
  const rule = opts.off ? null : feeRuleOf(fin.settings, moneyId);
  const feeId = useMemo(() => feeAccountId(fin), [fin.accounts, fin.settings.links]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typed, setTyped] = useState<string | null>(null);
  useEffect(() => { setTyped(null); }, [moneyId]);
  const auto = feeFor(rule, amount);
  const fee = rule && feeId ? (typed != null ? Math.max(0, fromText(typed)) : auto) : 0;
  const field = rule && feeId ? (
    <Input label="العمولة المخصومة" dir="ltr" inputMode="decimal" value={typed ?? (auto ? toText(auto) : "")} placeholder="0" onChange={(e) => setTyped(e.target.value)}
      hint={typed != null ? <button type="button" className="text-primary hover:underline" onClick={() => setTyped(null)}>رجّعها تلقائي ({fmt(auto as never)})</button> : `تلقائي: ${ruleText(rule)} · على حساب العمولات`} />
  ) : null;
  return { fee, feeId, field };
}

/** عمولة دفع لفاتورة شراء (Saqr 2027-01-01): قيد لوحده مربوط بالفاتورة، مدين العمولات ودائن الحساب اللي دفع */
export async function postPayFee(db: Db, v: { date: string; moneyId: string; fee: number; feeId: string; memo: string; sourceId: string; branchId: string | null }) {
  if (!(v.fee > 0) || !v.moneyId || !v.feeId) return null;
  return postSystem(db, { date: v.date, memo: v.memo, branchId: v.branchId, kind: "auto", sourceType: PAY_FEE_SRC, sourceId: v.sourceId, lines: [{ account: v.feeId, debit: v.fee, credit: 0, memo: "عمولة دفع" }, { account: v.moneyId, debit: 0, credit: v.fee }] });
}
export const PAY_FEE_SRC = "pay-fee";
