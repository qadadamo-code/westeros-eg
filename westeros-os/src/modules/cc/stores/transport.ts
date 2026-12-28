/**
 * التوريد والنقل — رقابة سواق التوريد (Saqr 2026-12-28): when it is on, a supply request is sent with a driver, the
 * driver counts the load (and may photograph it), shares their location on the way, and the branch receives with the
 * driver's 4-digit code. The difference splits itself: below the driver's count is on the driver, between what was sent
 * and what the driver counted is on the sending warehouse.
 */
import type { Db } from "@/data/hooks";
import type { MfgLists, StockRequest, StockRequestLine, SupplyTrip, TransportCfg } from "@/data/types";
import { nowIso } from "@/lib/time";
import { memberCan } from "../perms";
import { requestOpen } from "../lib";
import { SupplyError } from "./supply";

export const TRANSPORT_DEFAULT: TransportCfg = { on: false, countAtLoad: true, loadPhoto: false, gps: true, code: true, maxTripMin: 60, stopMin: 15, autoSplit: true };
export const transportOf = (lists: MfgLists | null | undefined): TransportCfg => ({ ...TRANSPORT_DEFAULT, ...(lists?.supplyTransport ?? {}) });

type Actor = { id: string; name: string; role: string } | null | undefined;
type Member = { id: string; name: string; role: string; active?: boolean };

/** سواقين التوريد: the members whose role has «سواق توريد» */
export const supplyDrivers = (members: Member[], lists: MfgLists | null | undefined) => members.filter((m) => m.active !== false && m.role !== "owner" && memberCan(m, lists, "supply.drive"));

export const newCode = () => String(Math.floor(1000 + Math.random() * 9000));

export const newTrip = (driver: Member, actor: Actor): SupplyTrip => ({ driverId: driver.id, driverName: driver.name, assignedBy: actor?.id ?? null, assignedAt: nowIso(), code: newCode() });

export type TripStage = "load" | "road" | "handed";
/** where the trip is: waiting for the driver to load, on the road, handed over */
export function tripStage(r: Pick<StockRequest, "trip" | "lines" | "status" | "receivedAt">): TripStage | null {
  const t = r.trip;
  if (!t) return null;
  if (t.handedAt || !requestOpen(r)) return "handed";
  if (!r.lines.some((l) => (l.sentQty ?? 0) > 0 && l.receivedQty == null)) return "handed";
  return t.loadedAt ? "road" : "load";
}
export const STAGE_LABEL: Record<TripStage, string> = { load: "مستني التحميل", road: "في الطريق", handed: "اتسلّم" };

const ev = (actor: Actor, action: string, note?: string) => ({ at: nowIso(), by: actor?.id ?? null, name: actor?.name ?? "", action, ...(note ? { note } : {}) });

/** تغيير السواق: before the load left */
export async function assignDriver(db: Db, req: StockRequest, actor: Actor, driver: Member) {
  if (req.trip?.loadedAt) throw new SupplyError("الحمولة اتحملت خلاص، مينفعش يتغير السواق");
  return db.update("stockRequests", req.id, { trip: { ...newTrip(driver, actor), ...(req.trip ? { code: req.trip.code } : {}) }, history: [...(req.history ?? []), ev(actor, "driver", driver.name)] });
}

/** استلمت الحمولة: the driver's count per line (and a photo) */
export async function loadTrip(db: Db, req: StockRequest, actor: Actor, counts: Record<string, number>, photo: string | null, cfg: TransportCfg) {
  const t = req.trip;
  if (!t) throw new SupplyError("الطلب ده مالوش سواق");
  if (t.loadedAt) throw new SupplyError("الحمولة اتسجلت قبل كده");
  if (cfg.loadPhoto && !photo) throw new SupplyError("صوّر الحمولة الأول");
  const lines = req.lines.filter((l) => (l.sentQty ?? 0) > 0 && l.receivedQty == null);
  const loaded: Record<string, number> = {};
  for (const l of lines) {
    const n = cfg.countAtLoad ? counts[l.itemId] : l.sentQty ?? 0;
    if (n == null || !Number.isFinite(n) || n < 0) throw new SupplyError(`اكتب العدد اللي استلمته من ${l.name.ar}`);
    if (n > (l.sentQty ?? 0) + 1e-6) throw new SupplyError(`${l.name.ar}: أكتر من المرسل (${l.sentQty})`);
    loaded[l.itemId] = Math.round(n * 1000) / 1000;
  }
  const short = lines.filter((l) => loaded[l.itemId] < (l.sentQty ?? 0) - 1e-6);
  return db.update("stockRequests", req.id, {
    trip: { ...t, loaded, loadPhoto: photo, loadedAt: nowIso() },
    history: [...(req.history ?? []), ev(actor, "loaded", short.length ? `ناقص وقت التحميل: ${short.map((l) => `${l.name.ar} ${loaded[l.itemId]} من ${l.sentQty}`).join("، ")}` : "الحمولة كاملة")],
  });
}

/** the driver stopped / moved again (from the driver's phone) */
export const markStop = (db: Db, req: StockRequest, since: string | null) => req.trip ? db.update("stockRequests", req.id, { trip: { ...req.trip, stopSince: since } }) : Promise.resolve(req);

/** اتسلّم: after the branch typed the code and received */
export const markHanded = (db: Db, req: StockRequest, actor: Actor) => req.trip ? db.update("stockRequests", req.id, { trip: { ...req.trip, handedAt: nowIso(), handedTo: actor?.name ?? "" } }) : Promise.resolve(req);

/**
 * فرق الاستلام التلقائي: what the driver counted decides who carries a short line. Below the driver's count is on the
 * driver; the rest (sent but not loaded) is on the sending warehouse. Returns null when the line isn't short.
 */
export function splitShort(l: Pick<StockRequestLine, "itemId" | "sentQty">, received: number, trip: SupplyTrip | null | undefined): { by: "driver" | "store"; onDriver: number; onStore: number } | null {
  const sent = l.sentQty ?? 0;
  if (received >= sent - 1e-6) return null;
  const loaded = trip?.loaded?.[l.itemId];
  if (loaded == null) return { by: "store", onDriver: 0, onStore: sent - received };
  const onDriver = Math.max(0, loaded - received), onStore = Math.max(0, sent - Math.max(loaded, received));
  return { by: onDriver >= onStore ? "driver" : "store", onDriver: Math.round(onDriver * 1000) / 1000, onStore: Math.round(onStore * 1000) / 1000 };
}

export interface TripAlert { kind: "late" | "stop" | "gps"; text: string }
/** تنبيهات الرحلة: past the trip time, stopped too long, location silent */
export function tripAlerts(r: StockRequest, cfg: TransportCfg, lastFixAt: string | null, now = Date.now()): TripAlert[] {
  const t = r.trip;
  if (!t || tripStage(r) !== "road" || !t.loadedAt) return [];
  const out: TripAlert[] = [];
  const min = (iso: string) => Math.floor((now - new Date(iso).getTime()) / 60_000);
  const on = min(t.loadedAt);
  if (cfg.maxTripMin > 0 && on > cfg.maxTripMin) out.push({ kind: "late", text: `الرحلة عدّت ${cfg.maxTripMin} دقيقة (بقالها ${on})` });
  if (t.stopSince && cfg.stopMin > 0 && min(t.stopSince) >= cfg.stopMin) out.push({ kind: "stop", text: `واقف في مكانه من ${min(t.stopSince)} دقيقة` });
  if (cfg.gps && (!lastFixAt || min(lastFixAt) >= 5)) out.push({ kind: "gps", text: lastFixAt ? `الموقع ما اتحدثش من ${min(lastFixAt)} دقيقة` : "الموقع مش واصل" });
  return out;
}
