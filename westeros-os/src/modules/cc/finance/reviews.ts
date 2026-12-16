/**
 * مراجعات المشتريات (Saqr 2026-12-16): «مستلم بدون فاتورة» و«مدفوعات بدون فاتورة/سند» في خانة لوحدها جوه
 * المشتريات والمصاريف، ورقمهم ظاهر على القائمة وفي التنبيهات العامة.
 */
import { useMemo } from "react";
import { useLive } from "@/data/hooks";
import { useMay } from "../useAccess";
import { awaitingInvoices } from "../stores/purchase";
import { drawerMoves } from "./drawerSettle";
import { FINANCE_ON } from "./flag";
import { settingsOf } from "./ops";

export function useReviews() {
  const may = useMay();
  const on = FINANCE_ON && may("finance.purchases", "view");
  const requests = useLive("stockRequests", {}, { enabled: on }).data;
  const entries = useLive("finEntries", {}, { enabled: on }).data;
  const docs = useLive("finDocs", {}, { enabled: on }).data;
  const accounts = useLive("finAccounts", {}, { enabled: on }).data;
  const settingsRow = useLive("finSettings", {}, { enabled: on }).data[0];
  return useMemo(() => {
    if (!on) return { on, received: [], moves: [], count: 0 };
    const links = settingsOf(settingsRow).links;
    const idOf = (key: string) => accounts.find((a) => a.code === links[key])?.id ?? null;
    const received = awaitingInvoices(requests);
    const moves = drawerMoves(entries, docs, { pending: idOf("drawer.pending"), deposits: idOf("drawer.in") }).filter((m) => !m.settled);
    return { on, received, moves, count: received.length + moves.length };
  }, [on, requests, entries, docs, accounts, settingsRow]);
}
