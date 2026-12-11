/**
 * مديونية شركة توصيل / تطبيق (Saqr 2026-12-11): what the company owes us = the posted balance of its «مستحقات» account
 * plus the bills paid «على حساب الشركة» (or on the app) that the accounts did not post yet (they post after the day close).
 */
import type { Db } from "@/data/hooks";
import type { Units } from "@/lib/money";
import { journalContext } from "../finance/journalOps";
import { CREDIT_SRC, SALE_SRC } from "../finance/posSync";
import { SALES_DAY, salesOf } from "../finance/sales";
import type { Partner } from "./model";

export interface PartnerDebt {
  /** كل اللي على الشركة */
  debt: Units;
  /** فواتير لسه ما اترحّلتش للحسابات */
  unposted: { count: number; total: Units };
  /** المبالغ اللي لسه ما اتحصّلتش بتاريخها (لأعمار المديونية)، الأقدم الأول */
  open: { day: string; amount: number; ref: string }[];
}

const cairoDay = (iso: string) => new Date(Date.parse(iso) + 2 * 3_600_000).toISOString().slice(0, 10);

export async function partnerDebt(db: Db, p: Partner): Promise<PartnerDebt> {
  const ids = p.payMethodIds ?? [];
  const [j, pays, days] = await Promise.all([
    journalContext(db),
    ids.length ? db.list("payments", { where: { payMethodId: ids, status: "captured" } }) : Promise.resolve([]),
    db.list("finDocs", { where: { kind: SALES_DAY } }),
  ]);
  // the posted movements of its account: debits are what it owes, credits what it paid
  const debits: { day: string; amount: number; ref: string }[] = [];
  let credits = 0;
  if (p.receivableId)
    for (const e of j.entries) {
      if (e.status !== "posted") continue;
      for (const l of e.lines) if (l.account === p.receivableId) {
        if (l.debit) debits.push({ day: e.date, amount: l.debit, ref: e.memo });
        if (l.credit) credits += l.credit;
      }
    }
  // bills on its account that are not in the accounts yet
  const posted = new Set(j.entries.filter((e) => (e.sourceType === SALE_SRC || e.sourceType === CREDIT_SRC) && !e.reversedBy).map((e) => e.sourceId));
  const doneShifts = new Set(days.filter((d) => d.status === "posted").map((d) => salesOf(d).shiftId).filter(Boolean));
  const checks = [...new Set(pays.map((x) => x.checkId))];
  const receipts = checks.length ? await db.list("receipts", { where: { checkId: checks } }) : [];
  let count = 0, total = 0;
  for (const x of pays) {
    const r = receipts.find((y) => y.checkId === x.checkId && y.kind === "SC");
    if (r && (posted.has(r.id) || (r.shiftId && doneShifts.has(r.shiftId)))) continue;
    count++;
    total += x.amount;
    debits.push({ day: cairoDay(x.createdAt), amount: x.amount, ref: r?.receiptNo ?? "" });
  }
  // what it paid covers the oldest first
  debits.sort((a, b) => a.day.localeCompare(b.day));
  const open: PartnerDebt["open"] = [];
  let left = credits;
  for (const d of debits) {
    if (left >= d.amount) { left -= d.amount; continue; }
    open.push({ ...d, amount: d.amount - left });
    left = 0;
  }
  const debt = debits.reduce((a, d) => a + d.amount, 0) - credits;
  return { debt: debt as Units, unposted: { count, total: total as Units }, open };
}
