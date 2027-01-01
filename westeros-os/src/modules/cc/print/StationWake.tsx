/**
 * محطة الطباعة على نفس الجهاز (Saqr 2027-01-01): an idle station asks for print jobs every 10 s instead of 1.5 s so it
 * doesn't slow a device that is also the cashier; the moment an order opens or goes to the kitchen from any device,
 * this screen wakes it (localhost /wake) and it checks every 1.5 s again.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLive } from "@/data/hooks";
import { HELPER } from "./station";

export function StationWake() {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${HELPER}/ping`, { signal: AbortSignal.timeout(2000) })
      .then((r) => r.json())
      .then((j: { app?: boolean; linked?: boolean; v?: number }) => live && setHere(!!j.linked))
      .catch(() => undefined);
    return () => void (live = false);
  }, []);
  return here ? <Wake /> : null;
}

function Wake() {
  const since = useMemo(() => new Date(Date.now() - 12 * 3600_000).toISOString(), []);
  const orders = useLive("orders", { gte: { createdAt: since } }).data;
  const key = orders.filter((o) => o.status === "open" || o.status === "sent").map((o) => `${o.id}:${o.status}`).sort().join(",");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    fetch(`${HELPER}/wake`, { mode: "no-cors" }).catch(() => undefined);
  }, [key]);
  return null;
}
