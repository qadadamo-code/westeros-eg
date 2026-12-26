/**
 * حساب الزبون على موقع الطلب (Saqr 2026-12-26): دخول بجوجل أو فيسبوك، وبياناته بتتحفظ في ملف العميل في السيستم
 * (0145 guest_account / guest_account_save / guest_tag_order) واللي الكاشير بيغيّره في الملف بيرجع للزبون.
 * Its own Supabase client with its own storage key, so a customer's sign-in never touches the staff session
 * (both live on the same origin); the system's client ignores the OAuth return on /order/.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { backendConfig } from "@/data";
import type { DeliveryInfo } from "@/data";
import { addrText, type Addr } from "./shopKit";

export type GuestProvider = "google" | "facebook";
export interface GuestAccount {
  linked: boolean;
  /** the phone already has a customer file: it links when the cashier accepts this account's first order with it */
  pending: boolean;
  email: string | null;
  provider: string | null;
  name: string;
  phone: string;
  gender: "m" | "f" | null;
  birthday: string | null;
  photo: string | null;
  addresses: Addr[];
}
export interface GuestSave { name: string; phone: string; gender: "m" | "f" | null; birthday: string | null; photo: string | null; addresses: Addr[] }

let client: Promise<SupabaseClient | null> | null = null;
/** null on the local demo (no server accounts there) */
export function guestClient(): Promise<SupabaseClient | null> {
  client ??= (async () => {
    const cfg = backendConfig();
    if (cfg.kind !== "supabase") return null;
    const { createClient } = await import("@supabase/supabase-js");
    return createClient(cfg.url, cfg.key, { auth: { storageKey: "westeros.guest.auth", flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  })();
  return client;
}

export async function guestSignIn(provider: GuestProvider): Promise<void> {
  const c = await guestClient();
  if (!c) throw new Error("unavailable");
  const back = `${location.origin}${location.pathname}`;
  const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: back, ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}) } });
  if (error) throw error;
}

export async function guestSignOut(): Promise<void> {
  const c = await guestClient();
  await c?.auth.signOut().catch(() => undefined);
}

/** the signed-in customer's account, or null when nobody is signed in */
export async function guestAccount(slug: string): Promise<GuestAccount | null> {
  const c = await guestClient();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  if (!data.session) return null;
  const r = await c.rpc("guest_account", { p_slug: slug });
  if (r.error) throw r.error;
  return fromServer(r.data as ServerAccount);
}

export async function guestSave(slug: string, p: GuestSave): Promise<GuestAccount> {
  const c = await guestClient();
  if (!c) throw new Error("unavailable");
  const r = await c.rpc("guest_account_save", { p_slug: slug, p: { ...p, addresses: p.addresses.map(toFile) } });
  if (r.error) throw r.error;
  return fromServer(r.data as ServerAccount);
}

/** marks the order just placed as this account's (so the cashier's accept links the customer file) */
export async function guestTagOrder(slug: string, id: string): Promise<void> {
  const c = await guestClient();
  if (!c) return;
  const { data } = await c.auth.getSession();
  if (!data.session) return;
  await c.rpc("guest_tag_order", { p_slug: slug, p_id: id });
}

export const guestSaveError = (e: unknown): { ar: string; en: string } => {
  const m = String((e as { message?: string })?.message ?? e);
  if (m.includes("phone_taken")) return { ar: "الرقم ده مربوط بحساب تاني", en: "This number belongs to another account" };
  if (m.includes("phone")) return { ar: "اكتب رقم موبايل مصري صحيح", en: "Enter a valid Egyptian mobile number" };
  if (m.includes("name")) return { ar: "اكتب اسمك", en: "Enter your name" };
  if (m.includes("photo")) return { ar: "الصورة كبيرة، جرّب صورة تانية", en: "The photo is too large" };
  return { ar: "ما اتحفظش، جرّب تاني", en: "Couldn't save, try again" };
};

/* ---------- عنوان الموقع ↔ عنوان ملف العميل ---------- */
type FileAddr = DeliveryInfo & { site?: Addr };
type ServerAccount = Omit<GuestAccount, "addresses"> & { addresses: FileAddr[] | null };

/** the file keeps the cashier's fields (the same text an order carries, area, location) and the site's full form under `site` */
export function toFile(a: Addr): FileAddr {
  const t = addrText(a);
  // what the cashier stored on this address (delivery service, last fee…) stays
  const was = extras.get(a.id);
  return { ...was, address: t.address, area: "", notes: t.notes, lat: a.spot?.lat ?? null, lng: a.spot?.lng ?? null, zoneId: a.zoneId || null, site: a };
}
const extras = new Map<string, Partial<FileAddr>>();

/** what the cashier changed in the file wins: its area and location; an address the cashier added comes in as text */
export function fromFile(f: FileAddr, i: number): Addr {
  const { address: _a, area: _r, notes: _n, lat: _la, lng: _ln, zoneId: _z, site: _s, ...rest } = f;
  extras.set(f.site?.id ?? `f${i}`, rest);
  const spot = f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null;
  if (f.site) return { ...f.site, zoneId: f.zoneId ?? f.site.zoneId, spot: spot ?? f.site.spot };
  return { id: `f${i}`, kind: "other", label: "", zoneId: f.zoneId ?? "", street: f.address ?? "", building: "", floor: "", apt: "", landmark: f.notes ?? "", spot, name: "", phone: "" };
}

const fromServer = (s: ServerAccount): GuestAccount => ({ ...s, addresses: (s.addresses ?? []).map(fromFile) });
