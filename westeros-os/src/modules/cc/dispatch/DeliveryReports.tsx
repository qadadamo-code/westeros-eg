/** تقارير التوصيل ونقاط المندوبين (Saqr 2026-12-11، التوصيل مرحلة 4): جوه تبويب «التقرير» في شاشة المشرف. */
import { useMemo } from "react";
import { Trophy } from "lucide-react";
import type { FinDoc } from "@/data/financeTypes";
import type { GuestFeedback } from "@/data/types";
import { useLive } from "@/data/hooks";
import { channelFor } from "@/data/channels";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { Card, CardHeader } from "@/ui";
import { driverRateMaps, rateSetupOf } from "../ratings/model";
import { onlineOf } from "../online/setup";
import { listsOf } from "../lib";
import { byChannel, byHour, byZone, driverPoints, lateOrders, POINTS, stageAverages, type ROrder } from "./reports";

const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const m = (x: number | null) => (x == null ? "—" : `${x} د`);

export function DeliveryReports({ orders, drivers, lateMin, feedback }: { orders: ROrder[]; drivers: FinDoc[]; lateMin: number; feedback: GuestFeedback[] }) {
  const settings = useLive("settings").data[0];
  const st = useMemo(() => stageAverages(orders), [orders]);
  const late = useMemo(() => lateOrders(orders, lateMin), [orders, lateMin]);
  const zones = useMemo(() => byZone(orders), [orders]);
  const hours = useMemo(() => byHour(orders), [orders]);
  const chans = useMemo(() => byChannel(orders, (o) => o.dispatch?.aggregator?.id ?? channelFor(settings, o)?.name ?? "توصيل"), [orders, settings]);
  const mfg = useLive("mfgSettings").data[0];
  const rs = useMemo(() => rateSetupOf(onlineOf(mfg ? listsOf(mfg) : null).ratings), [mfg]);
  const { stars, pts } = useMemo(() => { const by = new Map(orders.map((o) => [o.id, o.driverId])); return driverRateMaps(feedback as never, rs, (id) => by.get(id)); }, [feedback, rs, orders]);
  const board = useMemo(() => drivers.map((d) => ({ d, ...driverPoints(orders, d.id, lateMin, stars, pts) })).filter((x) => x.delivered > 0).sort((a, b) => b.points - a.points), [drivers, orders, lateMin, stars, pts]);
  const peak = Math.max(1, ...hours);
  const tile = (label: string, v: string, tone = "") => <div className={cn("grid justify-items-center rounded-2xl bg-surface-2 px-2 py-3", tone)}><span className="num text-[24px] font-black leading-none">{v}</span><span className="text-[12.5px] font-semibold text-muted">{label}</span></div>;
  return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <h3 className="font-bold">متوسط وقت كل مرحلة</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {tile("اتسلم", String(st.delivered))}
          {tile("المطبخ", m(st.kitchen))}
          {tile("انتظار المندوب", m(st.wait))}
          {tile("الطريق", m(st.road))}
          {tile("من الطلب للباب", m(st.total), "bg-brass-soft")}
        </div>
      </Card>

      <Card className="p-0">
        <CardHeader icon={<Trophy />} title="ترتيب المندوبين بالنقاط" subtitle={`كل تسليم ${POINTS.delivered} نقط · في الوقت +${POINTS.onTime} · متأخر ${POINTS.late} · كل نجمة تقييم ${POINTS.star}`} />
        <div className="grid gap-1.5 px-5 pb-5">
          {board.length ? board.map((x, i) => (
            <div key={x.d.id} className={cn("flex items-center gap-3 rounded-xl px-3 py-2", i === 0 ? "bg-brass-soft" : "bg-surface-2")}>
              <span className="w-8 text-center text-[20px]">{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : <span className="num text-[15px] text-muted">{i + 1}</span>}</span>
              <span className="min-w-0 flex-1 truncate font-bold">{x.d.name}</span>
              <span className="text-[13px] text-muted"><span className="num">{x.delivered}</span> طلب · <span className="num">{x.late}</span> متأخر{x.rating != null ? <> · <span className="num">{x.rating}</span> ★</> : null}</span>
              <span className="num min-w-14 text-end text-[18px] font-black">{x.points}</span>
            </div>
          )) : <p className="py-4 text-center text-muted">لسه مفيش تسليمات في الفترة دي</p>}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <CardHeader title="الطلبات المتأخرة" subtitle={`عدّت الوقت الموعود، أو ${lateMin} دقيقة لو مفيش وعد`} />
          <div className="max-h-80 overflow-y-auto px-5 pb-5 thin-scrollbar">
            {late.length ? (
              <table className="w-full text-[14px]">
                <thead className="text-muted"><tr><th className="py-1.5 text-start">الطلب</th><th className="text-start">المنطقة</th><th className="text-start">استغرق</th><th className="text-start">اتأخر</th></tr></thead>
                <tbody>{late.slice(0, 50).map((x) => <tr key={x.o.id} className="border-t border-line"><td className="num py-1.5 font-semibold">#{x.o.number}</td><td>{x.o.delivery?.area || "—"}</td><td className="num">{m(x.total == null ? null : Math.round(x.total))}</td><td className="num font-bold text-danger">{x.over} د</td></tr>)}</tbody>
              </table>
            ) : <p className="py-4 text-center text-ok">مفيش طلبات متأخرة 👏</p>}
          </div>
        </Card>
        <Card className="p-0">
          <CardHeader title="ساعات الذروة" subtitle="عدد طلبات التوصيل في كل ساعة" />
          <div className="flex h-44 items-end gap-0.5 px-5 pb-5" dir="ltr" aria-label="عدد الطلبات بالساعة">
            {hours.map((n, h) => (
              <div key={h} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${h}:00 · ${n} طلب`}>
                {n ? <span className="num text-[10px] text-muted">{n}</span> : null}
                <div className={cn("w-full rounded-t", n === peak && n > 0 ? "bg-brass" : "bg-primary/40")} style={{ height: `${(n / peak) * 120}px` }} />
                <span className="num text-[9.5px] text-muted">{h}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-0">
          <CardHeader title="المناطق" subtitle="عدد الطلبات ومتوسط الطريق والإجمالي ورسوم التوصيل" />
          <div className="max-h-80 overflow-y-auto px-5 pb-5 thin-scrollbar">
            <table className="w-full text-[14px]">
              <thead className="text-muted"><tr><th className="py-1.5 text-start">المنطقة</th><th className="text-start">الطلبات</th><th className="text-start">الطريق</th><th className="text-start">للباب</th><th className="text-start">الرسوم</th></tr></thead>
              <tbody>{zones.map((z) => <tr key={z.area} className="border-t border-line"><td className="py-1.5 font-semibold">{z.area}</td><td className="num">{z.orders}</td><td className="num">{m(z.road)}</td><td className="num">{m(z.total)}</td><td className="num">{z.fees ? money(z.fees) : "—"}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
        <Card className="p-0">
          <CardHeader title="القنوات والتطبيقات" subtitle="منين جت طلبات التوصيل" />
          <div className="grid gap-1.5 px-5 pb-5">
            {chans.map((c) => <div key={c.name} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2"><span className="font-semibold">{c.name}</span><span className="text-[13.5px]"><span className="num font-bold">{c.orders}</span> طلب{c.fees ? <> · رسوم <span className="num">{money(c.fees)}</span></> : null}</span></div>)}
          </div>
        </Card>
      </div>
    </div>
  );
}
