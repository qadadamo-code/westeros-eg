/**
 * موقع الطلب أونلاين للزبون /r/:slug. Saqr 2026-12-11 أول نسخة؛ 2026-12-17 إعادة بناء:
 * العنوان المحفوظ (أو موقعك) فوق ومنيو الفرع الأقرب، تبويبات ثابتة (الرئيسية/طلباتي/نقاطي/ملفي)، أقسام ثابتة مع بحث،
 * الأصناف الخلصانة رمادي «خلص»، شريط سلة ثابت، «يطلب عادة» في السلة، «متابعة» ← توصيل (عنوان بنوعه وتفاصيله ولوكيشن)
 * أو استلام (الفروع من الأقرب، والفرع اللي مش عنده صنف من السلة بالأحمر) ← دلوقتي/بعدين ← الدفع حسب الفرع ← تأكيد.
 * التصفح من غير تسجيل، والاسم والرقم بيتطلبوا عند التأكيد وبيتفتكروا على الجهاز 90 يوم. عربي/English وزرار تثبيت.
 */
import { TagIcons, tagsOf } from "@/modules/cc/menu/itemTags";
import { SeasonArt, SeasonGreet, SeasonHat, seasonBg, seasonNow } from "./seasons";
import { MessageCircle } from "lucide-react";
import { guestBase, isOrderSite } from "@/lib/site";
import { useTrimmed } from "@/lib/trimImage";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { offModsOf } from "@/data/channels";
import { hiddenMods } from "../menu/optShow";
import { fileToDataUrl } from "@/modules/hr/image";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Bike, Briefcase, Building2, Check, ChevronLeft, ChevronRight, Clock, Download, Gift, Globe, Home, LocateFixed, MapPin,
  Minus, Pencil, Phone, Crown, Flame, TrendingUp, Camera, Plus, Receipt, Search, ShoppingBag, Sparkles, Star, Store, Trash2, User, Users, UtensilsCrossed, Wallet, X, CreditCard, Banknote, RotateCcw, Heart,
} from "lucide-react";
import { useRepo } from "@/data/hooks";
import { splitKey, useGroupCart, type GroupSplit } from "./GroupCart";
import { UpdateWatch } from "@/shell/UpdateWatch";
import { ByoSheet } from "./ByoSheet";
import { ClubView } from "./Club";
import { LayerArt, byoAccent } from "./ByoArt";
import { isByo } from "./byo";
import { phoneKey, staffPrice } from "@/modules/cc/staffbuy/model";
import type { LatLng, MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { zoneFor } from "@/modules/delivery/geo";
import { formatMoney, major, setMoneyPlaces, type Units } from "@/lib/money";
import { loadJSON, saveJSON } from "@/lib/storage";
import { cn } from "@/lib/cn";
import { Button, Dialog, EmptyState, Input, Spinner, Textarea } from "@/ui";
import { menuPhoto } from "@/data/westeros/menuImages";
import { useShopTheme } from "./shopTheme";
import { LoyaltyPanel } from "@/modules/marketing/guest/LoyaltyCardPage";
import type { MenuLook, ShopAd } from "@/data/productionTypes";
import { liveAds, popupDue } from "./ads";
import { isVideo } from "../hall/media";
import { fixGroup, groupNeed } from "@/modules/pos/requiredOptions";
import { mainBranchOf } from "../menu/menuBranch";
import { useDigits } from "./digits";
import { RateSheet } from "./RateForm";
import { rateSetupOf } from "../ratings/model";
import { guestAccount, guestSave, guestSaveError, guestSignIn, guestSignOut, guestTagOrder, type GuestAccount, type GuestProvider } from "./account";
import { menuStats, topItems, trendItems, usuallyWith, type MenuStats, hasTransfer, RECEIPT_MAX, dineNote, dineFlow, dineOf, egPhone, fetchShop, onlineHello, onlineStatus, placeError, placeOnline, shopMenu, staffPriceFor, type StaffDeal, unitPrice, zoneFeeFor, type OnlineHello, type OnlineStatus, type Shop, type ShopBranch } from "./setup";
import {
  ADDR_KINDS, LANG_KEY, etaFor, etaRange, branchPoint, addrOk, isNewItem, loadProfile, saveProfile, branchState, branchTitle, openBranchFor, addrText, addrTitle, blankAddr, byDistance, isOpenNow, laterSlots, loadMe, migrateOldAddr, nmL, openWhatsApp, payOf, saveAddrs, saveMe, slotLabel, tr,
  type Addr, type AddrKind, type Lang, type PayPick, type Profile,
  payFor,
} from "./shopKit";

type Mode = "delivery" | "takeaway";
type Dine = { branchId: string | null; table: string };
type T = (ar: string, en: string) => string;
type Line = { key: string; item: MenuItem; mods: { m: Modifier; qty: number }[]; qty: number; notes: string; /** طلب جماعي: اسم المشارك صاحب الصنف */ who?: string };
type LiveLine = Line & { gone: boolean };
/** الطلب الجماعي (Saqr 2026-12-31): كل مشارك تحت اسمه أصنافه وجنب اسمه مجموعه؛ السلة العادية من غير عناوين */
function groupsOf(lines: LiveLine[], hostName: string): { who: string | null; lines: LiveLine[]; sum: number }[] {
  const sumOf = (ls: LiveLine[]) => ls.filter((l) => !l.gone).reduce((a, l) => a + unitPrice(l.item, l.mods) * l.qty, 0);
  if (!lines.some((l) => l.who)) return [{ who: null, lines, sum: sumOf(lines) }];
  const order: string[] = [];
  const by = new Map<string, LiveLine[]>();
  for (const l of lines) { const w = l.who ?? ""; if (!by.has(w)) { by.set(w, []); order.push(w); } by.get(w)!.push(l); }
  const keys = [...(by.has("") ? [""] : []), ...order.filter((w) => w)];
  return keys.map((w) => ({ who: w || hostName, lines: by.get(w)!, sum: sumOf(by.get(w)!) }));
}
type Hist = { id: string; at: string; total: number; names: string; lines: { itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string }[] };
const histKey = (slug: string) => `westeros.online.hist.${slug}`;
const CART_KEY = (slug: string) => `westeros.online.cart.${slug}`;

export default function ShopPage() {
  const { restaurantSlug: slug = "" } = useParams();
  const repo = useRepo();
  const nav = useNavigate();
  // الموقع بيفتح على طول (Saqr 2026-12-29): آخر نسخة من المنيو محفوظة على الجهاز بتظهر فوراً، والجديدة بتتجاب من ورا
  const SHOP_KEY = `westeros.online.shop.${slug}`;
  const [shop, setShop] = useState<Shop | null | undefined>(() => loadJSON<Shop | null>(SHOP_KEY, null) ?? undefined);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetchShop(repo, slug)
      .then((s) => { if (!on) return; setShop(s); try { if (s) localStorage.setItem(SHOP_KEY, JSON.stringify(s)); else localStorage.removeItem(SHOP_KEY); } catch { /* full or private */ } })
      .catch((e) => on && (setErr(String(e?.message ?? e)), setShop((cur) => cur ?? null)));
    return () => { on = false; };
  }, [repo, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  // لون العلامة من ملف الشركة (Saqr 2026-12-25)، وإلا لون المطعم
  const color = shop?.online.look?.color || shop?.online.brand?.color || shop?.restaurant.brandColor;
  useShopTheme(color, !!shop?.online.look?.dark);
  // موقع الطلب تطبيق لوحده (Saqr 2026-12-25): اسمه وأيقونته وتثبيته منفصلين عن السيستم
  useEffect(() => {
    if (!shop || !isOrderSite()) return;
    const name = nmL(shop.restaurant.name, "ar");
    document.title = name;
    document.querySelectorAll('meta[name="apple-mobile-web-app-title"], meta[name="application-name"]').forEach((m) => m.setAttribute("content", name));
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) { link = document.createElement("link"); link.rel = "manifest"; document.head.appendChild(link); }
    link.href = `/api/order-manifest?slug=${encodeURIComponent(slug)}&name=${encodeURIComponent(name)}&color=${encodeURIComponent(color ?? "")}`;
  }, [shop, slug, color]);
  // صفحة متابعة الطلب بتلبس نفس اللون
  useEffect(() => {
    if (shop && isOrderSite()) try { localStorage.setItem("westeros.online.last", slug); } catch { /* private mode */ }
  }, [shop, slug]);
  useEffect(() => { if (shop) saveJSON(`westeros.online.brand.${slug}`, { color, ratePoints: shop.online.ratePoints ?? 10, ratings: shop.online.ratings ?? null }); }, [shop, slug, color]);

  if (shop === undefined) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!shop) return <Center title="الصفحة مش موجودة" body={err ? "اتأكد من اللينك وجرّب تاني" : "اتأكد من اللينك"} />;
  // QR الترابيزة (Saqr 2026-12-18): ?dine=<branch>&t=<table>
  const q = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
  const d = dineOf(shop.online);
  const dine = q?.has("dine") ? { branchId: q.get("dine") || d.branchId || null, table: (q.get("t") ?? "").slice(0, 20) } : null;
  if (dine && (!shop.online.on || !d.on || shop.online.takeaway === false))
    return <Center title={nmL(shop.restaurant.name, "ar")} body="الطلب من الترابيزة مش متاح دلوقتي، اطلب من الكاشير" phone={shop.online.brand?.phone || shop.restaurant.phone} />;
  if (!dine && (!shop.online.on || (!shop.online.delivery && !shop.online.takeaway)))
    return <Center title={nmL(shop.restaurant.name, "ar")} body="الطلب أونلاين مش متاح دلوقتي" phone={shop.online.brand?.phone || shop.restaurant.phone} />;
  // after the order: the follow page knows the hall system (self → pickup screen, semi → bill + «انتظر طلبك», full → waiter confirms)
  const svc = dine ? `?svc=${d.system ?? "full"}${d.pickup ? "&pk=1" : ""}` : "";
  return <Store_ shop={shop} slug={slug} dine={dine} onDone={(id) => nav(`/r/${slug}/o/${id}${svc}`)} />;
}

function Center({ title, body, phone }: { title: string; body: string; phone?: string | null }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl">
      <EmptyState icon={<ShoppingBag />} title={title} body={body} action={phone ? <a href={`tel:${phone}`} className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 font-bold"><Phone className="size-4" />{phone}</a> : undefined} />
    </div>
  );
}

/** «ثبّت التطبيق»: the browser's own install prompt when it offers one */
function useInstall() {
  const [ev, setEv] = useState<{ prompt: () => Promise<void> } | null>(null);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEv(e as unknown as { prompt: () => Promise<void> }); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  return ev ? async () => { await ev.prompt().catch(() => undefined); setEv(null); } : null;
}

/** the registered customer behind a phone (points, tier), looked up as soon as the number is complete */
function useHello(slug: string, phone: string) {
  const repo = useRepo();
  const [h, setH] = useState<OnlineHello | null>(null);
  const p = egPhone(phone);
  useEffect(() => {
    if (!p) { setH(null); return; }
    let on = true;
    onlineHello(repo, slug, p).then((x) => on && setH(x)).catch(() => on && setH(null));
    return () => { on = false; };
  }, [repo, slug, p]);
  return h;
}

function HelloCard({ h, t, lang, money, slug, compact }: { h: OnlineHello | null; t: T; lang: Lang; money: (u: number) => string; slug: string; compact?: boolean }) {
  if (!h?.known) return null;
  const tier = h.tier ? nmL(h.tier.name, lang) : "";
  const pts = Math.max(0, h.points ?? 0);
  const value = pts * (h.pointValue ?? 0);
  if (compact) return (
    <a href={`${guestBase()}r/${slug}/me`} className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brass/15 px-2.5 py-1 text-[12.5px] font-bold">
      <Star className="size-3.5 text-brass" />{t("أهلاً", "Hi")} {h.firstName}{tier ? ` · ${tier}` : ""} · <span className="num">{pts}</span> {t("نقطة", "pts")}
    </a>
  );
  return (
    <div className="grid gap-1.5 rounded-2xl border border-brass/40 bg-brass/10 p-3">
      <p className="flex items-center gap-2 font-black"><Star className="size-4 text-brass" />{t("أهلاً", "Welcome back")} {h.firstName}{tier ? <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={{ background: h.tier?.color ? `${h.tier.color}33` : undefined }}>{tier}</span> : null}</p>
      <p className="text-[13.5px]">{t("عندك", "You have")} <b className="num">{pts}</b> {t("نقطة", "points")}{value > 0 ? <> {t("بقيمة", "worth")} <b className="num">{money(value)}</b></> : null}</p>
      {h.next ? <p className="text-[12.5px] text-muted">{t("فاضلك", "Only")} <span className="num">{h.next.missing}</span> {t("نقطة وتوصل", "points to reach")} {nmL(h.next.tier.name, lang)}</p> : null}
      {h.tier?.perks?.length ? <p className="text-[12.5px] text-muted">{t("مزايا مستواك:", "Your perks:")} {h.tier.perks.map((x) => nmL(x, lang)).filter(Boolean).join("، ")}</p> : null}
      <p className="text-[12.5px] text-muted">{t("طلبك ده بيضيفلك نقاط، ومزايا مستواك بتتطبق لما المطعم يقبله. عشان تستخدم نقاطك حوّلها لكود من «نقاطي» واكتبه في خانة الكوبون.", "This order earns you points and your perks apply when it's accepted. To spend points, turn them into a code in «My points» and enter it as a coupon.")}</p>
    </div>
  );
}

/** شريط النقاط في تأكيد الطلب (Saqr 2026-12-30): بدل «أهلاً»، نقاطك وقديش ضايل للمستوى الجاي */
function PointsBar({ h, t, lang, money }: { h: OnlineHello | null; t: T; lang: Lang; money: (u: number) => string }) {
  if (!h?.known) return null;
  const pts = Math.max(0, h.points ?? 0);
  const value = pts * (h.pointValue ?? 0);
  const tier = h.tier ? nmL(h.tier.name, lang) : "";
  const done = Math.max(0, h.lifetime ?? pts);
  const pct = h.next ? Math.min(100, Math.round((done / Math.max(1, done + h.next.missing)) * 100)) : 100;
  const color = h.tier?.color || "var(--sf-brass)";
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
        <Star className="size-4" style={{ color }} />
        <span>{t("نقاطك", "Your points")} <b className="num">{pts}</b>{value > 0 ? <span className="text-muted"> ({money(value)})</span> : null}</span>
        {tier ? <span className="ms-auto rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={{ background: h.tier?.color ? `${h.tier.color}33` : undefined }}>{tier}</span> : null}
      </p>
      <span className="block h-2.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </span>
      <p className="text-[12.5px] text-muted">{h.next ? <>{t("فاضلك", "Only")} <b className="num text-ink">{h.next.missing}</b> {t("نقطة وتوصل", "points to reach")} <b className="text-ink">{nmL(h.next.tier.name, lang)}</b></> : t("إنت في أعلى مستوى 🎉", "You're at the top level 🎉")}</p>
    </div>
  );
}

/** loud: زرار ضغط عليه الزبون، فلو الموقع مقفول بتطلع له شاشة بتقوله يفتحه إزاي (Saqr 2026-12-30). طلب الموقع أول ما الصفحة تفتح بيفضل ساكت */
function locate(onDone: (p: LatLng | null) => void, loud = false) {
  const fail = (why: "denied" | "off" | "timeout") => { if (loud) window.dispatchEvent(new CustomEvent("shop:geo-help", { detail: why })); onDone(null); };
  if (typeof navigator === "undefined" || !navigator.geolocation) return fail("off");
  navigator.geolocation.getCurrentPosition(
    (pos) => onDone({ lat: Math.round(pos.coords.latitude * 1e5) / 1e5, lng: Math.round(pos.coords.longitude * 1e5) / 1e5 }),
    (e) => fail(e.code === 1 ? "denied" : e.code === 2 ? "off" : "timeout"),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  );
}
/** شاشة «افتح الموقع»: المتصفح ما بيطلبش الإذن تاني بعد ما الزبون رفضه، فبنوريه يفتحه من الإعدادات */
function GeoHelp({ t }: { t: T }) {
  const [why, setWhy] = useState<"" | "denied" | "off" | "timeout">("");
  useEffect(() => {
    const on = (e: Event) => setWhy(((e as CustomEvent).detail as "denied" | "off" | "timeout") || "off");
    window.addEventListener("shop:geo-help", on);
    return () => window.removeEventListener("shop:geo-help", on);
  }, []);
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  return (
    <Dialog open={!!why} onClose={() => setWhy("")} size="sm" title={why === "denied" ? t("افتح الموقع للموقع ده", "Allow location for this site") : t("شغّل الموقع (GPS)", "Turn on location")}
      footer={<Button className="w-full" onClick={() => setWhy("")}>{t("تمام", "OK")}</Button>}>
      <div className="grid gap-2 text-[14px] leading-relaxed">
        {why === "denied" ? (
          ios ? <p>{t("على الآيفون: الإعدادات ← الخصوصية والأمان ← خدمات الموقع ← Safari ← «أثناء الاستخدام». وبعدين ارجع واضغط الزرار تاني.", "On iPhone: Settings → Privacy & Security → Location Services → Safari → While Using. Then come back and tap again.")}</p>
            : <p>{t("اضغط على علامة القفل 🔒 جنب رابط الموقع فوق ← الأذونات ← الموقع ← «سماح». وبعدين اضغط الزرار تاني.", "Tap the lock 🔒 next to the address bar → Permissions → Location → Allow. Then tap again.")}</p>
        ) : <p>{t("الموقع (GPS) مقفول على موبايلك. شغّله من الإعدادات السريعة واضغط الزرار تاني.", "Location (GPS) is off on your phone. Turn it on from quick settings and tap again.")}</p>}
      </div>
    </Dialog>
  );
}

function Store_({ shop, slug, dine, onDone }: { shop: Shop; slug: string; dine: Dine | null; onDone: (id: string) => void }) {
  const repo = useRepo();
  const o = shop.online;
  const [lang, setLangS] = useState<Lang>(() => loadJSON<Lang>(LANG_KEY, "ar"));
  const setLang = (l: Lang) => { setLangS(l); saveJSON(LANG_KEY, l); };
  const t = tr(lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const nm = (n: unknown) => nmL(n, lang);
  // المبالغ بخانات الكسور اللي في ثوابت النظام، ومن غير «.00» لما الرقم صحيح (Saqr 2026-12-26)
  setMoneyPlaces(o.places ?? 2);
  const money = (u: number) => formatMoney(u as Units, { lang, compact: true });
  const install = useInstall();

  const tills = shop.branches.filter((b) => !b.isCentral);
  const main = mainBranchOf(shop.branches);
  const zoneIds = new Set(shop.zones.map((z) => z.id));
  const [addrs, setAddrsS] = useState<Addr[]>(() => migrateOldAddr(slug).filter((a) => zoneIds.has(a.zoneId)));
  const setAddrs = (list: Addr[]) => { setAddrsS(list); saveAddrs(slug, list); };
  const [me, setMe] = useState(() => loadMe());
  const hello = useHello(slug, me.phone);
  const [mode, setModeS] = useState<Mode>(dine ? "takeaway" : o.delivery ? "delivery" : "takeaway");
  const setMode = (m: Mode) => { if (!dine) setModeS(m); };
  const [addrId, setAddrId] = useState(addrs[0]?.id ?? "");
  const addr = addrs.find((a) => a.id === addrId) ?? null;
  const [here, setHere] = useState<LatLng | null>(null);
  const [hereZone, setHereZone] = useState<string>("");
  const zone = shop.zones.find((z) => z.id === (addr?.zoneId || hereZone)) ?? null;
  const [pickBranch, setPickBranchS] = useState<string>((dine && shop.branches.some((b) => b.id === dine.branchId) ? dine.branchId : null) ?? o.branchId ?? main ?? tills[0]?.id ?? "");
  const setPickBranch = (id: string) => { if (!dine) setPickBranchS(id); };
  // an area whose branch is closed for now goes to the nearest open branch (Saqr 2026-12-25)
  const branchId = mode === "delivery" ? openBranchFor(shop, zone?.branchId ?? o.branchId ?? main ?? null, zone?.id) : pickBranch || main || null;
  const branch = shop.branches.find((b) => b.id === branchId) ?? null;
  const menu = useMemo(() => shopMenu(shop, mode, branchId), [shop, mode, branchId]);

  // Saqr 2026-12-17/25: first open: a customer with saved addresses picks one (or skips); a new visitor's location is read
  // (the browser asks once) and picks the area → the nearest branch's menu
  const [firstPick, setFirstPick] = useState(() => !dine && o.delivery && addrs.length > 0 && !sessionStorage.getItem(`westeros.online.picked.${slug}`));
  const donePick = (id: string | null) => { if (id) setAddrId(id); sessionStorage.setItem(`westeros.online.picked.${slug}`, "1"); setFirstPick(false); };
  // الموقع بينطلب أول ما يدخل (Saqr 2026-12-26) حتى لو عنده عناوين: لتقدير الخدمة والوقت، والعنوان المختار بيفضل له الأولوية.
  // لو برا مناطق التوصيل بيتصفح المنيو عادي.
  useEffect(() => {
    if (dine) return;
    if (!o.delivery && tills.length < 2) return;
    // بعد ما الصفحة تفتح وتترسم (Saqr 2026-12-29): طلب الموقع ما يأخّرش الدخول
    let off = false;
    const id = window.setTimeout(() => locate((p) => {
      if (off) return;
      if (!p) return;
      found(p);
      // pickup only: the nearest branch's menu
      if (!o.delivery) { const near = byDistance(shop, tills, p)[0]; if (near?.km != null) setPickBranch(near.id); }
    }), 1500);
    return () => { off = true; window.clearTimeout(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const found = (p: LatLng) => {
    setHere(p);
    const z = zoneFor(p, shop.zones.filter((x) => x.geometry).map((x) => ({ ...x, active: true, hours: null, geometry: x.geometry ?? null })));
    if (z) setHereZone(z.id);
  };

  const [cart, setCartS] = useState<Line[]>(() => {
    const raw = loadJSON<{ itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string; who?: string }[]>(CART_KEY(slug), []);
    return raw.flatMap((r) => { const it = shop.items.find((i) => i.id === r.itemId); if (!it) return []; const mods = r.mods.flatMap((x) => { const m = shop.mods.find((mm) => mm.id === x.id); return m ? [{ m, qty: x.qty }] : []; }); return [{ key: `${it.id}|${r.mods.map((x) => `${x.id}x${x.qty}`).sort().join(",")}|${r.notes}${r.who ? `|@${r.who}` : ""}`, item: it, mods, qty: r.qty, notes: r.notes, ...(r.who ? { who: r.who } : {}) }]; });
  });
  const setCart = (f: (c: Line[]) => Line[]) => setCartS((c) => {
    const n = f(c);
    saveJSON(CART_KEY(slug), n.map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes, ...(l.who ? { who: l.who } : {}) })));
    return n;
  });
  // prices follow the branch/channel menu; an item the branch doesn't sell stays, in red, until removed
  const lines: LiveLine[] = useMemo(() => cart.map((l) => {
    const it = menu.items.find((i) => i.id === l.item.id);
    return { ...l, item: it ?? l.item, gone: !it || !it.available, mods: l.mods.map((x) => ({ ...x, m: menu.mods.find((m) => m.id === x.m.id) ?? x.m })) };
  }), [cart, menu]);
  const sub = lines.filter((l) => !l.gone).reduce((a, l) => a + unitPrice(l.item, l.mods) * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  // الطلب الجماعي (Saqr 2026-12-30): بعد ما صاحب الطلب يقفل، المشارك ما بيضيفش ولا بيعدّل
  const groupLock = useRef(false);
  const add = (item: MenuItem, mods: { m: Modifier; qty: number }[], qty: number, notes: string, who?: string) => {
    if (groupLock.current) return;
    const key = `${item.id}|${mods.map((x) => `${x.m.id}x${x.qty}`).sort().join(",")}|${notes}${who ? `|@${who}` : ""}`;
    setCart((c) => (c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + qty) } : l)) : [...c, { key, item, mods, qty, notes, ...(who ? { who } : {}) }]));
  };
  const needsOptions = (item: MenuItem) => item.modifierGroupIds.some((g) => menu.groups.some((x) => x.id === g) && menu.mods.some((m) => m.groupId === g));
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const [byoItem, setByoItem] = useState<MenuItem | null>(null);
  const [added, setAdded] = useState(0);
  /** زرار +: الصنف اللي من غير خيارات بيتضاف على طول (إضافة سريعة) */
  const pick = (item: MenuItem) => {
    if (!item.available) return;
    if (needsOptions(item) && isByo(shop?.online.byo, item.id)) setByoItem(item);
    else if (needsOptions(item)) setSheet(item);
    else { add(item, [], 1, ""); setAdded(Date.now()); }
  };
  /** الضغط على الكارت: بيفتح الصنف (صورة ووصف وملاحظة وكمية)، والـ BYO بيفتح التركيب */
  const open = (item: MenuItem) => {
    if (!item.available) return;
    if (needsOptions(item) && isByo(shop?.online.byo, item.id)) setByoItem(item);
    else setSheet(item);
  };
  // صورة الخيار (Saqr 2026-12-28): الصنف اللي الخيار بيمثله، وإلا صورة باسمه
  const modPhoto = (m: Modifier) => { const it = m.menuItemId ? shop.items.find((i) => i.id === m.menuItemId) : null; return (it && photoOf(it)) || menuPhoto(m.name.ar) || null; };
  useEffect(() => { if (!added) return; const id = setTimeout(() => setAdded(0), 1600); return () => clearTimeout(id); }, [added]);

  const [tab, setTab] = useState<"home" | "orders" | "me">("home");
  const group = useGroupCart({ repo, slug, t, lang, money, myName: me.name, lines, dine: !!dine, menu, add, clear: () => setCart(() => []), dropGroup: () => setCart((c) => c.filter((l) => !l.who)), onTrack: (id) => onDone(id) });
  groupLock.current = group.locked;
  const setCartG = (f: (c: Line[]) => Line[]) => { if (!groupLock.current) setCart(f); };
  const [favIds, setFavIds] = useState<string[]>(() => loadJSON<string[]>(favKey(slug), []));
  const fav = useMemo(() => ({ favs: new Set(favIds), toggle: (id: string) => setFavIds((f) => { const n = f.includes(id) ? f.filter((x) => x !== id) : [id, ...f].slice(0, 60); saveJSON(favKey(slug), n); return n; }) }), [favIds, slug]);
  const favItems = useMemo(() => favIds.flatMap((id) => menu.items.find((i) => i.id === id) ?? []), [favIds, menu.items]);
  const lastOrder = useMemo(() => (dine ? null : loadJSON<Hist[]>(histKey(slug), [])[0] ?? null), [slug, dine, tab]);
  // تقييم آخر طلب أول ما الموقع يفتح (Saqr 2026-12-28) بدل شاشة العناوين: لو الطلب اتسلّم ولسه ماتقيّمش
  const [rateNow, setRateNow] = useState<{ id: string; mode: "delivery" | "pickup" } | null>(null);
  const [rateChecked, setRateChecked] = useState(!!dine);
  useEffect(() => {
    if (dine) return;
    const h = loadJSON<Hist[]>(histKey(slug), [])[0];
    const age = h ? Date.now() - new Date(h.at).getTime() : 0;
    const seen = (k: string) => loadJSON<unknown>(`westeros.online.${k}.${h?.id}`, null) != null;
    if (!h || age < 15 * 60_000 || age > 3 * 86_400_000 || seen("rated") || seen("rated2") || seen("rateSkip")) { setRateChecked(true); return; }
    let on = true;
    const stop = setTimeout(() => on && setRateChecked(true), 4000);
    onlineStatus(repo, slug, h.id).then((x) => {
      if (!on || !x) return;
      const delivery = x.mode === "delivery";
      if (x.status === "accepted" && (x.stage === "done" || (!delivery && x.stage === "ready"))) setRateNow({ id: h.id, mode: delivery ? "delivery" : "pickup" });
    }).catch(() => undefined).finally(() => { clearTimeout(stop); if (on) setRateChecked(true); });
    return () => { on = false; clearTimeout(stop); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [popup, setPopup] = useState<ShopAd | null>(null);
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  // البوب أب: أول إعلان شغّال وجه وقته، بعد الثواني المحددة، وبيتسجل إنه اتعرض على الجهاز
  useEffect(() => {
    if (dine) return;
    const a = liveAds(o.ads, { kind: "popup", branchId, mode, known: !!hello?.known }).find((x) => popupDue(x, loadJSON<string | null>(`westeros.online.ad.${slug}.${x.id}`, null)));
    if (!a) return;
    const id = setTimeout(() => { setPopup(a); saveJSON(`westeros.online.ad.${slug}.${a.id}`, new Date().toISOString()); }, Math.max(0, a.delay ?? 2) * 1000);
    return () => clearTimeout(id);
  }, [hello?.known]); // eslint-disable-line react-hooks/exhaustive-deps
  const [st, setSt] = useState<MenuStats | null>(null);
  useEffect(() => { let off = false; menuStats(repo, slug).then((x) => { if (!off) setSt(x); }); return () => { off = true; }; }, [repo, slug]);
  const stats = useMemo(() => { const top = topItems(st, menu.items); return { top, trend: trendItems(st, top), st }; }, [st, menu.items]);
  // «بيتطلب معاه» في شاشة الصنف: اللي الزباين بيطلبوه معاه (من المبيعات)، وإلا «ضيف معاها» بتاعة المطعم، وإلا أصناف رخيصة من فئات تانية؛ من غير خيارات بس
  const together = useMemo(() => {
    if (!sheet) return [] as MenuItem[];
    const ok = menu.items.filter((i) => i.available && i.id !== sheet.id && !needsOptions(i));
    const byId = new Map(ok.map((i) => [i.id, i]));
    const usual = usuallyWith(st, [sheet.id]).flatMap((id) => byId.get(id) ?? []);
    const rest = o.upsellIds?.length ? ok.filter((i) => o.upsellIds!.includes(i.id)) : ok.filter((i) => i.categoryId !== sheet.categoryId && photoOf(i)).sort((a, b) => a.price - b.price);
    const seen = new Set(usual.map((i) => i.id));
    return [...usual, ...rest.filter((i) => !seen.has(i.id))].slice(0, 8);
  }, [sheet, menu, st, o.upsellIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // «اختيارات على ذوقك» (Saqr 2026-12-28): اللي المطعم اختاره، وإلا الأكثر طلباً آخر 30 يوم، وإلا أول صنف بصورة من كل فئة
  const picks = useMemo(() => {
    const ok = menu.items.filter((i) => i.available);
    if (o.picks?.length) return o.picks.flatMap((id) => ok.find((i) => i.id === id) ?? []).slice(0, 10);
    const pop = st?.pop ?? {};
    const sold = ok.filter((i) => (pop[i.id] ?? 0) > 0).sort((a, b) => (pop[b.id] ?? 0) - (pop[a.id] ?? 0));
    if (sold.length >= 4) return sold.slice(0, 6);
    const seen = new Set<string>(), out = [...sold];
    for (const i of ok) if (out.length < 6 && photoOf(i) && !seen.has(i.categoryId) && !out.includes(i)) { seen.add(i.categoryId); out.push(i); }
    return out.slice(0, 6);
  }, [menu.items, o.picks, st]);
  const look = o.look ?? {};
  useMenuFont(look.font);
  const season = useMemo(() => seasonNow(look.season), [look.season]);
  useDigits(look.digits);
  const [meTab, setMeTab] = useState<MeTab>("rewards");
  const [prof, setProfS] = useState<Profile>(() => loadProfile());
  const setProf = (p: Profile) => { setProfS(p); saveProfile(p); };

  // حساب الزبون بجوجل/فيسبوك (Saqr 2026-12-26): بياناته بتيجي من ملفه عند المطعم، واللي بيغيّره بيتحفظ هناك
  const providers = ([["google", !!o.login?.google], ["facebook", !!o.login?.facebook]] as const).filter(([, on]) => on).map(([p]) => p as GuestProvider);
  const loginOn = providers.length > 0 && !dine;
  const [acct, setAcct] = useState<GuestAccount | null>(null);
  const [acctMsg, setAcctMsg] = useState("");
  const pushed = useRef("");
  const sigOf = (name: string, phone: string, list: Addr[], p: Profile) => JSON.stringify([name.trim(), phone.trim(), list, p]);
  const adopt = (a: GuestAccount) => {
    setAcct(a);
    const name = a.name || me.name, phone = a.phone || me.phone;
    const list = a.addresses.length ? a.addresses.filter((x) => zoneIds.has(x.zoneId) || !x.zoneId) : addrs;
    const p: Profile = { photo: a.photo ?? prof.photo, gender: a.gender ?? prof.gender, birth: a.birthday ?? prof.birth };
    if (a.phone || (!me.name && a.name)) { saveMe(name, phone); setMe(loadMe()); }
    if (a.addresses.length) setAddrs(list);
    setProf(p);
    // nothing to send back unless the device had more than the account
    if (a.phone) pushed.current = sigOf(name, phone, list, p);
  };
  useEffect(() => {
    if (!loginOn) return;
    let off = false;
    guestAccount(slug).then((a) => { if (!off && a) adopt(a); }).catch(() => undefined);
    return () => { off = true; };
  }, [loginOn, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!acct) return;
    const sig = sigOf(me.name, me.phone, addrs, prof);
    const phone = egPhone(me.phone);
    if (sig === pushed.current || !me.name.trim() || !phone) return;
    const id = setTimeout(() => {
      pushed.current = sig;
      guestSave(slug, { name: me.name.trim(), phone, gender: prof.gender || null, birthday: prof.birth || null, photo: prof.photo || null, addresses: addrs })
        .then((a) => { setAcct(a); setAcctMsg(""); })
        .catch((e) => { pushed.current = ""; setAcctMsg(guestSaveError(e)[lang]); });
    }, 900);
    return () => clearTimeout(id);
  }, [acct?.email, me.name, me.phone, addrs, prof]); // eslint-disable-line react-hooks/exhaustive-deps
  const signIn = (p: GuestProvider) => { setAcctMsg(""); guestSignIn(p).catch(() => setAcctMsg(t("الدخول مش شغال دلوقتي، جرّب بعدين", "Sign-in isn't available right now"))); };
  const signOut = async () => { await guestSignOut(); setAcct(null); pushed.current = ""; };
  const account = { on: loginOn, providers, acct, msg: acctMsg, signIn, signOut };
  const [step, setStep] = useState<null | "cart" | "where" | "confirm">(null);
  const [whereOpen, setWhereOpen] = useState(false);

  // وقت التوصيل بالمسافة من الفرع لموقع الزبون + التجهيز + 10 دقايق استلام المندوب؛ الاستلام = التجهيز بس
  const etaOf = (bid: string | null | undefined, m: Mode, z: { etaMin?: number; etaMax?: number } | null) => etaFor({
    mode: m, prep: o.prep?.[bid ?? ""] ?? 0, zone: z,
    branch: bid ? o.spots?.[bid] ?? branchPoint(shop, bid) : null, to: addr?.spot ?? here,
  });
  const place = async (input: Parameters<typeof placeOnline>[2], meNow: { name: string; phone: string }) => {
    const r = await placeOnline(repo, slug, input);
    if (acct) void guestTagOrder(slug, r.id).catch(() => undefined);
    const eta = etaOf(input.branchId ?? branchId, input.mode, input.address ? shop.zones.find((x) => x.id === input.address?.zoneId)  ?? null : null);
    if (eta > 0) saveJSON(`westeros.online.eta.${r.id}`, eta);
    if (group.isHost) await group.placed(r.id, eta, input.total, lines.filter((l) => !l.gone && !l.who).map((l) => `${l.qty}× ${nm(l.item.name)}`));
    saveMe(meNow.name, meNow.phone);
    setMe(loadMe());
    const mine = loadJSON<string[]>(`westeros.online.orders.${slug}`, []);
    saveJSON(`westeros.online.orders.${slug}`, [r.id, ...mine].slice(0, 10));
    const h = loadJSON<Hist[]>(histKey(slug), []);
    saveJSON(histKey(slug), [{ id: r.id, at: new Date().toISOString(), total: input.total, names: lines.filter((l) => !l.gone).map((l) => `${l.qty}× ${nm(l.item.name)}`).join("، ").slice(0, 140), lines: input.lines }, ...h].slice(0, 10));
    setCart(() => []);
    onDone(r.id);
  };
  const reorder = (h: Hist) => {
    for (const r of h.lines) {
      const it = menu.items.find((i) => i.id === r.itemId && i.available);
      if (!it) continue;
      add(it, r.mods.flatMap((x) => { const m = menu.mods.find((mm) => mm.id === x.id); return m ? [{ m, qty: x.qty }] : []; }), r.qty, r.notes);
    }
    setTab("home");
    setStep("cart");
  };
  // «اطلب تاني» من شاشة التقييم (Saqr 2026-12-27): /r/slug?again=<رقم الطلب أونلاين> بيحط نفس الطلب في السلة
  const againDone = useRef(false);
  useEffect(() => {
    if (againDone.current || !menu.items.length) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("again");
    if (!id) return;
    againDone.current = true;
    q.delete("again");
    window.history.replaceState(window.history.state, "", window.location.pathname + (q.toString() ? `?${q}` : "") + window.location.hash);
    const h = loadJSON<Hist[]>(histKey(slug), []).find((x) => x.id === id);
    if (h) reorder(h);
  }, [menu.items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // زرار الرجوع (Saqr 2026-12-26): بيقفل اللي مفتوح أو يرجع للمنيو، وعلى المنيو رجوع مرتين عشان تخرج
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (popup) { setPopup(null); return true; }
    if (sheet) { setSheet(null); return true; }
    if (byoItem) { setByoItem(null); return true; }
    if (whereOpen) { setWhereOpen(false); return true; }
    if (rateNow) { setRateNow(null); return true; }
    if (firstPick) { donePick(null); return true; }
    if (step === "confirm") { setStep(dine ? "cart" : "where"); return true; }
    if (step === "where") { setStep("cart"); return true; }
    if (step) { setStep(null); return true; }
    if (tab !== "home") { setTab("home"); window.scrollTo({ top: 0 }); return true; }
    return false;
  };
  const [exitHint, setExitHint] = useState(false);
  useEffect(() => {
    const keep = () => window.history.pushState({ ...(window.history.state ?? {}), shopBack: true }, "");
    keep();
    let armed = 0;
    let hint: ReturnType<typeof setTimeout> | undefined;
    const onBack = () => {
      if (backRef.current()) return keep();
      if (Date.now() - armed < 2500) { window.history.back(); return; }
      armed = Date.now();
      setExitHint(true);
      clearTimeout(hint);
      hint = setTimeout(() => setExitHint(false), 2500);
      keep();
    };
    window.addEventListener("popstate", onBack);
    return () => { window.removeEventListener("popstate", onBack); clearTimeout(hint); };
  }, []);

  const barRef = useRef<HTMLDivElement>(null);
  const [barH, setBarH] = useState(118);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBarH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);


  // الغلاف: صورة من الإعدادات، وإلا أول صنف ليه صورة
  const cover = o.cover || (() => { for (const i of menu.items) { const ph = i.imageUrl ?? menuPhoto(i.name.ar); if (ph) return ph; } return null; })();
  const zs = shop.zones;
  const etaMin = dine ? 0 : etaOf(branchId, mode, zone);
  const eta = etaMin ? (mode === "delivery" ? etaRange(etaMin) : String(etaMin)) : "";
  const feeTxt = mode === "delivery" ? (zone ? (zone.fee ? money(zone.fee) : t("مجاناً", "Free")) : zs.length ? `${t("من", "from")} ${money(Math.min(...zs.map((z) => z.fee)))}` : "") : "";
  const offers: ReactNode[] = [
    ...(o.firstOrder.on && o.firstOrder.value > 0 ? [<><Gift className="size-4" />{t("أول طلب أونلاين:", "First online order:")} <b>{t("خصم", "")} {o.firstOrder.kind === "pct" ? `${o.firstOrder.value}%` : money(major(o.firstOrder.value))}</b></>] : []),
    ...(mode === "delivery" && zone?.freeOver ? [<><Bike className="size-4" /><b>{t("توصيل مجاناً", "Free delivery")}</b> {t("فوق", "over")} {money(zone.freeOver)}</>] : []),
    ...(o.minOrder ? [<><ShoppingBag className="size-4" />{t("أقل طلب", "Min. order")} <b className="num">{money(major(o.minOrder))}</b></>] : []),
  ];
  const bState = branchState(branch, lang);
  // التليفون: تليفون الفرع، وإلا تليفون النشاط من ملف الشركة، وإلا تليفون المطعم
  const callNo = branch?.phone || o.brand?.phone || shop.restaurant.phone || "";

  const closedBar = branch && !bState.open && !dine ? `${branchTitle(nm(branch.name), lang)} ${t("مقفول دلوقتي", "is closed now")}${bState.line ? ` · ${bState.line}` : ""}` : "";
  const redH = closedBar ? 24 : 0;
  const goMe = (s: MeTab) => { setMeTab(s); setTab("me"); window.scrollTo({ top: 0 }); };
  // إعلانات الموقع (Saqr 2026-12-26)
  const adCtx = { branchId, mode, known: !!hello?.known };
  const byoItems = menu.items.filter((i) => isByo(o.byo, i.id) && i.available && i.modifierGroupIds.length);
  const banners = dine ? [] : liveAds(o.ads, { ...adCtx, kind: "banner" });
  const cartAds = dine ? [] : liveAds(o.ads, { ...adCtx, kind: "cart", cartTotal: sub });
  const adGo = (a: ShopAd) => {
    const l = a.link;
    setPopup(null);
    if (!l || l.type === "none") return;
    if (l.type === "url" && l.url) { window.open(/^https?:/i.test(l.url) ? l.url : `https://${l.url}`, "_blank", "noopener"); return; }
    if (l.type === "item") { const it = menu.items.find((i) => i.id === l.id); setStep(null); setTab("home"); if (it) pick(it); return; }
    if (l.type === "category" && l.id) { setStep(null); setTab("home"); setJump({ id: l.id, n: Date.now() }); }
  };
  const line1 = dine ? `${branch ? branchTitle(nm(branch.name), lang) : ""}${dine.table ? ` · ${t("ترابيزة", "Table")} ${dine.table}` : ""}`
    : branch ? branchTitle(nm(branch.name), lang) : t("اختار الفرع", "Choose branch");
  const line2 = dine ? t("الطلب بيوصل للكاشير على طول", "Your order goes straight to the cashier")
    : mode === "delivery" ? (addr ? `${addrTitle(addr, lang)} · ${nm(zone?.name)}` : zone ? `${t("حوالين موقعك", "Near you")} · ${nm(zone.name)}` : t("اختار عنوان التوصيل", "Choose delivery address"))
    : t("استلام من الفرع", "Pickup from the branch");

  return (
    <StatsCtx.Provider value={stats}>
    <ByoCtx.Provider value={o.byo?.items ?? NO_BYO}>
    <FavCtx.Provider value={fav}>
    <LookCtx.Provider value={look}>
    <CustomCtx.Provider value={needsOptions}>
    <QuickCtx.Provider value={pick}>
    <div className="min-h-dvh bg-bg text-ink" dir={dir} lang={lang} style={{ paddingBottom: count ? 160 : 88, ...fontStyle(look), ...seasonBg(season) }}>
      {/* شريط حالة الفرع (Saqr 2026-12-26): أحمر رفيع في أعلى الشاشة تماماً */}
      {closedBar ? (
        <div className="sticky top-0 z-40 flex h-6 items-center justify-center gap-1.5 bg-danger px-3 text-[11.5px] font-bold text-white" role="status">
          <Clock className="size-3.5 shrink-0" /><span className="truncate">{closedBar}</span>
        </div>
      ) : null}

      {/* الغلاف كامل أول ما الصفحة تفتح، وبالسحب لفوق بيختفي ويفضل اللوجو في الشريط */}
      {look.ticker?.on && look.ticker.text?.trim() && !dine ? <Ticker text={look.ticker.text.trim()} /> : null}

      {tab === "home" && look.header === "none" ? (
        <div className="mx-auto flex max-w-3xl items-center justify-end gap-2 px-4 pt-[calc(env(safe-area-inset-top)+10px)] pb-1">
          {install ? <IconBtn label={t("ثبّت التطبيق", "Install app")} onClick={install}><Download className="size-[18px]" /></IconBtn> : null}
          <button type="button" onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="flex h-10 items-center gap-1 rounded-full bg-surface-2 px-3 text-[13px] font-bold"><Globe className="size-4" />{lang === "ar" ? "EN" : "ع"}</button>
          {callNo ? <a href={`tel:${callNo}`} aria-label={t("اتصل بالمطعم", "Call us")} className="grid size-10 place-items-center rounded-full bg-surface-2"><Phone className="size-[18px]" /></a> : null}
        </div>
      ) : tab === "home" ? (
        <header className={cn("relative w-full overflow-hidden bg-surface-3", look.header === "small" ? "aspect-[3/1] max-h-[30vh]" : "aspect-[16/9] max-h-[56vh]")}>
          {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <div className="size-full" style={{ background: "linear-gradient(135deg, var(--sf-brass), color-mix(in srgb, var(--sf-brass) 55%, #000))" }} />}
          {season ? <><SeasonArt art={season.art} /><SeasonGreet s={season} /></> : null}
          <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/35 to-transparent" />
          <div className="absolute inset-x-0 top-0 mx-auto flex max-w-3xl items-center justify-end gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
            {install ? <IconBtn label={t("ثبّت التطبيق", "Install app")} onClick={install}><Download className="size-[18px]" /></IconBtn> : null}
            <button type="button" onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="flex h-10 items-center gap-1 rounded-full bg-white/95 px-3 text-[13px] font-bold text-[#111] shadow"><Globe className="size-4" />{lang === "ar" ? "EN" : "ع"}</button>
            {callNo ? <a href={`tel:${callNo}`} aria-label={t("اتصل بالمطعم", "Call us")} className="grid size-10 place-items-center rounded-full bg-white/95 text-[#111] shadow"><Phone className="size-[18px]" /></a> : null}
          </div>
        </header>
      ) : null}
      {/* من غير غلاف التهنئة كانت مش ظاهرة (Saqr 2026-12-30): بتظهر شريط تحت الأزرار */}
      {tab === "home" && look.header === "none" && season ? <div className="mx-auto max-w-3xl px-4 pb-2"><SeasonGreet s={season} inline /></div> : null}

      <div ref={barRef} className="sticky z-20 border-b border-line bg-surface" style={{ top: redH }}>
        <div className="mx-auto grid max-w-3xl gap-2 px-4 py-2">
          {group.bar}
          <UpdateWatch />
          <div className="flex items-center gap-3">
            <span className="relative flex shrink-0"><Logo o={o} shop={shop} lang={lang} />{season ? <SeasonHat k={season.key} w={64} shape="circle" /> : null}</span>
            {/* اسم النشاط كبير وواضح وفي نص المسافة فوق وتحت (Saqr 2026-12-29) */}
            <span className="flex min-h-16 min-w-0 flex-1 items-center"><span className="line-clamp-2 break-words text-[25px] font-black leading-[1.3] tracking-tight sm:text-[28px]">{nm(shop.restaurant.name)}</span></span>
            <MeChip hat={season ? <SeasonHat k={season.key} w={56} shape="circle" /> : null} hello={hello} name={me.name} photo={prof.photo} t={t} lang={lang} onMe={() => goMe("profile")} onPoints={() => goMe("rewards")} />
          </div>
          {/* شريط الفرع (Saqr 2026-12-26): سطرين، الفرع بخط صغير وتحته العنوان وقيمة التوصيل بخط عريض */}
          <button type="button" onClick={() => (dine ? undefined : setWhereOpen(true))} className="flex w-full items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-1.5 text-start" data-where>
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-text">{dine ? <UtensilsCrossed className="size-3.5" /> : mode === "delivery" ? <MapPin className="size-3.5" /> : <Store className="size-3.5" />}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[11.5px] text-muted">{line1}</span>
              <span className="block truncate text-[13.5px] font-black">{line2}{!dine && mode === "delivery" && feeTxt ? <> · <span className="num">{feeTxt}</span></> : null}</span>
            </span>
            {dine ? null : <span className="text-[12px] font-bold text-brass-text">{t("تغيير", "Change")}</span>}
          </button>
        </div>
      </div>

      {tab === "home" ? (
        <MenuView design={o.design ?? "list"} top={redH + barH} shop={shop} branch={branch} menu={menu} lines={lines} t={t} lang={lang} money={money} onPick={open} picks={picks}
          jump={jump}
          banner={<>
            {banners.length ? <AdStrip ads={banners} onGo={adGo} /> : null}
            {group.member ? group.panel : null}
            {byoItems.length ? <ByoCard items={byoItems} t={t} lang={lang} money={money} onGo={pick} /> : null}
            {lastOrder && lastOrder.lines.some((l) => menu.items.some((i) => i.id === l.itemId && i.available)) ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                <RotateCcw className="size-5 shrink-0 text-brass-text" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-muted">{t("آخر طلب", "Your last order")} · <span className="num">{money(lastOrder.total)}</span></span>
                  <span className="block truncate text-[13.5px] font-bold">{lastOrder.names}</span>
                </span>
                <Button size="sm" onClick={() => reorder(lastOrder)}>{t("اطلبها تاني", "Order again")}</Button>
              </div>
            ) : null}
            {lastOrder && loadJSON<number | null>(`westeros.online.rated.${lastOrder.id}`, null) == null && loadJSON<unknown>(`westeros.online.rated2.${lastOrder.id}`, null) == null && Date.now() - new Date(lastOrder.at).getTime() > 40 * 60_000 && Date.now() - new Date(lastOrder.at).getTime() < 3 * 86_400_000 ? (
              <button type="button" onClick={() => onDone(lastOrder.id)} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-brass bg-brass-soft p-3 text-start">
                <Star className="size-5 shrink-0 fill-brass text-brass" />
                <span className="flex-1 text-[13.5px] font-semibold">{t("قيّم طلبك الأخير بنجوم وكلمة، وخد نقاط", "Rate your last order and earn points")}</span>
              </button>
            ) : null}
            {favItems.length ? (
              <div className="grid gap-2">
                <p className="flex items-center gap-1.5 text-[14px] font-black"><Heart className="size-4 fill-danger text-danger" />{t("المفضّلة", "Favourites")}</p>
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                  {favItems.map((i) => (
                    <button key={i.id} type="button" disabled={!i.available} onClick={() => pick(i)} className="flex w-28 shrink-0 flex-col gap-1 text-start disabled:opacity-50">
                      {photoOf(i) ? <ItemImg src={photoOf(i)!} alt="" loading="lazy" className="h-20 w-28 rounded-xl bg-surface-2 object-cover" /> : <span className="grid h-20 w-28 place-items-center rounded-xl bg-surface-2"><ShoppingBag className="size-6 text-faint" /></span>}
                      <span className="line-clamp-1 text-[12.5px] font-bold">{nmL(i.name, lang)}</span>
                      <span className="num text-[12px] text-muted">{money(i.price - (i.discount ?? 0))}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {!dine && !addr && !zone && mode === "delivery" && o.delivery ? (
              <button type="button" onClick={() => setWhereOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-brass bg-brass-soft p-3 text-start">
                <LocateFixed className="size-5 shrink-0 text-brass-text" />
                <span className="flex-1 text-[13.5px] font-semibold">{t("حدد عنوانك عشان نعرضلك منيو أقرب فرع", "Set your address to see the nearest branch's menu")}</span>
              </button>
            ) : null}
            {offers.length && !dine ? (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                {offers.map((x, i) => <span key={i} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-brass bg-brass-soft px-3 text-[13px] text-ink">{x}</span>)}
              </div>
            ) : null}
          </>} />
      ) : tab === "orders" ? (
        <OrdersView slug={slug} t={t} lang={lang} money={money} onReorder={reorder} />
      ) : (
        <MeView hello={hello} slug={slug} money={money} shop={shop} t={t} lang={lang} setLang={setLang} me={me} setMe={setMe} addrs={addrs} setAddrs={setAddrs} install={install}
          sub={meTab} setSub={setMeTab} prof={prof} setProf={setProf} account={account} onMenu={() => { setTab("home"); window.scrollTo({ top: 0 }); }} />
      )}

      {count && tab === "home" ? (
        <div className="fixed inset-x-0 z-30 px-3" style={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}>
          <button type="button" onClick={() => setStep("cart")} className="mx-auto flex h-14 w-full max-w-3xl items-center gap-3 rounded-2xl bg-brass px-4 text-brass-ink shadow-sf-lg" data-cart>
            <span className="num grid size-8 place-items-center rounded-lg bg-surface text-[15px] font-black text-brass-text">{count}</span>
            <span className="flex-1 text-center text-[16px] font-black">{t("عرض السلة", "View cart")}</span>
            <span className="num text-[16px] font-black">{money(sub)}</span>
          </button>
        </div>
      ) : null}

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" aria-label={t("القوائم", "Menu")}>
        <div className="mx-auto grid h-16 max-w-3xl grid-cols-3">
          {([["home", t("المنيو", "Menu"), Home], ["orders", t("طلباتي", "Orders"), Receipt], ["me", t("حسابي", "Account"), User]] as const).map(([k, label, Icon]) => {
            const on = tab === k;
            return (
              <button key={k} type="button" onClick={() => { setTab(k); window.scrollTo({ top: 0 }); }} aria-current={on ? "page" : undefined}
                className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11.5px] font-bold transition-colors", on ? "text-brass-text" : "text-muted")}>
                <Icon className="size-[22px]" strokeWidth={on ? 2.4 : 1.8} />{label}
              </button>
            );
          })}
        </div>
      </nav>

      {added && !exitHint ? (
        <div className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: `calc(env(safe-area-inset-bottom) + ${count ? 144 : 84}px)` }} role="status">
          <span className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[13.5px] font-bold text-bg shadow-sf-lg"><Check className="size-4" />{t("اتضاف للسلة", "Added to cart")}</span>
        </div>
      ) : null}
      {exitHint ? (
        <div className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: "calc(env(safe-area-inset-bottom) + 84px)" }} role="status">
          <span className="rounded-full bg-ink px-4 py-2 text-[13.5px] font-bold text-bg shadow-sf-lg">{t("اضغط رجوع كمان مرة عشان تخرج", "Press back again to exit")}</span>
        </div>
      ) : null}

      <Dialog open={!!popup} onClose={() => setPopup(null)} size="md" title={popup?.title || nm(shop.restaurant.name)}
        footer={popup?.cta && popup.link?.type !== "none" ? <Button size="lg" className="w-full" onClick={() => popup && adGo(popup)}>{popup.cta}</Button> : <Button size="lg" variant="secondary" className="w-full" onClick={() => setPopup(null)}>{t("تمام", "OK")}</Button>}>
        {popup ? (
          <div dir={dir} className="grid gap-3">
            {popup.media ? <AdMedia src={popup.media} className="max-h-[55vh] w-full rounded-2xl object-cover" /> : null}
            {popup.body ? <p className="text-[14.5px] leading-relaxed">{popup.body}</p> : null}
          </div>
        ) : null}
      </Dialog>

      <ByoSheet item={byoItem} groups={menu.groups} mods={menu.mods} offMods={byoItem ? [...offModsOf(shop.lists.itemOffMods, byoItem.id, menu.channel?.id), ...hiddenMods(shop.lists, menu.mods, "customer")] : undefined} byo={o.byo} t={t} lang={lang} money={money} count={count}
        onClose={() => setByoItem(null)} onAdd={(mods, qty, notes) => { if (byoItem) add(byoItem, mods, qty, notes); }} onCart={() => { setByoItem(null); setStep("cart"); }} />

      <OptionSheet item={sheet} groups={menu.groups} mods={menu.mods} hidden={hiddenMods(shop.lists, menu.mods, "customer")} offMods={sheet ? [...offModsOf(shop.lists.itemOffMods, sheet.id, menu.channel?.id)] : undefined} t={t} lang={lang} money={money} onClose={() => setSheet(null)}
        photoFor={modPhoto} together={together} onQuick={(i) => add(i, [], 1, "")}
        onAdd={(mods, qty, notes) => { if (sheet) add(sheet, mods, qty, notes); setSheet(null); setAdded(Date.now()); }} />

      {rateNow ? (
        <RateSheet slug={slug} setup={rateSetupOf(o.ratings)} mode={rateNow.mode} onlineId={rateNow.id} points={o.ratePoints ?? 10} lang={lang}
          photos={(lastOrder?.id === rateNow.id ? lastOrder.lines : []).flatMap((l) => { const it = shop.items.find((i) => i.id === l.itemId); const ph = it ? photoOf(it) : null; return ph ? [ph] : []; })}
          onClose={() => { setRateNow(null); if (firstPick) donePick(null); }} />
      ) : null}

      <Dialog open={firstPick && rateChecked && !rateNow} onClose={() => donePick(null)} size="md" title={t("هتطلب على أنهي عنوان؟", "Deliver to which address?")}
        footer={<div className="grid w-full grid-cols-2 gap-2"><Button size="lg" icon={<Plus />} onClick={() => { donePick(null); setWhereOpen(true); }}>{t("عنوان جديد", "New address")}</Button><Button variant="secondary" size="lg" onClick={() => donePick(null)}>{t("تخطي", "Skip")}</Button></div>}>
        <div dir={dir} className="grid gap-2">
          {addrs.map((a) => {
            const z = shop.zones.find((x) => x.id === a.zoneId);
            const b = shop.branches.find((x) => x.id === openBranchFor(shop, z?.branchId ?? null, z?.id));
            return (
              <button key={a.id} type="button" onClick={() => donePick(a.id)} className={cn("grid gap-0.5 rounded-2xl border p-3 text-start", a.id === addrId ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                <span className="flex items-center gap-2 font-bold"><MapPin className="size-4 shrink-0 text-brass" />{addrTitle(a, lang)}<span className="text-[12.5px] font-semibold text-muted">· {nm(z?.name)}</span></span>
                <span className="truncate text-[12.5px] text-muted">{addrText(a).address}</span>
                {b ? <span className="text-[11.5px] text-muted">{t("من", "From")} {branchTitle(nm(b.name), lang)}</span> : null}
              </button>
            );
          })}
        </div>
      </Dialog>

      <Dialog open={whereOpen} onClose={() => setWhereOpen(false)} size="lg" title={t("هتستلم إزاي؟", "How do you want it?")}
        footer={<Button size="lg" className="w-full" onClick={() => setWhereOpen(false)}>{t("تمام", "Done")}</Button>}>
        <div dir={dir}>
          <WherePanel shop={shop} t={t} lang={lang} money={money} mode={mode} setMode={setMode} addrs={addrs} setAddrs={setAddrs} addrId={addrId} setAddrId={setAddrId}
            pickBranch={pickBranch} setPickBranch={setPickBranch} lines={lines} here={here} onHere={found} me={me} />
        </div>
      </Dialog>

      <Checkout step={step} setStep={setStep} shop={shop} slug={slug} t={t} lang={lang} money={money} mode={mode} setMode={setMode} addrs={addrs} setAddrs={setAddrs} addr={addr} addrId={addrId} setAddrId={setAddrId}
        pickBranch={pickBranch} setPickBranch={setPickBranch} branchId={branchId} lines={lines} setCart={setCartG} sub={sub} menu={menu} onPick={pick} here={here} onHere={found} me={me} onPlace={place} dine={dine} cartAds={cartAds} onAd={adGo} account={account} group={group}
        eta={eta ? `${eta} ${t("دقيقة", "min")}` : ""} />
      <GeoHelp t={t} />
    </div>
    </QuickCtx.Provider>
    </CustomCtx.Provider>
    </LookCtx.Provider>
    </FavCtx.Provider>
    </ByoCtx.Provider>
    </StatsCtx.Provider>
  );
}

type MeTab = "rewards" | "addresses" | "profile";
/** أرقام المبيعات للشارات: الأكثر طلباً وترند */
/** «المفضّلة» (Saqr 2026-12-26 22:06): قلب على الصنف، محفوظة على جهاز الزبون */
const FavCtx = createContext<{ favs: Set<string>; toggle: (id: string) => void } | null>(null);
const favKey = (slug: string) => `westeros.online.fav.${slug}`;
const StatsCtx = createContext<{ top: Set<string>; trend: Set<string>; st: MenuStats | null }>({ top: new Set(), trend: new Set(), st: null });

/** اللوجو (Saqr 2026-12-26): من غير الهوامش الزيادة، وبياخد عرضه الطبيعي لو عريض بدل ما يصغر جوا مربع */
function Logo({ o, shop, lang, className }: { o: Shop["online"]; shop: Shop; lang: Lang; className?: string }) {
  const src = useTrimmed(o.logo);
  // اللوجو في دايرة (Saqr 2026-12-30), على أرضية سودا زي التطبيق وبهامش عشان ما يتقصش
  return src ? (
    <span className={cn("grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-black p-1.5 shadow-sf ring-1 ring-line", className)}>
      <img src={src} alt="" className="size-full object-contain" />
    </span>
  ) : (
    <span className={cn("grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-surface shadow-sf", className)}>
      <span className="text-[22px] font-black text-brass-text">{nmL(shop.restaurant.name, lang).slice(0, 1)}</span>
    </span>
  );
}

function AdMedia({ src, className }: { src: string; className?: string }) {
  return isVideo(src) ? <video src={src} autoPlay muted loop playsInline className={className} /> : <img src={src} alt="" loading="lazy" className={className} />;
}

/** بانرات الإعلانات: بتقلّب لوحدها كل 5 ثواني، والزبون يقدر يسحبها */
function AdStrip({ ads, onGo, compact }: { ads: ShopAd[]; onGo: (a: ShopAd) => void; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (ads.length < 2) return;
    const id = setInterval(() => {
      const el = ref.current; if (!el) return;
      const n = (Math.round(Math.abs(el.scrollLeft) / el.clientWidth) + 1) % ads.length;
      el.scrollTo({ left: (getComputedStyle(el).direction === "rtl" ? -1 : 1) * n * el.clientWidth, behavior: "smooth" });
    }, 5000);
    return () => clearInterval(id);
  }, [ads.length]);
  return (
    <div className="grid gap-1.5">
      <div ref={ref} onScroll={(e) => setAt(Math.round(Math.abs(e.currentTarget.scrollLeft) / e.currentTarget.clientWidth))} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl">
        {ads.map((a) => (
          <button key={a.id} type="button" onClick={() => onGo(a)} className={cn("relative w-full shrink-0 snap-center overflow-hidden rounded-2xl text-start", a.media ? (compact ? "aspect-[3/1]" : "aspect-[16/7]") : compact ? "min-h-[64px]" : "min-h-[112px]")} style={{ background: a.color || "var(--sf-brass)" }}>
            {a.media ? <AdMedia src={a.media} className="absolute inset-0 size-full object-cover" /> : null}
            {a.title || a.body || a.cta ? (
              <span className={cn("absolute inset-0 flex flex-col justify-end gap-0.5 p-3 text-white", a.media && "bg-gradient-to-t from-black/65 via-black/10 to-transparent")}>
                {a.title ? <span className={cn("font-black leading-tight drop-shadow", compact ? "text-[15px]" : "text-[18px]")}>{a.title}</span> : null}
                {a.body && !compact ? <span className="line-clamp-2 text-[12.5px] opacity-95">{a.body}</span> : null}
                {a.cta ? <span className="mt-1 inline-flex h-8 w-fit items-center rounded-full bg-white px-3 text-[12.5px] font-black text-[#111]">{a.cta}</span> : null}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {ads.length > 1 ? <span className="flex justify-center gap-1" aria-hidden>{ads.map((a, i) => <span key={a.id} className={cn("h-1.5 rounded-full transition-all", i === at ? "w-4 bg-brass" : "w-1.5 bg-line")} />)}</span> : null}
    </div>
  );
}

/** جنب اللوجو (Saqr 2026-12-26): صورة الزبون وتصنيفه برمز واضح وتحته نقاطه. الصورة ← حسابي، النقاط ← المكافآت */
/** صورة الزبون بإطار لامع بلون تصنيفه وتاج التصنيف على نفس الدايرة، والنقاط جنبها (Saqr 2026-12-26) */
function MeChip({ hat, hello, name, photo, t, lang, onMe, onPoints }: { hat?: ReactNode; hello: OnlineHello | null; name: string; photo: string; t: T; lang: Lang; onMe: () => void; onPoints: () => void }) {
  const known = !!hello?.known;
  const tier = known ? hello?.tier ?? null : null;
  const color = tier?.color || "var(--sf-brass)";
  const pts = Math.max(0, hello?.points ?? 0);
  return (
    <span className="flex shrink-0 items-center gap-2.5">
      {known ? (
        <button type="button" onClick={onPoints} className="flex items-center gap-1.5 whitespace-nowrap text-[13px] font-black leading-none" aria-label={t("مكافآتي", "My rewards")}>
          {/* التصنيف وجنبه النجمة وعدد النقاط في سطر واحد (Saqr 2026-12-26) */}
          <span style={{ color: tier?.color || undefined }}>{tier ? nmL(tier.name, lang) : t("عضو", "Member")}</span>
          <span className="flex items-center gap-0.5"><Star className="size-3.5 fill-current text-brass" /><span className="num">{pts}</span></span>
        </button>
      ) : null}
      <button type="button" onClick={onMe} aria-label={t("حسابي", "My account")} className="relative mt-2 size-14 shrink-0">
        {known ? (
          <>
            <span className="absolute inset-0 overflow-hidden rounded-full">
              <span className="absolute -inset-1/2 animate-[spin_3.5s_linear_infinite]"
                style={{ background: `conic-gradient(from 0deg, ${color}, color-mix(in srgb, ${color} 35%, #fff) 18%, ${color} 34%, color-mix(in srgb, ${color} 70%, #000) 60%, ${color} 80%, color-mix(in srgb, ${color} 35%, #fff) 92%, ${color})` }} />
            </span>
            {hat ? null : <span className="absolute -top-3 left-1/2 z-10 grid size-6 -translate-x-1/2 place-items-center rounded-full border-2 border-surface shadow" style={{ background: color }}>
              <Crown className="size-3.5 text-white" strokeWidth={2.6} />
            </span>}
          </>
        ) : <span className="absolute inset-0 rounded-full bg-line" />}
        <span className="absolute inset-[3px] grid place-items-center overflow-hidden rounded-full border-2 border-surface bg-surface-2">
          {photo ? <img src={photo} alt="" className="size-full object-cover" /> : name.trim() ? <span className="text-[20px] font-black">{name.trim().slice(0, 1)}</span> : <User className="size-6 text-muted" />}
        </span>
        {hat}
      </button>
    </span>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-10 place-items-center rounded-full bg-white/95 text-[#111] shadow">{children}</button>;
}

type Menu = ReturnType<typeof shopMenu>;

/** المنيو: بحث + أقسام ثابتة بتتعلم وانت نازل (scroll-spy) + الأصناف */
/** المنيو: فئة واحدة في المرة، والتنقل بين الفئات بالسوايب يمين وشمال أو من الشريط (Saqr 2026-12-26) */
const PICKS = "__picks", OFFERS = "__offers";
/** يعرف إذا الصنف بيتخصّص (فيه خيارات) عشان الزرار يبقى سهم مش + (Saqr 2026-12-28) */
const CustomCtx = createContext<(i: MenuItem) => boolean>(() => false);
/** الإضافة السريعة من زرار + على الكارت؛ مش موجود = نفس فتح الصنف */
const QuickCtx = createContext<((i: MenuItem) => void) | null>(null);

/** المنيو كله صفحة وحدة بتنزل لتحت (Saqr 2026-12-28، زي الصور): شريط الفئات ثابت فوق وبيمشي مع النزول،
 *  «اختيارات على ذوقك» و«العروض %» شبكة كروت، وبعدين كل فئة بأصنافها */
function MenuView({ top, menu, lines, t, lang, money, onPick, banner, jump, picks, design = "list" }: { design?: MenuDesign; jump?: { id: string; n: number } | null; top: number; shop: Shop; branch: ShopBranch | null | undefined; menu: Menu; lines: LiveLine[]; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void; banner: ReactNode; picks: MenuItem[] }) {
  const nm = (n: unknown) => nmL(n, lang);
  const look = useContext(LookCtx);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const cats = useMemo(() => menu.cats.filter((c) => menu.items.some((i) => i.categoryId === c.id)), [menu]);
  // أصناف العروض بترتيب عشوائي كل ما الصفحة تفتح (Saqr 2026-12-29)
  const offers = useMemo(() => menu.items.filter((i) => i.available && (i.discount ?? 0) > 0).map((i) => ({ i, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.i).slice(0, 12), [menu.items]);
  const secs = useMemo(() => [
    ...(picks.length ? [{ id: PICKS, name: t("اختيارات على ذوقك", "Picked for you"), fire: true }] : []),
    ...(offers.length ? [{ id: OFFERS, name: t("العروض %", "Offers %"), fire: false }] : []),
    ...cats.map((c) => ({ id: c.id, name: nm(c.name), fire: false })),
  ], [picks.length, offers.length, cats, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cur, setCur] = useState<string>("");
  const chips = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const rtl = lang !== "en";
  const query = q.trim().toLowerCase();
  const hits = query ? menu.items.filter((i) => [nmL(i.name, "ar"), nmL(i.name, "en"), nmL(i.description, "ar")].some((s) => s.toLowerCase().includes(query))) : [];
  const qtyOf = (id: string) => lines.filter((l) => l.item.id === id).reduce((a, l) => a + l.qty, 0);
  const off = () => top + (bar.current?.getBoundingClientRect().height ?? 96) + 6;
  // الفئة اللي قدامك بتنوّر في الشريط وهو بيتحرك لحاله
  useEffect(() => {
    let raf = 0;
    const spy = () => {
      raf = 0;
      const y = off() + 4;
      let id = secs[0]?.id ?? "";
      for (const s of secs) { const el = document.getElementById(`sec-${s.id}`); if (el && el.getBoundingClientRect().top <= y) id = s.id; }
      setCur((c) => (c === id ? c : id));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(spy); };
    spy();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, [secs, top]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const box = chips.current, el = box?.querySelector<HTMLElement>(`[data-chip="${cur}"]`);
    if (!box || !el) return;
    const want = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    box.scrollTo({ left: want, behavior: "smooth" });
  }, [cur]);
  const goTo = (id: string) => {
    setOpen(false);
    if (query) setQ("");
    requestAnimationFrame(() => {
      const el = document.getElementById(`sec-${id}`);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - off() + 2, behavior: "smooth" });
    });
  };
  useEffect(() => { if (jump && cats.some((c) => c.id === jump.id)) goTo(jump.id); }, [jump?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (xs: MenuItem[]) => {
    const cards = xs.map((i) => <ItemCard key={i.id} i={i} n={qtyOf(i.id)} t={t} lang={lang} money={money} onPick={onPick} design={design} />);
    if (design === "grid") return <div className="grid grid-cols-2 gap-3 px-4">{cards}</div>;
    if (design === "big") return <div className="grid gap-4 px-4">{cards}</div>;
    return <div className="divide-y divide-line">{cards}</div>;
  };
  const head = (s: { name: string; fire?: boolean }, sub?: string) => (
    <div className="px-4 pb-3">
      <h2 className="flex items-center gap-1.5 text-[21px] font-black leading-tight">{s.name}{s.fire ? <Flame className="size-5 fill-[#ff7a1a] text-[#ff7a1a]" /> : null}</h2>
      {sub ? <p className="mt-0.5 text-[13px] text-muted">{sub}</p> : null}
    </div>
  );

  return (
    <>
      <div ref={bar} className="sticky z-10 border-b border-line bg-surface" style={{ top: top - 1 }}>
        <div className="mx-auto grid max-w-3xl gap-1 px-4 pt-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("دوّر على صنف…", "Search the menu…")} icon={<Search className="size-4" />}
            end={q ? <button type="button" aria-label={t("امسح", "Clear")} onClick={() => setQ("")}><X className="size-4" /></button> : undefined} />
          {!query && secs.length ? (
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setOpen(true)} aria-label={t("كل الفئات", "All categories")} className="grid size-10 shrink-0 place-items-center text-ink-2"><Menu3 /></button>
              <div ref={chips} className="no-scrollbar relative flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist">
                {secs.map((c) => <CatChip key={c.id} id={c.id} name={c.name} fire={c.fire} on={cur === c.id} style={look.catBar} onGo={goTo} />)}
              </div>
            </div>
          ) : <div className="h-1" />}
        </div>
      </div>

      <main className="mx-auto grid max-w-3xl gap-6 overflow-x-hidden pt-4">
        {banner && !query ? <div className="grid gap-3 px-4">{banner}</div> : null}
        {!menu.items.length ? <EmptyState icon={<ShoppingBag />} title={t("مفيش أصناف متاحة دلوقتي", "Nothing available right now")} body={t("جرّب تاني بعد شوية", "Please try again later")} /> : null}
        {query ? (
          hits.length ? list(hits)
            : <EmptyState icon={<Search />} title={t("مفيش نتايج", "No results")} body={t("جرّب كلمة تانية", "Try another word")} />
        ) : (
          <>
            {picks.length ? (
              <section id={`sec-${PICKS}`} className="scroll-mt-4">
                {head(secs.find((x) => x.id === PICKS)!, t("أصناف بيحبها الزباين وهتعجبك", "Customer favourites you'll love"))}
                <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4">{picks.map((i) => <PickCard key={i.id} i={i} n={qtyOf(i.id)} t={t} lang={lang} money={money} onPick={onPick} />)}</div>
              </section>
            ) : null}
            {offers.length ? (
              <section id={`sec-${OFFERS}`} className="scroll-mt-4">
                {head({ name: t("العروض %", "Offers %") })}
                <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4">{offers.map((i) => <OfferCard key={i.id} i={i} n={qtyOf(i.id)} t={t} lang={lang} money={money} onPick={onPick} />)}</div>
              </section>
            ) : null}
            {cats.map((c) => (
              <section key={c.id} id={`sec-${c.id}`}>
                {head({ name: nm(c.name) })}
                {list(menu.items.filter((x) => x.categoryId === c.id))}
              </section>
            ))}
          </>
        )}
        <ShopFooter />
      </main>

      <Dialog open={open} onClose={() => setOpen(false)} size="md" title={t("الفئات", "Categories")}>
        <div className="grid" dir={rtl ? "rtl" : "ltr"}>
          {secs.map((c) => {
            const n = c.id === PICKS ? picks.length : c.id === OFFERS ? offers.length : menu.items.filter((i) => i.categoryId === c.id).length;
            return (
              <button key={c.id} type="button" onClick={() => goTo(c.id)} className={cn("flex min-h-12 items-center justify-between gap-3 border-b border-line px-1 text-start text-[15px] font-bold last:border-0", cur === c.id && "text-brass-text")}>
                <span className="flex items-center gap-1.5">{c.name}{c.fire ? <Flame className="size-4 fill-[#ff7a1a] text-[#ff7a1a]" /> : null}</span>
                <span className="num text-[13px] font-semibold text-muted">{n}</span>
              </button>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
/** شريط إعلان متحرك (Saqr 2026-12-29): النص بيلف بشكل متواصل، وبيقف لمين مفعّل تقليل الحركة */
export function Ticker({ text }: { text: string }) {
  const chunk = <span className="inline-flex gap-12">{[0, 1, 2].map((k) => <span key={k}>📣 {text}</span>)}</span>;
  return (
    <div className="overflow-hidden bg-brass py-1.5 text-[13px] font-bold text-brass-ink" role="marquee" aria-label={text}>
      <div className="sf-ticker-track" aria-hidden>{chunk}{chunk}</div>
    </div>
  );
}

/** حركة طيران الصنف للسلة: نقطة بلون العلامة بتطير من الزرار لزرار السلة */
function flyToCart(from: HTMLElement) {
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const a = from.getBoundingClientRect();
  const cart = document.querySelector<HTMLElement>("[data-cart]");
  const b = cart?.getBoundingClientRect();
  const tx = b ? b.left + b.width / 2 : window.innerWidth / 2, ty = b ? b.top + b.height / 2 : window.innerHeight - 100;
  const dot = document.createElement("span");
  dot.style.cssText = `position:fixed;z-index:90;left:${a.left + a.width / 2 - 14}px;top:${a.top + a.height / 2 - 14}px;width:28px;height:28px;border-radius:9999px;background:var(--sf-brass);box-shadow:0 4px 14px rgb(0 0 0/.3);pointer-events:none`;
  document.body.appendChild(dot);
  const dx = tx - (a.left + a.width / 2), dy = ty - (a.top + a.height / 2);
  const anim = dot.animate([
    { transform: "translate(0,0) scale(1)", opacity: 1 },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 120}px) scale(.9)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px,${dy}px) scale(.35)`, opacity: 0.6 },
  ], { duration: 650, easing: "cubic-bezier(.5,0,.6,1)" });
  anim.onfinish = () => { dot.remove(); cart?.animate([{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: 260 }); };
}

/** زرار فئة في الشريط (Saqr 2026-12-29): خط تحت (الأساسي)، كبسولات، أو مربعات */
export function CatChip({ id, name, fire, on, style, onGo }: { id: string; name: string; fire?: boolean; on: boolean; style?: MenuLook["catBar"]; onGo: (id: string) => void }) {
  const box = style === "pills" || style === "boxes";
  return (
    <button type="button" data-chip={id} role="tab" aria-selected={on} onClick={() => onGo(id)}
      className={cn("relative flex shrink-0 items-center gap-1 px-3 text-[14.5px] font-bold transition-colors duration-200",
        box ? cn("my-1.5 h-9", style === "pills" ? "rounded-full" : "rounded-lg", on ? "bg-brass text-brass-ink" : "bg-surface-2 text-ink-2") : cn("h-11", on ? "text-ink" : "text-muted"))}>
      {name}{fire ? <Flame className={cn("size-4", box && on ? "fill-current" : "fill-[#ff7a1a] text-[#ff7a1a]")} /> : null}
      {box ? null : <span className={cn("absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-ink transition-transform duration-300", on ? "scale-x-100" : "scale-x-0")} />}
    </button>
  );
}

const Menu3 = () => <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>;

/** زرار الكارت (زي الصور): + للصنف اللي بيتضاف على طول، وسهم للصنف اللي بيتخصّص، والعدد لو في السلة */
function CardBtn({ i, n, onPick, className }: { i: MenuItem; n: number; onPick: (i: MenuItem) => void; className?: string }) {
  const custom = useContext(CustomCtx)(i);
  const quick = useContext(QuickCtx);
  const k = useContext(LookCtx);
  const rtl = typeof document !== "undefined" && document.documentElement.dir !== "ltr";
  const text = k.addBtn === "text" && !n;
  return (
    <button type="button" aria-label={custom ? "اختار" : "ضيف"} onClick={(e) => { e.stopPropagation(); const el = e.currentTarget; if (!custom && quick) { quick(i); if (k.fly) flyToCart(el); } else onPick(i); }}
      className={cn("grid h-9 min-w-9 place-items-center px-2 text-[14px] font-black shadow-[0_2px_8px_rgba(0,0,0,.18)] transition-transform active:scale-90", k.addBtn === "square" ? "rounded-lg" : "rounded-full", n || k.addBtn === "text" ? "bg-brass text-brass-ink" : "bg-surface text-brass-text", className, text && "w-auto min-w-[64px] px-3 text-[13px]")}>
      {n ? <span className="num">{n}</span> : text ? (custom ? "اختار" : "أضف") : custom ? (rtl ? <ChevronLeft className="size-5" strokeWidth={2.6} /> : <ChevronRight className="size-5" strokeWidth={2.6} />) : <Plus className="size-5" strokeWidth={2.6} />}
    </button>
  );
}
const tapProps = (go: () => void, off?: boolean) => ({
  role: "button" as const, tabIndex: off ? -1 : 0, "aria-disabled": off || undefined,
  onClick: () => { if (!off) go(); },
  onKeyDown: (e: React.KeyboardEvent) => { if (!off && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go(); } },
});
function Prices({ i, money, big }: { i: MenuItem; money: (u: number) => string; big?: boolean }) {
  const k = useContext(LookCtx);
  if (k.price === false) return null;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className={cn("num font-black", big ? "text-[15.5px]" : "text-[14.5px]", "")}>{money(i.price - (i.discount ?? 0))}</span>
      {i.discount && offKind(k, "pct") !== "none" ? <s className="num text-[12.5px] text-faint">{money(i.price)}</s> : null}
    </span>
  );
}
/** «اختيارات على ذوقك»: صورة كبيرة والزرار عليها، الاسم والسعر تحت */
function PickCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const photo = photoOf(i), off = !i.available;
  return (
    <div {...tapProps(() => onPick(i), off)} data-item={i.id} className={cn("flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-surface text-start text-ink shadow-sf", off && "cursor-not-allowed opacity-55")}>
      <span className="relative block aspect-[4/3] w-full bg-surface-2">
        {photo ? <ItemImg src={photo} alt="" loading="lazy" className={cn("size-full object-cover", off && "grayscale")} /> : <span className="grid size-full place-items-center"><ShoppingBag className="size-8 text-faint" /></span>}
        {off ? <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-[12px] font-bold text-white">{t("خلص", "Sold out")}</span> : <CardBtn i={i} n={n} onPick={onPick} className="absolute bottom-2 end-2" />}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-2.5">
        <span className="line-clamp-2 text-[14.5px] font-bold leading-snug">{nmL(i.name, lang)}<TagIcons tags={i.tags} lang={lang} className="ms-1 text-[12.5px]" /></span>
        <span className="mt-auto"><Prices i={i} money={money} /></span>
      </span>
    </div>
  );
}
/** «العروض %» (Saqr 2026-12-29): نفس كروت «اختيارات على ذوقك» وعليها «وفّر» بلون بيتحدد من تصميم الموقع */
function OfferCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const photo = photoOf(i);
  const look = useContext(LookCtx);
  const st = saveStyle(look.saveBg) ?? { background: "#d7f53b", color: "#111" };
  /** لون بطاقة العروض من تصميم الموقع (Saqr 2026-12-30) */
  const card: React.CSSProperties = look.offerBg ? { ...saveStyle(look.offerBg), borderColor: look.offerBg } : { borderColor: st.background as string };
  return (
    <div {...tapProps(() => onPick(i))} data-item={i.id} className="flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 bg-surface text-start text-ink shadow-sf" style={card}>
      <span className="relative block aspect-[4/3] w-full bg-surface-2">
        {photo ? <ItemImg src={photo} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><ShoppingBag className="size-8 text-faint" /></span>}
        <span className="absolute end-2 top-2 rounded-md px-2 py-0.5 text-[12px] font-black" style={st}>{t("وفّر", "Save")} <span className="num">{money(i.discount ?? 0)}</span></span>
        <CardBtn i={i} n={n} onPick={onPick} className="absolute bottom-2 end-2" />
      </span>
      <span className="flex flex-1 flex-col gap-1 p-2.5">
        <span className="line-clamp-2 text-[14.5px] font-bold leading-snug">{nmL(i.name, lang)}<TagIcons tags={i.tags} lang={lang} className="ms-1 text-[12.5px]" /></span>
        <span className="mt-auto"><Prices i={i} money={money} /></span>
      </span>
    </div>
  );
}

export type MenuDesign = "list" | "grid" | "big";
export const LookCtx = createContext<MenuLook>({});
export const MENU_FONTS: Record<NonNullable<MenuLook["font"]>, { label: string; css: string; g?: string }> = {
  tajawal: { label: "تجوّل (الأساسي)", css: '"Tajawal", system-ui, sans-serif' },
  plex: { label: "IBM Plex عربي", css: '"IBM Plex Sans Arabic", system-ui, sans-serif' },
  cairo: { label: "القاهرة Cairo", css: '"Cairo", system-ui, sans-serif', g: "Cairo:wght@400;600;700;800" },
  almarai: { label: "المراعي Almarai", css: '"Almarai", system-ui, sans-serif', g: "Almarai:wght@400;700;800" },
  kufi: { label: "كوفي Noto Kufi", css: '"Noto Kufi Arabic", system-ui, sans-serif', g: "Noto+Kufi+Arabic:wght@400;600;700;800" },
};
/** الخط بيتحمّل من جوجل (مجاني) أول ما يتختار بس */
export function useMenuFont(font: MenuLook["font"]) {
  useEffect(() => {
    const g = font ? MENU_FONTS[font]?.g : undefined;
    if (!g || document.getElementById(`mf-${font}`)) return;
    const l = document.createElement("link");
    l.id = `mf-${font}`; l.rel = "stylesheet"; l.href = `https://fonts.googleapis.com/css2?family=${g}&display=swap`;
    document.head.appendChild(l);
  }, [font]);
}
export const fontStyle = (k: MenuLook): React.CSSProperties => (k.font && k.font !== "tajawal" ? { fontFamily: MENU_FONTS[k.font]?.css } : {});
/** شكل الخصم: نسبة أو مبلغ أو مخفي؛ auto = حسب التصميم */
/** لون شارة الخصم من التصميم والكتابة عليها أبيض أو أسود حسب فتاحته */
const saveStyle = (bg?: string): React.CSSProperties | undefined => {
  if (!bg || !/^#[0-9a-f]{6}$/i.test(bg)) return undefined;
  const [r, g, b] = [1, 3, 5].map((x) => parseInt(bg.slice(x, x + 2), 16));
  return { background: bg, color: 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111" : "#fff" };
};
const offKind = (k: MenuLook, def: "pct" | "amount") => (!k.discount || k.discount === "auto" ? def : k.discount);
function OffTag({ i, def, money, t, className }: { i: MenuItem; def: "pct" | "amount"; money: (u: number) => string; t: T; className: string }) {
  const k = offKind(useContext(LookCtx), def);
  const pct = i.discount && i.price ? Math.round((i.discount / i.price) * 100) : 0;
  const st = saveStyle(useContext(LookCtx).saveBg);
  if (!i.discount || k === "none") return null;
  return k === "pct" ? <span className={cn("num", className)} style={st} dir="ltr">-{pct}%</span> : <span className={className} style={st}>{t("وفّر", "Save")} <span className="num">{money(i.discount)}</span></span>;
}
export function ItemCard(p: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void; design?: MenuDesign }) {
  const k = useContext(LookCtx);
  const fav = useContext(FavCtx);
  const inner = p.design === "grid" ? <GridCard {...p} /> : p.design === "big" ? <BigCard {...p} /> : <ListCard {...p} />;
  const on = !!fav?.favs.has(p.i.id);
  const card = !fav ? inner : (
    <div className="relative">
      {inner}
      <button type="button" aria-pressed={on} aria-label={on ? p.t("شيل من المفضّلة", "Remove from favourites") : p.t("ضيف للمفضّلة", "Add to favourites")}
        onClick={(e) => { e.stopPropagation(); fav.toggle(p.i.id); }}
        className={cn("absolute top-4 z-[1] grid size-8 place-items-center rounded-full bg-surface/90 shadow-sf backdrop-blur", p.design === "grid" || p.design === "big" ? "end-3" : "end-5")}>
        <Heart className={cn("size-4", on ? "fill-danger text-danger" : "text-muted")} />
      </button>
    </div>
  );
  return k.size && k.size !== "m" ? <div style={{ zoom: k.size === "s" ? 0.9 : 1.12 }}>{card}</div> : card;
}

/** الأصناف اللي الزبون بيركّبها بنفسه (شارة «ركّبه بنفسك» على الكارت) */
const NO_BYO: string[] = [];
const ByoCtx = createContext<string[]>(NO_BYO);

/** كارت «ركّب برجرك بنفسك» فوق المنيو (Saqr 2026-12-26) */
function ByoCard({ items, t, lang, money, onGo }: { items: MenuItem[]; t: T; lang: Lang; money: (u: number) => string; onGo: (i: MenuItem) => void }) {
  const first = items[0];
  return (
    <div className="grid gap-2">
      <button type="button" onClick={() => onGo(first)} className="relative flex w-full items-center gap-3 overflow-hidden rounded-[22px] p-4 text-start text-white shadow-sf-lg"
        style={{ ...byoAccent(), background: "radial-gradient(90% 120% at 15% 50%, color-mix(in srgb, var(--sf-brass) 38%, #1c2333), #0c0f16)" }}>
        <span className="relative grid h-[92px] w-[104px] shrink-0 place-items-end justify-center" aria-hidden>
          <span className="flex flex-col items-center" style={{ width: 96 }}>
            {(["top", "lettuce", "tomato", "cheese", "patty", "bun"] as const).map((k) => <LayerArt key={k} kind={k} style={{ width: 96, marginTop: k === "top" ? 0 : -6 }} />)}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[19px] font-black leading-tight">{t("ركّب", "Build your")} <span className="text-[var(--byo)]">{nmL(first.name, lang)}</span> {t("بنفسك", "")}</span>
          <span className="mt-1 block text-[12.5px] text-white/70">{t("طبقة طبقة على مزاجك، والسعر قدامك", "Layer by layer, price in front of you")}</span>
          <span className="mt-2 inline-flex items-center gap-2">
            <span className="rounded-full bg-[var(--byo)] px-3 py-1 text-[13px] font-black text-[var(--byo-ink)]">{t("ابدأ", "Start")}</span>
            <span className="num text-[12.5px] text-white/70">{t("من", "from")} {money(first.price - (first.discount ?? 0))}</span>
          </span>
        </span>
      </button>
      {items.length > 1 ? (
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {items.slice(1).map((i) => (
            <button key={i.id} type="button" onClick={() => onGo(i)} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-[13px] font-bold">🧩 {t("ركّب", "Build")} {nmL(i.name, lang)}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** الشارات على صورة الصنف (Saqr 2026-12-29): ألوان مليانة عشان تبان على الصورة وما تكبّرش الكارت */
const SOLID = { byo: "bg-brass text-brass-ink", hot: "bg-[#ff7a1a] text-white", trend: "bg-[#7c3aed] text-white", isNew: "bg-ok text-white" };
const SOFT = { byo: "bg-brass/15 text-brass-text", hot: "bg-[#ff7a1a]/15 text-[#d65a00]", trend: "bg-[#7c3aed]/12 text-[#6d28d9]", isNew: "bg-ok/15 text-ok" };
function Badges({ i, t, onImage, className }: { i: MenuItem; t: T; onImage?: boolean; className?: string }) {
  const c = onImage ? SOLID : SOFT;
  const pill = cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-black", onImage ? "text-[10.5px] shadow-[0_1px_4px_rgba(0,0,0,.25)]" : "text-[11px]");
  const st = useContext(StatsCtx);
  const byo = useContext(ByoCtx).includes(i.id);
  if (useContext(LookCtx).badges === false) return byo ? <span className={cn(pill, c.byo, className)}>🧩 {t("ركّبه بنفسك", "Build it")}</span> : null;
  const isNew = isNewItem(i);
  const hot = st.top.has(i.id) || !!i.tags?.includes("popular");
  const trend = !hot && st.trend.has(i.id);
  if (!isNew && !hot && !trend && !byo) return null;
  return (
    <span className={cn("flex gap-1", onImage ? "flex-col items-start" : "flex-wrap", className)}>
      {byo ? <span className={cn(pill, c.byo)}>🧩 {t("ركّبه بنفسك", "Build it")}</span> : null}
      {hot ? <span className={cn(pill, c.hot)}><Flame className="size-3" />{t("الأكثر طلباً", "Most ordered")}</span> : null}
      {trend ? <span className={cn(pill, c.trend)}><TrendingUp className="size-3" />{t("ترند", "Trending")}</span> : null}
      {isNew ? <span className={cn(pill, c.isNew)}><Sparkles className="size-3" />{t("جديد", "New")}</span> : null}
    </span>
  );
}
const photoOf = (i: MenuItem) => i.imageUrl ?? menuPhoto(i.name.ar);
/** صورة الصنف كاملة من غير قص ومن غير تفريغ الخلفية (Saqr 2026-12-29) */
function ItemImg({ src, className, ...rest }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  return <img {...rest} src={src} className={String(className ?? "").replace(/\bobject-cover\b/g, "object-contain")} />;
}

/** تصميم 1 «قائمة» (زي الصور، Saqr 2026-12-28): الاسم والوصف والسعر جنب الصورة، الزرار على الصورة، و«يمكن تخصيصه» تحتها */
function ListCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const nm = (x: unknown) => nmL(x, lang);
  const photo = photoOf(i);
  const off = !i.available;
  const k = useContext(LookCtx);
  const custom = useContext(CustomCtx)(i);
  return (
    <div {...tapProps(() => onPick(i), off)} data-item={i.id} aria-label={off ? `${nm(i.name)} · ${t("خلص", "Sold out")}` : undefined}
      className={cn("flex w-full items-stretch gap-3 px-4 py-4 text-start transition-colors", off ? "cursor-not-allowed" : "cursor-pointer active:bg-surface-2")}>
      <span className={cn("flex min-w-0 flex-1 flex-col", off && "opacity-55")}>
        <span className="flex items-center gap-2">
          <span className="text-[15.5px] font-bold leading-snug">{nm(i.name)}<TagIcons tags={i.tags} lang={lang} className="ms-1 text-[13px]" /></span>
          <OffTag i={i} def="pct" money={money} t={t} className="shrink-0 rounded-md bg-danger-soft px-1.5 py-0.5 text-[11.5px] font-black text-danger" />
        </span>
        {k.photos === false ? <span className="mt-1 empty:hidden"><Badges i={i} t={t} /></span> : null}
        {k.desc !== false && nm(i.description) ? <span className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-muted">{nm(i.description)}</span> : null}
        <span className="mt-auto flex items-center gap-2 pt-2">
          <Prices i={i} money={money} />
          {off ? <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[11.5px] font-bold text-muted">{t("خلص", "Sold out")}</span> : null}
        </span>
      </span>
      {k.photos === false ? (off ? null : <span className="self-end"><CardBtn i={i} n={n} onPick={onPick} /></span>) : (
        <span className="flex shrink-0 flex-col items-center gap-1.5">
          <span className="relative">
            {photo ? <ItemImg src={photo} alt="" loading="lazy" className={cn("size-[112px] bg-surface-2 object-cover", k.imgShape === "circle" ? "rounded-full" : k.imgShape === "square" ? "rounded-md" : "rounded-2xl", off && "opacity-50 grayscale")} /> : <span className="grid size-[112px] place-items-center rounded-2xl bg-surface-2"><ShoppingBag className="size-7 text-faint" /></span>}
            <Badges i={i} t={t} onImage className="absolute start-1.5 top-1.5" />
            {off ? null : <CardBtn i={i} n={n} onPick={onPick} className="absolute bottom-2 end-2" />}
          </span>
          {custom && !off ? <span className="text-[11.5px] text-muted">{t("يمكن تخصيصه", "Customisable")}</span> : null}
        </span>
      )}
    </div>
  );
}

/** تصميم 2 «شبكة»: كارتين جنب بعض، صورة مربعة كبيرة فوق، وصف سطر، الخصم بالمبلغ على الصورة */
function GridCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const nm = (x: unknown) => nmL(x, lang);
  const photo = photoOf(i);
  const off = !i.available;
  const k = useContext(LookCtx);
  return (
    <div {...tapProps(() => onPick(i), off)} data-item={i.id}
      className={cn("flex flex-col overflow-hidden border border-line bg-surface text-start shadow-sf transition-transform", k.imgShape === "square" ? "rounded-md" : "rounded-2xl", off ? "cursor-not-allowed" : "cursor-pointer active:scale-[.98]")}>
      <span className={cn("relative block aspect-square w-full", k.imgShape === "circle" ? "p-3" : "bg-surface-2")}>
        {photo ? <ItemImg src={photo} alt="" loading="lazy" className={cn("size-full object-cover", k.imgShape === "circle" && "rounded-full bg-surface-2", off && "opacity-50 grayscale")} /> : <span className="grid size-full place-items-center"><ShoppingBag className="size-8 text-faint" /></span>}
        <OffTag i={i} def="amount" money={money} t={t} className="absolute start-2 top-2 rounded-full bg-danger px-2 py-0.5 text-[11.5px] font-black text-white" />
        <Badges i={i} t={t} onImage className="absolute bottom-2 start-2 flex-col-reverse" />
        {off ? <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-[12px] font-bold text-white">{t("خلص", "Sold out")}</span> : <CardBtn i={i} n={n} onPick={onPick} className="absolute bottom-2 end-2" />}
      </span>
      <span className={cn("flex flex-1 flex-col gap-1 p-2.5", off && "opacity-55")}>
        <span className="line-clamp-2 text-[14.5px] font-bold leading-snug">{nm(i.name)}<TagIcons tags={i.tags} lang={lang} className="ms-1 text-[12.5px]" /></span>
        {k.desc !== false && nm(i.description) ? <span className="line-clamp-1 text-[12px] text-muted">{nm(i.description)}</span> : null}
        {k.price !== false ? (
          <span className="mt-auto flex flex-wrap items-baseline gap-1.5 pt-1">
            <span className="num text-[15px] font-black">{money(i.price - (i.discount ?? 0))}</span>
            {i.discount && offKind(k, "amount") !== "none" ? <s className="num text-[12px] text-faint">{money(i.price)}</s> : null}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** تصميم 3 «صور كبيرة»: صورة عرض الشاشة والاسم عليها، وصف كامل، السعر كبير، الخصم نسبة في شريط على الصورة */
function BigCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const nm = (x: unknown) => nmL(x, lang);
  const photo = photoOf(i);
  const off = !i.available;
  const k = useContext(LookCtx);
  const desc = k.desc !== false ? nm(i.description) : "";
  return (
    <div {...tapProps(() => onPick(i), off)} data-item={i.id}
      className={cn("block w-full overflow-hidden border border-line bg-surface text-start shadow-sf transition-transform", k.imgShape === "square" ? "rounded-md" : "rounded-3xl", off ? "cursor-not-allowed" : "cursor-pointer active:scale-[.99]")}>
      <span className="relative block aspect-[16/10] w-full bg-surface-2">
        {photo ? <ItemImg src={photo} alt="" loading="lazy" className={cn("size-full object-cover", off && "opacity-50 grayscale")} /> : <span className="grid size-full place-items-center"><ShoppingBag className="size-10 text-faint" /></span>}
        <span className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/75 to-transparent" />
        <OffTag i={i} def="pct" money={money} t={t} className="absolute end-0 top-4 rounded-s-full bg-danger py-1 pe-3 ps-3 text-[13px] font-black text-white" />
        <Badges i={i} t={t} onImage className="absolute start-3 top-3" />
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3.5">
          <span className="min-w-0">
            <span className="block text-[19px] font-black leading-tight text-white drop-shadow">{nm(i.name)}<TagIcons tags={i.tags} lang={lang} pill className="ms-1.5 align-middle text-[13px]" /></span>
            {k.price !== false ? (
              <span className="mt-1 flex items-baseline gap-2">
                <span className="num text-[18px] font-black text-white">{money(i.price - (i.discount ?? 0))}</span>
                {i.discount && offKind(k, "pct") !== "none" ? <s className="num text-[13px] text-white/70">{money(i.price)}</s> : null}
              </span>
            ) : null}
          </span>
          {off ? <span className="rounded-full bg-white/90 px-3 py-1 text-[12.5px] font-bold text-[#111]">{t("خلص", "Sold out")}</span> : <CardBtn i={i} n={n} onPick={onPick} className="size-11 shrink-0" />}
        </span>
      </span>
      {desc ? (
        <span className={cn("grid gap-1.5 px-3.5 py-3", off && "opacity-55")}>
          {desc ? <span className="text-[13.5px] leading-relaxed text-muted">{desc}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

/** the item's option groups: required / pick one / up to N, options with a counter where they can be picked more than once.
 *  شكل الصور (Saqr 2026-12-28): صورة كبيرة فوق، مجموعة الخيارات اللي ليها صور مربعات بالصور، الباقي سطور بدايرة/مربع/+،
 *  «تم» لما المجموعة تكمل وبينزل للي بعدها، تنبيه لما يعدّي الحد، والزرار مستني لحد ما تكمل، و«بيتطلب معاه» تحت */
function OptionSheet({ item, groups, mods: modsIn, offMods, hidden, t, lang, money, onClose, onAdd, photoFor, together, onQuick }: {
  item: MenuItem | null; groups: ModifierGroup[]; mods: Modifier[]; offMods?: string[]; hidden?: Set<string>; t: T; lang: Lang; money: (u: number) => string;
  onClose: () => void; onAdd: (mods: { m: Modifier; qty: number }[], qty: number, notes: string) => void;
  photoFor?: (m: Modifier) => string | null; together?: MenuItem[]; onQuick?: (i: MenuItem) => void;
}) {
  const nm = (n: unknown) => nmL(n, lang);
  const mods = useMemo(() => { const off = new Set(offMods ?? []); return modsIn.filter((m) => !off.has(m.id)); }, [modsIn, offMods]);
  const itemGroups = useMemo(() => (item ? item.modifierGroupIds.map((id) => groups.find((g) => g.id === id)).filter((g): g is ModifierGroup => !!g && mods.some((m) => m.groupId === g.id)).map((g) => fixGroup(g, modsIn)) : []), [item, groups, mods, modsIn]);
  const [picked, setPicked] = useState<Record<string, Record<string, number>>>({});
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [tried, setTried] = useState(false);
  const [warn, setWarn] = useState("");
  const [last, setLast] = useState<{ g: string; n: number } | null>(null);
  const [extra, setExtra] = useState<Record<string, number>>({});
  const refs = useRef<Record<string, HTMLFieldSetElement | null>>({});
  useEffect(() => {
    if (!item) return;
    const init: Record<string, Record<string, number>> = {};
    // وين يظهر الخيار (Saqr 2026-12-28): an option hidden from the customer isn't listed; it goes with the item by itself
    // when it is a default or its group is required
    for (const g of itemGroups) {
      const auto = mods.filter((m) => m.groupId === g.id && hidden?.has(m.id) && m.available && (m.isDefault || groupNeed(g) > 0)).map((m) => [m.id, Math.max(1, m.minQty ?? 0)] as const);
      init[g.id] = Object.fromEntries([...auto, ...mods.filter((m) => m.groupId === g.id && m.isDefault && m.available && !hidden?.has(m.id)).slice(0, Math.max(1, g.max || 1) - auto.length).map((m) => [m.id, 1] as const)]);
    }
    setPicked(init);
    setQty(1);
    setNotes("");
    setNoteOpen(false);
    setTried(false);
    setWarn("");
    setLast(null);
    setExtra({});
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!warn) return; const id = setTimeout(() => setWarn(""), 2200); return () => clearTimeout(id); }, [warn]);
  const total = (gid: string) => Object.values(picked[gid] ?? {}).reduce((a, b) => a + b, 0);
  const limitOf = (m: Modifier) => m.maxQty ?? 1;
  const tooMany = (g: ModifierGroup) => setWarn(g.max === 2 ? t("تقدر تختار اتنين بس كحد أقصى", "You can pick up to 2") : `${t("تقدر تختار", "You can pick up to")} ${g.max} ${t("بس كحد أقصى", "")}`.trim());
  const tap = (g: ModifierGroup, m: Modifier) => {
    const cur = { ...(picked[g.id] ?? {}) };
    const n = cur[m.id] ?? 0;
    const lim = limitOf(m);
    let next: Record<string, number> | null = null;
    if (g.max === 1 && lim === 1) next = n && !groupNeed(g) ? {} : { [m.id]: 1 };
    else if (lim === 1 && n) { delete cur[m.id]; next = cur; }
    else if (lim !== 0 && n >= lim) return setWarn(`${t("أقصى عدد من", "Max for")} ${nm(m.name)}: ${lim}`);
    else if (g.max > 0 && total(g.id) >= g.max) { if (g.max === 1) next = { [m.id]: 1 }; else return tooMany(g); }
    else { cur[m.id] = n + 1; next = cur; }
    setPicked((p) => ({ ...p, [g.id]: next! }));
    setLast({ g: g.id, n: Date.now() });
  };
  const less = (g: ModifierGroup, m: Modifier) => setPicked((p) => {
    const cur = { ...(p[g.id] ?? {}) };
    if ((cur[m.id] ?? 0) <= 1) delete cur[m.id]; else cur[m.id] -= 1;
    return { ...p, [g.id]: cur };
  });
  const chosen = itemGroups.flatMap((g) => Object.entries(picked[g.id] ?? {}).map(([id, q]) => ({ m: mods.find((x) => x.id === id)!, qty: q })).filter((x) => x.m));
  // الحد الأدنى (Saqr 2026-12-27): للمجموعة، ولكل خيار اتختار مهما كان نوعه (زي الكاشير)
  const short = (g: ModifierGroup) => total(g.id) < groupNeed(g) || Object.entries(picked[g.id] ?? {}).some(([id, q]) => q > 0 && q < (mods.find((m) => m.id === id)?.minQty ?? 0));
  const full = (g: ModifierGroup) => !short(g) && groupNeed(g) > 0 && (g.max > 0 ? total(g.id) >= g.max : true);
  const shown = (g: ModifierGroup) => mods.some((m) => m.groupId === g.id && !hidden?.has(m.id));
  const missing = itemGroups.filter(short);
  // لما مجموعة مطلوبة تكمل بينزل للمجموعة اللي لسه ناقصة بعدها
  useEffect(() => {
    if (!last) return;
    const k = itemGroups.findIndex((g) => g.id === last.g);
    const g = itemGroups[k];
    if (!g || !full(g)) return;
    const next = itemGroups.slice(k + 1).find((x) => shown(x) && short(x));
    const el = next ? refs.current[next.id] : null;
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 220);
  }, [last?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const unit = item ? unitPrice(item, chosen) : 0;
  const before = item && item.discount ? unitPrice({ ...item, discount: 0 }, chosen) : 0;
  const submit = () => {
    setTried(true);
    if (missing.length) { refs.current[missing[0].id]?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    onAdd(chosen, qty, notes.trim());
    for (const [id, n] of Object.entries(extra)) { const it = together?.find((x) => x.id === id); if (it && n > 0) for (let k = 0; k < n; k++) onQuick?.(it); }
  };
  const dir = lang === "en" ? "ltr" : "rtl";
  const photo = item ? photoOf(item) : null;
  const tog = (together ?? []).filter((x) => x.id !== item?.id).slice(0, 8);
  return (
    <Dialog open={!!item} onClose={onClose} size="lg" title={item ? nm(item.name) : ""}
      footer={
        <div className="grid w-full gap-2" dir={dir}>
          {missing.length ? <p className="text-center text-[12.5px] font-semibold text-muted">{t("كمّل باقي الاختيارات عشان تضيفه للسلة", "Complete the choices to add it to your cart")}</p> : null}
          <div className="flex w-full items-center gap-3">
            <Stepper qty={qty} onMinus={() => setQty((q) => Math.max(1, q - 1))} onPlus={() => setQty((q) => Math.min(50, q + 1))} t={t} />
            <button type="button" onClick={submit} className={cn("flex h-12 flex-1 items-center justify-between gap-2 rounded-2xl px-4 font-black transition-colors", missing.length ? "bg-surface-3 text-muted" : "bg-brass text-brass-ink shadow-sf")}>
              <span>{t("ضيف للسلة", "Add to cart")}</span>
              <span className="grid text-end leading-tight">
                {before ? <s className="num text-[11.5px] font-semibold opacity-70">{money(before * qty)}</s> : null}
                <span className="num text-[15px]">{money(unit * qty)}</span>
              </span>
            </button>
          </div>
        </div>
      }>
      <div className="relative grid gap-5" dir={dir}>
        {warn ? <div className="sticky top-0 z-10 -mb-3 flex items-center gap-2 rounded-xl bg-ink px-3 py-2.5 text-[13.5px] font-bold text-bg shadow-sf-lg" role="alert">⚠️ {warn}</div> : null}
        {photo ? <ItemImg src={photo} alt="" className="-mx-1 h-52 w-[calc(100%+8px)] max-w-none rounded-2xl object-cover" /> : null}
        {item && nm(item.description) ? <p className="-mt-2 text-[13.5px] leading-relaxed text-muted">{nm(item.description)}</p> : null}
        {item && tagsOf(item.tags).length ? <div className="-mt-1 flex flex-wrap gap-1.5">{tagsOf(item.tags).map((x) => <span key={x.id} className="rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] font-bold">{x.emoji} {x[lang === "en" ? "en" : "ar"]}</span>)}</div> : null}
        {itemGroups.map((g) => {
          const bad = tried && short(g);
          if (!shown(g)) return null;
          const list = mods.filter((m) => m.groupId === g.id && !hidden?.has(m.id));
          const pics = photoFor ? list.map((m) => photoFor(m)) : [];
          const tiles = pics.filter(Boolean).length >= Math.max(2, Math.ceil(list.length / 2));
          const need = groupNeed(g);
          const done = full(g);
          const sub = need && g.max > 1 && need === g.max ? `${t("اختار", "Pick")} ${g.max}` : g.max === 1 ? t("اختار 1", "Pick 1") : g.max > 1 ? `${t("اختار لحد", "Pick up to")} ${g.max}` : t("اختار من القائمة", "Choose from the list");
          return (
            <fieldset key={g.id} ref={(el) => { refs.current[g.id] = el; }} className={cn("-mx-2 scroll-mt-2 rounded-2xl p-2", bad && "bg-danger-soft/50 ring-2 ring-danger/40")}>
              <legend className="flex w-full items-start justify-between gap-2">
                <span className="grid">
                  <span className="text-[16px] font-black">{nm(g.name)}</span>
                  <span className={cn("text-[12.5px]", done ? "font-bold text-ok" : "text-muted")}>{done ? <span className="inline-flex items-center gap-1"><Check className="size-3.5" strokeWidth={3} />{t("تم", "Done")}</span> : sub}</span>
                </span>
                <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-bold", need ? (done ? "bg-ok/15 text-ok" : "bg-ink text-bg") : "bg-surface-2 text-muted")}>{need ? t("مطلوب", "Required") : t("اختياري", "Optional")}</span>
              </legend>
              {tiles ? (
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  {list.map((m, k) => {
                    const n = picked[g.id]?.[m.id] ?? 0;
                    const counter = limitOf(m) !== 1;
                    const p = m.price - (m.discount ?? 0);
                    const ph = pics[k];
                    return (
                      <div key={m.id} className="relative">
                        <button type="button" disabled={!m.available} onClick={() => tap(g, m)} aria-pressed={n > 0} className="grid w-full gap-1 text-start disabled:opacity-40">
                          <span className={cn("relative block aspect-square overflow-hidden rounded-2xl border-2 bg-surface-2 transition-colors", n ? "border-ink" : "border-transparent")}>
                            {ph ? <ItemImg src={ph} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><UtensilsCrossed className="size-6 text-faint" /></span>}
                            <span className={cn("num absolute start-1.5 top-1.5 grid size-5 place-items-center border-2 text-[11px] font-black", g.max === 1 && !counter ? "rounded-full" : "rounded-md", n ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}>
                              {n ? (counter ? n : <Check className="size-3.5" strokeWidth={3} />) : null}
                            </span>
                          </span>
                          <span className="line-clamp-2 text-[12.5px] font-semibold leading-snug">{nm(m.name)}{!m.available ? ` (${t("خلص", "sold out")})` : ""}</span>
                          {p ? <span className="num text-[11.5px] text-muted">+{money(p * Math.max(n, 1))}</span> : null}
                        </button>
                        {counter && n ? <button type="button" aria-label={t("شيل واحد", "Remove one")} onClick={() => less(g, m)} className="absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-surface text-[16px] font-bold shadow-sf">−</button> : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2 divide-y divide-line">
                  {list.map((m) => {
                    const n = picked[g.id]?.[m.id] ?? 0;
                    const counter = limitOf(m) !== 1;
                    const p = m.price - (m.discount ?? 0);
                    const round = g.max === 1 && !counter;
                    return (
                      <div key={m.id} className="flex min-h-[54px] items-center gap-3 py-1.5">
                        <button type="button" disabled={!m.available} onClick={() => tap(g, m)} aria-pressed={n > 0} className="flex min-h-11 flex-1 items-center gap-3 text-start disabled:opacity-40">
                          <span className="flex-1 text-[14.5px] font-semibold">{nm(m.name)}{!m.available ? ` (${t("خلص", "sold out")})` : ""}</span>
                          {p ? <span className="num text-[13px] text-muted">+{money(p * Math.max(n, 1))}</span> : null}
                          {counter ? null : (
                            <span className={cn("grid size-6 shrink-0 place-items-center border-2", round ? "rounded-full" : "rounded-md", n ? "border-ink bg-ink text-bg" : "border-line-strong")}>
                              {n ? (round ? <span className="size-2.5 rounded-full bg-bg" /> : <Check className="size-4" strokeWidth={3} />) : null}
                            </span>
                          )}
                        </button>
                        {counter ? (
                          n ? (
                            <span className="flex shrink-0 items-center gap-1 rounded-full border border-line p-0.5">
                              <button type="button" aria-label={t("شيل واحد", "Remove one")} onClick={() => less(g, m)} className="grid size-8 place-items-center rounded-full"><Minus className="size-4" /></button>
                              <span className="num w-5 text-center text-[14px] font-black">{n}</span>
                              <button type="button" aria-label={t("زوّد", "More")} onClick={() => tap(g, m)} className="grid size-8 place-items-center rounded-full"><Plus className="size-4" /></button>
                            </span>
                          ) : <button type="button" disabled={!m.available} aria-label={t("ضيف", "Add")} onClick={() => tap(g, m)} className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-brass-text disabled:opacity-40"><Plus className="size-4" strokeWidth={2.6} /></button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </fieldset>
          );
        })}
        {tog.length && onQuick ? (
          <section className="-mx-5 grid gap-2 bg-surface-2/80 px-5 py-4">
            <span className="grid"><span className="text-[16px] font-black">{t("بيتطلب معاه", "Often ordered together")}</span><span className="text-[12.5px] text-muted">{t("عادةً الزباين بيطلبوا الأصناف دي كمان", "Customers usually add these too")}</span></span>
            <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5">
              {tog.map((x) => {
                const n = extra[x.id] ?? 0;
                const ph = photoOf(x);
                return (
                  <div key={x.id} className="grid w-24 shrink-0 gap-1">
                    <span className="relative block aspect-square overflow-hidden rounded-2xl bg-surface">
                      {ph ? <ItemImg src={ph} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><ShoppingBag className="size-6 text-faint" /></span>}
                      <button type="button" aria-label={t("ضيف", "Add")} onClick={() => setExtra((e) => ({ ...e, [x.id]: Math.min(20, (e[x.id] ?? 0) + 1) }))}
                        className={cn("num absolute bottom-1.5 end-1.5 grid h-8 min-w-8 place-items-center rounded-full px-1.5 text-[13px] font-black shadow-sf", n ? "bg-brass text-brass-ink" : "bg-surface text-brass-text")}>{n || <Plus className="size-4" strokeWidth={2.6} />}</button>
                      {n ? <button type="button" aria-label={t("شيل واحد", "Remove one")} onClick={() => setExtra((e) => ({ ...e, [x.id]: Math.max(0, (e[x.id] ?? 0) - 1) }))} className="absolute start-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-surface text-[16px] font-bold shadow-sf">−</button> : null}
                    </span>
                    <span className="line-clamp-1 text-[12px] font-bold">{nm(x.name)}</span>
                    <span className="num text-[11.5px] text-muted">{money(x.price - (x.discount ?? 0))}</span>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}
        {noteOpen || notes ? (
          <Textarea label={t("ملاحظة على الصنف (اختياري)", "Note for this item (optional)")} value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 200))} className="min-h-16" autoFocus={noteOpen && !notes} />
        ) : (
          <button type="button" onClick={() => setNoteOpen(true)} className="flex min-h-11 items-center justify-between gap-2 border-y border-line text-start">
            <span className="flex items-center gap-2 text-[14px] font-semibold"><MessageCircle className="size-4 text-muted" />{t("عندك طلبات خاصة؟", "Any special requests?")}</span>
            <span className="text-[13px] font-bold text-brass-text underline underline-offset-4">{t("ضيف ملاحظة", "Add a note")}</span>
          </button>
        )}
      </div>
    </Dialog>
  );
}

function Stepper({ qty, onMinus, onPlus, t, trash }: { qty: number; onMinus: () => void; onPlus: () => void; t: T; trash?: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full border border-line p-1">
      <button type="button" aria-label={trash ? t("شيل", "Remove") : t("قلل", "Less")} onClick={onMinus} className="grid size-8 place-items-center rounded-full bg-surface-2">{trash ? <Trash2 className="size-4 text-danger" /> : <Minus className="size-4" />}</button>
      <span className="num w-7 text-center font-black">{qty}</span>
      <button type="button" aria-label={t("زوّد", "More")} onClick={onPlus} className="grid size-8 place-items-center rounded-full bg-surface-2"><Plus className="size-4" /></button>
    </span>
  );
}

const KIND_ICON: Record<AddrKind, typeof Home> = { home: Home, work: Briefcase, apt: Building2, other: MapPin };

/** توصيل (العناوين المحفوظة + عنوان جديد) أو استلام (الفروع من الأقرب، والفرع اللي ناقصه صنف من السلة بالأحمر) */
function WherePanel({ shop, t, lang, money, mode, setMode, addrs, setAddrs, addrId, setAddrId, pickBranch, setPickBranch, lines, here, onHere, me, onBackToCart }: {
  shop: Shop; t: T; lang: Lang; money: (u: number) => string; mode: Mode; setMode: (m: Mode) => void; addrs: Addr[]; setAddrs: (a: Addr[]) => void; addrId: string; setAddrId: (id: string) => void;
  pickBranch: string; setPickBranch: (id: string) => void; lines: LiveLine[]; here: LatLng | null; onHere: (p: LatLng) => void; me: { name: string; phone: string }; onBackToCart?: () => void;
}) {
  const o = shop.online;
  const nm = (n: unknown) => nmL(n, lang);
  const [editing, setEditing] = useState<Addr | null>(null);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const tills = shop.branches.filter((b) => !b.isCentral);
  const sorted = byDistance(shop, tills, here);
  const missingAt = (branchId: string) => {
    const m = shopMenu(shop, "takeaway", branchId);
    return lines.filter((l) => !m.items.some((i) => i.id === l.item.id && i.available));
  };
  const near = () => { setBusy(true); setDenied(false); locate((p) => { setBusy(false); if (p) onHere(p); else setDenied(true); }, true); };
  useEffect(() => { if (!addrs.length && mode === "delivery") setEditing({ ...blankAddr(), name: "", phone: "" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid gap-4">
      {o.delivery && o.takeaway ? (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("نوع الطلب", "Order type")}>
          {([["delivery", t("توصيل", "Delivery"), Bike], ["takeaway", t("استلام من الفرع", "Pickup"), Store]] as const).map(([v, label, Icon]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
              className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border text-[15px] font-bold transition-colors", mode === v ? "border-brass bg-brass/15 text-ink" : "border-line bg-surface-2 text-muted")}>
              <Icon className="size-5" />{label}
            </button>
          ))}
        </div>
      ) : null}

      {mode === "delivery" ? (
        editing ? (
          <AddrForm shop={shop} t={t} lang={lang} money={money} value={editing} me={me} onCancel={addrs.length ? () => setEditing(null) : undefined}
            onSave={(a) => { const list = addrs.some((x) => x.id === a.id) ? addrs.map((x) => (x.id === a.id ? a : x)) : [a, ...addrs]; setAddrs(list); setAddrId(a.id); setEditing(null); }} />
        ) : (
          <div className="grid gap-2">
            {addrs.map((a) => {
              const z = shop.zones.find((x) => x.id === a.zoneId);
              const Icon = KIND_ICON[a.kind];
              const on = a.id === addrId;
              return (
                <div key={a.id} className={cn("flex items-center gap-3 rounded-2xl border p-3", on ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                  <button type="button" role="radio" aria-checked={on} onClick={() => setAddrId(a.id)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", on ? "bg-brass text-brass-ink" : "bg-surface-2")}><Icon className="size-5" /></span>
                    <span className="min-w-0">
                      <span className="block font-bold">{addrTitle(a, lang)} <span className="text-[12.5px] font-semibold text-muted">· {nm(z?.name)}</span></span>
                      <span className="block truncate text-[12.5px] text-muted">{[a.street, a.building && `${t("عمارة", "Bldg")} ${a.building}`, a.floor && `${t("دور", "Fl.")} ${a.floor}`].filter(Boolean).join("، ")}</span>
                      {z ? <span className="block text-[12px] text-muted">{t("التوصيل", "Delivery")} {money(z.fee)}{z.etaMax ? ` · ${z.etaMin}-${z.etaMax} ${t("دقيقة", "min")}` : ""}{a.spot ? " · 📍" : ""}</span> : null}
                    </span>
                  </button>
                  <button type="button" aria-label={t("عدّل", "Edit")} onClick={() => setEditing(a)} className="grid size-9 shrink-0 place-items-center rounded-full border border-line"><Pencil className="size-4" /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => setEditing(blankAddr())} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-[14px] font-bold"><Plus className="size-4" />{t("عنوان جديد", "New address")}</button>
          </div>
        )
      ) : (
        <div className="grid gap-2">
          {tills.length > 1 ? (
            <Button variant="secondary" icon={<LocateFixed />} loading={busy} onClick={near}>{here ? t("رتبتلك الفروع من الأقرب", "Sorted nearest first") : t("رتّب الفروع من الأقرب لموقعي", "Sort branches by distance")}</Button>
          ) : null}
          {denied ? <p className="text-[12.5px] text-muted">{t("مقدرناش نوصل لموقعك، اختار الفرع من القائمة.", "We couldn't get your location, pick a branch below.")}</p> : null}
          {sorted.map((b) => {
            const miss = lines.length ? missingAt(b.id) : [];
            const open = isOpenNow(b);
            const on = b.id === pickBranch;
            const bad = miss.length > 0;
            return (
              <button key={b.id} type="button" role="radio" aria-checked={on} disabled={bad} onClick={() => setPickBranch(b.id)}
                className={cn("grid gap-1 rounded-2xl border p-3 text-start", bad ? "border-danger/50 bg-danger-soft/40" : on ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                <span className="flex items-center gap-2">
                  <Store className="size-4 shrink-0" />
                  <span className="flex-1 font-bold">{nm(b.name)}</span>
                  {b.km != null ? <span className="num text-[12.5px] font-semibold text-muted">{b.km} {t("كم", "km")}</span> : null}
                  <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-bold", open ? "bg-ok/15 text-ok" : "bg-surface-2 text-muted")}>{open ? t("مفتوح", "Open") : t("مقفول", "Closed")}</span>
                  {on && !bad ? <Check className="size-5 text-brass" /> : null}
                </span>
                {(() => { const st = branchState(b, lang); return st.line ? <span className={cn("text-[12px] font-semibold", st.open ? "text-ok" : "text-danger")}>{st.line}</span> : null; })()}
                {nm(b.address) ? <span className="text-[12.5px] text-muted">{nm(b.address)}</span> : null}
                {b.phone ? <span className="num text-[12.5px] text-muted" dir="ltr">{b.phone}</span> : null}
                {bad ? <span className="text-[12.5px] font-semibold text-danger">{t("مش متاح هنا:", "Not available here:")} {miss.map((l) => nm(l.item.name)).join("، ")}</span> : null}
              </button>
            );
          })}
          {onBackToCart && sorted.some((b) => b.id === pickBranch && missingAt(b.id).length) ? (
            <Button variant="secondary" onClick={onBackToCart}>{t("ارجع للسلة وعدّل", "Back to cart")}</Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AddrForm({ shop, t, lang, money, value, me, onSave, onCancel }: { shop: Shop; t: T; lang: Lang; money: (u: number) => string; value: Addr; me: { name: string; phone: string }; onSave: (a: Addr) => void; onCancel?: () => void }) {
  const nm = (n: unknown) => nmL(n, lang);
  const [a, setA] = useState<Addr>(value);
  const [other, setOther] = useState(!!(value.name || value.phone));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [geo, setGeo] = useState<"" | "out" | "denied">("");
  const put = (p: Partial<Addr>) => setA((x) => ({ ...x, ...p }));
  const drawn = shop.zones.filter((z) => z.geometry);
  const pin = () => {
    setBusy(true);
    setGeo("");
    locate((p) => {
      setBusy(false);
      if (!p) return setGeo("denied");
      const z = drawn.length ? zoneFor(p, drawn.map((x) => ({ ...x, active: true, hours: null, geometry: x.geometry ?? null }))) : null;
      put({ spot: p, ...(z ? { zoneId: z.id } : {}) });
      if (drawn.length && !z) setGeo("out");
    }, true);
  };
  // اللوكيشن مطلوب مع كل عنوان (Saqr 2026-12-26)، إلا لو المتصفح رافض يدّي الموقع
  const spotMissing = !a.spot && geo !== "denied";
  const save = () => { setTried(true); if (addrOk(a) && !spotMissing && (!other || !a.phone.trim() || egPhone(a.phone))) onSave(other ? a : { ...a, name: "", phone: "" }); };
  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("نوع العنوان", "Address type")}>
        {ADDR_KINDS.map((k) => {
          const Icon = KIND_ICON[k.kind];
          return (
            <button key={k.kind} type="button" role="radio" aria-checked={a.kind === k.kind} onClick={() => put({ kind: k.kind })}
              className={cn("inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-bold", a.kind === k.kind ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>
              <Icon className="size-4" />{k[lang]}
            </button>
          );
        })}
      </div>
      {a.kind === "other" ? <Input label={t("اسم العنوان", "Address name")} value={a.label} onChange={(e) => put({ label: e.target.value.slice(0, 30) })} placeholder={t("بيت أهلي، الجيم…", "Parents, gym…")} /> : null}
      <div className={cn("grid gap-1.5 rounded-2xl border p-2.5", a.spot ? "border-ok/40 bg-ok/10" : tried && spotMissing ? "border-danger bg-danger-soft/40" : "border-brass bg-brass-soft")}>
        <p className="text-[13px] font-bold">{t("📍 لازم تحدد لوكيشن الاستلام بالظبط وانت واقف في العنوان، عشان المندوب يوصلك على طول.", "📍 Set the exact drop-off location while you're at the address, so the driver finds you.")}</p>
        <Button variant={a.spot ? "secondary" : "primary"} icon={<LocateFixed />} loading={busy} onClick={pin}>{a.spot ? t("حدد موقعي تاني", "Update my location") : t("حدد موقعي على الخريطة", "Use my location")}</Button>
        {tried && spotMissing ? <p className="text-[12.5px] font-bold text-danger">{t("حدد اللوكيشن الأول", "Set the location first")}</p> : null}
      </div>
      {a.spot ? <p className="text-[12.5px] text-muted">📍 {t("اللوكيشن اتحفظ مع العنوان، والمندوب هيفتحه على الخريطة.", "Location saved with the address, the driver opens it on the map.")}</p> : null}
      {geo === "out" ? <p className="text-[12.5px] font-semibold text-danger">{t("موقعك برا مناطق التوصيل. اختار أقرب منطقة أو اطلب استلام.", "You're outside our delivery areas. Pick the nearest area or choose pickup.")}</p> : null}
      {geo === "denied" ? <p className="text-[12.5px] text-muted">{t("اسمح للمتصفح بالموقع أو اختار المنطقة.", "Allow location access or pick your area.")}</p> : null}
      <label className="grid gap-1 text-[13px] font-semibold text-ink-2">
        {t("المنطقة", "Area")}
        <select value={a.zoneId} onChange={(e) => put({ zoneId: e.target.value })} className={cn("h-12 rounded-2xl border bg-surface-2 px-3 text-[15px] font-semibold text-ink", tried && !a.zoneId ? "border-danger" : "border-line")}>
          <option value="">{t("اختار المنطقة…", "Choose area…")}</option>
          {shop.zones.map((z) => <option key={z.id} value={z.id}>{nm(z.name)} · {money(z.fee)}</option>)}
        </select>
      </label>
      <Input label={t("الشارع", "Street")} value={a.street} onChange={(e) => put({ street: e.target.value.slice(0, 90) })} autoComplete="address-line1" error={tried && !a.street.trim() ? t("مطلوب", "Required") : undefined} />
      <div className="grid grid-cols-3 gap-2">
        <Input label={a.kind === "work" ? t("المبنى", "Building") : t("عمارة/فيلا", "Building")} value={a.building} onChange={(e) => put({ building: e.target.value.slice(0, 20) })} error={tried && !a.building.trim() ? t("مطلوب", "Required") : undefined} />
        <Input label={t("الدور", "Floor")} value={a.floor} onChange={(e) => put({ floor: e.target.value.slice(0, 10) })} />
        <Input label={a.kind === "work" ? t("مكتب", "Office") : t("شقة", "Apt")} value={a.apt} onChange={(e) => put({ apt: e.target.value.slice(0, 10) })} />
      </div>
      <Input label={t("علامة مميزة (اختياري)", "Landmark (optional)")} value={a.landmark} onChange={(e) => put({ landmark: e.target.value.slice(0, 80) })} />
      <label className="flex items-center gap-2 text-[13.5px] font-semibold">
        <input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} className="size-5 accent-[var(--sf-brass)]" />
        {t("حد تاني هيستلم الطلب", "Someone else will receive it")}
      </label>
      {other ? (
        <div className="grid grid-cols-2 gap-2">
          <Input label={t("اسم المستلم", "Receiver name")} value={a.name} placeholder={me.name} onChange={(e) => put({ name: e.target.value.slice(0, 40) })} />
          <Input label={t("موبايله", "Receiver phone")} value={a.phone} inputMode="tel" dir="ltr" onChange={(e) => put({ phone: e.target.value.slice(0, 16) })} error={tried && a.phone.trim() && !egPhone(a.phone) ? t("رقم مش صحيح", "Invalid") : undefined} />
        </div>
      ) : null}
      <div className="flex gap-2">
        {onCancel ? <Button variant="ghost" onClick={onCancel}>{t("رجوع", "Back")}</Button> : null}
        <Button className="flex-1" onClick={save}>{t("احفظ العنوان", "Save address")}</Button>
      </div>
    </div>
  );
}

/** السلة ← هتستلم إزاي ← التأكيد */
function Checkout(p: {
  step: null | "cart" | "where" | "confirm"; setStep: (s: null | "cart" | "where" | "confirm") => void; shop: Shop; slug: string; t: T; lang: Lang; money: (u: number) => string;
  mode: Mode; setMode: (m: Mode) => void; addrs: Addr[]; setAddrs: (a: Addr[]) => void; addr: Addr | null; addrId: string; setAddrId: (id: string) => void;
  pickBranch: string; setPickBranch: (id: string) => void; branchId: string | null; lines: LiveLine[]; setCart: (f: (c: Line[]) => Line[]) => void; sub: number; menu: Menu; onPick: (i: MenuItem) => void;
  here: LatLng | null; onHere: (p: LatLng) => void; me: { name: string; phone: string };
  onPlace: (input: Parameters<typeof placeOnline>[2], me: { name: string; phone: string }) => Promise<void>;
  dine: Dine | null;
  /** وقت التوصيل/التجهيز المتوقع: بيظهر في السلة مش في المنيو (Saqr 2026-12-26) */
  eta?: string;
  cartAds?: ShopAd[]; onAd?: (a: ShopAd) => void;
  account?: Account;
  group?: { panel: ReactNode; member: boolean; host: string; isHost: boolean; lock: () => Promise<boolean> };
}) {
  const { step, setStep, shop, t, lang, money, mode, addr, branchId, lines, setCart, sub, menu } = p;
  // اعتماد السلة بيطلب تسجيل الدخول لو الدخول بجيميل/فيسبوك شغال (Saqr 2026-12-26)
  const needLogin = !!p.account?.on && !p.account.acct;
  const o = shop.online;
  const nm = (n: unknown) => nmL(n, lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const branch = shop.branches.find((b) => b.id === branchId) ?? null;
  const zone = mode === "delivery" ? shop.zones.find((z) => z.id === addr?.zoneId) ?? null : null;
  const fee = mode === "delivery" ? zoneFeeFor(zone, sub) : 0;
  const minOrder = Math.max(major(o.minOrder || 0), mode === "delivery" ? zone?.minOrder ?? 0 : 0);
  const short = minOrder > 0 && sub < minOrder;
  const gone = lines.filter((l) => l.gone);
  const setQty = (key: string, d: number) => setCart((c) => c.flatMap((l) => (l.key !== key ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(50, l.qty + d) }])));

  // «يطلب عادة» (Saqr 2026-12-26): اللي الزباين بيطلبوه عادة مع اللي في السلة (من المبيعات)، وبعدين اللي المطعم اختاره،
  // وإلا أصناف رخيصة من فئات مش في السلة
  const { st } = useContext(StatsCtx);
  const upsell = useMemo(() => {
    const inCart = new Set(lines.map((l) => l.item.id));
    const cats = new Set(lines.map((l) => l.item.categoryId));
    const pool = menu.items.filter((i) => i.available && !inCart.has(i.id));
    const byId = new Map(pool.map((i) => [i.id, i]));
    const usual = usuallyWith(st, [...inCart]).flatMap((id) => byId.get(id) ?? []);
    const rest = o.upsellIds?.length ? pool.filter((i) => o.upsellIds!.includes(i.id)) : pool.filter((i) => !cats.has(i.categoryId)).sort((a, b) => a.price - b.price);
    const seen = new Set(usual.map((i) => i.id));
    return [...usual, ...rest.filter((i) => !seen.has(i.id))].slice(0, 8);
  }, [lines, menu, o.upsellIds, st]);

  const [name, setName] = useState(p.me.name);
  const [phone, setPhone] = useState(p.me.phone);
  useEffect(() => { if (step === "confirm") { setName((n) => n || p.me.name); setPhone((x) => x || p.me.phone); } }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [when, setWhen] = useState<"now" | string>("now");
  const slots = useMemo(() => laterSlots(branch), [branch, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const openNow = isOpenNow(branch);
  const dine = p.dine;
  // الفرع المقفول (مواعيد أو إيقاف) ما بيقبلش طلبات خالص، ولا حتى بمعاد بعدين (Saqr 2026-12-30)
  const bNow = branchState(branch, lang);
  const shut = !dine && (!openNow || !bNow.open);
  const shutMsg = shut ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-center text-[13.5px] font-bold text-danger" role="alert">{t("الفرع مقفول دلوقتي ومش بيستقبل طلبات", "The branch is closed and not taking orders")}{bNow.line ? ` · ${bNow.line}` : ""}</p> : null;
  const dinePay = dineOf(o).pay;
  // طرق الدفع والتحقق (Saqr 12-27): لما تتحفظ بتحدد كل طريقة لأنهي نوع طلب وأنهي فرع
  const pay = o.payM ? payFor(o, branchId, dine ? "dine" : mode === "delivery" ? "delivery" : "takeaway") : dine ? (dinePay.cash || dinePay.card || hasTransfer(dinePay) ? dinePay : { ...dinePay, cash: true }) : payOf(o, branchId);
  const payOpts: { v: PayPick; label: string; sub: string; Icon: typeof Banknote }[] = [
    ...(pay.cash ? [{ v: "cash" as const, label: dine ? t("كاش عند الكاشير", "Cash at the cashier") : t("كاش عند الاستلام", "Cash on delivery"), sub: dine ? t("ادفع لما تستلم طلبك", "Pay when you get your order") : mode === "delivery" ? t("للمندوب", "To the driver") : t("في الفرع", "At the branch"), Icon: Banknote }] : []),
    ...(pay.card ? [{ v: "card" as const, label: dine ? t("كارت عند الكاشير", "Card at the cashier") : t("كارت عند الاستلام", "Card on delivery"), sub: dine ? t("مكنة الفيزا عند الكاشير", "Card machine at the cashier") : mode === "delivery" ? t("مكنة مع المندوب", "Driver brings a card machine") : t("في الفرع", "At the branch"), Icon: CreditCard }] : []),
    ...(hasTransfer(pay) ? [{ v: "wallet" as const, label: t("تحويل (إنستاباي / محفظة)", "Transfer (InstaPay / wallet)"), sub: [pay.instaLink || pay.walletNo ? "InstaPay" : "", pay.vfNo || pay.vfLink ? "Vodafone Cash" : "", pay.walletNo && !pay.instaLink ? pay.walletNo : ""].filter(Boolean).join(" · "), Icon: Wallet }] : []),
  ];
  const [payment, setPayment] = useState<PayPick>("cash");
  useEffect(() => { if (payment !== "staff" && !payOpts.some((x) => x.v === payment) && payOpts[0]) setPayment(payOpts[0].v); }, [branchId, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [coupon, setCoupon] = useState("");
  const [note, setNote] = useState("");
  const [showOrder, setShowOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const phoneOk = !!egPhone(phone);
  // سعر الموظف (Saqr 2026-12-26): رقم موظف شغال = خصمه ووجبة الوردية زي الكاشير، و«على حسابي» لحد الليمت الشهري
  const repo = useRepo();
  const [staff, setStaff] = useState<StaffDeal | null>(null);
  const pk = phoneKey(phone);
  useEffect(() => {
    if (pk.length < 10 || dine) { setStaff(null); return; }
    let on = true;
    const id = setTimeout(() => { void staffPriceFor(repo, shop.restaurant.slug, phone).then((d) => on && setStaff(d)); }, 400);
    return () => { on = false; clearTimeout(id); };
  }, [pk, repo, shop.restaurant.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const sp = useMemo(() => (!staff ? null : staffPrice(
    lines.filter((l) => !l.gone).map((l) => ({ catId: l.item.categoryId ?? null, gross: unitPrice(l.item, l.mods) * l.qty })),
    // وجبة الوردية من الكاشير بس، لأنها للموظف وهو في الوردية جوه الفرع (Saqr 22:03): الموقع بيدّي الخصم بس
    { on: true, pct: staff.pct, allCats: staff.allCats, catIds: staff.catIds, limit: staff.limit, meal: 0 },
    0,
  )), [staff, lines]);
  const off = sp ? sp.meal + sp.discount : 0;
  const total = Math.max(0, sub - off) + fee;
  const staffLeft = staff && staff.limit > 0 ? Math.max(0, staff.limit - staff.monthUsed) : null;
  const staffOk = !!staff && (staffLeft == null || total <= staffLeft);
  useEffect(() => { if (payment === "staff" && !staffOk) setPayment(payOpts[0]?.v ?? "cash"); }, [staffOk]); // eslint-disable-line react-hooks/exhaustive-deps
  const hello = useHello(p.slug, phone);
  useEffect(() => { if (hello?.known && hello.firstName && !name.trim()) setName(hello.firstName); }, [hello]); // eslint-disable-line react-hooks/exhaustive-deps
  const whereOk = mode === "delivery" ? !!addr && addrOk(addr) && !!zone : !!branch && !gone.length;
  // واتساب المطعم من إعدادات الدفع: أول ضغطة على زرار التحويل بتبعتله تفاصيل الطلب، والتانية بتفتح الرابط
  const waNo = (() => { const d = (pay.waNo ?? "").replace(/\D/g, ""); return d ? (d.startsWith("0") ? `2${d}` : d) : ""; })();
  const [waSent, setWaSent] = useState<string[]>([]);
  const waStep = (k: string) => !!waNo && !waSent.includes(k);
  const transferTap = (k: string, label: string, link?: string) => {
    if (waNo && !waSent.includes(k)) {
      const items = lines.filter((l) => !l.gone).map((l) => `• ${l.qty}× ${nmL(l.item.name, "ar")}${l.mods.length ? ` (${l.mods.map((x) => nmL(x.m.name, "ar")).join("، ")})` : ""}`).join("\n");
      const where = mode === "delivery" && addr ? `توصيل: ${addrText(addr).address}` : `استلام من ${nmL(branch?.name, "ar")}`;
      openWhatsApp([`طلب أونلاين بانتظار تأكيد التحويل`, `الاسم: ${name.trim()}`, `الموبايل: ${phone.trim()}`, where, items, `الإجمالي: ${money(total)}`, `طريقة الدفع: ${label}`].filter(Boolean).join("\n"), waNo);
      setWaSent((x) => [...x, k]);
      return;
    }
    if (link?.trim()) window.open(link.trim(), "_blank", "noopener");
  };
  // صورة وصل التحويل: لازم تترفع قبل تأكيد الطلب (Saqr 2026-12-18)
  const [receipt, setReceipt] = useState("");
  const [receiptBusy, setReceiptBusy] = useState(false);
  const pickReceipt = async (f: File | undefined) => {
    if (!f) return;
    setReceiptBusy(true);
    try {
      let url = await fileToDataUrl(f, 1200, 0.62);
      if (url.length > RECEIPT_MAX) url = await fileToDataUrl(f, 900, 0.5);
      setReceipt(url.length <= RECEIPT_MAX ? url : "");
      if (url.length > RECEIPT_MAX) setError(t("الصورة كبيرة، جرّب صورة تانية", "The image is too large, try another one"));
    } catch {
      setError(t("مش قادرين نقرا الصورة، جرّب تاني", "Couldn't read the image, try again"));
    } finally {
      setReceiptBusy(false);
    }
  };
  // خانة رقم التحويل اتشالت (Saqr 2026-12-26 20:04): صورة الوصل اختيارية، والكاشير بيطابق رقم الزبون والمبلغ
  // صفحة متابعة الطلب بتتحمّل من دلوقتي عشان بعد التأكيد تفتح على طول
  useEffect(() => {
    if (step === "confirm") void import("@/modules/guest/TrackPage").catch(() => undefined);
  }, [step]);

  const send = async () => {
    setTried(true);
    setError(null);
    if (!lines.length || short || gone.length) return;
    if (!name.trim() || !phoneOk) return setError(t("اكتب اسمك ورقم موبايل صحيح", "Enter your name and a valid mobile number"));
    if (!whereOk) return setStep("where");
    if (shut) return setError(t("الفرع مقفول دلوقتي ومش بيستقبل طلبات", "The branch is closed and not taking orders"));
    const bits = [
      !dine && when !== "now" ? `⏰ مطلوب الساعة ${slotLabel(when, "ar")}` : "",
      payment === "wallet" ? `💳 دفع بتحويل${receipt ? " (الزبون رفع صورة الوصل)" : ""}` : dine && payment === "card" ? "💳 كارت عند الكاشير" : "",
      sp ? `💼 سعر موظف${sp.meal ? ` (وجبة ${major(sp.meal)})` : ""}${sp.discount ? ` (خصم ${staff?.pct}%)` : ""}` : "",
      payment === "staff" ? "💼 على حساب الموظف (من الراتب): الكاشير يبعتله طلب موافقة على موبايله، أو يوافق بالرقم السري عند الكاشير" : "",
      note.trim(),
    ].filter(Boolean);
    setBusy(true);
    try {
      const at = mode === "delivery" && addr ? addrText(addr) : null;
      await p.onPlace({
        mode, customer: { name: name.trim(), phone: phone.trim() }, branchId,
        address: at && addr ? { zoneId: addr.zoneId, address: at.address, notes: at.notes } : null,
        lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })),
        note: (dine ? dineNote(dine.table, bits.join(" · ")) : bits.join(" · ")).slice(0, 300), payment: payment === "card" ? "card" : "cash", coupon: coupon.trim(), total, receipt: payment === "wallet" ? receipt : undefined,
      }, { name: name.trim(), phone: phone.trim() });
    } catch (e) {
      setError(placeError(e));
    } finally {
      setBusy(false);
    }
  };

  const Back = lang === "en" ? ArrowLeft : ArrowRight;
  const title = step === "cart" ? t("سلتك", "Your cart") : step === "where" ? t("هتستلم إزاي؟", "Delivery or pickup?") : t("تأكيد الطلب", "Confirm order");
  const steps = (dine ? ["cart", "confirm"] : ["cart", "where", "confirm"]) as readonly ("cart" | "where" | "confirm")[];
  const at = step ? steps.indexOf(step) : 0;
  const footer = step === "cart" ? (
    <div className="grid w-full gap-2" dir={dir}>
      {gone.length ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-semibold text-danger">{t("شيل الأصناف اللي بالأحمر، مش متاحة في الفرع ده", "Remove the items in red, they're not available at this branch")}</p> : null}
      {short ? <p className="text-[13px] font-semibold text-danger">{t("أقل طلب", "Minimum order")} {money(minOrder)}</p> : null}
      {p.group?.member ? (
        <p className="rounded-2xl bg-ok-soft px-3 py-3 text-center text-[14px] font-bold text-ok">{t(`طلبك بيوصل لـ ${p.group.host || "صاحب الطلب"} أول بأول، وهو اللي بيأكد الطلب`, `Your items reach ${p.group.host || "the host"} live; they place the order`)}</p>
      ) : needLogin && lines.length ? (
        <div className="grid gap-1.5 rounded-2xl border border-brass/40 bg-brass/10 p-3">
          <p className="text-[13.5px] font-black">{t("سجّل دخولك عشان تكمّل طلبك", "Sign in to continue your order")}</p>
          <p className="text-[12px] text-muted">{t("سلتك محفوظة، وبترجعلك بعد الدخول", "Your cart is kept and waits for you after signing in")}</p>
          <SignInButtons t={t} account={p.account!} />
        </div>
      ) : (
        <>{shutMsg}<Button size="lg" disabled={!lines.length || !!gone.length || short || shut} onClick={async () => { if (p.group?.isHost && !(await p.group.lock())) return; setStep(whereOk || dine ? "confirm" : "where"); }} data-next>
          {t("متابعة", "Continue")} · <span className="num">{money(sub)}</span>
        </Button></>
      )}
    </div>
  ) : step === "where" ? (
    <div className="flex w-full gap-2" dir={dir}>
      <Button variant="ghost" icon={<Back />} onClick={() => setStep("cart")}>{t("السلة", "Cart")}</Button>
      <Button size="lg" className="flex-1" disabled={!whereOk || shut} onClick={() => setStep("confirm")} data-next>{t("متابعة", "Continue")}</Button>
    </div>
  ) : (
    <div className="grid w-full gap-2" dir={dir}>
      {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-semibold text-danger" role="alert">{error}</p> : shutMsg}
      <div className="flex gap-2">
        <Button variant="ghost" icon={<Back />} onClick={() => setStep(dine ? "cart" : "where")}>{t("رجوع", "Back")}</Button>
        {dine && dineFlow(dineOf(o)) === "show" ? (
          <Button size="lg" className="flex-1" onClick={() => setShowOrder(true)} disabled={!lines.length || !!gone.length} data-place>
            {t("اطلب من الكاشير", "Order at the cashier")} · <span className="num">{money(total)}</span>
          </Button>
        ) : (
          <Button size="lg" className="flex-1" onClick={send} loading={busy} disabled={!lines.length || short || !!gone.length || receiptBusy || shut} data-place>
            {dine ? (dineFlow(dineOf(o)) === "waiter" ? t("نادي الجرسون", "Call the waiter") : t("ابعت الطلب للكاشير", "Send to the cashier")) : t("أكّد الطلب", "Place order")} · <span className="num">{money(total)}</span>
          </Button>
        )}
      </div>
    </div>
  );

  // «اطلب من الكاشير» (Saqr 12-27): الطلب ما بيتبعتش، الزبون بيعرض الشاشة دي على الكاشير
  const showSheet = (
    <Dialog open={showOrder} onClose={() => setShowOrder(false)} size="lg" title={t("اعرض الطلب ده على الكاشير", "Show this order to the cashier")}>
      <div className="grid gap-3" dir={dir}>
        {dine?.table ? <p className="text-[15px] font-black">{t("ترابيزة", "Table")} <span className="num">{dine.table}</span></p> : null}
        <ul className="grid gap-2">
          {lines.filter((l) => !l.gone).map((l) => (
            <li key={l.key} className="grid gap-0.5 rounded-xl border border-line p-3">
              <span className="flex items-center gap-2 text-[17px] font-black"><span className="num">{l.qty}×</span>{nm(l.item.name)}</span>
              {l.mods.length ? <span className="text-[14px] text-muted">{l.mods.map((x) => `${x.qty > 1 ? `${x.qty}× ` : ""}${nm(x.m.name)}`).join("، ")}</span> : null}
              {l.notes ? <span className="text-[13.5px] text-muted">📝 {l.notes}</span> : null}
            </li>
          ))}
        </ul>
        <p className="flex items-center justify-between rounded-xl bg-surface-2 p-3 text-[18px] font-black"><span>{t("الإجمالي", "Total")}</span><span className="num">{money(total)}</span></p>
      </div>
    </Dialog>
  );
  return (
    <>
    {showSheet}
    <Dialog open={!!step} onClose={() => setStep(null)} size="lg" title={title} footer={footer}>
      <div className="grid gap-4" dir={dir}>
        <ol className={cn("grid gap-1.5", dine ? "grid-cols-2" : "grid-cols-3")} aria-label={t("الخطوات", "Steps")}>
          {steps.map((s, i) => <li key={s} className={cn("h-1.5 rounded-full", i <= at ? "bg-brass" : "bg-surface-2")} />)}
        </ol>

        {step === "cart" ? (
          <>
            {p.group?.panel}
            {p.eta && lines.length ? (
              <p className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-[13.5px] font-semibold">
                <Clock className="size-4 shrink-0 text-brass" />{mode === "delivery" ? t("وقت التوصيل المتوقع", "Estimated delivery") : t("جاهز للاستلام خلال", "Ready for pickup in")} <b className="num">{p.eta}</b>
              </p>
            ) : null}
            {p.cartAds?.length && lines.length ? <AdStrip ads={p.cartAds} onGo={(a) => p.onAd?.(a)} compact /> : null}
            {!lines.length ? <EmptyState icon={<ShoppingBag />} title={t("السلة فاضية", "Your cart is empty")} body={t("اختار من المنيو", "Pick something from the menu")} /> : null}
            {groupsOf(lines, p.me.name || t("انت", "You")).map((g) => (
            <section key={g.who ?? "-"} className="grid gap-2">
            {g.who != null ? (
              <h3 className="flex items-center justify-between rounded-xl bg-brass/10 px-3 py-2 text-[14px] font-black"><span>{g.who}</span><span className="num">{money(g.sum)}</span></h3>
            ) : null}
            <ul className="grid gap-2">
              {g.lines.map((l) => (
                <li key={l.key} className={cn("flex items-start gap-3 rounded-2xl border p-2.5", l.gone ? "border-danger/50 bg-danger-soft/40" : "border-line bg-surface")}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-bold">{nm(l.item.name)}</span>
                    {l.mods.length ? <span className="block text-[12.5px] text-muted">{l.mods.map((x) => `${nm(x.m.name)}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ")}</span> : null}
                    {l.notes ? <span className="block text-[12.5px] text-muted">📝 {l.notes}</span> : null}
                    {l.gone ? <span className="mt-1 block text-[12.5px] font-bold text-danger">{t("مش متاح في الفرع ده دلوقتي", "Not available at this branch now")}</span>
                      : <span className="num mt-1 block text-[14px] font-black text-ink">{money(unitPrice(l.item, l.mods) * l.qty)}</span>}
                  </span>
                  <Stepper qty={l.qty} t={t} trash={l.qty === 1 || l.gone} onMinus={() => setQty(l.key, l.gone ? -99 : -1)} onPlus={() => setQty(l.key, 1)} />
                </li>
              ))}
            </ul>
            </section>
            ))}
            {upsell.length && lines.length ? (
              <section className="grid gap-2">
                <h3 className="flex items-center gap-1.5 text-[15px] font-black"><Sparkles className="size-4 text-brass" />{t("بيكمل معها", "Goes well with")}</h3>
                <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {upsell.map((i) => {
                    const photo = i.imageUrl ?? menuPhoto(i.name.ar);
                    return (
                      <button key={i.id} type="button" onClick={() => p.onPick(i)} className="grid w-32 shrink-0 gap-1 rounded-2xl border border-line bg-surface p-2 text-start hover:border-brass">
                        {photo ? <ItemImg src={photo} alt="" loading="lazy" className="h-20 w-full rounded-xl object-cover" /> : <span className="grid h-20 place-items-center rounded-xl bg-surface-2"><ShoppingBag className="size-6 text-muted" /></span>}
                        <span className="line-clamp-2 text-[12.5px] font-bold leading-snug">{nm(i.name)}</span>
                        <span className="flex items-center justify-between"><span className="num text-[13px] font-black text-ink">{money(i.price - (i.discount ?? 0))}</span><Plus className="size-4" /></span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        {step === "where" ? (
          <WherePanel shop={shop} t={t} lang={lang} money={money} mode={mode} setMode={p.setMode} addrs={p.addrs} setAddrs={p.setAddrs} addrId={p.addrId} setAddrId={p.setAddrId}
            pickBranch={p.pickBranch} setPickBranch={p.setPickBranch} lines={lines} here={p.here} onHere={p.onHere} me={p.me} onBackToCart={() => setStep("cart")} />
        ) : null}

        {step === "confirm" ? (
          <>
            {dine ? (
              <div className="flex items-center gap-3 rounded-2xl border border-brass/40 bg-brass/10 p-3">
                <UtensilsCrossed className="size-5 shrink-0 text-brass" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{t("طلب من جوا المطعم", "Ordering at the restaurant")}{dine.table ? ` · ${t("ترابيزة", "Table")} ${dine.table}` : ""}</span>
                  <span className="block truncate text-[12.5px] text-muted">{nm(branch?.name)} · {t("الكاشير بيأكد طلبك ويبعته للمطبخ", "The cashier confirms it and sends it to the kitchen")}</span>
                </span>
              </div>
            ) : <button type="button" onClick={() => setStep("where")} className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3 text-start">
              {mode === "delivery" ? <MapPin className="size-5 shrink-0 text-brass" /> : <Store className="size-5 shrink-0 text-brass" />}
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{mode === "delivery" ? `${t("توصيل لـ", "Deliver to")} ${addr ? addrTitle(addr, lang) : ""} · ${nm(zone?.name)}` : `${t("استلام من", "Pickup at")} ${nm(branch?.name)}`}</span>
                <span className="block truncate text-[12.5px] text-muted">{mode === "delivery" && addr ? addrText(addr).address : nm(branch?.address)}</span>
              </span>
              <Pencil className="size-4 text-muted" />
            </button>}

            {/* الاسم والرقم سطر عرض بس (Saqr 2026-12-30): الاسم بيتغير من الملف الشخصي، والرقم بتسجيل الخروج */}
            {p.me.name.trim() && phoneOk && name === p.me.name && phone === p.me.phone ? (
              <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2.5 text-[14px]">
                <User className="size-4 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate font-bold">{name}</span>
                <span className="num shrink-0 font-semibold text-muted" dir="ltr">{phone}</span>
              </div>
            ) : (
            <div className="grid gap-3 sm:grid-cols-2">
                <Input label={t("الاسم", "Name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={tried && !name.trim() ? t("مطلوب", "Required") : undefined} />
                <Input label={t("رقم الموبايل", "Mobile number")} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" autoComplete="tel" error={tried && !phoneOk ? t("رقم مش صحيح", "Invalid number") : undefined} />
              </div>
            )}
            <PointsBar h={hello} t={t} lang={lang} money={money} />
            {hello?.known && hello.discount?.bp ? (
              <p className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-[13.5px]">
                <Gift className="size-4" style={{ color: "var(--sf-brass)" }} />
                <span>{t("خصمك الدائم", "Your standing discount")} <b className="num">{hello.discount.bp / 100}%</b>{hello.discount.cap ? <span className="text-muted"> ({t("لحد", "up to")} {money(hello.discount.cap)})</span> : null} {t("بينزل على فاتورتك لما الفرع يقبل الطلب", "is taken off when the branch accepts your order")}</span>
              </p>
            ) : null}

            {o.later !== false && !dine ? (
              <div className="grid gap-2">
                <span className="text-[13px] font-semibold text-ink-2">{t("إمتى؟", "When?")}</span>
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  <button type="button" role="radio" aria-checked={when === "now"} disabled={!openNow} onClick={() => setWhen("now")}
                    className={cn("flex h-12 items-center justify-center gap-2 rounded-xl border text-[14px] font-bold disabled:opacity-40", when === "now" ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>
                    <Bike className="size-4" />{openNow ? t("دلوقتي", "Now") : t("مقفول دلوقتي", "Closed now")}
                  </button>
                  <button type="button" role="radio" aria-checked={when !== "now"} disabled={!slots.length} onClick={() => setWhen(when !== "now" ? when : slots[0])}
                    className={cn("flex h-12 items-center justify-center gap-2 rounded-xl border text-[14px] font-bold disabled:opacity-40", when !== "now" ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>
                    <Clock className="size-4" />{t("بعدين", "Later")}
                  </button>
                </div>
                {when !== "now" ? (
                  <select value={when} onChange={(e) => setWhen(e.target.value)} className="h-12 rounded-2xl border border-line bg-surface-2 px-3 text-[15px] font-semibold text-ink" aria-label={t("المعاد", "Time")}>
                    {slots.map((s) => <option key={s} value={s}>{t("النهارده", "Today")} {slotLabel(s, lang)}</option>)}
                  </select>
                ) : null}
                {!slots.length && !openNow ? <p className="text-[12.5px] font-semibold text-danger">{t("الفرع مقفول النهارده، جرّب فرع تاني أو بكرة.", "The branch is closed today, try another branch or tomorrow.")}</p> : null}
              </div>
            ) : null}

            <div className="grid gap-2">
              <span className="text-[13px] font-semibold text-ink-2">{t("الدفع", "Payment")}</span>
              {payOpts.map(({ v, label, sub: s, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={payment === v} onClick={() => setPayment(v)}
                  className={cn("flex items-center gap-3 rounded-2xl border p-3 text-start", payment === v ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                  <Icon className="size-5 shrink-0" />
                  <span className="flex-1"><span className="block font-bold">{label}</span><span className="num block text-[12.5px] text-muted" dir={v === "wallet" ? "ltr" : undefined}>{s}</span></span>
                  <span className={cn("grid size-5 place-items-center rounded-full border-2", payment === v ? "border-brass bg-brass" : "border-line-strong")}>{payment === v ? <Check className="size-3 text-brass-ink" strokeWidth={3} /> : null}</span>
                </button>
              ))}
              {staff ? (
                <button type="button" role="radio" aria-checked={payment === "staff"} disabled={!staffOk} onClick={() => setPayment("staff")}
                  className={cn("flex items-center gap-3 rounded-2xl border p-3 text-start disabled:opacity-50", payment === "staff" ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                  <Briefcase className="size-5 shrink-0" />
                  <span className="flex-1">
                    <span className="block font-bold">{t("على حسابي (من الراتب)", "On my account (payroll)")}</span>
                    <span className="num block text-[12.5px] text-muted">{staffLeft == null ? t("بتوافق من موبايلك أو بالرقم السري عند الكاشير", "Approve on your phone or with your PIN at the cashier") : staffOk ? `${t("المتاح الشهر ده", "Left this month")} ${money(staffLeft)}` : `${t("أكبر من المتاح الشهر ده", "Over this month's limit")} (${money(staffLeft)})`}</span>
                  </span>
                  <span className={cn("grid size-5 place-items-center rounded-full border-2", payment === "staff" ? "border-brass bg-brass" : "border-line-strong")}>{payment === "staff" ? <Check className="size-3 text-brass-ink" strokeWidth={3} /> : null}</span>
                </button>
              ) : null}
              {payment === "wallet" ? (
                <div className="grid gap-2.5 rounded-2xl bg-surface-2 p-3 text-[13px]">
                  {/* التحويل (Saqr 2026-12-30): الرقم مكتوب على الزرار نفسه من غير «نسخ». أول ضغطة بتفتح واتساب المطعم بتفاصيل الطلب، والضغطة التانية بتفتح رابط التحويل */}
                  <p className="font-semibold">{t("حوّل الإجمالي", "Transfer the total")} <span className="num">{money(total)}</span></p>
                  {[
                    { k: "insta", label: t("ادفع بإنستاباي", "Pay with InstaPay"), no: pay.walletNo, link: pay.instaLink, cls: "bg-brass text-brass-ink" },
                    { k: "vf", label: t("ادفع فودافون كاش", "Pay with Vodafone Cash"), no: pay.vfNo, link: pay.vfLink, cls: "bg-[#e60000] text-white" },
                  ].filter((m) => m.no?.trim() || m.link?.trim()).map((m) => (
                    <button key={m.k} type="button" onClick={() => transferTap(m.k, m.label, m.link)} className={cn("flex min-h-12 flex-col items-center justify-center rounded-2xl px-4 py-1.5 font-bold", m.cls)}>
                      <span className="flex items-center gap-1.5"><Wallet className="size-4" />{waStep(m.k) ? t("ابعت تفاصيل الطلب للمطعم", "Send the order details") : m.label}</span>
                      {m.no?.trim() ? <span className="num text-[13px] opacity-90" dir="ltr">{m.no}</span> : null}
                    </button>
                  ))}
                  <p className="text-[12px] text-muted">{waNo ? (waSent.length ? t("رجعت من الواتساب؟ اضغط الزرار تاني عشان يفتحلك التحويل.", "Back from WhatsApp? Tap again to open the transfer.") : t("أول ضغطة بتبعت تفاصيل طلبك للمطعم على الواتساب بانتظار التأكيد، وبعدها بيفتحلك التحويل.", "The first tap sends your order details to the restaurant on WhatsApp, then it opens the transfer.")) : t("حوّل على الرقم ده وابعت صورة الوصل.", "Transfer to this number and attach the receipt.")}</p>
                  <p className="font-semibold">{t("ارفع صورة وصل التحويل (لو تقدر)", "Attach the transfer receipt (if you can)")}</p>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-3", receipt ? "border-ok bg-ok/5" : "border-line-strong")}>
                    {receipt ? <img src={receipt} alt="" className="size-16 rounded-lg object-cover" /> : <span className="grid size-16 place-items-center rounded-lg bg-surface"><Receipt className="size-6 text-muted" /></span>}
                    <span className="flex-1">
                      <span className="block font-bold">{receiptBusy ? t("بنجهّز الصورة...", "Preparing...") : receipt ? t("الوصل اترفع ✓", "Receipt attached ✓") : t("اختار صورة الوصل", "Choose the receipt photo")}</span>
                      <span className="block text-[12px] text-muted">{receipt ? t("اضغط لو عايز تغيّرها", "Tap to change it") : t("سكرين شوت من التطبيق أو صورة الإشعار", "A screenshot from the app or the SMS")}</span>
                    </span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pickReceipt(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <p className="text-[12px] text-muted">{t("الكاشير بيتأكد من التحويل والمبلغ قبل ما الطلب يدخل المطبخ.", "The cashier checks the transfer and amount before the order goes to the kitchen.")}</p>
                </div>
              ) : null}
            </div>

            <Input label={t("كوبون أو كود نقاط (اختياري)", "Coupon or points code (optional)")} value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} dir="ltr" hint={t("الخصم بيتأكد ويتطبق لما المطعم يقبل الطلب", "The discount is checked when the restaurant accepts your order")} />
            <Input label={t("ملاحظات على الطلب (اختياري)", "Order notes (optional)")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 160))} />

            <dl className="grid gap-1.5 rounded-2xl bg-surface-2 p-3 text-[14px]">
              <div className="flex justify-between"><dt>{t("الأصناف", "Items")}</dt><dd className="num font-bold">{money(sub)}</dd></div>
              {sp?.meal ? <div className="flex justify-between text-success"><dt>{t("وجبة الوردية", "Shift meal")}</dt><dd className="num font-bold">−{money(sp.meal)}</dd></div> : null}
              {sp?.discount ? <div className="flex justify-between text-success"><dt>{t("خصم موظف", "Staff discount")} {staff?.pct}%</dt><dd className="num font-bold">−{money(sp.discount)}</dd></div> : null}
              {mode === "delivery" ? <div className="flex justify-between"><dt>{t("التوصيل", "Delivery")}</dt><dd className="num font-bold">{zone ? (fee ? money(fee) : t("مجاناً", "Free")) : "—"}</dd></div> : null}
              <div className="flex justify-between border-t border-line pt-1.5 text-[16px]"><dt className="font-black">{t("الإجمالي", "Total")}</dt><dd className="num font-black">{money(total)}</dd></div>
              <p className="text-[12px] text-muted">{t("الإجمالي النهائي (والضريبة والخصومات لو فيه) بيتأكد لما المطعم يقبل طلبك.", "The final total (tax and discounts) is confirmed when the restaurant accepts your order.")}</p>
            </dl>
          </>
        ) : null}
      </div>
    </Dialog>
    </>
  );
}

const STAGE: Record<string, [string, string]> = {
  new: ["مستني المطعم يقبله", "Waiting for the restaurant"], accepted: ["اتقبل", "Accepted"], preparing: ["بيتحضّر", "Preparing"], ready: ["جاهز", "Ready"],
  on_way: ["في الطريق", "On the way"], done: ["اتسلّم", "Delivered"], rejected: ["اترفض", "Declined"], cancelled: ["اتلغى", "Cancelled"], void: ["اتلغى", "Cancelled"],
};

function OrdersView({ slug, t, lang, money, onReorder }: { slug: string; t: T; lang: Lang; money: (u: number) => string; onReorder: (h: Hist) => void }) {
  const repo = useRepo();
  const nav = useNavigate();
  const hist = loadJSON<Hist[]>(histKey(slug), []);
  const ids = [...new Set([...hist.map((h) => h.id), ...loadJSON<string[]>(`westeros.online.orders.${slug}`, [])])].slice(0, 10);
  const [st, setSt] = useState<Record<string, OnlineStatus | null>>({});
  useEffect(() => {
    let on = true;
    Promise.all(ids.map((id) => onlineStatus(repo, slug, id).then((s) => [id, s] as const).catch(() => [id, null] as const))).then((rows) => on && setSt(Object.fromEntries(rows)));
    return () => { on = false; };
  }, [repo, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const [split, setSplit] = useState<GroupSplit | null>(null);
  if (!ids.length) return <main className="mx-auto max-w-3xl px-4 pt-8"><EmptyState icon={<Receipt />} title={t("لسه مفيش طلبات", "No orders yet")} body={t("طلباتك من الجهاز ده هتظهر هنا", "Orders from this device show up here")} /></main>;
  return (
    <main className="mx-auto grid max-w-3xl gap-2.5 px-4 pt-4">
      {ids.map((id) => {
        const h = hist.find((x) => x.id === id);
        const s = st[id];
        const live = s && !["done", "rejected", "cancelled", "void"].includes(s.stage);
        return (
          <div key={id} className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
            <button type="button" onClick={() => nav(`/r/${slug}/o/${id}`)} className="flex items-center gap-3 text-start">
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", live ? "bg-brass text-brass-ink" : "bg-surface-2")}>{s?.mode === "takeaway" ? <Store className="size-5" /> : <Bike className="size-5" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2"><span className="num font-black">#{s?.code ?? "…"}</span>{s ? <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-bold", live ? "bg-brass/20" : "bg-surface-2 text-muted")}>{(STAGE[s.stage] ?? STAGE.new)[lang === "en" ? 1 : 0]}</span> : null}</span>
                {h ? <span className="block truncate text-[12.5px] text-muted">{h.names}</span> : null}
                <span className="num block text-[12px] text-muted">{new Date(h?.at ?? s?.createdAt ?? Date.now()).toLocaleString(lang === "en" ? "en-EG" : "ar-EG", { dateStyle: "medium", timeStyle: "short" })}{h ? ` · ${money(h.total)}` : ""}</span>
              </span>
              {lang === "en" ? <ChevronRight className="size-4 text-muted" /> : <ChevronLeft className="size-4 text-muted" />}
            </button>
            {loadJSON<GroupSplit | null>(splitKey(id), null) ? <Button size="sm" variant="secondary" icon={<Users />} onClick={() => setSplit(loadJSON<GroupSplit | null>(splitKey(id), null))}>{t("حساب كل واحد في الطلب الجماعي", "Who ordered what (group order)")}</Button> : null}
            {h && !live ? <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => onReorder(h)}>{t("اطلبه تاني", "Order again")}</Button> : null}
          </div>
        );
      })}
      <Dialog open={!!split} onClose={() => setSplit(null)} size="md" title={t("حساب الطلب الجماعي", "Group order split")}>
        {split ? (
          <div className="grid gap-2">
            {split.people.map((x, i) => (
              <div key={i} className="rounded-xl bg-surface-2 p-2.5 text-[13px]">
                <span className="flex justify-between font-bold"><span>{x.name}{x.host ? ` (${t("انت", "you")})` : ""}</span><span className="num">{money(x.sum)}</span></span>
                <span className="block text-muted">{x.items.join("، ")}</span>
              </div>
            ))}
            <p className="flex justify-between rounded-xl border border-line px-3 py-2 text-[14px] font-black"><span>{t("إجمالي الطلب", "Order total")}</span><span className="num">{money(split.total)}</span></p>
            <p className="text-[12px] text-muted">{t("حسابك فيه التوصيل وأي خصم على الطلب", "Your share includes delivery and any discount")}</p>
          </div>
        ) : null}
      </Dialog>
    </main>
  );
}

/** حسابي (Saqr 2026-12-26): ثلاث خانات: مكافآت (النقاط والتصنيف وتحويلها)، العناوين (كل عنوان بخدمة توصيله ولوكيشنه)، ملفي (البيانات الشخصية) */
type Account = { on: boolean; providers: GuestProvider[]; acct: GuestAccount | null; msg: string; signIn: (p: GuestProvider) => void; signOut: () => Promise<void> };

function MeView({ hello, slug, money, shop, t, lang, setLang, me, setMe, addrs, setAddrs, install, sub, setSub, prof, setProf, account, onMenu }: {
  hello: OnlineHello | null; slug: string; money: (u: number) => string; shop: Shop; t: T; lang: Lang; setLang: (l: Lang) => void; me: { name: string; phone: string }; setMe: (m: ReturnType<typeof loadMe>) => void; addrs: Addr[]; setAddrs: (a: Addr[]) => void; install: (() => Promise<void>) | null;
  sub: MeTab; setSub: (s: MeTab) => void; prof: Profile; setProf: (p: Profile) => void; account: Account; onMenu: () => void;
}) {
  const tabs: [MeTab, string, typeof Gift][] = [["rewards", t("مكافآت", "Rewards"), Gift], ["addresses", t("العناوين", "Addresses"), MapPin], ["profile", t("ملفي", "My profile"), User]];
  return (
    <main className="mx-auto grid max-w-3xl gap-4 px-4 pt-4">
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist">
        {tabs.map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={sub === k} onClick={() => setSub(k)}
            className={cn("flex h-11 items-center justify-center gap-1.5 rounded-xl text-[14px] font-bold transition-colors", sub === k ? "bg-surface text-ink shadow-sf" : "text-muted")}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>
      {account.on && !account.acct && sub !== "profile" ? <SignInCard t={t} account={account} /> : null}
      {sub === "rewards" ? (
        <>
          {/* نادي الولاء (Saqr 2026-12-30): الكارت، المستويات، الألعاب. لو السيرفر لسه ما اتحدثش بيرجع «أهلاً» */}
          {me.phone ? <ClubView slug={slug} phone={me.phone} venue={typeof shop.restaurant.name === "string" ? shop.restaurant.name : nmL(shop.restaurant.name, lang)} t={t} lang={lang} money={money} onOrder={onMenu}
            fallback={<HelloCard h={hello} t={t} lang={lang} money={money} slug={slug} />} /> : <HelloCard h={hello} t={t} lang={lang} money={money} slug={slug} />}
          <LoyaltyPanel restaurantSlug={slug} />
        </>
      ) : sub === "addresses" ? (
        <AddrBook shop={shop} t={t} lang={lang} money={money} me={me} addrs={addrs} setAddrs={setAddrs} />
      ) : (
        <ProfileForm t={t} lang={lang} setLang={setLang} me={me} setMe={setMe} prof={prof} setProf={setProf} install={install} account={account}
          onForget={() => { void account.signOut(); saveJSON("westeros.online.me", {}); setMe(loadMe()); setAddrs([]); setProf({ photo: "", gender: "", birth: "" }); }} />
      )}
      <GeoHelp t={t} />
    </main>
  );
}

/** العناوين: كل عنوان بمنطقته وخدمة التوصيل بتاعتها والفرع اللي بيوصله، تعديل وإضافة، واللوكيشن مطلوب */
function AddrBook({ shop, t, lang, money, me, addrs, setAddrs }: { shop: Shop; t: T; lang: Lang; money: (u: number) => string; me: { name: string; phone: string }; addrs: Addr[]; setAddrs: (a: Addr[]) => void }) {
  const [edit, setEdit] = useState<Addr | null>(null);
  if (edit) return (
    <AddrForm shop={shop} t={t} lang={lang} money={money} value={edit} me={me}
      onCancel={() => setEdit(null)}
      onSave={(a) => { setAddrs(addrs.some((x) => x.id === a.id) ? addrs.map((x) => (x.id === a.id ? a : x)) : [...addrs, a]); setEdit(null); }} />
  );
  return (
    <section className="grid gap-2">
      {!addrs.length ? <EmptyState icon={<MapPin />} title={t("لسه مفيش عناوين", "No addresses yet")} body={t("ضيف عنوانك ولوكيشنه مرة واحدة وكل طلب بعد كده بيوصل على طول", "Add your address and location once")} /> : null}
      {addrs.map((a) => {
        const Icon = KIND_ICON[a.kind];
        const z = shop.zones.find((x) => x.id === a.zoneId);
        const b = shop.branches.find((x) => x.id === openBranchFor(shop, z?.branchId ?? null, z?.id));
        return (
          <div key={a.id} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-text"><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-black">{addrTitle(a, lang)} · {nmL(z?.name, lang)}</span>
              <span className="block truncate text-[12.5px] text-muted">{addrText(a).address}</span>
              <span className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] font-bold">
                {z ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5"><Bike className="me-1 inline size-3" />{t("التوصيل", "Delivery")} <span className="num">{z.fee ? money(z.fee) : t("مجاناً", "Free")}</span></span> : null}
                {b ? <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{t("من", "From")} {branchTitle(nmL(b.name, lang), lang)}</span> : null}
                {a.spot ? <span className="rounded-md bg-ok/15 px-1.5 py-0.5 text-ok">📍 {t("اللوكيشن محفوظ", "Location saved")}</span> : <span className="rounded-md bg-danger-soft px-1.5 py-0.5 text-danger">{t("حدد اللوكيشن", "Set location")}</span>}
              </span>
            </span>
            <span className="flex shrink-0 gap-1.5">
              <button type="button" aria-label={t("عدّل", "Edit")} onClick={() => setEdit(a)} className="grid size-9 place-items-center rounded-full border border-line"><Pencil className="size-4" /></button>
              <button type="button" aria-label={t("امسح", "Delete")} onClick={() => setAddrs(addrs.filter((x) => x.id !== a.id))} className="grid size-9 place-items-center rounded-full border border-line"><Trash2 className="size-4 text-danger" /></button>
            </span>
          </div>
        );
      })}
      <Button variant="secondary" icon={<Plus />} onClick={() => setEdit(blankAddr())}>{t("ضيف عنوان", "Add address")}</Button>
    </section>
  );
}

/** ملفي: الاسم، الموبايل، النوع، تاريخ الميلاد، الصورة. الباسوورد وربط جوجل/فيسبوك بييجوا مع حساب الزبون */
function ProfileForm({ t, lang, setLang, me, setMe, prof, setProf, install, onForget, account }: {
  t: T; lang: Lang; setLang: (l: Lang) => void; me: { name: string; phone: string }; setMe: (m: ReturnType<typeof loadMe>) => void; prof: Profile; setProf: (p: Profile) => void; install: (() => Promise<void>) | null; onForget: () => void; account: Account;
}) {
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(me.phone);
  const [p, setP] = useState(prof);
  const [saved, setSaved] = useState(false);
  const bdayLocked = !!account.acct?.birthday;
  const fileRef = useRef<HTMLInputElement>(null);
  const save = () => {
    if (!name.trim() || !egPhone(phone)) return;
    saveMe(name.trim(), phone.trim()); setMe(loadMe()); setProf(p);
    setSaved(true); setTimeout(() => setSaved(false), 1500);
  };
  const photo = async (f: File | undefined) => { if (f) setP({ ...p, photo: await smallPhoto(f) }); };
  return (
    <>
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => fileRef.current?.click()} className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-brass bg-surface-2" aria-label={t("غيّر الصورة", "Change photo")}>
            {p.photo ? <img src={p.photo} alt="" className="size-full object-cover" /> : <User className="size-8 text-muted" />}
            <span className="absolute inset-x-0 bottom-0 grid h-6 place-items-center bg-black/50 text-white"><Camera className="size-3.5" /></span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => photo(e.target.files?.[0])} />
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-black">{name || t("ضيف", "Guest")}</span>
            <span className="num block text-[13px] text-muted" dir="ltr">{phone}</span>
            {p.photo ? <button type="button" className="text-[12.5px] font-bold text-danger" onClick={() => setP({ ...p, photo: "" })}>{t("شيل الصورة", "Remove photo")}</button> : null}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t("الاسم", "Name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <Input label={t("رقم الموبايل", "Mobile number")} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" autoComplete="tel" error={phone && !egPhone(phone) ? t("رقم مش صحيح", "Invalid number") : undefined} />
          <div className="grid gap-1 text-[13px] font-semibold text-ink-2">
            {t("النوع", "Gender")}
            <div className="grid grid-cols-2 gap-2">
              {([["m", t("ذكر", "Male")], ["f", t("أنثى", "Female")]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setP({ ...p, gender: p.gender === k ? "" : k })} className={cn("h-12 rounded-2xl border font-bold", p.gender === k ? "border-brass bg-brass/15 text-ink" : "border-line bg-surface-2 text-muted")}>{l}</button>
              ))}
            </div>
          </div>
          {/* تاريخ الميلاد بيتكتب مرة وحدة (Saqr 2026-12-26): بعد ما يتحفظ في الحساب بيتقفل، وتعديله من المطعم بس */}
          <Input label={t("تاريخ الميلاد", "Birthday")} type="date" value={bdayLocked ? account.acct!.birthday! : p.birth} max={new Date().toISOString().slice(0, 10)} disabled={bdayLocked}
            hint={bdayLocked ? t("بيتسجل مرة وحدة. لتعديله كلّم المطعم", "Set once. Ask the restaurant to change it") : t("بيتسجل مرة وحدة بس، اتأكد منه", "Set once only, check it")}
            onChange={(e) => setP({ ...p, birth: e.target.value })} dir="ltr" />
        </div>
        <Button onClick={save} disabled={!name.trim() || !egPhone(phone)} icon={saved ? <Check /> : undefined}>{saved ? t("اتحفظ", "Saved") : t("احفظ", "Save")}</Button>
        <p className="text-[12px] text-muted">{t("في عيد ميلادك بتوصلك هدية 🎁", "A gift reaches you on your birthday 🎁")}</p>
      </section>
      <section className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-[16px] font-black">{t("الدخول والأمان", "Sign-in & security")}</h2>
        {account.acct ? (
          <>
            <p className="flex items-center gap-2 text-[13.5px] font-semibold">
              {account.acct.provider === "facebook" ? <FbMark /> : <GMark />}
              <span className="min-w-0 truncate" dir="ltr">{account.acct.email ?? ""}</span>
            </p>
            <p className={cn("rounded-xl px-3 py-2 text-[13px] font-semibold", account.acct.linked ? "bg-ok/10 text-ok" : "bg-surface-2 text-muted")}>
              {account.acct.linked ? t("بياناتك وعناوينك محفوظة في ملفك عند المطعم", "Your details and addresses are saved in your file at the restaurant")
                : account.acct.pending ? t("الرقم ده ليه ملف عندنا، هيترابط بحسابك أول ما الفرع يقبل أول طلب منك بيه", "This number has a file with us; it links to your account once the branch accepts your first order with it")
                  : t("اكتب اسمك ورقمك فوق واحفظ عشان يتعملك ملف عند المطعم", "Add your name and number above and save to create your file")}
            </p>
            {account.msg ? <p className="text-[13px] font-semibold text-danger" role="alert">{account.msg}</p> : null}
            <Button variant="ghost" onClick={() => void account.signOut()}>{t("خروج من الحساب", "Sign out")}</Button>
          </>
        ) : account.on ? (
          <SignInButtons t={t} account={account} />
        ) : (
          <p className="text-[13px] text-muted">{t("قريب: الدخول بحساب جوجل أو فيسبوك، وبياناتك بتتحفظ في ملفك عند المطعم.", "Soon: sign-in with Google or Facebook, and your details kept in your file at the restaurant.")}</p>
        )}
      </section>
      <section className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-[16px] font-black">{t("الإعدادات", "Settings")}</h2>
        <div className="grid grid-cols-2 gap-2">
          {(["ar", "en"] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} className={cn("h-11 rounded-xl border font-bold", lang === l ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>{l === "ar" ? "العربي" : "English"}</button>
          ))}
        </div>
        {install ? <Button variant="secondary" icon={<Download />} onClick={install}>{t("ثبّت التطبيق على موبايلك", "Install the app")}</Button> : null}
        <Button variant="ghost" onClick={() => { onForget(); setName(""); setPhone(""); setP({ photo: "", gender: "", birth: "" }); }}>{t("امسح بياناتي من الجهاز ده", "Forget me on this device")}</Button>
      </section>
    </>
  );
}

/** اعمل حساب بضغطة: يظهر فوق «حسابي» للي لسه ما دخلش */
function SignInCard({ t, account }: { t: T; account: Account }) {
  return (
    <section className="grid gap-2 rounded-2xl border border-brass/40 bg-brass/10 p-3">
      <p className="text-[15px] font-black">{t("اعمل حسابك بضغطة", "Create your account in one tap")}</p>
      <p className="text-[12.5px] text-muted">{t("نقاطك وعناوينك وطلباتك تفضل محفوظة معاك على أي موبايل", "Your points, addresses and orders stay with you on any phone")}</p>
      <SignInButtons t={t} account={account} />
    </section>
  );
}

function SignInButtons({ t, account }: { t: T; account: Account }) {
  return (
    <div className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {account.providers.map((p) => (
          <button key={p} type="button" onClick={() => account.signIn(p)}
            className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-2xl text-[14.5px] font-bold", p === "google" ? "border border-line bg-white text-[#1f1f1f]" : "bg-[#1877F2] text-white")}>
            {p === "google" ? <GMark /> : <FbMark white />}
            {p === "google" ? t("الدخول بجوجل", "Continue with Google") : t("الدخول بفيسبوك", "Continue with Facebook")}
          </button>
        ))}
      </div>
      {account.msg ? <p className="text-[13px] font-semibold text-danger" role="alert">{account.msg}</p> : null}
    </div>
  );
}

const GMark = () => (
  <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);
const FbMark = ({ white }: { white?: boolean }) => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
    <path fill={white ? "#fff" : "#1877F2"} d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
  </svg>
);

/** صورة الزبون: صغيرة عشان تتحفظ خفيفة */
const smallPhoto = (f: File) => fileToDataUrl(f, 192, 0.82);

/** آخر الموقع (Saqr 2026-12-25): بيانات النشاط والفرع من النظام: العنوان، التليفون، واتساب، واللينكات */
/** آخر الشاشة (Saqr 2026-12-26): كرت بيانات المطعم اتشال، وفاضل اسم النظام بخط صغير */
export const SYSTEM_NAME = "Westeros OS";
function ShopFooter() {
  return <p className="px-4 pb-5 pt-3 text-center text-[11px] text-muted" dir="ltr">{SYSTEM_NAME}</p>;
}
