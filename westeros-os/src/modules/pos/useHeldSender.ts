import { useEffect } from "react";
import { useDb } from "@/data/hooks";
import { HOLD_MARK, holdOf } from "./hold";
import { loadTicket, sendToKitchen } from "./ops";

/**
 * الطلبات المؤجلة (Saqr 2027-01-01): on every cashier screen, every 30 s, the held orders of the branch whose time came
 * go into the kitchen. Two devices at once: sendToKitchen({ held }) claims each line, so it prints once.
 */
export function useHeldSender(enabled = true) {
  const db = useDb();
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const since = new Date(Date.now() - 3 * 24 * 3600_000).toISOString();
        const open = await db.list("orders", { where: { status: "open" }, gte: { createdAt: since } });
        const now = new Date();
        const due = open.filter((o) => (o.note ?? "").includes(HOLD_MARK) && (holdOf(o.note, now)?.getTime() ?? Infinity) <= now.getTime() && o.checkId);
        for (const checkId of new Set(due.map((o) => o.checkId!))) {
          const t = await loadTicket(db, checkId);
          if (t) await sendToKitchen(db, t, undefined, { held: true, background: true }).catch((e) => console.error("held send", e));
        }
      } catch (e) {
        console.error("held orders", e);
      } finally {
        busy = false;
      }
    };
    // a random start so two cashier devices don't ask at the same second
    const first = setTimeout(tick, 3000 + Math.random() * 7000);
    const id = setInterval(tick, 30_000);
    return () => (clearTimeout(first), clearInterval(id));
  }, [db, enabled]);
}
