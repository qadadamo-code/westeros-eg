/**
 * مبيعات كاش لسا ما ترحلت (Saqr 2027-01-01 20:43, option 2): the cash of closed bills that wait for «إقفال اليوم» to post,
 * per cashier box account, so a box that looks negative in the tree (paid-outs post at once) is understood.
 */
import { useEffect, useState } from "react";
import { useDb } from "@/data/hooks";
import type { FinAccount, FinEntry } from "@/data/financeTypes";
import type { Receipt } from "@/data/types";
import type { Units } from "@/lib/money";
import { cairoDay } from "./journal";
import { BOX_LINK, CREDIT_SRC, POS_FROM, postedReceipts } from "./posSync";

const DAYS = 30;

/** the cash each receipt moved in the drawer: a sale in, a return out */
export const cashOf = (r: Pick<Receipt, "kind" | "payments">): number =>
  (r.kind === "RC" ? -1 : 1) * r.payments.reduce((s, p) => s + (p.method === "cash" ? p.amount + (p.tip || 0) : 0), 0);

/** box account id → unposted cash */
export function usePendingCash(accounts: FinAccount[], entries: Pick<FinEntry, "id" | "sourceType" | "sourceId" | "reversedBy" | "meta">[], startDate: string | null | undefined): Map<string, Units> {
  const db = useDb();
  const [out, setOut] = useState<Map<string, Units>>(new Map());
  const boxes = accounts.filter((a) => a.linkType === BOX_LINK && a.linkId && a.active);
  const key = `${boxes.map((b) => b.id).join(",")}|${entries.length}|${startDate ?? ""}`;
  useEffect(() => {
    if (!boxes.length || !startDate) { setOut(new Map()); return; }
    let live = true;
    void (async () => {
      const floor = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
      const from = [startDate, POS_FROM, floor].sort().at(-1)!;
      const receipts = (await db.list("receipts", { gte: { issuedAt: `${from}T00:00:00.000Z` } })).filter((r) => cairoDay(r.issuedAt) >= from);
      const posted = postedReceipts(entries);
      const credit = new Set(entries.filter((e) => e.sourceType === CREDIT_SRC && !e.reversedBy).map((e) => e.sourceId));
      const waiting = receipts.filter((r) => !posted.has(r.id) && !credit.has(r.id) && cashOf(r) !== 0);
      if (!waiting.length) { if (live) setOut(new Map()); return; }
      const shiftIds = [...new Set(waiting.map((r) => r.shiftId).filter((x): x is string => !!x))];
      const shifts = shiftIds.length ? await db.list("shifts", { where: { id: shiftIds } }) : [];
      const shiftDev = new Map(shifts.map((s) => [s.id, s.device ?? ""]));
      const devices = (await db.list("staffRequests", { where: { kind: "device" } })).filter((r) => r.status !== "cancelled");
      const idOf = new Map(devices.map((d) => [String((d.data as { code?: string }).code ?? "").toUpperCase(), d.id]));
      const boxOf = new Map(boxes.map((b) => [b.linkId!, b.id]));
      const m = new Map<string, Units>();
      for (const r of waiting) {
        const code = ((r.shiftId && shiftDev.get(r.shiftId)) || r.device || "").toUpperCase();
        const box = boxOf.get(idOf.get(code) ?? "");
        if (box) m.set(box, (m.get(box) ?? 0) + cashOf(r) as Units);
      }
      if (live) setOut(m);
    })().catch(() => {});
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}
