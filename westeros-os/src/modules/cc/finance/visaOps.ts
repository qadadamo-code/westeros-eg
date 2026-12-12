/** ماكينات الفيزا: حفظ الماكينة بحسابها وطريقة دفعها، وتسجيل التحويل كتسوية على حسابها. */
import type { Db } from "@/data/hooks";
import type { FinDoc, PayMethodDef } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import type { Actor } from "./journalOps";
import { saveAccount, saveSettings, settingsOf } from "./ops";
import { postSettlement } from "./sales";
import { nextCode } from "./tree";
import { machineProblem, splitFee, type VisaMachine } from "./visa";
import { JournalError } from "./journal";

const uid = () => Math.random().toString(36).slice(2, 10);

/** يحفظ الماكينة؛ لو مالهاش حساب بيفتحلها حساب تحت «المحافظ والتحصيل الإلكتروني»، ولو مالهاش طريقة دفع بيعملها في الكاشير */
export async function saveMachine(db: Db, m: VisaMachine, opt: { makeMethod: boolean }): Promise<VisaMachine> {
  const [row] = await db.list("finSettings");
  const s = settingsOf(row);
  const list = s.visaMachines ?? [];
  const problem = machineProblem(m, list);
  if (problem) throw new JournalError(problem);
  let next = { ...m, name: m.name.trim() };
  if (!next.accountId) {
    const accounts = await db.list("finAccounts");
    const parent = s.links.wallets ?? "1103";
    const acc = await saveAccount(db, null, { code: nextCode(parent, accounts), name: { ar: `فيزا تحت التسوية · ${next.name}`, en: `Card settlement · ${next.name}` }, parentCode: parent, postable: true, kind: "wallet", cashflow: null, branchId: next.branchId, requireCentre: false, allowManual: true, alertMin: null, alertMax: null, active: true, note: "ماكينة فيزا" });
    next = { ...next, accountId: acc.id };
  }
  const sales = s.payMethods?.sales ?? [];
  let methods = sales;
  if (next.payMethodId) methods = sales.map((p) => (p.id === next.payMethodId ? { ...p, accountId: next.accountId } : p));
  else if (opt.makeMethod) {
    const pm: PayMethodDef = { id: uid(), name: next.name, base: "card", accountId: next.accountId, active: next.active };
    methods = [...sales, pm];
    next = { ...next, payMethodId: pm.id };
  }
  const machines = list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next];
  await saveSettings(db, { visaMachines: machines, payMethods: { ...(s.payMethods ?? {}), sales: methods } });
  return next;
}

export async function removeMachine(db: Db, id: string) {
  const [row] = await db.list("finSettings");
  const s = settingsOf(row);
  await saveSettings(db, { visaMachines: (s.visaMachines ?? []).filter((x) => x.id !== id) });
}

/** تحويل من البنك عن يوم أو كام يوم: المستلم للبنك، والفرق عن المبيعات عمولة وضريبتها */
export async function postVisaTransfer(db: Db, m: VisaMachine, v: { from: string; to: string; sales: Units; received: Units; date: string; ref: string; note?: string }, feeId: string, actor: Actor): Promise<FinDoc> {
  const total = Math.max(0, v.sales - v.received);
  const { fee, vat } = splitFee(total, m.vatPct);
  return postSettlement(db, { fromId: m.accountId, toId: m.bankId, date: v.date, received: v.received, commission: fee, commissionVat: vat, feeId, ref: v.ref, note: v.note ?? `${m.name} · ${v.from}${v.to !== v.from ? ` → ${v.to}` : ""}`, branchId: m.branchId, periodFrom: v.from, periodTo: v.to }, actor);
}
