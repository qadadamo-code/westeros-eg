/**
 * ماكينات الفيزا (Saqr 2026-12-11، Mohammed «نفذ» 2026-12-12): كل ماكينة ليها حساب تحت التسوية لوحدها وطريقة دفع في الكاشير،
 * والبنك أو الشركة (Paymob، Geidea…) بتحوّل صافي كل يوم بعد عمولة % ورسوم ثابتة على التحويل وضريبة على العمولة.
 * هنا الحسابات الصافية: مبيعات كل يوم، المتوقع، اللي اتسوى (بالأقدم الأول)، المتأخر، ومطابقة كشف البنك. Pure.
 */
import type { FinDoc, FinEntry } from "@/data/financeTypes";
import type { Units } from "@/lib/money";
import { SETTLEMENT, settlementOf } from "./sales";

export type VisaProvider = "bank" | "paymob" | "geidea" | "fawry" | "other";
export const PROVIDER_LABEL: Record<VisaProvider, string> = { bank: "بنك مباشر", paymob: "Paymob", geidea: "Geidea", fawry: "فوري", other: "شركة تانية" };

export interface VisaMachine {
  id: string;
  name: string;
  provider: VisaProvider;
  /** حساب الماكينة تحت التسوية */
  accountId: string;
  /** البنك اللي التحويل بيوصله */
  bankId: string;
  /** عمولة % بالـ basis points: 150 = 1.5% */
  feeBp: number;
  /** رسوم ثابتة على كل تحويل */
  fixedFee: Units;
  /** ضريبة على العمولة % (عادة 14) */
  vatPct: number;
  /** التحويل بيوصل بعد كام يوم */
  settleDays: number;
  branchId: string | null;
  payMethodId: string | null;
  serial?: string;
  active: boolean;
}

export const newMachine = (id: string): VisaMachine => ({ id, name: "", provider: "bank", accountId: "", bankId: "", feeBp: 150, fixedFee: 0, vatPct: 14, settleDays: 1, branchId: null, payMethodId: null, serial: "", active: true });

export function machineProblem(m: VisaMachine, list: VisaMachine[]): string {
  if (!m.name.trim()) return "اكتب اسم الماكينة";
  if (list.some((x) => x.id !== m.id && x.name.trim() === m.name.trim())) return "الاسم موجود";
  if (!m.bankId) return "اختر البنك اللي التحويل بيوصله";
  if (m.feeBp < 0 || m.feeBp > 2000) return "العمولة بين 0% و20%";
  if (m.fixedFee < 0) return "الرسوم الثابتة ما تكونش بالسالب";
  if (m.settleDays < 0 || m.settleDays > 30) return "أيام التحويل بين 0 و30";
  return "";
}

/** العمولة المتوقعة على مبلغ: % + ضريبتها + الرسوم الثابتة (مرة لكل تحويل) */
export function expectedFee(m: Pick<VisaMachine, "feeBp" | "fixedFee" | "vatPct">, sales: Units, transfers = 1) {
  const fee = Math.round((sales * m.feeBp) / 10_000) + (sales > 0 ? m.fixedFee * transfers : 0);
  const vat = Math.round((fee * m.vatPct) / 100);
  return { fee, vat, net: sales - fee - vat };
}

/** العمولة الفعلية (المبيعات − المستلم) متقسمة لعمولة وضريبتها */
export function splitFee(total: Units, vatPct: number) {
  const fee = Math.round(total / (1 + vatPct / 100));
  return { fee, vat: total - fee };
}

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export type DayState = "settled" | "partial" | "waiting" | "late";
export interface VisaDay { date: string; sales: Units; expectedNet: Units; expectedFee: Units; settled: Units; open: Units; state: DayState; lateDays: number }

/** مبيعات كل يوم على حساب الماكينة، والتسويات بتتوزع على الأيام بالأقدم الأول */
export function machineDays(m: Pick<VisaMachine, "accountId" | "feeBp" | "fixedFee" | "vatPct" | "settleDays">, entries: Pick<FinEntry, "date" | "status" | "lines" | "sourceType" | "reverses" | "reversedBy">[], docs: FinDoc[], today: string): VisaDay[] {
  const sales = new Map<string, Units>();
  for (const e of entries) {
    if (e.status !== "posted" || e.sourceType === SETTLEMENT || e.reverses || e.reversedBy) continue;
    const v = e.lines.reduce((s, l) => s + (l.account === m.accountId ? l.debit - l.credit : 0), 0);
    if (v) sales.set(e.date, (sales.get(e.date) ?? 0) + v);
  }
  let pool = docs.filter((d) => d.kind === SETTLEMENT && d.status === "posted" && settlementOf(d).fromId === m.accountId)
    .reduce((a, d) => { const x = settlementOf(d); return a + x.received + x.commission + x.commissionVat + (x.other ?? 0); }, 0);
  return [...sales.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, s]) => {
    const take = Math.max(0, Math.min(pool, s));
    pool -= take;
    const open = s - take;
    const x = expectedFee(m, s);
    const late = open > 0 ? daysBetween(date, today) - m.settleDays : 0;
    const state: DayState = open <= 0 ? "settled" : late > 1 ? "late" : take > 0 ? "partial" : "waiting";
    return { date, sales: s, expectedNet: x.net, expectedFee: x.fee + x.vat, settled: take, open, state, lateDays: Math.max(0, late) };
  }).reverse();
}

export interface BankRow { line: number; date: string; amount: Units; ref: string }
export interface StatementMatch { row: BankRow; days: string[]; sales: Units; fee: Units; diff: Units }

/**
 * كشف البنك: كل إيداع بيتطابق مع يوم مفتوح (أو كام يوم ورا بعض، لحد 4) صافيهم المتوقع قريب منه
 * (فرق ≤ 1 ج.م أو 0.5%)، والإيداع بعد اليوم وفي حدود أيام التحويل + 4.
 */
export function matchStatement(m: Pick<VisaMachine, "feeBp" | "fixedFee" | "vatPct" | "settleDays">, rows: BankRow[], days: VisaDay[], unit = 100_000): { matched: StatementMatch[]; unmatched: BankRow[] } {
  const open = days.filter((d) => d.open > 0).slice().sort((a, b) => a.date.localeCompare(b.date));
  const used = new Set<string>();
  const matched: StatementMatch[] = [];
  const unmatched: BankRow[] = [];
  for (const r of rows.filter((x) => x.amount > 0).sort((a, b) => a.date.localeCompare(b.date))) {
    const tol = Math.max(unit, Math.round(r.amount * 0.005));
    let best: StatementMatch | null = null;
    const cands = open.filter((d) => !used.has(d.date) && d.date <= r.date && daysBetween(d.date, r.date) <= m.settleDays + 4);
    for (let i = 0; i < cands.length; i++) {
      let sum = 0;
      const run: string[] = [];
      for (let k = i; k < Math.min(cands.length, i + 4); k++) {
        if (k > i && daysBetween(cands[k - 1].date, cands[k].date) > 3) break;
        sum += cands[k].open;
        run.push(cands[k].date);
        const net = expectedFee(m, sum).net;
        const diff = r.amount - net;
        if (Math.abs(diff) <= tol && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { row: r, days: [...run], sales: sum, fee: sum - r.amount, diff };
      }
    }
    if (best) { best.days.forEach((d) => used.add(d)); matched.push(best); } else unmatched.push(r);
  }
  return { matched, unmatched };
}

export interface VisaMonth { month: string; sales: Units; settled: Units; received: Units; fee: Units; open: Units; rateBp: number | null; transfers: number }

/** التقرير الشهري: المبيعات، المستلم، العمولة الفعلية ونسبتها */
export function machineMonths(accountId: string, days: VisaDay[], docs: FinDoc[]): VisaMonth[] {
  const out = new Map<string, VisaMonth>();
  const row = (k: string) => { let r = out.get(k); if (!r) { r = { month: k, sales: 0, settled: 0, received: 0, fee: 0, open: 0, rateBp: null, transfers: 0 }; out.set(k, r); } return r; };
  for (const d of days) { const r = row(d.date.slice(0, 7)); r.sales += d.sales; r.open += d.open; }
  for (const d of docs) {
    if (d.kind !== SETTLEMENT || d.status !== "posted") continue;
    const x = settlementOf(d);
    if (x.fromId !== accountId) continue;
    const r = row((x.periodFrom ?? x.date).slice(0, 7));
    r.received += x.received; r.fee += x.commission + x.commissionVat + (x.other ?? 0); r.settled += x.received + x.commission + x.commissionVat + (x.other ?? 0); r.transfers += 1;
  }
  return [...out.values()].map((r) => ({ ...r, rateBp: r.settled > 0 ? Math.round((r.fee / r.settled) * 10_000) : null })).sort((a, b) => b.month.localeCompare(a.month));
}

export interface VisaAlert { tone: "warn" | "danger"; text: string }
/** تنبيهات: أيام اتأخر تحويلها، وعمولة فعلية أعلى من المتفق عليها */
export function machineAlerts(m: VisaMachine, days: VisaDay[], months: VisaMonth[]): VisaAlert[] {
  const out: VisaAlert[] = [];
  const late = days.filter((d) => d.state === "late");
  if (late.length) out.push({ tone: "danger", text: `${late.length} يوم اتأخر تحويله (أقدمها ${late[late.length - 1].date.split("-").reverse().join("/")})` });
  const agreed = m.feeBp * (1 + m.vatPct / 100);
  const hi = months.find((x) => x.rateBp != null && x.settled > 0 && x.rateBp > agreed + 15);
  if (hi) out.push({ tone: "warn", text: `عمولة ${hi.month} الفعلية ${(hi.rateBp! / 100).toFixed(2)}% أعلى من المتفق عليه ${(agreed / 100).toFixed(2)}% (مع الضريبة)` });
  return out;
}
