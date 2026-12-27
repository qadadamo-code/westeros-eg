/** نقاط تقييم الطلب أونلاين (Saqr 12-27): نقلت من إعدادات الموقع لخانة الولاء */
import { useDb, useLive } from "@/data/hooks";
import { Card, Input } from "@/ui";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { onlineOf } from "../online/setup";

export function RatePoints({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const mfg = useLive("mfgSettings").data[0];
  if (!mfg) return null;
  const lists = listsOf(mfg);
  const o = onlineOf(lists);
  return (
    <Card className="grid gap-3 p-4">
      <Head title="نقاط تقييم الطلب" help="الزبون العضو اللي بيقيّم طلبه من الموقع بياخد النقاط دي. 0 = مفيش نقاط على التقييم." />
      <div className="grid sm:grid-cols-3">
        <Input label="النقاط لكل تقييم" inputMode="numeric" dir="ltr" key={o.ratePoints ?? 10} defaultValue={String(o.ratePoints ?? 10)} disabled={readOnly}
          onBlur={(e) => { const v = Math.max(0, Math.min(1000, Math.floor(Number(e.target.value) || 0))); if (v !== (o.ratePoints ?? 10)) void db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...o, ratePoints: v } } }); }} />
      </div>
    </Card>
  );
}
