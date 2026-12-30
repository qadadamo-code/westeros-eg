/**
 * موقع الطلب أونلاين، الدفعة الأولى (Saqr 2026-12-17): العناوين المحفوظة على الجهاز، بيانات الزبون (90 يوم)،
 * معاد «بعدين» في مواعيد الفرع، طرق الدفع لكل فرع، أقرب فرع، واللغة. كله على جهاز الزبون لحد ما حسابات الزبائن تنزل على السيرفر.
 */
import type { LatLng } from "@/data/types";
import { pauseOf, pauseText } from "@/lib/branchPause";
import type { OnlinePay, OnlineSetup, SitePayMethod, PayMode, PayRule } from "@/data/productionTypes";
import { geometryCenter, haversineKm, travelMinutes } from "@/modules/delivery/geo";
import { loadJSON, saveJSON } from "@/lib/storage";
import type { Shop, ShopBranch } from "./setup";

export type Lang = "ar" | "en";
export const LANG_KEY = "westeros.online.lang";
export const tr = (lang: Lang) => (ar: string, en: string) => (lang === "en" ? en : ar);
export const nmL = (n: unknown, lang: Lang): string => {
  if (typeof n === "string") return n;
  const o = (n ?? {}) as { ar?: string; en?: string };
  return (lang === "en" ? o.en || o.ar : o.ar || o.en) || "";
};

/* ---------- العناوين ---------- */
export type AddrKind = "home" | "work" | "apt" | "other";
export interface Addr {
  id: string;
  kind: AddrKind;
  label: string;
  zoneId: string;
  street: string;
  building: string;
  floor: string;
  apt: string;
  landmark: string;
  spot: LatLng | null;
  /** المستلم لو غير صاحب الحساب */
  name: string;
  phone: string;
}
export const ADDR_KINDS: { kind: AddrKind; ar: string; en: string }[] = [
  { kind: "home", ar: "البيت", en: "Home" },
  { kind: "work", ar: "الشغل", en: "Work" },
  { kind: "apt", ar: "شقة", en: "Apartment" },
  { kind: "other", ar: "مكان تاني", en: "Other" },
];
export const blankAddr = (): Addr => ({ id: `a${Date.now().toString(36)}`, kind: "home", label: "", zoneId: "", street: "", building: "", floor: "", apt: "", landmark: "", spot: null, name: "", phone: "" });
export const addrTitle = (a: Addr, lang: Lang) => a.label.trim() || (ADDR_KINDS.find((k) => k.kind === a.kind)?.[lang] ?? "");
export const mapLink = (p: LatLng) => `https://maps.google.com/?q=${p.lat},${p.lng}`;

/** the text the branch and the driver read (the order row keeps address ≤200 and notes ≤200) */
export function addrText(a: Addr): { address: string; notes: string } {
  const kind = ADDR_KINDS.find((k) => k.kind === a.kind)?.ar ?? "";
  const parts = [a.street.trim(), a.building.trim() && `عمارة ${a.building.trim()}`, a.floor.trim() && `الدور ${a.floor.trim()}`, a.apt.trim() && `شقة ${a.apt.trim()}`].filter(Boolean);
  const address = `${kind}${a.label.trim() && a.label.trim() !== kind ? ` (${a.label.trim()})` : ""}: ${parts.join("، ")}`.slice(0, 200);
  const who = a.name.trim() || a.phone.trim() ? `المستلم: ${[a.name.trim(), a.phone.trim()].filter(Boolean).join(" ")}` : "";
  const head = [a.landmark.trim(), who].filter(Boolean).join(" · ");
  const link = a.spot ? `📍 ${mapLink(a.spot)}` : "";
  const notes = link ? `${head.slice(0, 200 - link.length - 1)}${head ? " " : ""}${link}` : head.slice(0, 200);
  return { address, notes };
}
export const addrOk = (a: Addr) => !!a.zoneId && !!a.street.trim() && !!a.building.trim();

export const addrsKey = (slug: string) => `westeros.online.addrs.${slug}`;
export const loadAddrs = (slug: string) => loadJSON<Addr[]>(addrsKey(slug), []);
export const saveAddrs = (slug: string, list: Addr[]) => saveJSON(addrsKey(slug), list.slice(0, 12));

/* ---------- الزبون (بيتفتكر على الجهاز 90 يوم) ---------- */
export interface Me { name: string; phone: string; savedAt: string }
export const ME_KEY = "westeros.online.me";
const DAYS_90 = 90 * 864e5;
export function loadMe(now = Date.now()): Me {
  const m = loadJSON<Partial<Me> & { zoneId?: string; address?: string; notes?: string }>(ME_KEY, {});
  if (!m.name && !m.phone) return { name: "", phone: "", savedAt: "" };
  if (m.savedAt && now - Date.parse(m.savedAt) > DAYS_90) return { name: "", phone: "", savedAt: "" };
  return { name: m.name ?? "", phone: m.phone ?? "", savedAt: m.savedAt ?? new Date(now).toISOString() };
}
export const saveMe = (name: string, phone: string) => saveJSON(ME_KEY, { name, phone, savedAt: new Date().toISOString() });
/** the old single saved address (before 12-17) becomes the first saved address */
export function migrateOldAddr(slug: string): Addr[] {
  const list = loadAddrs(slug);
  if (list.length) return list;
  const m = loadJSON<{ zoneId?: string; address?: string; notes?: string }>(ME_KEY, {});
  if (!m.zoneId || !m.address) return list;
  const a: Addr = { ...blankAddr(), zoneId: m.zoneId, street: m.address, building: "-", landmark: m.notes ?? "" };
  saveAddrs(slug, [a]);
  return [a];
}

/* ---------- طرق الدفع ---------- */
export const payOf = (o: OnlineSetup, branchId: string | null): OnlinePay => {
  const base: OnlinePay = o.pay ?? { cash: true, card: !!o.payCard, wallet: false, walletNo: "" };
  const own = branchId ? o.payBy?.[branchId] : undefined;
  const p = own ? { ...base, ...own, walletNo: own.walletNo || base.walletNo } : base;
  return p.cash || p.card || (p.wallet && p.walletNo) ? p : { ...p, cash: true };
};
export type PayPick = "cash" | "card" | "wallet" | "staff";
export const PAY_METHODS: SitePayMethod[] = ["cash", "wallet", "insta", "gateway"];
/** طرق الدفع والتحقق (Saqr 12-27): القواعد المحفوظة، أو المأخوذة من الإعداد القديم لو لسه ما اتحفظتش */
export function payMOf(o: OnlineSetup): Record<SitePayMethod, PayRule> {
  if (o.payM) return o.payM;
  const p = payOf(o, null);
  const d = o.dine?.pay;
  const modes = (on: boolean, dine: boolean | undefined): PayMode[] => [...(on ? (["delivery", "takeaway"] as PayMode[]) : []), ...(dine ? (["dine"] as PayMode[]) : [])];
  const vf = !!(p.vfNo || p.vfLink), ins = !!(p.instaLink || p.walletNo);
  return {
    cash: { on: true, modes: modes(p.cash, d?.cash ?? true), branches: [] },
    wallet: { on: p.wallet && vf, modes: modes(true, !!d?.wallet), branches: [] },
    insta: { on: p.wallet && ins, modes: modes(true, !!d?.wallet), branches: [] },
    gateway: { on: !!o.gateway?.on, modes: ["delivery", "takeaway"], branches: [] },
  };
}
/** طرق الدفع اللي بتظهر للزبون في نوع الطلب ده والفرع ده */
export function payFor(o: OnlineSetup, branchId: string | null, mode: PayMode): OnlinePay {
  const m = payMOf(o);
  const ok = (k: SitePayMethod) => m[k].on && m[k].modes.includes(mode) && (!m[k].branches.length || (!!branchId && m[k].branches.includes(branchId)));
  const base = o.pay ?? { cash: true, card: false, wallet: false };
  const w = ok("wallet"), i = ok("insta");
  const p: OnlinePay = { cash: ok("cash"), card: false, wallet: w || i, waNo: base.waNo, ...(w ? { vfNo: base.vfNo, vfLink: base.vfLink } : {}), ...(i ? { instaLink: base.instaLink, walletNo: base.walletNo } : {}) };
  const transfer = p.wallet && !!(p.walletNo?.trim() || p.instaLink?.trim() || p.vfNo?.trim() || p.vfLink?.trim());
  return p.cash || transfer ? p : { ...p, cash: true };
}

/* ---------- المواعيد ---------- */
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hhmm = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** today's open/close of a branch in minutes (close after midnight = +1440), or null when closed / unknown */
export function hoursToday(b: Pick<ShopBranch, "openingHours"> | null | undefined, now = new Date()): { open: number; close: number } | null {
  const h = b?.openingHours;
  if (pauseOf(b, now.getTime())) return null;
  if (!h?.open || !h?.close) return null;
  const d = h.days?.[String(now.getDay())];
  if (d?.closed) return null;
  const open = toMin(d?.open || h.open);
  let close = toMin(d?.close || h.close);
  if (close <= open) close += 1440;
  return { open, close };
}
export function isOpenNow(b: Pick<ShopBranch, "openingHours"> | null | undefined, now = new Date()): boolean {
  const hrs = hoursToday(b, now);
  if (!b?.openingHours) return true;
  if (pauseOf(b, now.getTime())) return false;
  if (!hrs) return false;
  let n = now.getHours() * 60 + now.getMinutes();
  if (n < hrs.open && n + 1440 < hrs.close) n += 1440;
  return n >= hrs.open && n < hrs.close;
}
/** «اطلب لبعدين»: every 15 minutes from 45 minutes from now to 15 minutes before closing, today */
export function laterSlots(b: Pick<ShopBranch, "openingHours"> | null | undefined, now = new Date()): string[] {
  const hrs = hoursToday(b, now) ?? (b?.openingHours ? null : { open: 0, close: 24 * 60 });
  if (!hrs) return [];
  let n = now.getHours() * 60 + now.getMinutes();
  if (n < hrs.open && n + 1440 < hrs.close) n += 1440;
  let t = Math.ceil((Math.max(n + 45, hrs.open + 30)) / 15) * 15;
  const out: string[] = [];
  for (; t <= hrs.close - 15 && out.length < 40; t += 15) out.push(hhmm(t));
  return out;
}
export const slotLabel = (s: string, lang: Lang) => {
  const [h, m] = s.split(":").map(Number);
  const pm = h >= 12;
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${lang === "en" ? (pm ? "PM" : "AM") : pm ? "م" : "ص"}`;
};

/* ---------- أقرب فرع ---------- */
/** where a branch is: the middle of the drawn delivery areas it serves (branches carry no map point on the guest page) */
export function branchPoint(shop: Pick<Shop, "zones">, branchId: string): LatLng | null {
  const pts = shop.zones.filter((z) => z.branchId === branchId && z.geometry).map((z) => geometryCenter(z.geometry ?? null)).filter((p): p is LatLng => !!p);
  if (!pts.length) return null;
  return { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length };
}
/**
 * الوقت المتوقع (Saqr 2026-12-26): الاستلام = وقت تجهيز الفرع بس؛ التوصيل = التجهيز + مشوار المندوب من الفرع
 * لموقع الزبون بالمسافة + 10 دقايق لحد ما المندوب يوصل المطعم ويستلم. من غير لوكيشن: وقت المنطقة بدل المشوار.
 */
export const DRIVER_PICKUP_MIN = 10;
export const RIDE_KMH = 22;
export function etaFor(x: { mode: "delivery" | "takeaway"; prep: number; branch?: LatLng | null; to?: LatLng | null; zone?: { etaMin?: number; etaMax?: number } | null }): number {
  const prep = Math.max(0, Math.round(x.prep || 0));
  if (x.mode !== "delivery") return prep;
  const ride = x.branch && x.to ? travelMinutes(x.branch, x.to, RIDE_KMH) : x.zone?.etaMin || x.zone?.etaMax || 0;
  if (!ride && !prep) return 0;
  return prep + ride + DRIVER_PICKUP_MIN;
}
/** «35–45 دقيقة»: rounded up to 5 with a 10-minute window */
export const etaRange = (min: number) => { const a = Math.ceil(min / 5) * 5; return `${a}–${a + 10}`; };

export function byDistance<B extends { id: string }>(shop: Pick<Shop, "zones">, branches: B[], from: LatLng | null): (B & { km: number | null })[] {
  const rows = branches.map((b) => { const p = from ? branchPoint(shop, b.id) : null; return { ...b, km: p && from ? Math.round(haversineKm(from, p) * 10) / 10 : null }; });
  return rows.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
}

/**
 * حالة الفرع للزبون (Saqr 2026-12-25): مفتوح لحد امتى، أو مقفول وبيفتح امتى، أو مقفول مؤقتاً بسببه.
 * A branch with no hours set reads as open with no time.
 */
export function branchState(b: Pick<ShopBranch, "openingHours"> | null | undefined, lang: Lang, now = new Date()): { open: boolean; line: string } {
  const ar = lang === "ar";
  const p = pauseOf(b, now.getTime());
  if (p) return { open: false, line: pauseText(p, lang) };
  if (!b?.openingHours) return { open: true, line: "" };
  const open = isOpenNow(b, now);
  const hrs = hoursToday(b, now);
  if (open && hrs) return { open, line: `${ar ? "لحد" : "until"} ${slotLabel(hhmm(hrs.close), lang)}` };
  const n = now.getHours() * 60 + now.getMinutes();
  if (hrs && n < hrs.open) return { open: false, line: `${ar ? "بيفتح" : "opens"} ${slotLabel(hhmm(hrs.open), lang)}` };
  // the next day that has hours
  for (let i = 1; i <= 7; i++) {
    const d = new Date(now.getTime() + i * 86_400_000);
    d.setHours(12, 0, 0, 0);
    const h = hoursToday(b, d);
    if (h) {
      const day = i === 1 ? (ar ? "بكرة" : "tomorrow") : new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { weekday: "long" }).format(d);
      return { open: false, line: `${ar ? "بيفتح" : "opens"} ${day} ${slotLabel(hhmm(h.open), lang)}` };
    }
  }
  return { open: false, line: "" };
}
/** «فرع مدينة نصر» من غير ما تتكرر كلمة فرع */
export const branchTitle = (name: string, lang: Lang) => (/^(فرع|branch)\s/i.test(name.trim()) ? name.trim() : `${lang === "ar" ? "فرع" : "Branch"} ${name.trim()}`);

/**
 * إغلاق الفرع مؤقتاً (Saqr 2026-12-25): an area whose branch is closed for now is served by the nearest open branch
 * (from the area's middle, else from the closed branch). Returns the branch itself when it is not paused.
 */
export function openBranchFor(shop: Pick<Shop, "zones" | "branches">, branchId: string | null, zoneId?: string | null): string | null {
  const b = shop.branches.find((x) => x.id === branchId);
  if (!b || !pauseOf(b)) return branchId;
  const z = shop.zones.find((x) => x.id === zoneId);
  const from = (z?.geometry ? geometryCenter(z.geometry) : null) ?? (branchId ? branchPoint(shop, branchId) : null);
  const open = shop.branches.filter((x) => !x.isCentral && x.id !== branchId && !pauseOf(x));
  return byDistance(shop, open, from)[0]?.id ?? branchId;
}

/** «ملفي» (Saqr 2026-12-26): صورة، النوع، تاريخ الميلاد. على الجهاز لحد ما حساب الزبون يترابط بملفه في النظام */
export type Profile = { photo: string; gender: "" | "m" | "f"; birth: string };
const PROFILE_KEY = "westeros.online.profile";
export const loadProfile = (): Profile => ({ photo: "", gender: "", birth: "", ...loadJSON<Partial<Profile>>(PROFILE_KEY, {}) });
export const saveProfile = (p: Profile) => saveJSON(PROFILE_KEY, p);
/** «جديد» (Saqr 2026-12-26): صنف عليه علامة جديد أو اتعرّف من أقل من 30 يوم */
export const isNewItem = (i: { tags?: string[]; createdAt?: string }, now = Date.now()) =>
  !!i.tags?.includes("new") || (!!i.createdAt && now - Date.parse(i.createdAt) < 30 * 86_400_000);

/** «⏰ مطلوب الساعة 9:30 م» في ملاحظة الطلب ← الوقت ده (النهارده، أو بكرة لو عدى بأكتر من 3 ساعات) */
export function scheduledAt(note: string | null | undefined, now = new Date()): Date | null {
  const m = /⏰ مطلوب الساعة (\d{1,2}):(\d{2}) ?(ص|م|AM|PM)/.exec(note ?? "");
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3] === "م" || m[3] === "PM") h += 12;
  const d = new Date(now);
  d.setHours(h, Number(m[2]), 0, 0);
  if (d.getTime() < now.getTime() - 3 * 3_600_000) d.setDate(d.getDate() + 1);
  return d;
}

/** يفتح تطبيق الواتساب على طول (من غير صفحة api.whatsapp.com) على الموبايل، وواتساب ويب على الكمبيوتر (Saqr 2026-12-30). phone بالصيغة الدولية من غير + */
export function openWhatsApp(text: string, phone?: string) {
  const q = `text=${encodeURIComponent(text)}`;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobile) { window.location.href = `whatsapp://send?${phone ? `phone=${phone}&` : ""}${q}`; return; }
  window.open(`https://wa.me/${phone ?? ""}?${q}`, "_blank", "noopener");
}
