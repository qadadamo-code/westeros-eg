/**
 * الفاتورة المقفولة (Saqr 2026-12-04): تعديل طريقة الدفع، والإرجاع (كله أو أصناف) بطريقة دفع يختارها الكاشير أو المدير.
 * كل واحدة بصلاحية في الأدوار (pos.closedPay / pos.closedRefund)، ومن غيرها بموافقة مدير. من غير حذف.
 */
import { useMemo, useState } from "react";
import { RotateCcw, Wallet } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { Payment, PaymentMethod, Receipt } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/receipt/model";
import { Button, Dialog, Select, useToast } from "@/ui";
import { activePayMethods, tenderOf } from "@/modules/cc/finance/payMethods";
import { modGroupsOf, modKey, modMax, modsBack, parseModKey, returnable } from "../sale";
import { useSession } from "@/auth/session";
import { dayCloseOf, useDayCloses } from "../workDays";

/** اللي بيقدروا يكتبوا في الحسابات (قيد التصحيح بعد قفل اليوم) */
const LEDGER_ROLES = new Set(["owner", "admin", "manager", "accountant"]);

export type MethodOpt = { id: string; label: string; method: PaymentMethod; payMethodId: string | null };

/** the sales pay methods (الحسابات > طرق الدفع), or the basic tenders when none are set */
export function useMethodOpts(): MethodOpt[] {
  const fin = useLive("finSettings").data[0];
  const { lang } = useT();
  return useMemo(() => {
    const ms = activePayMethods(fin?.data, "sales").filter((m) => tenderOf(m) !== "employee" && tenderOf(m) !== "customer");
    if (ms.length) return ms.map((m) => ({ id: m.id, label: m.name, method: tenderOf(m), payMethodId: m.id }));
    return (["cash", "card", "wallet", "instapay"] as PaymentMethod[]).map((m) => ({ id: m, label: METHOD_LABEL[m][lang], method: m, payMethodId: null }));
  }, [fin, lang]);
}
const optOf = (opts: MethodOpt[], p: { method: PaymentMethod; payMethodId?: string | null }) => opts.find((o) => o.payMethodId && o.payMethodId === p.payMethodId) ?? opts.find((o) => o.method === p.method) ?? opts[0];

/** تعديل طريقة الدفع: each captured payment of the bill and the receipt's tenders take the new method */
export function EditPayDialog({ open, onClose, sale, payments, onDone }: { open: boolean; onClose: () => void; sale: Receipt; payments: Payment[]; onDone: (r: Receipt) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const { lang } = useT();
  const opts = useMethodOpts();
  const captured = payments.filter((p) => p.status === "captured" && p.method !== "employee" && p.method !== "customer");
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const chosen = (p: Payment) => opts.find((o) => o.id === pick[p.id]) ?? optOf(opts, p);
  // قفل الفواتير بعد قفل اليوم (Saqr 2026-12-14): الكاشير ما بيعدلش فاتورة يومها اتقفل، والمدير أو المحاسب بيعدل بقيد تصحيح بتاريخ النهارده
  const { role } = useSession();
  const closes = useDayCloses(sale.branchId, sale.device);
  const dayClosed = closes.some((r) => { const c = dayCloseOf(r); return sale.issuedAt >= c.fromAt && sale.issuedAt < c.toAt; });
  const ledger = !!role && LEDGER_ROLES.has(role);
  const locked = dayClosed && !ledger;
  const save = async () => {
    if (locked) return;
    setBusy(true);
    try {
      const changes: { from: string; to: string; amount: number }[] = [];
      const moves: { amount: number; from: { method: PaymentMethod; payMethodId?: string | null }; to: { method: PaymentMethod; payMethodId?: string | null } }[] = [];
      const same = (a: { method: PaymentMethod; payMethodId?: string | null }, b: { method: PaymentMethod; payMethodId?: string | null }) => a.method === b.method && (a.payMethodId ?? null) === (b.payMethodId ?? null);
      // each payment row ↔ its tender on the receipt (same order, else same amount)
      const used = new Set<number>();
      const tenderIx = captured.map((p, i) => {
        let k = sale.payments[i] && !used.has(i) && sale.payments[i].amount === p.amount ? i : sale.payments.findIndex((t, j) => !used.has(j) && t.amount === p.amount);
        if (k >= 0) used.add(k); else k = -1;
        return k;
      });
      const tenders = sale.payments.map((t) => ({ ...t }));
      for (const [i, p] of captured.entries()) {
        const o = chosen(p);
        const k = tenderIx[i];
        const t = k >= 0 ? tenders[k] : null;
        // the receipt is what the shift, the X/Z report and the accounts read: compare against it too, so a half-done
        // edit (payment row changed, receipt refused, Saqr 2026-12-18) is finished by saving again
        const was = t ? { method: t.method as PaymentMethod, payMethodId: (t as { payMethodId?: string | null }).payMethodId ?? null } : { method: p.method, payMethodId: p.payMethodId ?? null };
        if (!same(o, p)) await db.update("payments", p.id, { method: o.method, payMethodId: o.payMethodId, ...(o.method !== "cash" ? { tendered: null, change: null } : {}) });
        if (t) tenders[k] = { ...t, method: o.method, payMethodId: o.payMethodId, label: o.label };
        if (same(o, was) && same(o, p)) continue;
        changes.push({ from: optOf(opts, was).label, to: o.label, amount: p.amount });
        if (!same(o, was)) moves.push({ amount: p.amount, from: was, to: { method: o.method, payMethodId: o.payMethodId } });
      }
      const r = changes.length ? await db.update("receipts", sale.id, { payments: tenders }) : sale;
      if (changes.length) void db.audit("payment.method_change", "receipts", sale.id, { receipt: sale.receiptNo, changes }).catch(() => undefined);
      // الحسابات (Saqr 2026-12-06): قيد تصحيح لو الوردية اترحّلت خلاص
      let acc = "";
      if (moves.length) {
        try {
          const { postPayMethodChange } = await import("@/modules/cc/finance/posSync");
          const res = await postPayMethodChange(db, sale, moves as never);
          acc = res === "posted" ? "واتعمل قيد التصحيح في الحسابات." : res === "later" ? "الحسابات هتاخد الطريقة الجديدة مع ترحيل الوردية." : "";
        } catch (e) {
          acc = `تعذر قيد التصحيح في الحسابات: ${e instanceof Error ? e.message : String(e)}`;
          void db.audit("ledger.error", "receipts", sale.id, { error: acc }).catch(() => undefined);
        }
      }
      toast({ tone: "success", title: changes.length ? "طريقة الدفع اتعدلت" : "مفيش تغيير", description: acc || undefined });
      onDone(r);
    } catch (e) {
      toast({ tone: "error", title: "تعذر التعديل", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={`تعديل طريقة الدفع · ${sale.receiptNo}`}
      footer={<Button block size="lg" icon={<Wallet className="size-5" />} loading={busy} disabled={!captured.length || locked} onClick={() => void save()}>احفظ</Button>}>
      {locked ? <p className="mb-3 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 text-[13.5px] font-semibold leading-relaxed text-warning">يوم الفاتورة دي اتقفل وفواتيره اتقفلت. التعديل من المدير أو المحاسب بقيد تصحيح، والإرجاع لسه متاح.</p> : null}
      {captured.length ? (
        <div className="grid gap-3">
          {captured.map((p) => (
            <div key={p.id} className="grid gap-1">
              <span className="num text-[13.5px] font-semibold">{formatMoney(p.amount, { lang })}{p.splitLabel ? ` · ${p.splitLabel}` : ""}</span>
              <Select aria-label="طريقة الدفع" value={chosen(p).id} onChange={(e) => setPick((x) => ({ ...x, [p.id]: e.target.value }))} options={opts.map((o) => ({ value: o.id, label: o.label }))} />
            </div>
          ))}
          <p className="text-[12.5px] text-muted">{dayClosed ? "اليوم اتقفل: قيد مبيعات اليوم ما بيتغيرش، وبيتعمل قيد تصحيح بتاريخ النهارده من الطريقة القديمة للجديدة." : "الوردية وتقرير X/Z بيتعدلوا، والحسابات بتاخد الطريقة الجديدة مع ترحيل اليوم."}</p>
        </div>
      ) : <p className="text-[14px] text-muted">مفيش دفعات تتعدل على الفاتورة دي.</p>}
    </Dialog>
  );
}

/** الإرجاع: the lines (all or some) and the method the money goes back by, not necessarily the one it was paid with */
export function RefundBillDialog({ open, onClose, sale, returns, payments, shiftOpen, onRefund }: {
  open: boolean;
  onClose: () => void;
  sale: Receipt;
  returns: Receipt[];
  payments: Payment[];
  shiftOpen: boolean;
  onRefund: (picks: { lineId: string; qty: number }[], opt: MethodOpt, reason: string, delivery: boolean, waste: boolean) => void;
}) {
  const { L, lang, loc } = useT();
  // رسوم التوصيل (Saqr 2026-12-11 21:47): بترجع مع الأصناف علشان الزبون ياخد فلوسه كلها، ومرة واحدة بس
  const feeLeft = sale.bill.deliveryFee > 0 && !returns.some((r) => r.bill.deliveryFee > 0);
  const [fee, setFee] = useState(true);
  const opts = useMethodOpts();
  const left = useMemo(() => returnable(sale, returns), [sale, returns]);
  const back = useMemo(() => modsBack(sale, returns), [sale, returns]);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const first = payments.find((p) => p.status === "captured");
  const [optId, setOptId] = useState("");
  const opt = opts.find((o) => o.id === optId) ?? (first ? optOf(opts, first) : opts[0]);
  const [reason, setReason] = useState("");
  // الأصناف المرتجعة هالك ولا ترجع للمخزن (Saqr 2027-01-01): asked every time, no default
  const [waste, setWaste] = useState<boolean | null>(null);
  const chosen = Object.entries(picks).map(([lineId, qty]) => {
    const mk = parseModKey(lineId);
    if (!mk) return { lineId, qty };
    const l = sale.bill.lines.find((x) => x.id === mk.lineId);
    const g = l ? modGroupsOf(l)[mk.g] : undefined;
    return { lineId, qty: l && g ? Math.min(qty, modMax(left.get(l.id) ?? 0, picks[l.id] ?? 0, g.per, back.get(l.id)?.[mk.g] ?? 0)) : 0 };
  }).filter((p) => p.qty > 0);
  const hasLines = chosen.some((p) => !parseModKey(p.lineId));
  // تقريبي: قيمة الوحدة بعد الخصم والضريبة، والإضافة بنسبتها من سعر الوحدة
  const ratio = (l: (typeof sale.bill.lines)[number]) => (l.unitPrice * l.qty > 0 ? l.total / (l.unitPrice * l.qty) : 0);
  const estimate = chosen.reduce((a, p) => {
    const mk = parseModKey(p.lineId);
    if (mk) {
      const l = sale.bill.lines.find((x) => x.id === mk.lineId);
      const g = l ? modGroupsOf(l)[mk.g] : undefined;
      return l && g ? a + Math.round(g.price * p.qty * ratio(l)) : a;
    }
    const l = sale.bill.lines.find((x) => x.id === p.lineId);
    if (!l) return a;
    const x = back.get(l.id) ?? [];
    const ded = modGroupsOf(l).reduce((s, g, i) => s + Math.min(p.qty * g.per, x[i] ?? 0) * g.price, 0);
    return a + Math.round((l.total * p.qty) / l.qty - ded * ratio(l));
  }, 0) + (feeLeft && fee && chosen.length ? sale.bill.deliveryFee + sale.bill.deliveryVat : 0);
  return (
    <Dialog open={open} onClose={onClose} size="lg" title={`إرجاع · ${sale.receiptNo}`} description="بيطلع إيصال مرتجع مربوط بالفاتورة الأصلية، والفاتورة الأصلية بتفضل في السجل"
      footer={<Button variant="danger" size="lg" disabled={!chosen.length || !reason.trim() || !shiftOpen || !opt || (hasLines && waste == null)} onClick={() => opt && onRefund(chosen, opt, reason.trim(), feeLeft && fee, waste === true)} icon={<RotateCcw className="size-5" />}>رجّع ≈ {formatMoney(estimate, { lang })}</Button>}>
      <div className="grid gap-4">
        {!shiftOpen ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13.5px] font-medium text-warn">لازم وردية مفتوحة على الجهاز ده عشان المرتجع يتسجل في الدرج.</p> : null}
        <div className="flex justify-end">
          <button type="button" className="text-[13px] font-semibold text-primary" onClick={() => setPicks(Object.fromEntries(sale.bill.lines.map((l) => [l.id, left.get(l.id) ?? 0])))}>رجّع الكل</button>
        </div>
        <ul className="grid gap-1.5">
          {sale.bill.lines.map((l) => {
            const max = left.get(l.id) ?? 0;
            const q = picks[l.id] ?? 0;
            return [
              <li key={l.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2", q ? "border-danger/40 bg-danger-soft/40" : "border-line", !max && "opacity-50")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{loc(l.name)}</span>
                  <span className="num block text-[12px] text-muted">{l.qty} × {formatMoney(l.unitPrice, { lang })} {max < l.qty ? `· ${L("اترجع", "returned")} ${l.qty - max}` : ""}</span>
                </span>
                <span className="num flex items-center gap-1">
                  <button type="button" className="size-9 rounded-lg border border-line disabled:opacity-40" disabled={!q} onClick={() => setPicks((p) => ({ ...p, [l.id]: q - 1 }))} aria-label="-">−</button>
                  <span className="w-10 text-center">{q}/{max}</span>
                  <button type="button" className="size-9 rounded-lg border border-line disabled:opacity-40" disabled={q >= max} onClick={() => setPicks((p) => ({ ...p, [l.id]: q + 1 }))} aria-label="+">+</button>
                </span>
              </li>,
              ...modGroupsOf(l).map((g, gi) => {
                const key = modKey(l.id, gi);
                const mq = picks[key] ?? 0;
                const mmax = modMax(max, q, g.per, back.get(l.id)?.[gi] ?? 0);
                if (!mmax && !mq && !(back.get(l.id)?.[gi])) return null;
                return (
                  <li key={key} className={cn("ms-6 flex items-center gap-3 rounded-xl border border-dashed px-3 py-1.5", mq ? "border-danger/40 bg-danger-soft/40" : "border-line", !mmax && !mq && "opacity-50")}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">＋ {loc(g.name)}</span>
                      <span className="num block text-[12px] text-muted">{L("إضافة", "Add-on")} · {formatMoney(g.price, { lang })}{back.get(l.id)?.[gi] ? ` · ${L("اترجع", "returned")} ${back.get(l.id)?.[gi]}` : ""}</span>
                    </span>
                    <span className="num flex items-center gap-1">
                      <button type="button" className="size-9 rounded-lg border border-line disabled:opacity-40" disabled={!mq} onClick={() => setPicks((p) => ({ ...p, [key]: mq - 1 }))} aria-label="-">−</button>
                      <span className="w-10 text-center">{Math.min(mq, mmax)}/{mmax}</span>
                      <button type="button" className="size-9 rounded-lg border border-line disabled:opacity-40" disabled={mq >= mmax} onClick={() => setPicks((p) => ({ ...p, [key]: mq + 1 }))} aria-label="+">+</button>
                    </span>
                  </li>
                );
              }),
            ];
          })}
        </ul>
        {feeLeft ? (
          <label className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
            <span className="font-semibold">رجّع رسوم التوصيل كمان <span className="num text-muted">({formatMoney(sale.bill.deliveryFee + sale.bill.deliveryVat, { lang })})</span></span>
            <input type="checkbox" className="size-5 accent-[var(--sf-primary)]" checked={fee} onChange={(e) => setFee(e.target.checked)} />
          </label>
        ) : null}
        {hasLines ? (
          <div className="grid gap-1.5">
            <span className="text-[13.5px] font-semibold">الأصناف المرتجعة</span>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setWaste(true)} className={cn("rounded-xl border px-3 py-2.5 text-start", waste === true ? "border-danger bg-danger-soft/50" : "border-line")}>
                <span className="block font-semibold">هالك</span>
                <span className="block text-[12px] text-muted">اتعملت واترمت: خاماتها بتتسجل هالك</span>
              </button>
              <button type="button" onClick={() => setWaste(false)} className={cn("rounded-xl border px-3 py-2.5 text-start", waste === false ? "border-primary bg-primary-soft/50" : "border-line")}>
                <span className="block font-semibold">بدون هالك</span>
                <span className="block text-[12px] text-muted">ما اتعملتش: خاماتها بترجع للمخزن</span>
              </button>
            </div>
          </div>
        ) : null}
        <Select label="طريقة دفع المرتجع" value={opt?.id ?? ""} onChange={(e) => setOptId(e.target.value)} options={opts.map((o) => ({ value: o.id, label: o.label }))} />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب المرتجع" aria-label="السبب" className="h-11 rounded-xl border border-line bg-surface px-3.5 outline-none focus:border-primary focus:shadow-[var(--sf-glow)]" />
      </div>
    </Dialog>
  );
}
