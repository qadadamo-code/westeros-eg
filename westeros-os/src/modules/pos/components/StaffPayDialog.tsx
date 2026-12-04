/**
 * على حساب موظف (Saqr 2026-12-04): الكاشير بيبعت الفاتورة للموظف، والموظف بيوافق بالرقم السري من جهازه.
 * الخصم ووجبة الوردية بيتحسبوا من ملف الموظف ويتحطوا خصم على الفاتورة؛ أول ما يوافق الدفعة بتتسجل والشيك بيتقفل.
 */
import { useEffect, useMemo, useState } from "react";
import { Hourglass, UserRound, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { lineUnitPrice } from "@/data/pricing";
import type { Check, MenuItem, OrderItem, StaffRequest } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";

const egp = (u: Units) => formatMoney(u, { lang: "ar" });
import { Button, Dialog, useToast } from "@/ui";
import { notifyMembers } from "@/modules/cc/hall/staffPush";
import { limitLeft, mealLeft, staffPrice, STATUS_LABEL, type BuyProfile } from "@/modules/cc/staffbuy/model";
import { askEmployee, cancelRequest, markUsed, usedOf } from "@/modules/cc/staffbuy/ops";
import { setBillDiscount } from "../ops";
import { takePayment } from "../sale";

export const STAFF_REASON = "موظف";
export const isStaffDiscount = (c: Pick<Check, "discountReason"> | null) => !!c?.discountReason?.startsWith(STAFF_REASON);

export function StaffPayDialog({ open, onClose, check, items, menu, buyer, onPaid }: {
  open: boolean;
  onClose: () => void;
  check: Check | null;
  items: OrderItem[];
  menu: MenuItem[];
  buyer: { memberId: string; profile: BuyProfile } | null;
  onPaid: () => Promise<void> | void;
}) {
  const db = useDb();
  const repo = useRepo();
  const { staff, restaurant } = useSession();
  const { toast } = useToast();
  const [used, setUsed] = useState<{ today: StaffRequest[]; month: StaffRequest[] } | null>(null);
  const [reqId, setReqId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const req = useLive("staffRequests", { where: { id: reqId ?? "-" } }, { enabled: !!reqId }).data.find((r) => r.id === reqId) ?? null;

  useEffect(() => {
    if (!open || !buyer) return;
    setReqId(null);
    setUsed(null);
    void usedOf(db, buyer.memberId).then(setUsed);
  }, [open, buyer?.memberId]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = items.filter((i) => i.status !== "void");
  const cats = useMemo(() => new Map(menu.map((m) => [m.id, m.categoryId])), [menu]);
  const price = buyer && used ? staffPrice(live.map((i) => ({ catId: cats.get(i.itemId) ?? null, gross: lineUnitPrice(i) * i.qty - (i.discount || 0) })), buyer.profile, mealLeft(buyer.profile, used.today)) : null;
  const left = buyer && used ? limitLeft(buyer.profile, used.month) : null;
  const overLimit = price && left != null && price.total > left;

  /** the staff price becomes the bill's discount (the reason starts with «موظف») */
  const setDiscount = async (on: boolean) => {
    if (!check || !price || !buyer) return;
    const off = price.meal + price.discount;
    if (on && off > 0) await setBillDiscount(db, check.id, { kind: "amount", value: off }, `${STAFF_REASON}: ${buyer.profile.name}`, null);
    else if (isStaffDiscount(check)) await setBillDiscount(db, check.id, null, null, null);
  };

  const send = async () => {
    if (!check || !price || !buyer || overLimit) return;
    setBusy(true);
    try {
      await setDiscount(true);
      const fresh = await db.get("checks", check.id);
      const amount = Math.max(0, (fresh?.total ?? price.total) - (fresh?.paid ?? 0));
      const r = await askEmployee(db, {
        memberId: buyer.memberId, checkId: check.id, branchId: check.branchId, amount,
        data: { name: buyer.profile.name, cashier: staff?.name ?? "", cashierId: staff?.id ?? null, gross: price.gross, meal: price.meal, discount: price.discount, pct: buyer.profile.pct, lines: live.map((i) => ({ qty: i.qty, name: i.name.ar || i.name.en })), finEmployeeId: buyer.profile.finEmployeeId },
      });
      setReqId(r.id);
      if (restaurant) void notifyMembers(repo, restaurant.id, [buyer.memberId], { title: "🛍 طلب شراء على حسابك", body: `${egp(amount)} · افتح البرنامج ووافق بالرقم السري`, url: `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/me`, tag: `buy-${r.id}` });
    } catch (e) {
      toast({ tone: "error", title: "تعذر إرسال الطلب", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  // the employee approved: the payment goes on his account and the bill closes
  useEffect(() => {
    if (!req || req.status !== "approved" || !check || !buyer) return;
    let gone = false;
    void (async () => {
      try {
        const p = req.amount > 0 ? await takePayment(db, check, { method: "employee", amount: req.amount, tip: 0, tendered: null, reference: buyer.profile.name }) : null;
        if (gone) return;
        await markUsed(db, req, (p as { id?: string } | null)?.id ?? null);
        toast({ tone: "success", title: `${buyer.profile.name} وافق`, description: `${egp(req.amount)} على حسابه` });
        await onPaid();
      } catch (e) {
        toast({ tone: "error", title: "تعذر تسجيل الدفعة", description: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => void (gone = true);
  }, [req?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = async () => {
    if (req && req.status === "pending") await cancelRequest(db, req);
    if (!req || req.status !== "approved") await setDiscount(false).catch(() => undefined);
    onClose();
  };

  const waiting = req?.status === "pending";
  const declined = req?.status === "declined";
  return (
    <Dialog open={open} onClose={() => void close()} size="md" title="على حساب موظف" description={buyer ? buyer.profile.name : undefined}>
      {!buyer ? (
        <p className="text-[14px] text-muted">الزبون ده مش موظف مسموح له يشتري على حسابه.</p>
      ) : !price ? (
        <p className="text-[14px] text-muted">جاري الحساب…</p>
      ) : (
        <div className="grid gap-4">
          <dl className="grid gap-1 text-[14.5px]">
            <div className="flex justify-between"><dt className="text-muted">الفاتورة</dt><dd className="num">{egp(price.gross)}</dd></div>
            {price.meal ? <div className="flex justify-between"><dt className="text-muted">وجبة الوردية (مجاناً)</dt><dd className="num">− {egp(price.meal)}</dd></div> : null}
            {price.discount ? <div className="flex justify-between"><dt className="text-muted">خصم الموظف {buyer.profile.pct}%</dt><dd className="num">− {egp(price.discount)}</dd></div> : null}
            <div className="flex justify-between border-t border-line pt-1 text-[18px] font-bold"><dt>على حسابه</dt><dd className="num">{egp(price.total)}</dd></div>
            {left != null ? <div className="flex justify-between text-[13px]"><dt className="text-muted">فاضل من حده الشهري</dt><dd className="num">{egp(left)}</dd></div> : null}
          </dl>
          {overLimit ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-semibold text-danger">الفاتورة أكبر من الفاضل من حده الشهري. يدفع الفرق كاش الأول أو يشيل أصناف.</p> : null}
          {waiting ? (
            <p className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-3 text-[14px] font-semibold text-warn"><Hourglass className="size-5 animate-pulse" /> مستني {buyer.profile.name} يوافق ويكتب الرقم السري من جهازه…</p>
          ) : declined ? (
            <p className="flex items-center gap-2 rounded-xl bg-danger-soft px-3 py-3 text-[14px] font-semibold text-danger"><X className="size-5" /> {buyer.profile.name} رفض الطلب</p>
          ) : req ? (
            <p className="rounded-xl bg-ok-soft px-3 py-3 text-[14px] font-semibold text-ok">{STATUS_LABEL[req.status]}</p>
          ) : null}
          {!req || declined ? (
            <Button size="lg" block icon={<UserRound />} loading={busy} disabled={!!overLimit || !live.length} onClick={() => void send()}>ابعت للموظف يوافق</Button>
          ) : null}
          <Button variant="secondary" block onClick={() => void close()}>{waiting ? "إلغاء الطلب" : "رجوع"}</Button>
        </div>
      )}
    </Dialog>
  );
}
