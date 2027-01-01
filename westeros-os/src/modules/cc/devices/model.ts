/**
 * أجهزة الكاشير والكول سنتر (Saqr 2026-12-04): كل جهاز بيطلب يتسجل باسم، والمدير بيوافق من اعدادات التشغيل > الكاشير.
 * كل جهاز له فرع ونوع: كاشير رئيسي (دفع ووردية ودرج وفواتير)، مساعد إدخال طلبات (طلبات وإرسال للمطبخ بس)، أو كول سنتر.
 * الجهاز بيتعرف بكود ثابت محفوظ عليه، واسمه بيتسجل على كل طلب.
 */
import { useEffect, useMemo } from "react";
import type { Db } from "@/data/hooks";
import { useLive } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { uuid } from "@/lib/id";
import { loadRaw, saveRaw } from "@/lib/storage";
import { nowIso } from "@/lib/time";
import { keepReceiptPrinter } from "../print/setup";

export type DeviceKind = "main" | "entry" | "callcenter" | "kitchen" | "captain" | "host" | "services" | "kiosk" | "mfg";
export const DEVICE_KINDS: { value: DeviceKind; label: string; note: string }[] = [
  { value: "main", label: "كاشير رئيسي", note: "بيدفع ويفتح ويقفل الوردية والدرج ويطبع الفواتير" },
  { value: "entry", label: "مساعد إدخال طلبات", note: "بيدخل الطلبات ويبعتها للمطبخ بس: من غير دفع ولا وردية ولا فواتير" },
  { value: "callcenter", label: "كول سنتر", note: "بيفتح شاشة الكول سنتر بس، والطلب بيروح لكاشير ومطبخ الفرع" },
  { value: "kitchen", label: "شاشة المطبخ", note: "بيعرض المطبخ. الجهاز التفاعلي بس الشيف يقدر يتعامل منه، والباقي للعرض" },
  { value: "kiosk", label: "كشك", note: "شاشة الكشك اللي الزبون بيطلب منها بنفسه" },
  { value: "captain", label: "كابتن أوردر", note: "بيدخل طلبات الصالة ويبعتها للمطبخ وتتسجل عند الكاشير: من غير دفع ولا طلبات تانية ولا فواتير مغلقة" },
  { value: "host", label: "شاشة الهوست", note: "استقبال الزباين والحجوزات وتوزيع الترابيزات" },
  { value: "services", label: "شاشة الخدمات", note: "نداءات الترابيزات وطلبات الخدمة في الصالة" },
  // جهاز المطبخ المركزي (Saqr 2026-12-22): بيفتح على التصنيع على فرع المطبخ المركزي
  { value: "mfg", label: "جهاز المطبخ المركزي", note: "بيفتح على التصنيع (تصنيع صنف، التشغيلات، الستيكرات) على فرع المطبخ المركزي" },
];
/** the permission that approves each kind (Saqr 2026-12-29): only from the approval list, never by registering oneself */
export const APPROVE_AREA: Record<DeviceKind, string> = {
  main: "devices.approve.cashier", entry: "devices.approve.cashier", callcenter: "devices.approve.callcenter", kitchen: "devices.approve.kitchen",
  captain: "devices.approve.hall", host: "devices.approve.hall", services: "devices.approve.hall", kiosk: "devices.approve.kiosk", mfg: "devices.approve.mfg",
};
/** where a registered device opens (the phone home never opens on it) */
export const DEVICE_HOME: Partial<Record<DeviceKind, string>> = { mfg: "/manufacturing/make" };
/** the branches a device of these kinds can belong to: the central kitchen for manufacturing devices, the selling branches for the rest */
export const branchesFor = <B extends { isCentral?: boolean | null }>(all: B[], kinds: DeviceKind[]): B[] => {
  if (!kinds.includes("mfg")) return all.filter((b) => !b.isCentral);
  const c = all.filter((b) => b.isCentral);
  return c.length ? c : all;
};
/** the kinds each tab of اعدادات التشغيل lists (Saqr 2026-12-08) */
export const HALL_KINDS: DeviceKind[] = ["captain", "host", "services"];
/** devices that print customer receipts on a printer of their own */
export const PRINTS_RECEIPTS: DeviceKind[] = ["main", "entry", "kiosk", "callcenter"];
/** the kinds each settings section manages (Saqr 2026-12-04 19:03) */
export const CASHIER_KINDS: DeviceKind[] = ["main", "entry"];
const KINDS = DEVICE_KINDS.map((k) => k.value);
export const kindLabel = (k: DeviceKind) => DEVICE_KINDS.find((x) => x.value === k)?.label ?? k;

export interface DeviceData {
  name: string;
  deviceKind: DeviceKind;
  /** كود الجهاز في الفواتير والوردية (الكاشير الرئيسي بس) */
  code?: string | null;
  /** اللي طلب التسجيل، والكود اللي كان على الجهاز وقتها */
  askedBy?: string;
  currentCode?: string;
  approvedBy?: string;
  approvedAt?: string;
  /** جهاز المطبخ التفاعلي: الشيف بيتعامل منه (جاهز، خلصان…)؛ أجهزة المطبخ التانية للعرض بس */
  interactive?: boolean;
  /** جهاز المطبخ المركزي (Saqr 2026-12-22): فئات المنتجات المصنعة اللي بيصنعها؛ فاضي = كل الفئات */
  mfgCats?: string[];
  /** طابعة الفواتير بتاعة الجهاز ده (Saqr 2026-12-08): a printer of the device's branch */
  printerId?: string | null;
  /** اتعرف من اعدادات التشغيل ولسه ما فيش جهاز اختاره */
  unbound?: boolean;
  boundAt?: string;
  boundBy?: string;
  /** the machine asks to become this defined device (waits for approval) */
  bindTo?: string;
  /** approved: the machine takes this device's id */
  boundTo?: string;
  /** the machine that asked (stays the same when its device id is renewed) */
  machine?: string;
}
export const deviceOf = (r: StaffRequest): DeviceData => {
  const d = r.data as Partial<DeviceData>;
  return { ...d, name: d.name || "جهاز", deviceKind: d.deviceKind && KINDS.includes(d.deviceKind) ? d.deviceKind : "main" };
};

/* ── this device ── */
const ID_KEY = "westeros.pos.deviceId";
const NAME_KEY = "westeros.pos.deviceName";
/** the device's fixed id (the row's id once it asked to register) */
export const thisDeviceId = () => {
  let id = loadRaw(ID_KEY);
  if (!id) {
    id = uuid();
    saveRaw(ID_KEY, id);
  }
  return id;
};
/** the registered name of this device, written on each order it opens (null until it is approved) */
export const thisDeviceName = (): string | null => loadRaw(NAME_KEY) || null;
const keepName = (name: string | null) => saveRaw(NAME_KEY, name ?? "");

/** this device's row, kept fresh; its name is kept on the device for the orders */
export function useThisDevice() {
  const id = useMemo(thisDeviceId, []);
  const live = useLive("staffRequests", { where: { kind: "device", id } });
  const row = live.data.find((r) => r.id === id) ?? null;
  const active = row?.status === "active";
  const name = active && row ? deviceOf(row).name : null;
  const printer = active && row ? deviceOf(row).printerId ?? null : null;
  useEffect(() => {
    if (!live.loading) keepName(name);
  }, [name, live.loading]);
  useEffect(() => {
    if (!live.loading) keepReceiptPrinter(printer);
  }, [printer, live.loading]);
  // a bind request was approved: this machine becomes the defined device
  const boundTo = row ? (row.data as Partial<DeviceData>).boundTo : undefined;
  useEffect(() => {
    if (!boundTo || boundTo === id) return;
    saveRaw(ID_KEY, boundTo);
    setTimeout(() => location.reload(), 300);
  }, [boundTo, id]);
  return { id, row, data: row ? deviceOf(row) : null, active, loading: live.loading };
}

export function useDevices() {
  return useLive("staffRequests", { where: { kind: "device" }, orderBy: [{ field: "createdAt" }] }).data.filter((r) => r.kind === "device" && r.status !== "cancelled");
}

/** the next free POS code (POS1, POS2…) among the main devices */
export function nextCode(rows: StaffRequest[], wanted?: string | null, self?: string): string {
  const taken = new Set(rows.filter((r) => r.id !== self && r.status === "active" && deviceOf(r).deviceKind === "main").map((r) => (deviceOf(r).code ?? "").toUpperCase()).filter(Boolean));
  const w = (wanted ?? "").toUpperCase();
  if (w && !taken.has(w)) return w;
  for (let n = 1; ; n++) if (!taken.has(`POS${n}`)) return `POS${n}`;
}

/** a fresh id for this device (its old row was deleted, or only a manager could change it) */
/** a key that never changes on this machine, even when its device id is renewed: one waiting request per machine (Saqr 2026-12-29) */
const MACHINE_KEY = "westeros.pos.machine";
export const thisMachine = () => {
  let m = loadRaw(MACHINE_KEY);
  if (!m) {
    m = loadRaw(ID_KEY) || uuid();
    saveRaw(MACHINE_KEY, m);
  }
  return m;
};

export function renewDeviceId(): string {
  const id = uuid();
  saveRaw(ID_KEY, id);
  return id;
}

/**
 * the device asks to be registered; a manager's own request is approved at once.
 * `old` = this device's row whatever its status (a deleted device keeps a cancelled row): only a manager may change it,
 * anyone else asks again under a new id (Saqr 2026-12-06: re-registering a deleted device failed).
 * Returns renewed = true when the device got a new id (the screen reloads to pick it up).
 */
export async function askRegister(db: Db, x: { id: string; name: string; kind: DeviceKind; branchId: string | null; who: string; approve: boolean; rows: StaffRequest[]; currentCode: string; old?: StaffRequest | null; extra?: Partial<DeviceData> }) {
  const old = x.old ?? x.rows.find((r) => r.id === x.id) ?? (await db.get("staffRequests", x.id).catch(() => null)) ?? null;
  const machine = thisMachine();
  // one waiting request per machine (Saqr 2026-12-29 «طلب الموافقة واحد من كل جهاز بدون تكرار»): asking again updates it
  const waiting = old?.status === "pending" && !x.approve ? old : null;
  const id = old && !x.approve && !waiting ? renewDeviceId() : x.id;
  const code = x.kind === "main" ? nextCode(x.rows, x.currentCode, id) : null;
  const data: DeviceData = { name: x.name.trim(), deviceKind: x.kind, code, askedBy: x.who, currentCode: x.currentCode, machine, ...(x.approve ? { approvedBy: x.who, approvedAt: nowIso() } : {}), ...(x.extra ?? {}) };
  const stale = x.rows.filter((r) => r.status === "pending" && r.id !== id && (r.data as Partial<DeviceData>).machine === machine);
  for (const r of stale) await db.update("staffRequests", r.id, { status: "cancelled" }).catch(() => undefined);
  if (waiting) {
    await db.update("staffRequests", id, { branchId: x.branchId, data: data as unknown as Record<string, unknown> });
    return { renewed: false };
  }
  if (old && x.approve) {
    await db.update("staffRequests", id, { status: "active", branchId: x.branchId, data: data as unknown as Record<string, unknown> });
    return { renewed: false };
  }
  await db.insert("staffRequests", { id, kind: "device", memberId: null, checkId: null, branchId: x.branchId, status: x.approve ? "active" : "pending", amount: 0, data: data as unknown as Record<string, unknown>, createdBy: db.actorId });
  return { renewed: id !== x.id };
}

/** merges onto the row as it is now, so a screen holding an older copy never undoes another change (Saqr 2026-12-09) */
export const setDevice = async (db: Db, r: StaffRequest, patch: Partial<DeviceData>, extra: Partial<Pick<StaffRequest, "status" | "branchId">> = {}) => {
  const now = (await db.get("staffRequests", r.id).catch(() => null)) ?? r;
  return db.update("staffRequests", r.id, { ...extra, data: { ...now.data, ...patch } });
};

/** a device defined from اعدادات التشغيل (Saqr 2026-12-08): the real machine picks it from the list when it first opens */
export async function defineDevice(db: Db, x: { name: string; kind: DeviceKind; branchId: string | null; who: string; rows: StaffRequest[]; extra?: Partial<DeviceData> }) {
  const data: DeviceData = { name: x.name.trim(), deviceKind: x.kind, code: x.kind === "main" ? nextCode(x.rows) : null, askedBy: x.who, approvedBy: x.who, approvedAt: nowIso(), unbound: true, ...(x.extra ?? {}) };
  return db.insert("staffRequests", { id: uuid(), kind: "device", memberId: null, checkId: null, branchId: x.branchId, status: "active", amount: 0, data: data as unknown as Record<string, unknown>, createdBy: db.actorId });
}

/** the machine asks to become a device defined in the settings; it waits like a new device (Saqr 2026-12-29) */
export async function askBind(db: Db, x: { id: string; target: StaffRequest; who: string; rows: StaffRequest[]; currentCode: string; old?: StaffRequest | null }) {
  const t = deviceOf(x.target);
  return askRegister(db, { id: x.id, name: t.name, kind: t.deviceKind, branchId: x.target.branchId, who: x.who, approve: false, rows: x.rows, currentCode: x.currentCode, old: x.old, extra: { bindTo: x.target.id, code: t.code ?? null } });
}

/** approves a waiting device: a new one goes live, a bind request hands the defined device to that machine */
export async function approveDevice(db: Db, r: StaffRequest, who: string, rows: StaffRequest[]) {
  const d = deviceOf(r);
  if (d.bindTo) {
    const t = rows.find((x) => x.id === d.bindTo) ?? (await db.get("staffRequests", d.bindTo).catch(() => null));
    if (!t || t.status === "cancelled") throw new Error("الجهاز المعرّف ده اتمسح");
    await setDevice(db, t, { unbound: false, boundAt: nowIso(), boundBy: who, approvedBy: who, approvedAt: nowIso() });
    await setDevice(db, r, { boundTo: t.id, approvedBy: who, approvedAt: nowIso() }, { status: "cancelled" });
    return t;
  }
  await setDevice(db, r, { approvedBy: who, approvedAt: nowIso(), ...(d.deviceKind === "main" ? { code: nextCode(rows, d.code ?? d.currentCode, r.id) } : {}) }, { status: "active" });
  return r;
}

/** this machine becomes a device defined in the settings (it takes the device's id) */
export async function bindDevice(db: Db, r: StaffRequest, who: string) {
  await setDevice(db, r, { unbound: false, boundAt: nowIso(), boundBy: who });
  saveRaw(ID_KEY, r.id);
}
