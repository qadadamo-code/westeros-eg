/** بيانات شاشة مشرف المندوبين وشاشة المندوب (Saqr 2026-12-02): طلبات التوصيل النهارده والمفتوحة، والمندوبين ومواقعهم، والقواعد. */
import { paidByTransfer } from "@/modules/kitchen/kds";
import { useEffect, useMemo, useState } from "react";
import { useDb, useLive, type Db } from "@/data/hooks";
import type { Check, Order, OrderItem } from "@/data/types";
import { useSession } from "@/auth/session";
import { useViewBranch } from "@/auth/viewBranch";
import { startOfDay } from "@/lib/time";
import { taxFor } from "@/data/channels";
import { priceItems } from "@/data/pricing";
import { DRIVER, driverOf } from "../finance/delivery";
import { listsOf } from "../lib";
import { printOf } from "../print/setup";
import { branchPoint, driverRulesOf, lateOf, readyAtOf, stageOf, type Late, type Stage } from "./rules";
import { etaAt, roadMinutes, roadStats, type RoadStats } from "./wallet";

export interface DRow { o: Order; c: Check | null; stage: Stage; readyAt: string | null; late: Late; mins: number; due: number; /** الفاتورة بالكامل (Saqr 2026-12-03) */ total: number; cust: string; phone: string; /** وقت الوصول المتوقع للزبون (Saqr 2026-12-11) */ eta: string | null; /** دقايق الطريق المتوقعة */ road: number; open: boolean }

/** متوسطات آخر 14 يوم (الطريق لكل منطقة وانتظار المندوب)، بتتقري مرة كل 10 دقايق */
let statsCache: { at: number; branch: string; stats: RoadStats } | null = null;
export async function loadRoadStats(db: Db, branchId: string | null): Promise<RoadStats> {
  const key = branchId ?? "";
  if (statsCache && statsCache.branch === key && Date.now() - statsCache.at < 600_000) return statsCache.stats;
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const list = await db.list("orders", { where: { mode: "delivery", deliveryStatus: "delivered", ...(branchId ? { branchId } : {}) }, gte: { openedAt: since } });
  const stats = roadStats(list.sort((a, b) => a.openedAt.localeCompare(b.openedAt)));
  statsCache = { at: Date.now(), branch: key, stats };
  return stats;
}
export function useRoadStats(branchId: string | null) {
  const db = useDb();
  const [s, setS] = useState<RoadStats | null>(statsCache?.branch === (branchId ?? "") ? statsCache.stats : null);
  useEffect(() => {
    let off = false;
    const look = () => void loadRoadStats(db, branchId).then((x) => !off && setS(x)).catch(() => undefined);
    look();
    const t = setInterval(look, 600_000);
    return () => ((off = true), clearInterval(t));
  }, [db, branchId]);
  return s;
}

export function useDispatch(days = 1) {
  const { branchId: deviceBranch, branches } = useSession();
  // بيمشي ورا اختيار الفرع اللي فوق الشاشة، مش فرع الجهاز (Saqr 2026-12-25: «كنت مختار كل الفروع، بس معرضش مناديب مدينة نصر»)
  const view = useViewBranch();
  const branchId = view.value ?? (view.ids ? deviceBranch : null);
  const scope = view.ids;
  const since = useMemo(() => new Date(startOfDay().getTime() - (days - 1) * 86_400_000).toISOString(), [days]);
  const br = scope ? { branchId: scope.length === 1 ? scope[0] : scope } : {};
  const recent = useLive("orders", { where: { mode: "delivery", ...br }, gte: { openedAt: since } }).data;
  const older = useLive("orders", { where: { mode: "delivery", status: "open", ...br } }).data;
  // Saqr 2026-12-27: طلب من يوم فات لسه «في الطريق» (فاتورته اتقفلت) يفضل ظاهر لحد ما يتعلّم اتسلّم
  const onRoad = useLive("orders", { where: { mode: "delivery", deliveryStatus: "picked_up", ...br } }).data;
  const orders = useMemo(() => {
    const m = new Map<string, Order>();
    for (const o of [...recent, ...older, ...onRoad]) if (o.status !== "void") m.set(o.id, o);
    return [...m.values()];
  }, [recent, older, onRoad]);
  const checkIds = [...new Set(orders.map((o) => o.checkId).filter((x): x is string => !!x))];
  const checks = useLive("checks", { where: { id: checkIds.length ? checkIds : ["-"] } }, { enabled: checkIds.length > 0 }).data;
  const items = useLive("orderItems", { where: { orderId: orders.length ? orders.map((o) => o.id) : ["-"] } }, { enabled: orders.length > 0 }).data;
  const customers = useLive("customers").data;
  const allDrivers = useLive("finDocs", { where: { kind: DRIVER } }).data.filter((d) => d.kind === DRIVER);
  const drivers = allDrivers.filter((d) => d.status === "active" && driverOf(d).role === "driver" && view.inView(d.branchId));
  // ليش في مندوبين مش ظاهرين (Saqr 2026-12-25 «ليش كاتبلي مفيش مندوبين»)
  const hidden = {
    inactive: allDrivers.filter((d) => d.status !== "active").length,
    notDriver: allDrivers.filter((d) => d.status === "active" && driverOf(d).role !== "driver").length,
    otherBranch: allDrivers.filter((d) => d.status === "active" && driverOf(d).role === "driver" && !view.inView(d.branchId)).length,
  };
  const locations = useLive("driverLocations").data;
  const settings = useLive("mfgSettings").data[0];
  const rules = driverRulesOf(printOf(listsOf(settings), branchId ?? deviceBranch).driverRules);
  // الفروع من الداتا مباشرة (الجلسة بتحتفظ بنسخة من وقت الدخول، فلوكيشن الفرع الجديد ما كانش بيظهر، Saqr 9:40)
  const liveBranches = useLive("branches").data;
  const at = branchId ?? deviceBranch;
  const branch = liveBranches.find((b) => b.id === at) ?? branches.find((b) => b.id === at) ?? liveBranches[0] ?? branches[0] ?? null;
  const appSettings = useLive("settings").data[0];
  const origin = appSettings?.delivery?.origin ?? null;
  const shop = branchPoint(branch) ?? origin;
  const stats = useRoadStats(branchId ?? null);
  const zones = useLive("deliveryZones").data;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  const rows = useMemo<DRow[]>(() => {
    const byCheck = new Map(checks.map((c) => [c.id, c]));
    const byCust = new Map(customers.map((c) => [c.id, c]));
    const byOrder = new Map<string, OrderItem[]>();
    for (const i of items) byOrder.set(i.orderId, [...(byOrder.get(i.orderId) ?? []), i]);
    return orders.map((o) => {
      const its = byOrder.get(o.id) ?? [];
      const stage = stageOf(o, its);
      const readyAt = readyAtOf(its);
      const c = (o.checkId ? byCheck.get(o.checkId) : null) ?? null;
      const cu = byCust.get(o.customerId ?? c?.customerId ?? "");
      const { late, mins } = lateOf(o, stage, readyAt, rules, now);
      const dueAt = its.filter((i) => i.status !== "void").map((i) => i.dueAt).filter((x): x is string => !!x).sort().pop() ?? null;
      const road = roadMinutes(o, stats, shop, zones.find((z) => z.id === o.delivery?.zoneId) ?? null);
      const eta = etaAt(stage, { now, dueAt, pickedUpAt: o.dispatch?.pickedUpAt ?? null, road, wait: o.driverId ? Math.min(stats?.wait ?? 3, 5) : stats?.wait ?? null });
      const open = !!c && (c.status === "open" || c.status === "bill_requested");
      // الفاتورة مش متاحة للحساب ده (أو لسه ما وصلتش): المبلغ من أصناف الطلب نفسها + التوصيل، عشان الطلب ما يبانش «مدفوع» غلط (Saqr 2026-12-15 16:00)
      const own = c || !appSettings ? null : priceItems(its, { mode: "delivery", tax: taxFor(appSettings, o), deliveryFee: o.deliveryFee }).totals.total;
      return { o, c, stage, readyAt, late, mins, due: paidByTransfer(o) ? 0 : c ? (c.status === "paid" ? 0 : Math.max(0, c.total - (c.paid ?? 0))) : (o.dispatch?.collected ? 0 : own ?? 0), total: c?.total ?? own ?? 0, cust: cu?.name ?? "", phone: cu?.phone ?? "", eta, road, open };
    });
  }, [orders, checks, items, customers, appSettings, rules.lateRoadMin, rules.latePickupMin, rules.unassignedMin, now, stats, zones, shop?.lat, shop?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, drivers, hidden, locations, rules, shop, branch, now };
}

/** the location row of a driver (by the login user linked to him) */
export const locOf = <L extends { driverId: string }>(locations: L[], memberId: string | null | undefined) => (memberId ? locations.find((l) => l.driverId === memberId) ?? null : null);
export const STAGE_LABEL: Record<Stage, string> = { new: "لسه ما دخلش المطبخ", kitchen: "في المطبخ", pass: "جاهز للاستلام", road: "في الطريق", delivered: "اتسلم" };
