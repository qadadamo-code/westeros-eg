/** مديونية كل شركة (للكروت، تنبيه الكاشير وتقفيل اليوم): read in the background, again every 2 minutes or on `bump`. */
import { useEffect, useState } from "react";
import { useDb, useLive } from "@/data/hooks";
import { partnerDebt, type PartnerDebt } from "./debt";
import { debtLevel, partnersOf, type Partner } from "./model";

export type DebtRow = PartnerDebt & { level: "ok" | "near" | "over" };

export function usePartnerDebts(list: Partner[], bump = 0): Map<string, DebtRow> {
  const db = useDb();
  const [out, setOut] = useState<Map<string, DebtRow>>(new Map());
  const [tick, setTick] = useState(0);
  const key = list.filter((p) => p.active && (p.receivableId || p.payMethodIds?.length)).map((p) => `${p.id}:${p.receivableId}:${(p.payMethodIds ?? []).join(",")}:${p.maxDebt}:${p.alertPct}`).join("|");
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 120_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!key) { setOut(new Map()); return; }
    let live = true;
    void (async () => {
      const m = new Map<string, DebtRow>();
      for (const p of list.filter((x) => x.active && (x.receivableId || x.payMethodIds?.length))) {
        try {
          const d = await partnerDebt(db, p);
          m.set(p.id, { ...d, level: debtLevel(p, d.debt) });
        } catch { /* the accounts are not set up yet */ }
      }
      if (live) setOut(m);
    })();
    return () => { live = false; };
  }, [key, tick, bump, db]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

/** the companies, live from the finance settings */
export function usePartners(): Partner[] {
  const row = useLive("finSettings").data[0];
  const [list, setList] = useState<Partner[]>([]);
  const json = JSON.stringify((row?.data as { partners?: Partner[] } | undefined)?.partners ?? []);
  useEffect(() => setList(partnersOf({ partners: JSON.parse(json) as Partner[] })), [json]);
  return list;
}
