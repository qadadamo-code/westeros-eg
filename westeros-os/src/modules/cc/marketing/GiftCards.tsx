/** كروت الهدايا (التسويق): البيع من الكاشير أو من هنا، الرصيد المستحق، وحركة كل كارت. */
import { useMemo, useState } from "react";
import { Gift, Plus, Search, Wallet } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { GiftCard, GiftCardTxn, StaffRequest } from "@/data/types";
import { formatMoney, major, sumUnits, type Units } from "@/lib/money";
import { isExpired, normalizeGiftCode } from "@/lib/promo";
import { Badge, Button, Dialog, EmptyState, Input, Money, Select, StatTile, Table, useToast, type Column } from "@/ui";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { MoneyInput, NumberInput } from "@/modules/marketing/ui";
import { useShift } from "@/modules/pos/usePos";
import { activePayMethods } from "../finance/payMethods";
import { fmtAt } from "../lib";
import { useArea } from "../useAccess";
import { outstanding, sellGiftCardAtTill } from "./gift";
import { issueRedeem, REDEEM, redeemOf } from "../hr/pointsRedeem";
import { useSession } from "@/auth/session";

const KIND: Record<GiftCardTxn["kind"], string> = { issue: "بيع", redeem: "دفع بيه", topup: "شحن", refund: "رجوع للكارت", void: "إلغاء", expire: "انتهاء" };
const money = (u: number) => formatMoney(u, { lang: "ar", whole: true });

export default function GiftCards() {
  const area = useArea();
  const cards = useLive("giftCards", { orderBy: [{ field: "createdAt", dir: "desc" }] }).data;
  const txns = useLive("giftCardTxns", { orderBy: [{ field: "createdAt", dir: "desc" }] }).data;
  const [q, setQ] = useState("");
  const [sell, setSell] = useState(false);
  const [open, setOpen] = useState<GiftCard | null>(null);
  const now = new Date();
  const sold30 = sumUnits(cards.filter((c) => Date.parse(c.createdAt) > now.getTime() - 30 * 86_400_000).map((c) => c.initial));
  const used = sumUnits(txns.filter((t) => t.kind === "redeem").map((t) => t.amount)) - sumUnits(txns.filter((t) => t.kind === "refund").map((t) => t.amount));
  const expired = sumUnits(cards.filter((c) => c.status === "active" && isExpired(c, now)).map((c) => c.balance));
  const rows = useMemo(() => cards.filter((c) => !q.trim() || normalizeGiftCode(q) === c.code || c.code.includes(q.toUpperCase()) || c.purchaser?.name.includes(q) || c.recipient?.name.includes(q) || c.purchaser?.phone.includes(q)), [cards, q]);
  const cols: Column<GiftCard>[] = [
    { key: "code", header: "الكود", cell: (c) => <span className="num font-semibold" dir="ltr">{c.code}</span> },
    { key: "who", header: "المشتري ← المستلم", hideOnMobile: true, cell: (c) => <span className="text-[13px]">{c.purchaser?.name || c.purchaser?.phone || "—"}{c.recipient?.name ? ` ← ${c.recipient.name}` : ""}</span> },
    { key: "at", header: "اتباع", hideOnMobile: true, cell: (c) => <span className="num text-[12.5px] text-muted">{fmtAt(c.createdAt)}</span> },
    { key: "init", header: "القيمة", align: "end", cell: (c) => <Money value={c.initial} compact /> },
    { key: "bal", header: "الرصيد", align: "end", cell: (c) => <Money value={c.balance} className="font-semibold" /> },
    { key: "st", header: "الحالة", align: "end", cell: (c) => <Badge size="sm" tone={isExpired(c, now) ? "danger" : c.status === "active" ? "ok" : "neutral"}>{isExpired(c, now) ? "منتهي" : c.status === "active" ? "شغال" : c.status === "redeemed" ? "اتصرف كله" : "ملغي"}</Badge> },
  ];
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<Wallet />} label="رصيد مستحق للزباين" help="مجموع الرصيد الباقي على كروت الهدايا الشغالة. ده التزام في حساب «كروت هدايا مستحقة»." value={money(outstanding(cards))} sub="التزام في حساب «كروت هدايا مستحقة»" />
        <StatTile index={1} icon={<Gift />} label="اتباع آخر ٣٠ يوم" help="مجموع قيمة الكروت اللي اتباعت أو اتشحنت في آخر 30 يوم." value={money(sold30)} />
        <StatTile index={2} tone="ok" label="اتدفع بيه" help="مجموع المبالغ اللي اتدفعت بكروت الهدايا في فواتير." value={money(used)} />
        <StatTile index={3} tone="warn" label="منتهي ومتصرفش" help="الرصيد اللي كان باقي على كروت انتهت صلاحيتها." value={money(expired)} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Input wrapClassName="min-w-60 flex-1" icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="كود الكارت أو الاسم أو الموبايل" aria-label="بحث" />
        {area.add ? <Button icon={<Plus className="size-4" />} onClick={() => setSell(true)}>بيع كارت هدية</Button> : null}
      </div>
      <p className="text-[13px] text-muted">بيع الكارت مش مبيعات ومالوش ضريبة: بيتسجل التزام للزبون، ولما يدفع بيه فاتورة بيقل الالتزام وبتتسجل المبيعات ساعتها.</p>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-sf-sm">
        <Table columns={cols} rows={rows} rowKey={(c) => c.id} onRowClick={setOpen} caption="كروت الهدايا" empty={<EmptyState compact icon={<Gift />} title="مفيش كروت هدايا لسه" />} />
      </div>
      <SellGiftDialog open={sell} onClose={() => setSell(false)} />
      <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.code} description={open ? `الرصيد ${money(open.balance)} من ${money(open.initial)}` : ""}>
        {open ? (
          <div className="grid gap-3 pb-1">
            <div className="grid place-items-center rounded-2xl bg-white p-3"><QrSvg value={open.code} fg="#000" className="size-36" /></div>
            <p className="text-[13px] text-muted">بينتهي: {open.expiresAt ? fmtAt(open.expiresAt) : "مفتوح"}{open.recipient?.message ? ` · «${open.recipient.message}»` : ""}</p>
            <ul className="grid gap-1 text-[13.5px]">
              {txns.filter((t) => t.giftCardId === open.id).map((t) => (
                <li key={t.id} className="flex justify-between rounded-xl bg-surface-2 px-3 py-1.5">
                  <span>{KIND[t.kind]} · <span className="num">{fmtAt(t.createdAt)}</span></span>
                  <Money value={t.kind === "redeem" ? -t.amount : t.amount} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

/** بيع كارت هدية: كاش (يدخل درج الوردية المفتوحة على الجهاز) أو أي طريقة دفع للبيع من الحسابات. */
export function SellGiftDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const { shift } = useShift();
  const fin = useLive("finSettings").data[0];
  const methods = activePayMethods((fin?.data ?? {}) as never, "sales").filter((m) => (m.base ?? "card") !== "cash" && !m.offBranches?.includes(shift?.branchId ?? ""));
  const [amount, setAmount] = useState<Units>(major(500));
  const [how, setHow] = useState("cash");
  const [days, setDays] = useState(365);
  const [buyer, setBuyer] = useState({ name: "", phone: "" });
  const [to, setTo] = useState({ name: "", phone: "", message: "" });
  const [done, setDone] = useState<GiftCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const close = () => { setDone(null); setErr(""); onClose(); };
  // نقاط الموظفين (Mohammed 2026-12-12): طلبات تحويل نقاط لكارت هدية، الكاشير بيصدرها من غير فلوس
  const { staff } = useSession();
  const redeems = useLive("staffRequests", { where: { kind: REDEEM, status: "pending" } }, { enabled: open }).data.filter((r) => r.kind === REDEEM && r.status === "pending");
  const issue = async (r: StaffRequest) => {
    setBusy(true);
    try { const c = await issueRedeem(db, r, staff?.name ?? ""); setDone(c); toast({ title: `كارت ${redeemOf(r).name}`, description: c.code, tone: "success" }); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const noShift = how === "cash" && !shift;
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      const c = await sellGiftCardAtTill(db, { amount, how, shift, days, buyer: buyer.name || buyer.phone ? buyer : null, recipient: to.name || to.phone ? to : null });
      setDone(c);
      toast({ title: "اتباع كارت هدية", description: c.code, tone: "success" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const wa = done && (to.phone || buyer.phone) ? `https://wa.me/${(to.phone || buyer.phone).replace(/\D/g, "").replace(/^0/, "20")}?text=${encodeURIComponent(`${to.name ? `${to.name}، ` : ""}ليك كارت هدية بقيمة ${money(done.initial)}${to.message ? `\n${to.message}` : ""}\nالكود: ${done.code}`)}` : null;
  return (
    <Dialog
      open={open}
      onClose={close}
      title={done ? "الكارت جاهز" : "بيع كارت هدية"}
      footer={done ? (
        <div className="flex w-full gap-2">
          {wa ? <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-11 flex-1 items-center justify-center rounded-xl border border-line font-semibold hover:bg-surface-2">ابعته واتساب</a> : null}
          <Button className="flex-1" onClick={close}>تمام</Button>
        </div>
      ) : (
        <Button block size="lg" loading={busy} disabled={amount <= 0 || noShift} onClick={() => void save()}>خد {money(amount)}</Button>
      )}
    >
      {done ? (
        <div className="grid place-items-center gap-3 pb-1 text-center">
          <div className="w-full max-w-xs rounded-[22px] bg-[linear-gradient(135deg,var(--sf-primary),color-mix(in_srgb,var(--sf-brass)_70%,black))] p-5 text-white shadow-sf-lg">
            <p className="text-[13px] opacity-80">كارت هدية</p>
            <p className="mt-2 font-display text-[30px] font-semibold"><Money value={done.initial} /></p>
            <p className="num mt-3 text-[17px] tracking-wider" dir="ltr">{done.code}</p>
          </div>
          <div className="rounded-2xl bg-white p-2"><QrSvg value={done.code} fg="#000" className="size-32" /></div>
          <p className="text-[13px] text-muted">الزبون يدفع بيه من «كارت هدية» في شاشة الدفع بالكود أو بالباركود.</p>
        </div>
      ) : (
        <div className="grid gap-4 pb-1">
          {redeems.length ? (
            <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass-soft/20 p-3">
              <p className="text-[13.5px] font-semibold">موظفين عايزين يحوّلوا نقاطهم لكارت</p>
              {redeems.map((r) => { const d = redeemOf(r); return (
                <div key={r.id} className="flex flex-wrap items-center gap-2 text-[14px]"><b>{d.name}</b><span className="text-muted">{d.pts} نقطة</span><span className="flex-1" /><Button size="sm" loading={busy} onClick={() => void issue(r)}>اصدر كارت {money(r.amount)}</Button></div>
              ); })}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {[250, 500, 1000, 2000].map((v) => (
              <button key={v} type="button" onClick={() => setAmount(major(v))} className={`num h-11 rounded-xl border px-4 font-semibold ${amount === major(v) ? "border-primary bg-primary text-primary-ink" : "border-line hover:bg-surface-2"}`}>{v}</button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <MoneyInput label="القيمة" value={amount} onChange={setAmount} />
            <Select label="الدفع" value={how} onChange={(e) => setHow(e.target.value)} options={[{ value: "cash", label: "كاش" }, ...methods.map((m) => ({ value: m.id, label: m.name }))]} />
            <Input label="اسم المشتري" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} />
            <Input label="موبايل المشتري" dir="ltr" inputMode="tel" value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} />
            <Input label="اسم المستلم (اختياري)" value={to.name} onChange={(e) => setTo({ ...to, name: e.target.value })} />
            <Input label="موبايل المستلم (اختياري)" dir="ltr" inputMode="tel" value={to.phone} onChange={(e) => setTo({ ...to, phone: e.target.value })} />
            <Input label="رسالة على الكارت" value={to.message} onChange={(e) => setTo({ ...to, message: e.target.value })} />
            <NumberInput label="صلاحية الكارت" suffix="يوم" value={days} hint="٠ = مفتوح" onChange={(n) => setDays(Math.max(0, Math.round(n)))} />
          </div>
          {noShift ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">الكاش لازم يدخل درج وردية مفتوحة على الجهاز ده. افتح وردية من الكاشير أو اختار طريقة دفع تانية.</p> : null}
          {err ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p> : null}
        </div>
      )}
    </Dialog>
  );
}
