/**
 * Saqr 2026-12-27: الطلب لما يعدّي موعد التسليم المتوقع بنص ساعة وهو لسه «في الطريق»، موبايل المندوب وشاشة مشرف المندوبين
 * بيرنّوا رنّة متواصلة (جرس + اهتزاز كل كام ثانية) لحد ما الطلب يتعلّم «اتسلّم» أو المندوب يبلّغ عن مشكلة.
 * المشرف يقدر يدوس «شفته» فتسكت عنده ١٠ دقايق وترجع لو الطلب لسه متحلّش.
 */
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { DriverRules } from "@/data/types";
import { startOfDay } from "@/lib/time";
import { ring } from "../hall/alert";
import { roadRing } from "./rules";
import type { DRow } from "./useDispatch";

const SNOOZE_MIN = 10;

export function RoadAlarm({ rows, rules, now, role, onOpen }: { rows: DRow[]; rules: DriverRules; now: number; role: "driver" | "supervisor"; onOpen: (id: string) => void }) {
  const [snooze, setSnooze] = useState<Record<string, number>>({});
  // طلبات الأيام اللي فاتت ليها زر لوحدها عند المشرف، ما بترنش
  const dayStart = startOfDay().toISOString();
  const hot = rows.filter((r) => r.o.openedAt >= dayStart && roadRing(r.o, r.stage, rules, now));
  const active = hot.filter((r) => !(snooze[r.o.id] > Date.now()));
  const key = active.map((r) => r.o.id).join("|");
  useEffect(() => {
    if (!key) return;
    const buzz = () => {
      ring("bell", 2);
      navigator.vibrate?.([700, 200, 700, 200, 700]);
    };
    buzz();
    const t = setInterval(buzz, 7000);
    return () => clearInterval(t);
  }, [key]);
  if (!active.length) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[60] grid gap-2 bg-danger px-3 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] text-white shadow-2xl">
      {active.map((r) => (
        <div key={r.o.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
          <AlertTriangle className="size-6 shrink-0 animate-pulse" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-black">طلب <span className="num">#{r.o.number}</span> تأخر في الطريق أكتر من نص ساعة</p>
            <p className="text-[12.5px] opacity-90">{role === "driver" ? "علّم «سلّمت» أو بلّغ عن مشكلة عشان الرنّة توقف" : "المندوب لسه ما علّمش اتسلّم ولا بلّغ عن مشكلة"}{r.cust ? ` · ${r.cust}` : ""}</p>
          </div>
          <button type="button" onClick={() => onOpen(r.o.id)} className="rounded-lg bg-white px-3 py-1.5 text-[13.5px] font-black text-danger">افتح الطلب</button>
          {role === "supervisor" ? (
            <button type="button" onClick={() => setSnooze((s) => ({ ...s, [r.o.id]: Date.now() + SNOOZE_MIN * 60_000 }))} className="rounded-lg border border-white/60 px-3 py-1.5 text-[13.5px] font-bold">شفته ({SNOOZE_MIN} د)</button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
