/**
 * إشعار المندوب على موبايله (Saqr 2026-12-22): لما يتعينله طلب، ولما يتأخر عن استلام طلب جاهز من المطعم. بيتبعت من
 * جهاز الكاشير أو شاشة المشرف (مفتوحين طول الشغل) لموبايل المندوب حتى لو مقفول؛ كل حدث بيتبعت مرة واحدة من كل جهاز،
 * وكل الإشعارات لنفس الطلب ليها نفس الـ tag فالموبايل بيعرض واحد بس.
 */
import { useEffect, useMemo } from "react";
import { useSession } from "@/auth/session";
import { useLive, useRepo } from "@/data/hooks";
import { startOfDay } from "@/lib/time";
import { DRIVER, driverOf } from "../finance/delivery";
import { listsOf } from "../lib";
import { printOf } from "../print/setup";
import { notifyMembers } from "../hall/staffPush";
import { driverRulesOf, lateOf, readyAtOf, stageOf } from "./rules";

const KEY = "westeros.drvPush";
const sentKeys = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]") as string[]; } catch { return []; } };
const markSent = (k: string) => { try { localStorage.setItem(KEY, JSON.stringify([...sentKeys().filter((x) => x !== k), k].slice(-300))); } catch { /* private mode */ } };

export default function DriverPush() {
  const { branchId, restaurant } = useSession();
  const repo = useRepo();
  const since = useMemo(() => startOfDay().toISOString(), []);
  const br = branchId ? { branchId } : {};
  const orders = useLive("orders", { where: { mode: "delivery", status: ["open", "sent", "ready", "served"], ...br }, gte: { openedAt: since } }).data;
  const mine = orders.filter((o) => o.driverId && o.deliveryStatus !== "picked_up" && o.deliveryStatus !== "delivered");
  const ids = mine.map((o) => o.id);
  const items = useLive("orderItems", { where: { orderId: ids.length ? ids : ["-"] } }, { enabled: ids.length > 0 }).data;
  const drivers = useLive("finDocs", { where: { kind: DRIVER } }).data;
  const settings = useLive("mfgSettings").data[0];
  const rules = driverRulesOf(printOf(listsOf(settings), branchId).driverRules);
  const key = `${mine.map((o) => `${o.id}:${o.driverId}:${o.deliveryStatus}`).join("|")}#${items.map((i) => `${i.id}:${i.status}`).join(",")}`;
  useEffect(() => {
    if (!restaurant || !mine.length) return;
    const check = () => {
      const sent = new Set(sentKeys());
      const now = Date.now();
      for (const o of mine) {
        const d = drivers.find((x) => x.id === o.driverId);
        const member = d ? driverOf(d).memberId : null;
        if (!member) continue;
        const its = items.filter((i) => i.orderId === o.id);
        const url = `${location.origin}/app/driver`;
        const assignedAt = o.dispatch?.assignedAt ?? null;
        const aKey = `a:${o.id}:${o.driverId}`;
        if (!sent.has(aKey) && now - Date.parse(assignedAt ?? o.openedAt) < (assignedAt ? 10 : 60) * 60_000) {
          markSent(aKey);
          void notifyMembers(repo, restaurant.id, [member], { title: `🛵 اتعينلك طلب #${o.number}`, body: "افتح شاشة المندوب وشوف تفاصيل الطلب", url, tag: `drv-${o.id}` });
        }
        const stage = stageOf(o, its);
        const { late, mins } = lateOf(o, stage, readyAtOf(its), rules, now);
        const lKey = `l:${o.id}:${o.driverId}`;
        if (late === "pickup" && !sent.has(lKey)) {
          markSent(lKey);
          void notifyMembers(repo, restaurant.id, [member], { title: `⏰ اتأخرت على استلام طلب #${o.number}`, body: `الطلب جاهز من ${mins} دقيقة، تعال استلمه من المطعم`, url, tag: `drv-${o.id}` });
        }
      }
    };
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [key, restaurant?.id, drivers.length, rules.latePickupMin]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
