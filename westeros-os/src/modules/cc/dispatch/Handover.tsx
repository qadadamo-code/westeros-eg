/**
 * توريد المندوب للكاشير (Saqr 2026-12-11، تطوير التوصيل المرحلة 1): الكاشير يختار المندوب، يشوف الفواتير اللي سلّمها وحصّلها
 * ولسه مفتوحة، المندوب يكتب رقمه السري، والفواتير كلها تتقفل كاش مرة واحدة، ويطلع إيصال توريد مطبوع، والدرج يفتح.
 * الحسابات بتتسجل لوحدها من الفواتير زي أي بيع كاش (ونصيبه من رسوم التوصيل متخصوم من كاش الوردية زي ما هو).
 * Saqr 2026-12-16: الصافي لكل فاتورة بعد خصم التوصيل، والطلبات المدفوعة بغير الكاش خدمتها بتتحسب له (حسب نظام تحاسب طريقة التوصيل).
 */
import { useState } from "react";
import { Bike } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import type { Shift } from "@/data/types";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { printNode } from "@/lib/receipt";
import { formatStamp } from "@/lib/receipt/model";
import { Button, Dialog, EmptyState, PinPad, useToast } from "@/ui";
import { listsOf } from "@/modules/cc/lib";
import { printOf } from "@/modules/cc/print/setup";
import { queueNodePrint, viaStation } from "@/modules/cc/print/station";
import { openCashDrawer } from "@/modules/pos/drawer";
import { closeCheck, takePayment } from "@/modules/pos/sale";
import { DRIVER, driverOf, methodsOf, takenAtTill } from "../finance/delivery";
import { driverRulesOf } from "./rules";
import { useDispatch, type DRow } from "./useDispatch";
import { cashLevel, walletOf } from "./wallet";

const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const CSS = `
.hos{background:#fff;color:#000;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;font-size:11px;line-height:1.35;width:80mm;padding:2mm 1.5mm;box-sizing:border-box}
.hos .n{font-family:"Inter",ui-monospace,monospace;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.hos h1{font-size:14px;margin:0;text-align:center}
.hos .row{display:flex;justify-content:space-between;gap:2mm}
.hos .big{font-weight:700;font-size:15px}
.hos .hr{border-top:1px dashed #000;margin:1.5mm 0}
.hos .sig{margin-top:6mm;display:flex;justify-content:space-between;gap:4mm}
.hos .sig span{flex:1;border-top:1px solid #000;padding-top:.5mm;text-align:center}
`;

export interface HandoverSlip { restaurant: string; driver: string; cashier: string; at: string; orders: { number: number; amount: number; fee?: number; prepaid?: boolean }[]; cash: number; keep: number; net: number; pin: boolean }
export function HandoverSlipView({ s }: { s: HandoverSlip }) {
  return (
    <div className="hos" dir="rtl">
      <style>{CSS}</style>
      <h1>{s.restaurant}</h1>
      <h1>إيصال توريد مندوب</h1>
      <div className="hr" />
      <div className="row"><span>المندوب</span><span>{s.driver}</span></div>
      <div className="row"><span>التاريخ</span><span className="n">{formatStamp(s.at)}</span></div>
      <div className="hr" />
      {s.orders.map((o) => (
        <div key={o.number} className="row">
          <span>طلب <span className="n">{o.number}</span>{o.prepaid ? " (مدفوع مش كاش)" : ""}</span>
          <span className="n">{o.prepaid ? `-${formatMoney((o.fee ?? 0) as Units, { lang: "ar", bare: true })}` : formatMoney((o.amount - (o.fee ?? 0)) as Units, { lang: "ar", bare: true })}</span>
        </div>
      ))}
      <div className="hr" />
      <div className="row"><span>إجمالي المحصّل</span><span className="n">{formatMoney(s.cash as Units, { lang: "ar", bare: true })}</span></div>
      {s.keep ? <div className="row"><span>نصيب المندوب من التوصيل</span><span className="n">{formatMoney(s.keep as Units, { lang: "ar", bare: true })}</span></div> : null}
      <div className="row big"><span>{s.net < 0 ? "المدفوع للمندوب" : "المورّد للصندوق"}</span><span className="n">{formatMoney(Math.abs(s.net) as Units, { lang: "ar", bare: true })}</span></div>
      <div className="hr" />
      <div className="row"><span>الكاشير</span><span>{s.cashier}</span></div>
      <div>{s.pin ? "المندوب أكّد برقمه السري" : "من غير رقم سري (المندوب مش مربوط بحساب دخول)"}</div>
      <div className="sig"><span>المندوب</span><span>الكاشير</span></div>
    </div>
  );
}

export function HandoverDialog({ open, onClose, shift, device }: { open: boolean; onClose: () => void; shift: Shift | null; device: string }) {
  return open ? <Inner onClose={onClose} shift={shift} device={device} /> : null;
}

function Inner({ onClose, shift, device }: { onClose: () => void; shift: Shift | null; device: string }) {
  const db = useDb();
  const repo = useRepo();
  const { toast } = useToast();
  const { restaurant, staff, branchId } = useSession();
  const { rows, drivers } = useDispatch(7);
  const allDrivers = useLive("finDocs", { where: { kind: DRIVER } }).data.filter((d) => d.kind === DRIVER && driverOf(d).role === "driver");
  const methods = methodsOf(useLive("finSettings").data[0]?.data ?? {});
  const mfg = useLive("mfgSettings").data[0] ?? null;
  const rules = driverRulesOf(printOf(listsOf(mfg), branchId).driverRules);
  const share = (o: Pick<DRow["o"], "delivery" | "deliveryFee">) => { const m = methods.find((x) => x.id === o.delivery?.providerId); return m && o.deliveryFee ? takenAtTill(m, o.deliveryFee) : 0; };
  const list = (drivers.length ? drivers : allDrivers).map((d) => ({ d, w: walletOf(rows, d.id, share, { out: true }) })).sort((a, b) => b.w.cash - a.w.cash);
  const [pick, setPick] = useState<FinDoc | null>(null);
  const [step, setStep] = useState<"list" | "pin">("list");
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const w = pick ? list.find((x) => x.d.id === pick.id)?.w ?? null : null;
  const member = pick ? driverOf(pick).memberId ?? "" : "";

  const settle = async (pin: boolean) => {
    if (!pick || !w || (!w.orders.length && !w.prepaid.length)) return false;
    if (!shift) return toast({ tone: "error", title: "افتح وردية الأول", description: "التوريد بيدخل كاش الوردية المفتوحة على الجهاز ده." }), false;
    setBusy(true);
    const done: { number: number; amount: number; fee: number; prepaid?: boolean }[] = [];
    const at = new Date().toISOString();
    try {
      for (const r of w.orders) {
        if (!r.c) continue;
        const fresh = (await db.get("checks", r.c.id)) ?? r.c;
        const due = Math.max(0, fresh.total - (fresh.paid ?? 0));
        if (fresh.status !== "open" && fresh.status !== "bill_requested") continue;
        if (due > 0) await takePayment(db, fresh, { method: "cash", amount: due as Units, tip: 0 as Units, tendered: null, reference: `توريد ${pick.name}` });
        await closeCheck(db, fresh.id, { shift, device, background: true });
        void db.update("orders", r.o.id, { ...(r.o.delivery ? { delivery: { ...r.o.delivery, handedAt: at } } : {}), ...(r.stage !== "delivered" ? { deliveryStatus: "delivered" as const, ...(r.o.dispatch ? { dispatch: { ...r.o.dispatch, deliveredAt: at } } : {}) } : {}) } as never).catch(() => undefined);
        done.push({ number: r.o.number, amount: due, fee: Math.max(0, share(r.o)) });
      }
      // الفواتير المدفوعة بغير الكاش اللي فضلت مفتوحة: خدمته بتتحسب له والفاتورة بتتقفل دلوقتي (Saqr 2026-12-16)
      for (const r of w.prepaid) {
        if (!r.c) continue;
        const fresh = (await db.get("checks", r.c.id)) ?? r.c;
        if (fresh.status !== "open" && fresh.status !== "bill_requested") continue;
        if (fresh.total - (fresh.paid ?? 0) > 0) continue;
        await closeCheck(db, fresh.id, { shift, device, background: true });
        void db.update("orders", r.o.id, { ...(r.o.delivery ? { delivery: { ...r.o.delivery, handedAt: at } } : {}), ...(r.stage !== "delivered" ? { deliveryStatus: "delivered" as const, ...(r.o.dispatch ? { dispatch: { ...r.o.dispatch, deliveredAt: at } } : {}) } : {}) } as never).catch(() => undefined);
        done.push({ number: r.o.number, amount: 0, fee: Math.max(0, share(r.o)), prepaid: true });
      }
      const cash = done.reduce((a, x) => a + x.amount, 0);
      const keep = done.reduce((a, x) => a + x.fee, 0);
      const slip: HandoverSlip = { restaurant: restaurant?.name.ar ?? "", driver: pick.name, cashier: staff?.name ?? "", at, orders: done, cash, keep, net: cash - keep, pin };
      void db.audit("driver.handover", "finDocs", pick.id, { orders: done.map((x) => x.number), cash, keep, pin }).catch(() => undefined);
      const setup = printOf(listsOf(mfg), branchId);
      const node = <HandoverSlipView s={slip} />;
      const printer = viaStation(setup, setup.receiptPrinterId);
      if (!printer) printNode(node, "80");
      else void queueNodePrint(db, printer, node, staff?.id ?? null).catch(() => printNode(node, printer.paper ?? "80"));
      void openCashDrawer(db, setup, staff?.id ?? null).catch(() => undefined);
      toast({ tone: "success", title: slip.net < 0 ? `اتدفع ${money(-slip.net)} لـ ${pick.name}` : `اتورّد ${money(slip.net)} من ${pick.name}`, description: `${done.length} فاتورة اتحاسب عليها` });
      onClose();
      return true;
    } catch (e) {
      toast({ tone: "error", title: done.length ? `اتقفل ${done.length} بس` : "تعذر التوريد", description: String((e as Error)?.message ?? e) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const checkPin = async (pin: string) => {
    if (!restaurant || !member) return false;
    const m = await repo.auth.verifyPin(restaurant.id, member, pin).catch(() => null);
    if (!m) return setPinErr("الرقم السري غلط"), false;
    setPinErr(null);
    return settle(true);
  };

  return (
    <Dialog open onClose={onClose} size="lg" title={pick ? `توريد ${pick.name}` : "توريد المندوبين"}>
      {!pick ? (
        list.some((x) => x.w.cash > 0 || x.w.prepaid.length) ? (
          <div className="grid gap-2">
            {list.filter((x) => x.w.cash > 0 || x.w.prepaid.length).map(({ d, w: ww }) => {
              const lv = cashLevel(ww.cash, rules.maxCash ?? 0);
              return (
                <button key={d.id} type="button" onClick={() => setPick(d)} className={cn("flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-start", lv === "over" ? "border-danger bg-danger-soft" : lv === "near" ? "border-warn" : "border-line")}>
                  <span className="flex items-center gap-2 text-[17px] font-bold"><Bike className="size-5" />{d.name}</span>
                  <span className="text-end"><span className={cn("num block text-[20px] font-black", ww.balance < 0 && "text-ok")}>{ww.balance < 0 ? `له ${money(-ww.balance)}` : money(ww.net)}</span><span className="text-[12px] text-muted">{ww.orders.length + ww.prepaid.length} فاتورة{lv === "over" ? " · فوق الحد" : ""}</span></span>
                </button>
              );
            })}
          </div>
        ) : <EmptyState compact icon={<Bike />} title="مفيش فلوس مع المندوبين" body="الفلوس بتظهر هنا لما المندوب يسلّم طلب ويحصّل فلوسه." />
      ) : w ? (
        <div className="grid gap-3">
          <div className="grid gap-1 rounded-xl border border-line p-3 text-[14px]">
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 text-[12px] text-muted"><span>الفاتورة</span><span className="text-end">المحصّل</span><span className="text-end">التوصيل</span><span className="text-end">الصافي</span></div>
            {w.orders.map((r) => { const f = Math.max(0, share(r.o)); return (
              <div key={r.o.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3">
                <span className="truncate">طلب <span className="num">{r.o.number}</span> {r.cust ? `· ${r.cust}` : ""}{r.stage !== "delivered" ? <span className="text-[11.5px] text-muted"> · ما اتعلّمش «اتسلّم»</span> : null}</span>
                <span className="num text-end">{money(r.due)}</span>
                <span className="num text-end text-muted">{f ? `-${money(f)}` : "—"}</span>
                <span className="num text-end font-semibold">{money(r.due - f)}</span>
              </div>
            ); })}
            {w.prepaid.map((r) => { const f = Math.max(0, share(r.o)); return (
              <div key={r.o.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 text-ok">
                <span className="truncate">طلب <span className="num">{r.o.number}</span> · مدفوع مش كاش</span>
                <span className="num text-end">—</span>
                <span className="num text-end">-{money(f)}</span>
                <span className="num text-end font-semibold">-{money(f)}</span>
              </div>
            ); })}
            <div className="mt-1 flex justify-between border-t border-line pt-1"><span>إجمالي المحصّل</span><span className="num">{money(w.cash)}</span></div>
            {w.keep ? <div className="flex justify-between text-muted"><span>خدمة التوصيل لصالحه</span><span className="num">{money(w.keep)}</span></div> : null}
          </div>
          <div className={cn("grid justify-items-center rounded-2xl py-3", w.balance < 0 ? "bg-ok-soft" : "bg-brass-soft")}><span className="text-[14px] font-bold">{w.balance < 0 ? "ادفعله من الصندوق" : "استلم منه"}</span><span className={cn("num text-[38px] font-black", w.balance < 0 ? "text-ok" : "text-brass-text")}>{money(Math.abs(w.balance))}</span></div>
          {step === "pin" && member ? (
            <div className="grid justify-items-center gap-2"><p className="text-[14px] font-semibold">المندوب يكتب رقمه السري</p><PinPad size="md" onComplete={checkPin} error={pinErr} disabled={busy} /></div>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setPick(null)}>رجوع</Button>
              {member ? <Button onClick={() => setStep("pin")}>المندوب يأكّد برقمه السري</Button> : <Button loading={busy} onClick={() => void settle(false)}>استلمت المبلغ</Button>}
            </div>
          )}
          {!member ? <p className="text-[12.5px] text-muted">المندوب مش مربوط بحساب دخول، فالتوريد من غير رقم سري. اربطه من اعدادات التشغيل &gt; التوصيل.</p> : null}
        </div>
      ) : null}
    </Dialog>
  );
}
