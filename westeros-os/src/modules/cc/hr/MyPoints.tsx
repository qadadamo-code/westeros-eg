/** صفحتي > نقاطي: رصيد الشهر والمستوى والمكافأة المتوقعة وكل حركة بسببها، والاعتراض على أي خصم في وقته. */
import { useState } from "react";
import { Award } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, Input, Textarea, useToast } from "@/ui";
import { K } from "./model";
import { LEVEL, canObject, type PointLine } from "./points";
import { PointLines } from "./Points";
import { usePoints } from "./usePoints";
import type { Hrx } from "./useHrx";
import { err } from "./ui";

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
      <CardHeader icon={<Award />} title="نقاطي" subtitle={`البداية ${rules.start} نقطة في الشهر. كل نقطة فوقها = ${rules.pointValue} ج.م.`} />
      <div className="grid gap-3">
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
      {obj ? (
        <Dialog open onClose={() => setObj(null)} title={`اعتراض على: ${obj.label}`} footer={<><Button variant="ghost" onClick={() => setObj(null)}>رجوع</Button><Button disabled={!text.trim()} onClick={send}>ابعت</Button></>}>
          <Textarea label="ليه بتعترض؟" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </Dialog>
      ) : null}
    </Card>
  );
}
