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

export type DeviceKind = "main" | "entry" | "callcenter" | "kitchen" | "captain" | "kiosk";
export const DEVICE_KINDS: { value: DeviceKind; label: string; note: string }[] = [
  { value: "main", label: "كاشير رئيسي", note: "بيدفع ويفتح ويقفل الوردية والدرج ويطبع الفواتير" },
  { value: "entry", label: "مساعد إدخال طلبات", note: "بيدخل الطلبات ويبعتها للمطبخ بس: من غير دفع ولا وردية ولا فواتير" },
  { value: "callcenter", label: "كول سنتر", note: "بيفتح شاشة الكول سنتر بس، والطلب بيروح لكاشير ومطبخ الفرع" },
  { value: "kitchen", label: "شاشة المطبخ", note: "بيعرض المطبخ. الجهاز التفاعلي بس الشيف يقدر يتعامل منه، والباقي للعرض" },
  { value: "kiosk", label: "كشك", note: "شاشة الكشك اللي الزبون بيطلب منها بنفسه" },
  { value: "captain", label: "كابتن أوردر", note: "بيدخل طلبات الصالة ويبعتها للمطبخ وتتسجل عند الكاشير: من غير دفع ولا طلبات تانية ولا فواتير مغلقة" },
];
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
  useEffect(() => {
    if (!live.loading) keepName(name);
  }, [name, live.loading]);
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
export async function askRegister(db: Db, x: { id: string; name: string; kind: DeviceKind; branchId: string | null; who: string; approve: boolean; rows: StaffRequest[]; currentCode: string; old?: StaffRequest | null }) {
  const old = x.old ?? x.rows.find((r) => r.id === x.id) ?? (await db.get("staffRequests", x.id).catch(() => null)) ?? null;
  const id = old && !x.approve ? renewDeviceId() : x.id;
  const code = x.kind === "main" ? nextCode(x.rows, x.currentCode, id) : null;
  const data: DeviceData = { name: x.name.trim(), deviceKind: x.kind, code, askedBy: x.who, currentCode: x.currentCode, ...(x.approve ? { approvedBy: x.who, approvedAt: nowIso() } : {}) };
  if (old && x.approve) {
    await db.update("staffRequests", id, { status: "active", branchId: x.branchId, data: data as unknown as Record<string, unknown> });
    return { renewed: false };
  }
  await db.insert("staffRequests", { id, kind: "device", memberId: null, checkId: null, branchId: x.branchId, status: x.approve ? "active" : "pending", amount: 0, data: data as unknown as Record<string, unknown>, createdBy: db.actorId });
  return { renewed: id !== x.id };
}

export const setDevice = (db: Db, r: StaffRequest, patch: Partial<DeviceData>, extra: Partial<Pick<StaffRequest, "status" | "branchId">> = {}) =>
  db.update("staffRequests", r.id, { ...extra, data: { ...r.data, ...patch } });
