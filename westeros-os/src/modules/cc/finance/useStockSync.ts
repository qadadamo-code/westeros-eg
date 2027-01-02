/** Keeps the journal in step with the warehouses: whenever a stock movement appears, the entries that are missing are posted. */
import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { FINANCE_ON } from "./flag";
import { syncStock, type SyncResult } from "./sync";
import { errText, syncShifts, type PosSyncResult } from "./posSync";
import { useActor } from "./perms";
import type { Actor } from "./journalOps";

let last: SyncResult & { at: string | null; busy: boolean } = { posted: 0, problems: [], at: null, busy: false };
const subs = new Set<() => void>();
const set = (next: typeof last) => { last = next; subs.forEach((f) => f()); };
/** the result of the last run, for the screens that show it */
export const useSyncState = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => last);

export async function runSync(db: ReturnType<typeof useDb>) {
  set({ ...last, busy: true });
  try {
    const r = await syncStock(db);
    const out = { ...r, problems: realProblems(r.problems) };
    set({ ...out, at: new Date().toISOString(), busy: false });
    return out;
  } catch (e) {
    const r = { posted: 0, problems: realProblems([`الترحيل: ${errText(e)}`]) };
    set({ ...r, at: new Date().toISOString(), busy: false });
    return r;
  }
}

/** «permission denied for table …» (Saqr 2027-01-02 «ليش الرسالة المش مفهومة بتضلها تطلعلي»): the device asked while its
 *  sign-in to the database had lapsed (token not refreshed yet after sleep / no one signed in), so nothing is wrong with the
 *  entries themselves — the next run with a live sign-in posts them. It is not shown as a posting problem. */
const NOT_SIGNED = /permission denied|JWT expired|invalid JWT|not authenticated/i;
export const realProblems = (ps: string[]) => ps.filter((p) => !NOT_SIGNED.test(p));

/** the database lets only these write the journal */
const WRITERS = new Set(["owner", "admin", "manager", "accountant"]);
/** شاشات الخدمة (Saqr 2026-12-31 «تعليق كثير في الكاشير»): the runs read every stock movement and journal entry, which froze
 *  the cashier for seconds at a time; they run on the other screens of a manager's or accountant's app instead */
const SERVICE = /^\/(pos|kitchen|pass|waiter|floor|host|delivery|driver|drivers|callcenter|orders)(\/|$)/;
const useOffService = () => !SERVICE.test(useLocation().pathname);

export function useStockSync() {
  const db = useDb();
  const { role } = useSession();
  const off = useOffService();
  const on = FINANCE_ON && !!role && WRITERS.has(role) && off;
  const start = useLive("finSettings").data[0]?.data?.startDate ?? null;
  // only the newest movement is watched: downloading every movement on every app open just to count them grew
  // slower each day; a new movement changes this id and starts a run
  const moves = useLive("stockMoves", { orderBy: [{ field: "createdAt", dir: "desc" }], limit: 1 }).data[0]?.id ?? null;
  const accounts = useLive("finAccounts").data.length;
  useEffect(() => {
    if (!on || !start || !moves || !accounts) return;
    // كل بيعة بتعمل حركة مخزون، والتشغيل بيقرا كل الحركات: كان بيشتغل مع كل حركة على كل جهاز مدير مفتوح
    // وده كان ٥٨٪ من وقت الداتابيز (وقعة 2026-12-28). دلوقتي مرة كل ١٠ دقايق بالكتير، والجهاز في الخلفية مبيشغّلوش
    const wait = Math.max(1200, autoAt + AUTO_EVERY - Date.now());
    const t = setTimeout(function go() {
      if (typeof document !== "undefined" && document.hidden) { tHidden = setTimeout(go, 60_000); return; }
      autoAt = Date.now();
      void runSync(db);
    }, wait);
    let tHidden: ReturnType<typeof setTimeout> | undefined;
    return () => { clearTimeout(t); clearTimeout(tHidden); };
  }, [on, start, moves, accounts, db]);
}
const AUTO_EVERY = 10 * 60_000;
let autoAt = 0;

/* ───────── ورديات الكاشير ───────── */
export const POSTING_LAST = "westeros.postingLast";
/** the last run that left something unposted: when and why */
export function lastPostingFailure(): { at: string; problems: string[] } | null { try { const v = JSON.parse(localStorage.getItem(POSTING_LAST) ?? "null"); if (!v || !Array.isArray(v.problems)) return null; const problems = realProblems(v.problems); return problems.length ? { ...v, problems } : null; } catch { return null; } }
let lastShifts: PosSyncResult & { at: string | null } = { posted: 0, problems: [], at: null };
const shiftSubs = new Set<() => void>();
/** the result of the last run of the till's shifts, for the audit screen */
export const useShiftSyncState = () => useSyncExternalStore((f) => { shiftSubs.add(f); return () => shiftSubs.delete(f); }, () => lastShifts);

export async function runShiftSync(db: ReturnType<typeof useDb>, actor: Actor) {
  let r: PosSyncResult;
  try { r = await syncShifts(db, actor); } catch (e) { r = { posted: 0, problems: [`الترحيل: ${errText(e)}`] }; }
  r = { ...r, problems: realProblems(r.problems) };
  lastShifts = { ...r, at: new Date().toISOString() };
  // keep the last failure for the alerts bell, also after a later run posted it (Saqr 2027-01-01: «اختفت الرسالة»)
  if (r.problems.length) { try { localStorage.setItem(POSTING_LAST, JSON.stringify({ at: lastShifts.at, problems: r.problems.slice(0, 10) })); } catch { /* private mode */ } }
  shiftSubs.forEach((f) => f());
  return r;
}

/** Posts the shifts the till closed, whenever one closes and a manager's or accountant's app is open. */
export function useShiftSync() {
  const db = useDb();
  const { role } = useSession();
  const actor = useActor();
  const off = useOffService();
  const on = FINANCE_ON && !!role && WRITERS.has(role) && off;
  const start = useLive("finSettings").data[0]?.data?.startDate ?? null;
  const closed = useLive("shifts", { where: { status: "closed" } }).data.length;
  // ترحيلات الصناديق المستنية القيد (Saqr 2026-12-08)
  const safe = useLive("staffRequests", { where: { kind: "safemove", status: "approved" } }).data.filter((r) => r.kind === "safemove").map((r) => `${r.id}:${(r.data as { postApprovedBy?: string }).postApprovedBy ?? ""}`).join(",");
  // البيع على حساب موظف/زبون وإيداع وصرف الدرج بيترحّلوا فوراً (Saqr 2026-12-09): the newest of each starts a run
  const credit = useLive("payments", { where: { method: ["employee", "customer"] }, orderBy: [{ field: "createdAt", dir: "desc" }], limit: 1 }).data[0]?.id ?? "";
  const drawer = useLive("cashMovements", { orderBy: [{ field: "createdAt", dir: "desc" }], limit: 1 }).data[0]?.id ?? "";
  // فواتير البيع بتترحّل بعد إقفال اليوم (Saqr 2026-12-09)
  const closes = useLive("staffRequests", { where: { kind: "dayclose" } }).data.length;
  const accounts = useLive("finAccounts").data.length;
  const name = actor.name;
  useEffect(() => {
    if (!on || !start || (!closed && !safe && !credit && !drawer && !closes) || !accounts) return;
    const t = setTimeout(() => void runShiftSync(db, { id: actor.id, name, canApprove: actor.canApprove }), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, start, closed, safe, credit, drawer, closes, accounts, db, name]);
}
