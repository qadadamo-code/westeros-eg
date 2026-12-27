/**
 * على حساب موظف (Saqr 2026-12-04): الكاشير بيبعت الفاتورة للموظف، والموظف بيوافق بالرقم السري من جهازه.
 * الخصم ووجبة الوردية بيتحسبوا من ملف الموظف ويتحطوا خصم على الفاتورة؛ أول ما يوافق الدفعة بتتسجل والشيك بيتقفل.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Hourglass, UserRound, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { permFor, useApproval } from "@/auth/approval";
import { approversFor } from "@/auth/permissions";
import { listsOf } from "@/modules/cc/lib";
import { memberCan } from "@/modules/cc/perms";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { lineUnitPrice } from "@/data/pricing";
import type { Check, MenuItem, OrderItem, StaffRequest } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";

const egp = (u: Units) => formatMoney(u, { lang: "ar" });
import { Button, Dialog, PinPad, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { notifyMembers } from "@/modules/cc/hall/staffPush";
import { limitLeft, mealLeft, samePhone, staffPrice, STATUS_LABEL, type BuyProfile } from "@/modules/cc/staffbuy/model";
import { answerRequest, askEmployee, cancelRequest, markUsed, usedOf } from "@/modules/cc/staffbuy/ops";
import { cairoDay, drawState, periodWord, type DrawState } from "@/modules/cc/advances/draws";
import { setBillDiscount } from "../ops";
import { takePayment } from "../sale";

export const STAFF_REASON = "موظف";
/** الموظف ما ردش (Saqr 2026-12-14): بعد 3 دقايق الطلب بيتحول للمدير */
const ESCALATE_MS = 180_000;
export const isStaffDiscount = (c: Pick<Check, "discountReason"> | null) => !!c?.discountReason?.startsWith(STAFF_REASON);

export function StaffPayDialog({ open, onClose, check, items, menu, buyer, part = null, onPaid }: {
  open: boolean;
  onClose: () => void;
  check: Check | null;
  items: OrderItem[];
  menu: MenuItem[];
  buyer: { memberId: string; profile: BuyProfile } | null;
  /** جزء من الفاتورة على حسابه والباقي بطريقة تانية (Saqr 2026-12-09); null = all that is left */
  part?: Units | null;
  onPaid: () => Promise<void> | void;
}) {
  const db = useDb();
  const repo = useRepo();
  const { staff, restaurant } = useSession();
  const { toast } = useToast();
  const [used, setUsed] = useState<{ today: StaffRequest[]; month: StaffRequest[] } | null>(null);
  /** حد الشراء وحد المسحوبات الكلي في فترة اللائحة (Saqr 2026-12-19) */
  const [draw, setDraw] = useState<DrawState | null>(null);
  const [reqId, setReqId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const liveReq = useLive("staffRequests", { where: { id: reqId ?? "-" } }, { enabled: !!reqId }).data.find((r) => r.id === reqId) ?? null;
  // the answer from the phone: polled every 3 s in case the live update is late
  const [polled, setPolled] = useState<StaffRequest | null>(null);
  const req = polled && polled.status !== "pending" && polled.id === reqId ? polled : liveReq;
  // بيسأل بس وهو مستني رد الموبايل والشاشة مفتوحة (الكاشير كان بيعلق: Saqr 2026-12-11 21:05)
  const asking = open && !!reqId && (!req || req.status === "pending");
  useEffect(() => {
    if (!asking || !reqId) return;
    const t = setInterval(() => void db.get("staffRequests", reqId).then((r) => r && setPolled(r)).catch(() => undefined), 2000);
    return () => clearInterval(t);
  }, [asking, reqId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !buyer) return;
    setReqId(null);
    setPolled(null);
    setRingFrom(0);
    setCompleting(false);
    done.current = null;
    setUsed(null);
    setDraw(null);
    void usedOf(db, buyer.memberId).then(setUsed);
    void drawState(db, buyer.memberId, cairoDay(new Date().toISOString())).then(setDraw).catch(() => undefined);
  }, [open, buyer?.memberId]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = items.filter((i) => i.status !== "void");
  const cats = useMemo(() => new Map(menu.map((m) => [m.id, m.categoryId])), [menu]);
  const price = buyer && used ? staffPrice(live.map((i) => ({ catId: cats.get(i.itemId) ?? null, gross: lineUnitPrice(i) * i.qty - (i.discount || 0) })), buyer.profile, mealLeft(buyer.profile, used.today)) : null;
  const left = buyer && used ? (draw ? draw.buyLeft : limitLeft(buyer.profile, used.month)) : null;
  const word = periodWord(draw?.period ?? "month");
  // what goes on his account now: the part the cashier typed, at most what is left of the bill
  const due = check ? Math.max(0, check.total - check.paid) : 0;
  const charge = part && part > 0 ? Math.min(part, due) : due;
  const overLimit = price && left != null && charge > left;

  /** the staff price becomes the bill's discount (the reason starts with «موظف») */
  const setDiscount = async (on: boolean) => {
    if (!check || !price || !buyer) return;
    const off = price.meal + price.discount;
    if (on && off > 0) await setBillDiscount(db, check.id, { kind: "amount", value: off }, `${STAFF_REASON}: ${buyer.profile.name}`, null);
    else if (isStaffDiscount(check)) await setBillDiscount(db, check.id, null, null, null);
  };

  /** notify = يبعت للموبايل ويرن؛ من غيره (الرقم السري على الكاشير) مفيش إشعار */
  const send = async (notify = true): Promise<StaffRequest | null> => {
    if (!check || !price || !buyer || overLimit) return null;
    setBusy(true);
    try {
      const before = await db.get("checks", check.id);
      // the staff price is on the bill already (Register); set it here only before any payment, so a part paid never changes the total
      if (!before?.paid) await setDiscount(true);
      const fresh = await db.get("checks", check.id);
      const left = Math.max(0, (fresh?.total ?? price.total) - (fresh?.paid ?? 0));
      const amount = part && part > 0 ? Math.min(part, left) : left;
      const r = await askEmployee(db, {
        memberId: buyer.memberId, checkId: check.id, branchId: check.branchId, amount,
        data: { name: buyer.profile.name, cashier: staff?.name ?? "", cashierId: staff?.id ?? null, gross: price.gross, meal: price.meal, discount: price.discount, pct: buyer.profile.pct, lines: live.map((i) => ({ qty: i.qty, name: i.name.ar || i.name.en })), finEmployeeId: buyer.profile.finEmployeeId },
      });
      setReqId(r.id);
      if (notify) {
        setRingFrom(Date.now());
        push(r.id, amount);
      }
      return r;
    } catch (e) {
      toast({ tone: "error", title: "تعذر إرسال الطلب", description: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(false);
    }
  };
  /** زي إشعار موافقة المدير (Saqr 2026-12-09): زرار موافقة / رفض في الإشعار نفسه، وبيرن كل 3 ثواني لحد ما يرد */
  const push = (id: string, amount: Units) => {
    if (!restaurant || !buyer) return;
    void notifyMembers(repo, restaurant.id, [buyer.memberId], { title: "🛍 طلب شراء على حسابك", body: `${egp(amount)} · ${staff?.name ?? "الكاشير"} طالب موافقتك`, url: `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/approvals?id=${id}`, tag: `buy-${id}`, approvalId: id });
  };
  const [ringFrom, setRingFrom] = useState(0);
  useEffect(() => {
    if (!open || !req || req.status !== "pending" || !ringFrom) return;
    let n = 0;
    const t = setInterval(() => {
      if (Date.now() - ringFrom > ESCALATE_MS || ++n > 60) return clearInterval(t);
      push(req.id, req.amount);
    }, 3000);
    return () => clearInterval(t);
  }, [open, req?.id, req?.status, ringFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  // الطلب بيروح لموبايل الموظف أول ما الشاشة تفتح (Saqr 2026-12-14)، والرقم السري على الكاشير لسه متاح
  const autoSent = useRef(false);
  useEffect(() => {
    if (!open) autoSent.current = false;
  }, [open]);
  useEffect(() => {
    if (!open || autoSent.current || reqId || busy || !price || overLimit || charge <= 0 || !live.length) return;
    autoSent.current = true;
    void send();
  }, [open, reqId, busy, !!price, overLimit, charge]); // eslint-disable-line react-hooks/exhaustive-deps
  // ما ردش خلال 3 دقايق: موافقة المدير (رقمه السري هنا أو من موبايله، بيوصله على طول)
  const approve = useApproval();
  const [escalated, setEscalated] = useState(false);
  useEffect(() => {
    setEscalated(false);
  }, [reqId]);
  useEffect(() => {
    if (!open || !req || req.status !== "pending" || !ringFrom || !buyer) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setEscalated(true);
      void approve({ kind: "staff.buy" }, `شراء على حساب ${buyer.profile.name} · ${egp(req.amount)}`, undefined, `${buyer.profile.name} ما ردّ خلال 3 دقايق`, { remote: true, signal: ctl.signal }).then(async (m) => {
        if (!m || ctl.signal.aborted) return;
        const cur = await db.get("staffRequests", req.id);
        if (!cur || cur.status !== "pending") return;
        await db.update("staffRequests", req.id, { status: "approved", data: { ...cur.data, approvedAt: new Date().toISOString(), managerId: m.id, managerName: m.name } });
        await complete({ ...cur, status: "approved" });
      });
    }, Math.max(0, ringFrom + ESCALATE_MS - Date.now()));
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [open, req?.id, req?.status, ringFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  // الموظف يكتب الرقم السري بتاعه على الكاشير نفسه، قبل الإرسال أو وهو مستني (Saqr 2026-12-09)
  const [pinErr, setPinErr] = useState<string | null>(null);
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  const BUY = { kind: "staff.buy" } as const;
  const pinHere = async (pin: string) => {
    if (!buyer || !restaurant) return false;
    let m = await repo.auth.verifyPin(restaurant.id, buyer.memberId, pin).catch(() => null);
    // «الرقم السري غلط» وهو صح (Saqr 2026-12-14 18:48): the employee's file can point at an older user row. The PIN is
    // checked against everyone; it counts when it is the same person (same phone or name), and the message says why otherwise.
    if (!m) {
      const any = await repo.auth.verifyAnyPin(restaurant.id, pin).catch((e: { code?: string }) => (e?.code === "pin_locked" ? ("locked" as const) : e?.code === "pin_shared" ? ("shared" as const) : null));
      const same = (x: { id: string; name: string; phone?: string | null }) => x.id === buyer.memberId || (!!x.phone && buyer.profile.phones.some((p) => samePhone(p, x.phone!))) || (!!x.name.trim() && x.name.trim() === buyer.profile.name.trim());
      if (any && typeof any === "object" && same(any)) m = any;
      // a manager's PIN approves right away (Saqr 2026-12-14 19:05): same as the 3-minute escalation, with no wait
      else if (any && typeof any === "object" && approversFor(BUY).includes(any.role) && memberCan(any, lists, permFor(BUY)!)) {
        setPinErr(null);
        const r = req && req.status === "pending" ? req : await send(false);
        if (!r) return false;
        const cur = (await db.get("staffRequests", r.id)) ?? r;
        await db.update("staffRequests", r.id, { status: "approved", data: { ...cur.data, approvedAt: new Date().toISOString(), managerId: any.id, managerName: any.name } });
        await complete({ ...cur, status: "approved" }, any.name);
        return true;
      } else {
        const roster = any ? [] : await repo.auth.pinRoster(restaurant.id).catch(() => []);
        const me = roster.find((x) => same(x));
        setPinErr(
          any === "locked" ? "محاولات كتير غلط، استنى 30 ثانية وجرب تاني"
          : any === "shared" ? "الرقم السري ده متسجل لأكتر من مستخدم، غيّره من المستخدمين"
          : any && typeof any === "object" ? `الرقم ده لـ ${any.name}، مش لـ ${buyer.profile.name}`
          : me && !me.hasPin ? `${buyer.profile.name} مالوش رقم سري، اعمله من المستخدمين`
          : !me && !any ? `${buyer.profile.name} مش مربوط بمستخدم في النظام، اربطه من ملف الموظف`
          : "الرقم السري غلط",
        );
        return false;
      }
    }
    setPinErr(null);
    const r = req && req.status === "pending" ? req : await send(false);
    if (!r) return false;
    await answerRequest(db, r, true);
    // على طول من غير ما يستنى التحديث: الدفعة تتسجل والطلب يتقفل ويتطبع (Saqr 2026-12-11 21:05)
    await complete({ ...r, status: "approved" });
    return true;
  };

  // the employee approved: the payment goes on his account, the bill closes and the receipt prints, once per request
  const done = useRef<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const complete = async (r: StaffRequest, manager?: string) => {
    if (!check || !buyer || done.current === r.id) return;
    done.current = r.id;
    setCompleting(true);
    try {
      const p = r.amount > 0 ? await takePayment(db, check, { method: "employee", amount: r.amount, tip: 0, tendered: null, reference: buyer.profile.name }) : null;
      // marked used before the bill closes, retried: an approved request left unmarked blocked posting the bill (Saqr 12-27)
      const pid = (p as { id?: string } | null)?.id ?? null;
      for (let i = 0; i < 3; i++) { try { await markUsed(db, r, pid); break; } catch { await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); } }
      toast({ tone: "success", title: manager ? `${manager} وافق (مدير)` : `${buyer.profile.name} وافق`, description: `${egp(r.amount)} على حسابه` });
      await onPaid();
    } catch (e) {
      done.current = null;
      toast({ tone: "error", title: "تعذر تسجيل الدفعة", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setCompleting(false);
    }
  };
  useEffect(() => {
    if (req && req.status === "approved") void complete(req);
  }, [req?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = async () => {
    if (req && req.status === "pending") await cancelRequest(db, req);
    onClose();
  };

  const waiting = req?.status === "pending";
  const declined = req?.status === "declined";
  const showPin = !!buyer && !!price && (!req || waiting || declined) && !overLimit && charge > 0 && !completing;
  return (
    <Dialog open={open} onClose={() => void close()} size={showPin ? "lg" : "md"} title="على حساب موظف" description={buyer ? buyer.profile.name : undefined}>
      {!buyer ? (
        <p className="text-[14px] text-muted">الزبون ده مش موظف مسموح له يشتري على حسابه.</p>
      ) : !price ? (
        <p className="text-[14px] text-muted">جاري الحساب…</p>
      ) : (
        // tablet / laptop: the bill on one side, the PIN on the other, so it fits the screen (Saqr 2026-12-14 19:30)
        <div className={cn("grid content-start gap-4", showPin && "sm:grid-cols-2 sm:gap-x-6 sm:[&>*]:col-start-1")}>
          <dl className="grid gap-1 text-[14.5px]">
            <div className="flex justify-between"><dt className="text-muted">الفاتورة</dt><dd className="num">{egp(price.gross)}</dd></div>
            {price.meal ? <div className="flex justify-between"><dt className="text-muted">وجبة الوردية (مجاناً)</dt><dd className="num">− {egp(price.meal)}</dd></div> : null}
            {price.discount ? <div className="flex justify-between"><dt className="text-muted">خصم الموظف {buyer.profile.pct}%</dt><dd className="num">− {egp(price.discount)}</dd></div> : null}
            {charge !== price.total ? <div className="flex justify-between"><dt className="text-muted">بعد الخصم</dt><dd className="num">{egp(price.total)}</dd></div> : null}
            <div className="flex justify-between border-t border-line pt-1 text-[18px] font-bold"><dt>على حسابه</dt><dd className="num">{egp(req?.amount ?? charge)}</dd></div>
            {left != null ? <div className="flex justify-between text-[13px]"><dt className="text-muted">{draw?.all.limit != null ? `فاضل من مسحوباته في ${word}` : `فاضل من حده في ${word}`}</dt><dd className="num">{egp(left)}</dd></div> : null}
          </dl>
          {overLimit ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-semibold text-danger">{`الفاتورة أكبر من الفاضل من حده في ${word}.`} يدفع الفرق كاش الأول أو يشيل أصناف.</p> : null}
          {completing ? (
            <p className="flex items-center gap-2 rounded-xl bg-ok-soft px-3 py-3 text-[14px] font-semibold text-ok"><Hourglass className="size-5 animate-pulse" /> {buyer.profile.name} وافق، جاري تقفيل الطلب والطباعة…</p>
          ) : waiting && ringFrom ? (
            <p className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-3 text-[14px] font-semibold text-warn"><Hourglass className="size-5 animate-pulse" /> {escalated ? `${buyer.profile.name} ما ردّ خلال 3 دقايق، الطلب اتحول للمدير…` : `مستني ${buyer.profile.name} يوافق من موبايله (بعد 3 دقايق بيتحول للمدير)…`}</p>
          ) : declined ? (
            <p className="flex items-center gap-2 rounded-xl bg-danger-soft px-3 py-3 text-[14px] font-semibold text-danger"><X className="size-5" /> {buyer.profile.name} رفض الطلب</p>
          ) : req ? (
            <p className="rounded-xl bg-ok-soft px-3 py-3 text-[14px] font-semibold text-ok">{STATUS_LABEL[req.status]}</p>
          ) : null}
          {/* الموظف يوافق بالرقم السري على الكاشير نفسه، والموبايل اختياري (Saqr 2026-12-11 21:05) */}
          {showPin ? (
            <div className="grid content-center gap-2 sm:!col-start-2 sm:row-[1/span_8] max-sm:order-none">
              <p className="text-center text-[13.5px] font-semibold">{buyer.profile.name} يكتب الرقم السري بتاعه هنا للموافقة</p>
              <PinPad key={reqId ?? "-"} onComplete={pinHere} error={pinErr} size="md" />
            </div>
          ) : null}
          {(!req || declined || (waiting && !ringFrom)) && !completing ? (
            <Button variant="outline" block icon={<UserRound />} loading={busy} disabled={!!overLimit || !live.length || charge <= 0} onClick={() => void send()}>أو ابعت له يوافق من موبايله</Button>
          ) : null}
          <Button variant="secondary" block onClick={() => void close()}>{waiting ? "إلغاء الطلب" : "رجوع"}</Button>
        </div>
      )}
    </Dialog>
  );
}
