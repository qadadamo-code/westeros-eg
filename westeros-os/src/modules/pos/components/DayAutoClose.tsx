import { useEffect, useRef } from "react";
import { useDb, useLive } from "@/data/hooks";
import { listsOf } from "@/modules/cc/lib";
import { printOf } from "@/modules/cc/print/setup";
import { autoCloseDue, closesForDevice, lastCloseOf, openDayStart, useDayCloses } from "../workDays";
import { deviceCode } from "../sale";

/**
 * الإقفال التلقائي (Saqr 2026-12-05): any open cashier screen of the branch closes the day at the hour set in اعدادات التشغيل > الكاشير.
 * The unique index lets only one device win; the others just see the new close.
 */
export function DayAutoClose({ branchId }: { branchId: string | null }) {
  const db = useDb();
  const mfgSettings = useLive("mfgSettings").data[0] ?? null;
  const hour = printOf(listsOf(mfgSettings), branchId).dayAutoHour ?? null;
  // كل جهاز بيقفل يومه لوحده (Saqr 2026-12-11)
  const device = deviceCode();
  const closes = useDayCloses(branchId, device);
  const ref = useRef({ closes, hour });
  ref.current = { closes, hour };
  const running = useRef(false);
  useEffect(() => {
    if (!branchId || hour == null) return;
    const tick = async () => {
      const { closes: c, hour: h } = ref.current;
      if (running.current || !autoCloseDue(h, openDayStart(c), Date.now(), lastCloseOf(c))) return;
      running.current = true;
      try {
        // a moment of jitter so two devices rarely race; the loser fails on the unique index
        await new Promise((r) => setTimeout(r, Math.random() * 20_000));
        const fresh = closesForDevice(await db.list("staffRequests", { where: { kind: "dayclose", branchId } }), device);
        if (!autoCloseDue(h, openDayStart(fresh), Date.now(), lastCloseOf(fresh))) return;
        const { closeDay } = await import("../dayClose");
        const sinceAt = lastCloseOf(fresh)?.toAt ?? null;
        const row = await closeDay(db, { branchId, closes: fresh, auto: true, device });
        // Saqr 2026-12-17: الكاش بيترحّل للخزينة لوحده ويفضل في الصندوق المبلغ المحدد في اعدادات الجهاز
        if (device) {
          const { autoSafeAfterClose } = await import("../safeMoves");
          const { dayCloseOf } = await import("../workDays");
          await autoSafeAfterClose(db, { branchId, device, day: dayCloseOf(row).day, sinceAt }).catch(() => undefined);
        }
      } catch {
        /* another device closed it first, or offline: the next tick retries */
      } finally {
        running.current = false;
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 60_000);
    return () => clearInterval(t);
  }, [db, branchId, hour, device]);
  return null;
}
