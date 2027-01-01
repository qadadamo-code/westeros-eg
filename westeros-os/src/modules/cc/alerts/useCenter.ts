/**
 * مركز التنبيهات (Saqr 2026-12-14 «برافو عليك اعمل المناسب في مركز التنبيهات»): كل الحدود والإنذارات في جرس واحد، كل
 * واحد بيشوف اللي صلاحياته بتسمحله بيه، مترتبة بالأولوية (عاجل، مهم، للعلم)، وكل تنبيه بيفتح صفحته.
 */
import { useEffect, useMemo, useState } from "react";
import { pauseOf, pauseText } from "@/lib/branchPause";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { useCc } from "../useCc";
import { useMay } from "../useAccess";
import { isManagement, memberCan } from "../perms";
import { lotsLeft, lotsOf, expiryState } from "../stores/expiry";
import { lowIn, branchQty, levelsFor, levelState, rollUp } from "../stores/levels";
import { pendingFor } from "../stores/supply";
import { boughtLate, qtyDiffs } from "../stores/purchase";
import { PURCHASE, purchaseOf } from "../finance/purchases";
import { useTemps } from "../stores/Temps";
import { tempState } from "../stores/temps";
import { lastPostingFailure, useShiftSyncState } from "../finance/useStockSync";
import { FINANCE_ON } from "../finance/flag";
import { useReviews } from "../finance/reviews";
import { useKitchenReview } from "@/modules/kitchen/ReviewAlerts";
import { USER_DEVICE, userDeviceOf } from "../devices/staffDevice";
import { companyOf, expiries } from "../company/model";

export type Level = "high" | "warn" | "info";
export interface CenterAlert {
  /** stable key: «شفتها» hides it until it changes */
  id: string;
  /** changes when the alert's content changes (a new item, a new count) so it shows again */
  sig: string;
  level: Level;
  group: string;
  title: string;
  detail: string;
  path: string;
  /** also pops up on opening (expiry + min stock, Saqr's suggestion) */
  popup?: boolean;
  /** text of the card / row to land on when the alert is opened (Mohammed 2026-12-15: «يوديني على المربع والقسم») */
  focus?: string;
}

export const LEVEL: Record<Level, { label: string; color: string; tone: "danger" | "warn" | "info" }> = {
  high: { label: "عاجل", color: "var(--color-danger, #e5484d)", tone: "danger" },
  warn: { label: "مهم", color: "var(--color-warning, #f5a524)", tone: "warn" },
  info: { label: "للعلم", color: "var(--color-info, #3e8ed0)", tone: "info" },
};
const RANK: Record<Level, number> = { high: 0, warn: 1, info: 2 };
export const sortAlerts = (a: CenterAlert[]) => [...a].sort((x, y) => RANK[x.level] - RANK[y.level]);

const WRITERS = new Set(["owner", "admin", "manager", "accountant"]);
const todayCairo = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const names = (list: string[], n = 3) => (list.length > n ? `${list.slice(0, n).join("، ")} و${list.length - n} كمان` : list.join("، "));

export function useCenterAlerts(): CenterAlert[] {
  const cc = useCc();
  const { staff, role, branches } = useSession();
  // ساعة بتدق كل دقيقة عشان تنبيهات المواعيد (رجوع الفرع من الإغلاق المؤقت)
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => { const t = setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 60_000); return () => clearInterval(t); }, []);
  const may = useMay();
  const stores = !!staff && may("stores.warehouses", "view");
  const boss = isManagement(staff);
  const hrBoss = !!staff && (staff.role === "owner" || staff.role === "admin" || (staff.role === "manager" && memberCan(staff, cc.lists, "hr.approve")));
  // تنبيهات الحسابات للي داخل فعلاً (Saqr 2026-12-23: كاشير على جهاز مربوط بحساب المالك شاف «ما اترحلتش»)
  const writer = FINANCE_ON && !!role && WRITERS.has(role) && !!staff && WRITERS.has(staff.role);

  const requests = useLive("stockRequests", {}, { enabled: !!staff }).data;
  const batches = useLive("mfgBatches", { orderBy: [{ field: "madeAt", dir: "desc" }], limit: 1500 }, { enabled: stores }).data;
  const temps = useTemps();
  const sync = useShiftSyncState();
  const devices = useLive("staffRequests", { where: { kind: USER_DEVICE, status: ["pending", "active"] } }, { enabled: hrBoss }).data;
  const payrolls = useLive("finDocs", { where: { kind: "payroll", status: "review" } }, { enabled: hrBoss }).data;
  // تنبيهات المشتريات (Saqr 2027-01-01): كل دور بيتحدد له من المستخدمين ← الأدوار
  const alertLate = !!staff && memberCan(staff, cc.lists, "purchase.alertLate");
  const alertDiff = !!staff && memberCan(staff, cc.lists, "purchase.alertDiff");
  const buyDocs = useLive("finDocs", { where: { kind: PURCHASE } }, { enabled: alertDiff }).data;
  const pendingEntries = useLive("finEntries", { where: { status: "pending" } }, { enabled: writer }).data;
  const reviews = useReviews();
  const kitchen = useKitchenReview(!!staff && memberCan(staff, cc.lists, "kitchen.review"));

  return useMemo(() => {
    const out: CenterAlert[] = [];
    const today = todayCairo();

    // ملف الشركة (Saqr 2026-12-14): سجلات وتراخيص ومستندات قبل انتهاءها بـ 30 يوم
    if (may("company", "view")) {
      const soon = expiries(companyOf(cc.lists), today);
      const gone = soon.filter((x) => x.days < 0);
      const near = soon.filter((x) => x.days >= 0);
      if (gone.length) out.push({ id: "company:expired", sig: gone.map((x) => x.id + x.expires).join(), level: "high", group: "ملف الشركة", title: `${gone.length} سجل أو مستند منتهي`, detail: gone.map((x) => x.what).slice(0, 4).join("، "), path: "/constants/company", focus: gone[0]?.what });
      if (near.length) out.push({ id: "company:soon", sig: near.map((x) => x.id + x.expires).join(), level: near.some((x) => x.days <= 7) ? "high" : "warn", group: "ملف الشركة", title: `${near.length} سجل أو مستند بينتهي قريب`, detail: near.map((x) => `${x.what} بعد ${x.days} يوم`).slice(0, 4).join("، "), path: "/constants/company", focus: near[0]?.what });
    }

    // الفرع مقفول مؤقتاً (Saqr 2026-12-25): للمدير، وقبل ما يرجع يفتح بساعة «جهّز الفرع»
    if (boss) {
      for (const b of branches) {
        const p = b.isCentral ? null : pauseOf(b, minute * 60_000);
        if (!p) continue;
        const left = p.until ? Date.parse(p.until) - minute * 60_000 : Infinity;
        const soon = left <= 3_600_000;
        out.push({ id: `pause:${b.id}${soon ? ":soon" : ""}`, sig: `${p.from}|${p.until ?? ""}|${p.reason}`, level: soon ? "high" : "info", group: "الفروع", popup: soon,
          title: soon ? `${b.name.ar} بيرجع يفتح خلال ${Math.max(1, Math.round(left / 60_000))} دقيقة` : `${b.name.ar} ${pauseText(p)}`,
          detail: soon ? "جهّز الفرع: الموظفين، الكاشير، والمخزن. ولو الإغلاق هيطوّل، عدّل الميعاد من كارت الفرع." : "الطلبات أونلاين والحجوزات متوقفة على الفرع ده لحد ما يرجع يفتح.",
          path: "/stores/branches", focus: b.name.ar });
      }
    }

    // ١ الصلاحية: منتهي، النهارده، بكرة (في المخازن اللي بيشوفها)
    if (stores) {
      const view = new Set(cc.viewWarehouses.map((l) => l.id));
      const lots = lotsLeft(lotsOf(batches, requests, cc.itemById, cc.levels), cc.levels).filter((l) => view.has(l.locationId));
      const by = { expired: [] as string[], today: [] as string[], tomorrow: [] as string[] };
      for (const l of lots) {
        const st = expiryState(l.expires, today);
        if (st === "expired" || st === "today" || st === "tomorrow") by[st].push(cc.itemById.get(l.itemId)?.name.ar ?? "صنف");
      }
      const uniq = (a: string[]) => [...new Set(a)];
      if (by.expired.length) out.push({ id: "expiry:expired", sig: uniq(by.expired).join(), level: "high", group: "المخازن", title: `${uniq(by.expired).length} صنف خلصت صلاحيته`, detail: `${names(uniq(by.expired))}: اعدمه أو سجله هالك`, path: "/stores/expiry", popup: true, focus: uniq(by.expired)[0] });
      if (by.today.length) out.push({ id: "expiry:today", sig: uniq(by.today).join(), level: "high", group: "المخازن", title: `${uniq(by.today).length} صنف صلاحيته بتخلص النهارده`, detail: `${names(uniq(by.today))}: استخدمه الأول`, path: "/stores/expiry", popup: true, focus: uniq(by.today)[0] });
      if (by.tomorrow.length) out.push({ id: "expiry:tomorrow", sig: uniq(by.tomorrow).join(), level: "warn", group: "المخازن", title: `${uniq(by.tomorrow).length} صنف صلاحيته بتخلص بكرة`, detail: names(uniq(by.tomorrow)), path: "/stores/expiry", popup: true, focus: uniq(by.tomorrow)[0] });

      // ٢ الحد الأدنى: الفاضي عاجل، وتحت الحد مهم (لكل فرع بيشوفه)
      const branchIds = [...new Set(cc.viewWarehouses.map((l) => l.branchId))];
      const empty: string[] = [], low: string[] = [];
      for (const b of branchIds) {
        const qty = rollUp(branchQty(cc.levels, cc.locations, b), cc.all);
        for (const { item } of lowIn(cc.all, cc.levels, cc.locations, b)) {
          const st = levelState(qty.get(item.id) ?? 0, levelsFor(item, b));
          (st === "empty" ? empty : low).push(`${item.name.ar}${branchIds.length > 1 ? ` (${cc.branchName(b)})` : ""}`);
        }
      }
      if (empty.length) out.push({ id: "levels:empty", sig: empty.join(), level: "high", group: "المخازن", title: `${empty.length} صنف خلص من المخزن`, detail: names(empty), path: "/stores/levels", popup: true, focus: empty[0]?.replace(/ \(.*\)$/, "") });
      if (low.length) out.push({ id: "levels:low", sig: low.join(), level: "warn", group: "المخازن", title: `${low.length} صنف تحت الحد الأدنى`, detail: `${names(low)}: اطلب توريد`, path: "/stores/levels", popup: true, focus: low[0]?.replace(/ \(.*\)$/, "") });
    }

    // ٣ طلبات التوريد والشراء اللي مستنياه هو
    if (staff) {
      const p = pendingFor(staff, cc.lists, requests, { locations: cc.locations, levels: cc.levels });
      const row = (key: string, list: { id: string; number: number }[], title: string, path: string, level: Level) => {
        if (list.length) out.push({ id: `supply:${key}`, sig: list.map((r) => r.id).join(), level, group: "الطلبات", title: `${list.length} ${title}`, detail: `رقم ${list.map((r) => r.number).slice(0, 6).join("، ")}`, path });
      };
      row("send", p.toSend, "طلب توريد مستني تبعته", "/stores/supply", "warn");
      row("receive", p.toReceive, "طلب توريد مستني تستلمه", "/stores/supply", "warn");
      row("buy", p.toBuy, "طلب شراء مستني يتشترى", "/stores/purchase", "warn");
      row("confirm", p.toConfirm, "طلب شراء مستني تأكد استلامه", "/stores/purchase", "info");
    }

    // اشتريناه وما استلمناه، وفرق الكمية (Saqr 2027-01-01)
    if (alertLate) {
      const late = requests.filter((r) => boughtLate(r)).sort((a, b) => a.number - b.number);
      if (late.length) out.push({ id: "purchase:late", sig: late.map((r) => r.id).join(), level: "high", group: "الطلبات", title: `${late.length} طلب شراء اتشرى وما اتوثق استلامه`, detail: `رقم ${late.map((r) => r.number).slice(0, 6).join("، ")}: عدّى عليه أكتر من 24 ساعة من «تم الشراء»`, path: "/stores/purchase", focus: String(late[0].number) });
    }
    if (alertDiff) {
      const inv = new Map(buyDocs.filter((d) => d.status !== "cancelled").map((d) => [d.id, purchaseOf(d)] as const));
      const qtyOn = (id: string, item: string) => { const p = inv.get(id); if (!p) return null; const q = p.lines.filter((l) => l.itemId === item).reduce((a, l) => a + l.qty, 0); return q || null; };
      const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
      const diffs = qtyDiffs(requests, qtyOn, since);
      if (diffs.length) out.push({ id: "purchase:diff", sig: diffs.map((x) => `${x.request.id}:${x.name}:${x.got}:${x.invoiced}`).join(), level: "warn", group: "الطلبات", title: `فرق كمية في ${new Set(diffs.map((x) => x.request.id)).size} طلب شراء`,
        detail: diffs.slice(0, 3).map((x) => `${x.name} (طلب ${x.request.number}): مطلوب ${x.asked}، مستلم ${x.got}${x.invoiced != null ? `، بالفاتورة ${x.invoiced}` : ""} ${x.unit}`).join(" · "), path: "/stores/purchase", focus: String(diffs[0].request.number) });
    }

    // ٤ حرارة الثلاجات والفريزرات برا المسموح (آخر 12 ساعة)
    if (boss && temps.cold.length) {
      const cutoff = new Date(Date.now() - 12 * 3600_000).toISOString();
      const bad = temps.readings.filter((r) => r.at >= cutoff).flatMap((r) => {
        const w = temps.cold.find((x) => x.l.id === r.locationId);
        return w && tempState(r.temp, temps.rangeOf(w.l, w.kind)) !== "ok" ? [{ r, w }] : [];
      });
      const latest = new Map<string, (typeof bad)[number]>();
      for (const b of bad) if (!latest.has(b.w.l.id)) latest.set(b.w.l.id, b);
      if (latest.size) out.push({ id: "temps:bad", sig: bad.map((b) => b.r.at).join(), level: "high", group: "المخازن", focus: [...latest.values()][0]?.w.l.name.ar, title: `حرارة برا المسموح في ${latest.size} ${latest.size > 1 ? "مخازن" : "مخزن"}`, detail: [...latest.values()].map(({ r, w }) => `${w.l.name.ar} ${r.temp}°`).join("، "), path: "/stores/temps" });
      // قراية النهارده لسه ما اتسجلتش بعد ميعادها
      const hm = new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" });
      const due = temps.times.filter((t) => t <= hm).length;
      const missing = due ? temps.cold.filter(({ l }) => temps.todayOf(l.id).length < due).map(({ l }) => l.name.ar) : [];
      if (missing.length) out.push({ id: `temps:missing:${today}:${due}`, sig: missing.join(), level: "info", group: "المخازن", title: "قراية الحرارة لسه ما اتسجلتش", detail: names(missing), path: "/stores/temps", focus: missing[0] });
    }

    // ٥ الحسابات: اللي ما اترحلش، والقيود المستنية اعتماد
    if (writer) {
      if (sync.problems.length) out.push({ id: "posting", sig: sync.problems.join("|"), level: "high", group: "الحسابات", title: `${sync.problems.length} حاجة ما اترحلتش للحسابات`, detail: sync.problems[0] ?? "", path: "/finance/pos-audit" });
      else { const f = lastPostingFailure(); if (f && Date.now() - Date.parse(f.at) < 2 * 86_400_000) out.push({ id: "posting:was", sig: f.at, level: "info", group: "الحسابات", title: `ترحيل اتأخر الساعة ${new Date(f.at).toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Cairo" })} واترحل بعدها لوحده`, detail: f.problems.join(" · "), path: "/finance/pos-audit" }); }
      if (pendingEntries.length) out.push({ id: "entries:pending", sig: pendingEntries.map((e) => e.id).join(), level: "warn", group: "الحسابات", title: `${pendingEntries.length} قيد أو مصروف مستني الاعتماد`, detail: names(pendingEntries.map((e) => e.memo)), path: "/finance/journal", focus: pendingEntries[0]?.memo });
    }

    // مراجعات المشتريات (Saqr 2026-12-16): مستلم بدون فاتورة + مدفوعات بدون فاتورة/سند
    if (reviews.count) {
      const parts = [reviews.received.length ? `${reviews.received.length} استلام مستني فاتورة شراء` : "", reviews.moves.length ? `${reviews.moves.length} صرف/إيداع درج مستني فاتورة أو سند` : ""].filter(Boolean);
      out.push({ id: "buy:reviews", sig: [...reviews.received.map((r) => r.id), ...reviews.moves.map((m) => m.entry.id)].join(), level: "warn", group: "الحسابات", title: `${reviews.count} في مراجعات المشتريات`, detail: parts.join("، "), path: "/finance/reviews" });
    }

    // تقرير طلبات المطبخ المحتاجة مراجعة (Saqr 2026-12-16): لما اليوم يخلص أو يتقفل تلقائي، إشعار واضح للمدير
    if (kitchen?.due) {
      const n = kitchen.groups.length;
      out.push({ id: "kitchen:review", sig: kitchen.key, level: "high", group: "المطبخ", title: `${n} طلب في المطبخ محتاج مراجعة`, detail: `اتقفل اليوم وفيه طلبات ما اتعملتش جاهز: ${kitchen.groups.slice(0, 4).map((g) => `#${g.order.number}`).join("، ")}. حدد جاهز أو هدر أو خرج.`, path: "/kitchen?view=review", popup: true });
    }

    // ٦ شؤون الموظفين: أجهزة مستنية موافقة، وكشف رواتب مستني الاعتماد
    if (hrBoss) {
      const bound = new Set(devices.filter((r) => r.status === "active").map((r) => r.memberId));
      const waiting = [...new Set(devices.filter((r) => r.status === "pending" && !bound.has(r.memberId) && !userDeviceOf(r).auto).map((r) => r.memberId))];
      if (waiting.length) out.push({ id: "devices", sig: waiting.join(), level: "warn", group: "الموظفين", title: `${waiting.length} موظف مستني موافقة على جهازه`, detail: names(waiting.map((id) => cc.memberById.get(id ?? "")?.name ?? "موظف")), path: "/hr/devices", focus: cc.memberById.get(waiting[0] ?? "")?.name });
      if (payrolls.length) out.push({ id: "payroll", sig: payrolls.map((d) => d.id).join(), level: "warn", group: "الموظفين", title: "كشف رواتب مستني اعتمادك", detail: payrolls.map((d) => d.name).join("، "), path: "/hr/payslips", focus: payrolls[0]?.name });
    }
    return sortAlerts(out);
  }, [cc, staff, may, stores, boss, hrBoss, writer, requests, batches, temps, sync.problems, devices, payrolls, pendingEntries, reviews, kitchen, branches, minute, alertLate, alertDiff, buyDocs]);
}
