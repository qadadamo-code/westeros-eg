/** صفحتي > نقاطي: رصيد الشهر والمستوى والمكافأة المتوقعة وكل حركة بسببها، والاعتراض على أي خصم في وقته. */
import { useState } from "react";
import { Award, Gift } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, Input, Textarea, useToast } from "@/ui";
import { K } from "./model";
import { LEVEL, canObject, type PointLine } from "./points";
import { PointLines } from "./Points";
import { usePoints } from "./usePoints";
import type { Hrx } from "./useHrx";
import { err } from "./ui";
import { askRedeem, pointsBalance, REDEEM, redeemOf } from "./pointsRedeem";

export function MyPoints({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const [month, setMonth] = useState(hrx.today.slice(0, 7));
  const { rows, rules } = usePoints(hrx, month, memberId);
  const me = rows[0];
  const [obj, setObj] = useState<PointLine | null>(null);
  const [text, setText] = useState("");
  const mine = hrx.by(K.ack).filter((a) => a.memberId === memberId && (a.data as { objection?: { key: string } }).objection);
  const objected = new Map(mine.map((a) => [(a.data as { objection: { key: string; month: string } }).objection.key + "|" + (a.data as { objection: { month: string } }).objection.month, a.data as { decision?: string }]));
  // كروت الهدايا (Mohammed 2026-12-12): رصيد النقاط من الشهور اللي اتقفلت، يحوّله لكارت هدية يستلمه من الكاشير
  const redeems = useLive("staffRequests", { where: { kind: REDEEM, memberId } }).data;
  const balance = pointsBalance(hrx.by(K.pointsBank), redeems, memberId);
  const [conv, setConv] = useState<number | null>(null);
  const convert = async () => {
    if (!conv) return;
    try {
      await askRedeem(db, { memberId, branchId: hrx.memberById.get(memberId)?.branchIds[0] ?? null, name: hrx.name(memberId), pts: conv, pointValue: rules.pointValue });
      toast({ tone: "success", title: "اتبعت للكاشير", description: "روح للكاشير يصدرلك الكارت" });
      setConv(null);
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  const send = async () => {
    if (!obj || !text.trim()) return;
    try {
      await db.insert("hrDocs", { kind: K.ack, code: "", name: `اعتراض على نقاط: ${obj.label}`, memberId, branchId: null, status: "active", date: hrx.today, data: { objection: { key: obj.key, label: obj.label, pts: obj.pts, month, date: obj.date }, text: text.trim() } });
      toast({ tone: "success", title: "اعتراضك اتبعت للإدارة" });
      setObj(null); setText("");
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  return (
    <Card>
      <CardHeader icon={<Award />} title="نقاطي" subtitle={rules.reward === "gift" ? `البداية ${rules.start} نقطة في الشهر. كل نقطة فوقها بتدخل رصيدك (${rules.pointValue} ج.م للنقطة) وتحوّلها لكارت هدية.` : `البداية ${rules.start} نقطة في الشهر. كل نقطة فوقها = ${rules.pointValue} ج.م.`} />
      <div className="px-5 pb-5 grid gap-3">
        {rules.reward === "gift" ? (
          <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass-soft/20 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <Gift className="size-5 text-brass" />
              <span className="text-[14px]">رصيدك للتحويل: <b className="tabular-nums">{balance}</b> نقطة = <b>{balance * rules.pointValue} ج.م</b></span>
              <span className="flex-1" />
              <Button size="sm" disabled={balance < rules.redeemMin} onClick={() => setConv(balance)}>حوّل لكارت هدية</Button>
            </div>
            {balance < rules.redeemMin ? <p className="text-[12.5px] text-muted">تقدر تحوّل لما رصيدك يوصل {rules.redeemMin} نقطة. النقاط بتدخل رصيدك لما الإدارة تقفل الشهر.</p> : null}
            {redeems.filter((r) => r.status === "pending" || r.status === "used").slice(0, 5).map((r) => { const d = redeemOf(r); return (
              <div key={r.id} className="flex flex-wrap items-center gap-2 text-[13px]"><span>{d.pts} نقطة = {d.pts * d.pointValue} ج.م</span><span className="flex-1" />{r.status === "pending" ? <Badge size="sm" tone="warn">مستني الكاشير</Badge> : <Badge size="sm" tone="ok">الكارت: <span dir="ltr" className="num">{d.cardCode}</span></Badge>}</div>
            ); })}
          </div>
        ) : null}
        <Input label="الشهر" type="month" dir="ltr" wrapClassName="w-44" value={month} max={hrx.today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        {me ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <b className="text-[28px] tabular-nums">{me.m.total}</b><span className="text-muted">نقطة</span>
              <Badge tone={LEVEL[me.m.level].tone}>{LEVEL[me.m.level].label}</Badge>
              <span className="text-[13.5px] text-muted">{me.eligible ? `مكافأتك لحد دلوقتي ${me.m.cash} ج.م` : "إنت تحت الاختبار: بتجمع نقاط من غير فلوس"}</span>
            </div>
            <PointLines lines={me.m.lines} start={rules.start} onObject={(l) => (objected.has(l.key + "|" + month) ? toast({ title: `اعترضت قبل كده: ${objected.get(l.key + "|" + month)?.decision === "accepted" ? "اتقبل" : objected.get(l.key + "|" + month)?.decision === "rejected" ? "اترفض" : "مستني الإدارة"}` }) : canObject(l.date, rules) ? setObj(l) : toast({ tone: "warn", title: `وقت الاعتراض خلص (${rules.objectionHours} ساعة)` }))} />
          </>
        ) : <p className="text-muted">لسه مفيش نقاط.</p>}
      </div>
      {conv ? (
        <Dialog open onClose={() => setConv(null)} title="تحويل نقاطك لكارت هدية" footer={<><Button variant="ghost" onClick={() => setConv(null)}>رجوع</Button><Button disabled={conv < rules.redeemMin || conv > balance} onClick={() => void convert()}>حوّل {conv * rules.pointValue} ج.م</Button></>}>
          <div className="grid gap-2">
            <Input label="عدد النقاط" dir="ltr" inputMode="numeric" value={String(conv)} onChange={(e) => setConv(Math.max(0, Math.min(balance, Number(e.target.value.replace(/\D/g, "")) || 0)))} hint={`من ${rules.redeemMin} لحد ${balance}`} />
            <p className="text-[13px] text-muted">الكاشير هيصدرلك كارت هدية بالقيمة دي، وتستخدمه في أي طلب.</p>
          </div>
        </Dialog>
      ) : null}
      {obj ? (
        <Dialog open onClose={() => setObj(null)} title={`اعتراض على: ${obj.label}`} footer={<><Button variant="ghost" onClick={() => setObj(null)}>رجوع</Button><Button disabled={!text.trim()} onClick={send}>ابعت</Button></>}>
          <Textarea label="ليه بتعترض؟" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </Dialog>
      ) : null}
    </Card>
  );
}
