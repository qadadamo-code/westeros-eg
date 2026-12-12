/**
 * جهاز الموظف (Mohammed 2026-12-12): كل موظف يدخل من موبايله هو بس. أول مرة من أي جهاز (غير أجهزة المطعم المسجلة)
 * بيتسجل طلب «اعتماد جهاز» والإدارة بتوافق، وبعدها الحساب ده ميفتحش غير من الجهاز ده. تغيير الجهاز = طلب جديد.
 * أجهزة المطعم المشتركة (الكاشير، المطبخ… المسجلة في اعدادات التشغيل) مفتوحة لأي حد بالـ PIN بتاعه.
 * المالك والأدمن مش مربوطين بجهاز. الصفوف: staff_requests kind 'userdevice' (0125).
 */
import type { Db } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { latinDigits } from "@/lib/arabic";
import { nowIso } from "@/lib/time";

export const USER_DEVICE = "userdevice" as const;

export interface UserDeviceData {
  /** the device's fixed id (thisDeviceId) */
  deviceId: string;
  /** what kind of device it is, read from the browser */
  label: string;
  /** the mobile number typed when asking (checked against the employee's number) */
  phone?: string;
  phoneOk?: boolean;
  /** registered on its own while the lock was off */
  auto?: boolean;
  /** asking to move from another approved device */
  change?: boolean;
  decidedBy?: string;
  decidedAt?: string;
}
export const userDeviceOf = (r: StaffRequest): UserDeviceData => r.data as unknown as UserDeviceData;

/** roles not tied to one device */
export const freeRole = (role: string | null | undefined) => role === "owner" || role === "admin";

/** a short name for the device: system + browser (+ model when Android says it) */
export function deviceLabel(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "جهاز";
  const model = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build|\))/.exec(ua)?.[1]?.trim();
  const br = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, model && model !== "K" ? model : "", br].filter(Boolean).join(" · ");
}

/** the last 10 digits of a phone number, Arabic digits read as Latin */
export const phoneKey = (p: string | null | undefined) => latinDigits(p ?? "").replace(/\D/g, "").slice(-10);
export const samePhone = (a: string | null | undefined, b: string | null | undefined) => phoneKey(a).length >= 8 && phoneKey(a) === phoneKey(b);

/** where a member stands on this device */
export type DeviceStand = "ok" | "pending" | "declined" | "other" | "new";
export function standOf(rows: StaffRequest[], memberId: string, deviceId: string): { stand: DeviceStand; mine: StaffRequest | null; active: StaffRequest | null } {
  const own = rows.filter((r) => r.kind === USER_DEVICE && r.memberId === memberId && r.status !== "cancelled");
  const mine = own.filter((r) => userDeviceOf(r).deviceId === deviceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const active = own.find((r) => r.status === "active") ?? null;
  if (mine?.status === "active") return { stand: "ok", mine, active };
  if (mine?.status === "pending") return { stand: "pending", mine, active };
  if (mine?.status === "declined") return { stand: "declined", mine, active };
  return { stand: active ? "other" : "new", mine, active };
}

export async function askDevice(db: Db, memberId: string, branchId: string | null, d: Omit<UserDeviceData, "decidedBy" | "decidedAt">): Promise<StaffRequest> {
  // one request per device (Saqr 2026-12-12 «مش تكون مكررة»): asking again updates the waiting one
  const rows = await db.list("staffRequests", { where: { kind: USER_DEVICE, memberId } }).catch(() => [] as StaffRequest[]);
  // one approved device per employee: a new one only after the management unbinds the old (Saqr 2026-12-12)
  if (rows.some((r) => r.status === "active" && userDeviceOf(r).deviceId !== d.deviceId)) throw new Error("عندك جهاز معتمد، المدير لازم يفك ربطه الأول");
  // one waiting request per employee: asking again (even from a browser that got a new device id) updates it
  const same = rows.filter((r) => r.status === "pending").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (same[0]) {
    for (const o of same.slice(1)) await db.update("staffRequests", o.id, { status: "off" });
    return db.update("staffRequests", same[0].id, { data: { ...same[0].data, ...d, auto: d.auto && userDeviceOf(same[0]).auto ? true : false } });
  }
  return db.insert("staffRequests", { kind: USER_DEVICE, memberId, branchId, checkId: null, status: "pending", amount: 0, data: { ...d }, createdBy: memberId } as never);
}

/** approve one device: it becomes the member's only device (the old one stops) */
export async function approveDevice(db: Db, rows: StaffRequest[], r: StaffRequest, by: string): Promise<void> {
  // the member's rows straight from the database: the popup only holds pending ones, so the old ACTIVE device used to
  // stay bound next to the new one (Saqr 2026-12-12 «بتسجل الجهاز الجديد بس القديم بضلو موجود»)
  const fresh = r.memberId ? await db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: r.memberId } }).catch(() => [] as StaffRequest[]) : [];
  const byId = new Map([...rows, ...fresh].map((o) => [o.id, o]));
  for (const o of byId.values()) if (o.id !== r.id && o.kind === USER_DEVICE && o.memberId === r.memberId && (o.status === "active" || o.status === "pending")) await db.update("staffRequests", o.id, { status: "off" });
  await db.update("staffRequests", r.id, { status: "active", data: { ...r.data, decidedBy: by, decidedAt: nowIso() } });
}
export async function declineDevice(db: Db, r: StaffRequest, by: string): Promise<void> {
  // the same device's other waiting requests go with it
  const rows = r.memberId ? await db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: r.memberId } }).catch(() => [] as StaffRequest[]) : [];
  // all of the employee's waiting requests go with it: a browser that lost its storage asks under a new device id, so
  // the same phone could leave several (Saqr 2026-12-12: Khaled's request came back after each X)
  for (const o of rows) if (o.id !== r.id && o.status === "pending") await db.update("staffRequests", o.id, { status: "declined", data: { ...o.data, decidedBy: by, decidedAt: nowIso() } });
  await db.update("staffRequests", r.id, { status: "declined", data: { ...r.data, decidedBy: by, decidedAt: nowIso() } });
}
/** unbind: the member asks again from the next device they open */
export async function unbindDevice(db: Db, r: StaffRequest, by: string): Promise<void> {
  await db.update("staffRequests", r.id, { status: "off", data: { ...r.data, decidedBy: by, decidedAt: nowIso() } });
}
