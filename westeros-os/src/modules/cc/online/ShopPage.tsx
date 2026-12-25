/**
 * موقع الطلب أونلاين للزبون /r/:slug. Saqr 2026-12-11 أول نسخة؛ 2026-12-17 إعادة بناء:
 * العنوان المحفوظ (أو موقعك) فوق ومنيو الفرع الأقرب، تبويبات ثابتة (الرئيسية/طلباتي/نقاطي/ملفي)، أقسام ثابتة مع بحث،
 * الأصناف الخلصانة رمادي «خلص»، شريط سلة ثابت، «ضيف معاها» في السلة، «متابعة» ← توصيل (عنوان بنوعه وتفاصيله ولوكيشن)
 * أو استلام (الفروع من الأقرب، والفرع اللي مش عنده صنف من السلة بالأحمر) ← دلوقتي/بعدين ← الدفع حسب الفرع ← تأكيد.
 * التصفح من غير تسجيل، والاسم والرقم بيتطلبوا عند التأكيد وبيتفتكروا على الجهاز 90 يوم. عربي/English وزرار تثبيت.
 */
import { guestBase, isOrderSite } from "@/lib/site";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { offModsOf } from "@/data/channels";
import { fileToDataUrl } from "@/modules/hr/image";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Bike, Briefcase, Building2, Check, ChevronLeft, ChevronRight, Clock, Copy, Download, Gift, Globe, Home, LocateFixed, MapPin,
  Minus, Pencil, Phone, Plus, Receipt, Search, ShoppingBag, Sparkles, Star, Store, Trash2, User, UtensilsCrossed, Wallet, X, CreditCard, Banknote, RotateCcw,
} from "lucide-react";
import { useRepo } from "@/data/hooks";
import type { LatLng, MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { zoneFor } from "@/modules/delivery/geo";
import { formatMoney, major, type Units } from "@/lib/money";
import { loadJSON, saveJSON } from "@/lib/storage";
import { cn } from "@/lib/cn";
import { Button, Dialog, EmptyState, Input, Spinner, Textarea } from "@/ui";
import { menuPhoto } from "@/data/westeros/menuImages";
import { useShopTheme } from "./shopTheme";
import { groupNeed } from "@/modules/pos/requiredOptions";
import { mainBranchOf } from "../menu/menuBranch";
import { hasTransfer, RECEIPT_MAX, dineNote, dineOf, egPhone, fetchShop, onlineHello, onlineStatus, placeError, placeOnline, shopMenu, unitPrice, zoneFeeFor, type OnlineHello, type OnlineStatus, type Shop, type ShopBranch } from "./setup";
import {
  ADDR_KINDS, LANG_KEY, addrOk, branchState, branchTitle, openBranchFor, addrText, addrTitle, blankAddr, byDistance, isOpenNow, laterSlots, loadMe, migrateOldAddr, nmL, payOf, saveAddrs, saveMe, slotLabel, tr,
  type Addr, type AddrKind, type Lang, type PayPick,
} from "./shopKit";

type Mode = "delivery" | "takeaway";
type Dine = { branchId: string | null; table: string };
type T = (ar: string, en: string) => string;
type Line = { key: string; item: MenuItem; mods: { m: Modifier; qty: number }[]; qty: number; notes: string };
type LiveLine = Line & { gone: boolean };
type Hist = { id: string; at: string; total: number; names: string; lines: { itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string }[] };
const histKey = (slug: string) => `westeros.online.hist.${slug}`;
const CART_KEY = (slug: string) => `westeros.online.cart.${slug}`;

export default function ShopPage() {
  const { restaurantSlug: slug = "" } = useParams();
  const repo = useRepo();
  const nav = useNavigate();
  const [shop, setShop] = useState<Shop | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetchShop(repo, slug).then((s) => on && setShop(s)).catch((e) => on && (setErr(String(e?.message ?? e)), setShop(null)));
    return () => { on = false; };
  }, [repo, slug]);
  // لون العلامة من ملف الشركة (Saqr 2026-12-25)، وإلا لون المطعم
  const color = shop?.online.brand?.color || shop?.restaurant.brandColor;
  useShopTheme(color);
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
  useEffect(() => { if (shop) saveJSON(`westeros.online.brand.${slug}`, { color, ratePoints: shop.online.ratePoints ?? 10 }); }, [shop, slug, color]);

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

function locate(onDone: (p: LatLng | null) => void) {
  if (typeof navigator === "undefined" || !navigator.geolocation) return onDone(null);
  navigator.geolocation.getCurrentPosition(
    (pos) => onDone({ lat: Math.round(pos.coords.latitude * 1e5) / 1e5, lng: Math.round(pos.coords.longitude * 1e5) / 1e5 }),
    () => onDone(null),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  );
}

function Store_({ shop, slug, dine, onDone }: { shop: Shop; slug: string; dine: Dine | null; onDone: (id: string) => void }) {
  const repo = useRepo();
  const nav = useNavigate();
  const o = shop.online;
  const [lang, setLangS] = useState<Lang>(() => loadJSON<Lang>(LANG_KEY, "ar"));
  const setLang = (l: Lang) => { setLangS(l); saveJSON(LANG_KEY, l); };
  const t = tr(lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const nm = (n: unknown) => nmL(n, lang);
  const money = (u: number) => formatMoney(u as Units, { lang });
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
  useEffect(() => {
    if (addrs.length || dine) return;
    if (!o.delivery && tills.length < 2) return;
    locate((p) => {
      if (!p) return;
      found(p);
      // pickup only: the nearest branch's menu
      if (!o.delivery) { const near = byDistance(shop, tills, p)[0]; if (near?.km != null) setPickBranch(near.id); }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const found = (p: LatLng) => {
    setHere(p);
    const z = zoneFor(p, shop.zones.filter((x) => x.geometry).map((x) => ({ ...x, active: true, hours: null, geometry: x.geometry ?? null })));
    if (z) setHereZone(z.id);
  };

  const [cart, setCartS] = useState<Line[]>(() => {
    const raw = loadJSON<{ itemId: string; qty: number; mods: { id: string; qty: number }[]; notes: string }[]>(CART_KEY(slug), []);
    return raw.flatMap((r) => { const it = shop.items.find((i) => i.id === r.itemId); if (!it) return []; const mods = r.mods.flatMap((x) => { const m = shop.mods.find((mm) => mm.id === x.id); return m ? [{ m, qty: x.qty }] : []; }); return [{ key: `${it.id}|${r.mods.map((x) => `${x.id}x${x.qty}`).sort().join(",")}|${r.notes}`, item: it, mods, qty: r.qty, notes: r.notes }]; });
  });
  const setCart = (f: (c: Line[]) => Line[]) => setCartS((c) => {
    const n = f(c);
    saveJSON(CART_KEY(slug), n.map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })));
    return n;
  });
  // prices follow the branch/channel menu; an item the branch doesn't sell stays, in red, until removed
  const lines: LiveLine[] = useMemo(() => cart.map((l) => {
    const it = menu.items.find((i) => i.id === l.item.id);
    return { ...l, item: it ?? l.item, gone: !it || !it.available, mods: l.mods.map((x) => ({ ...x, m: menu.mods.find((m) => m.id === x.m.id) ?? x.m })) };
  }), [cart, menu]);
  const sub = lines.filter((l) => !l.gone).reduce((a, l) => a + unitPrice(l.item, l.mods) * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const add = (item: MenuItem, mods: { m: Modifier; qty: number }[], qty: number, notes: string) => {
    const key = `${item.id}|${mods.map((x) => `${x.m.id}x${x.qty}`).sort().join(",")}|${notes}`;
    setCart((c) => (c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + qty) } : l)) : [...c, { key, item, mods, qty, notes }]));
  };
  const needsOptions = (item: MenuItem) => item.modifierGroupIds.some((g) => menu.groups.some((x) => x.id === g) && menu.mods.some((m) => m.groupId === g));
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const pick = (item: MenuItem) => {
    if (!item.available) return;
    if (needsOptions(item)) setSheet(item);
    else add(item, [], 1, "");
  };

  const [tab, setTab] = useState<"home" | "orders" | "me">("home");
  const [step, setStep] = useState<null | "cart" | "where" | "confirm">(null);
  const [whereOpen, setWhereOpen] = useState(false);

  const place = async (input: Parameters<typeof placeOnline>[2], meNow: { name: string; phone: string }) => {
    const r = await placeOnline(repo, slug, input);
    // الوقت المتوقع (Saqr 2026-12-25): الاستلام = وقت تجهيز الفرع، التوصيل = وقت المنطقة (أو التجهيز + 25)
    const prep = o.prep?.[input.branchId ?? branchId ?? ""] ?? 0;
    const z = input.address ? shop.zones.find((x) => x.id === input.address?.zoneId) : null;
    const eta = input.mode === "delivery" ? z?.etaMax || (prep ? prep + 25 : 0) : prep;
    if (eta > 0) saveJSON(`westeros.online.eta.${r.id}`, eta);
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

  const barRef = useRef<HTMLDivElement>(null);
  const [barH, setBarH] = useState(118);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBarH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const whereLine = dine ? `${t("طلب من جوا المطعم", "Ordering at the restaurant")}${dine.table ? ` · ${t("ترابيزة", "Table")} ${dine.table}` : ""}` : mode === "delivery"
    ? addr ? `${addrTitle(addr, lang)} · ${nm(zone?.name)}` : zone ? `${t("حوالين موقعك", "Near you")} · ${nm(zone.name)}` : t("اختار عنوان التوصيل", "Choose delivery address")
    : `${t("استلام من", "Pickup from")} ${nm(branch?.name)}`;

  // الغلاف: صورة من الإعدادات، وإلا أول صنف ليه صورة
  const cover = o.cover || (() => { for (const i of menu.items) { const ph = i.imageUrl ?? menuPhoto(i.name.ar); if (ph) return ph; } return null; })();
  const zs = shop.zones;
  const eta = mode === "delivery" ? (zone?.etaMax ? `${zone.etaMin}–${zone.etaMax}` : zs.length ? `${Math.min(...zs.map((z) => z.etaMin || 0))}–${Math.max(...zs.map((z) => z.etaMax || 0))}` : "") : "";
  const feeTxt = mode === "delivery" ? (zone ? (zone.fee ? money(zone.fee) : t("مجاناً", "Free")) : zs.length ? `${t("من", "from")} ${money(Math.min(...zs.map((z) => z.fee)))}` : "") : "";
  const offers: ReactNode[] = [
    ...(o.firstOrder.on && o.firstOrder.value > 0 ? [<><Gift className="size-4" />{t("أول طلب أونلاين:", "First online order:")} <b>{t("خصم", "")} {o.firstOrder.kind === "pct" ? `${o.firstOrder.value}%` : money(major(o.firstOrder.value))}</b></>] : []),
    ...(mode === "delivery" && zone?.freeOver ? [<><Bike className="size-4" /><b>{t("توصيل مجاناً", "Free delivery")}</b> {t("فوق", "over")} {money(zone.freeOver)}</>] : []),
    ...(o.minOrder ? [<><ShoppingBag className="size-4" />{t("أقل طلب", "Min. order")} <b className="num">{money(major(o.minOrder))}</b></>] : []),
  ];
  const sub2 = [branch ? branchTitle(nm(branch.name), lang) : "", lang === "ar" ? o.welcome : ""].filter(Boolean).join(" · ");
  const bState = branchState(branch, lang);
  // التليفون: تليفون الفرع، وإلا تليفون النشاط من ملف الشركة، وإلا تليفون المطعم
  const callNo = branch?.phone || o.brand?.phone || shop.restaurant.phone || "";
  const about = o.brand?.about || o.brand?.slogan || "";

  return (
    <div className="min-h-dvh bg-bg text-ink" dir={dir} lang={lang} style={{ paddingBottom: count ? 160 : 88 }}>
      <header className="relative bg-surface">
        <div className="relative h-44 overflow-hidden bg-surface-3 sm:h-56">
          {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <div className="size-full" style={{ background: "linear-gradient(135deg, var(--sf-brass), color-mix(in srgb, var(--sf-brass) 55%, #000))" }} />}
          <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/35 to-transparent" />
          <div className="absolute inset-x-0 top-0 mx-auto flex max-w-3xl items-center justify-end gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
            {install ? <IconBtn label={t("ثبّت التطبيق", "Install app")} onClick={install}><Download className="size-[18px]" /></IconBtn> : null}
            <button type="button" onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="flex h-10 items-center gap-1 rounded-full bg-white/95 px-3 text-[13px] font-bold text-[#111] shadow"><Globe className="size-4" />{lang === "ar" ? "EN" : "ع"}</button>
            {callNo ? <a href={`tel:${callNo}`} aria-label={t("اتصل بالمطعم", "Call us")} className="grid size-10 place-items-center rounded-full bg-white/95 text-[#111] shadow"><Phone className="size-[18px]" /></a> : null}
          </div>
        </div>
        <div className="relative -mt-6 rounded-t-[28px] bg-surface">
          <div className="mx-auto max-w-3xl px-4 pb-3">
            <div className="flex items-end justify-between gap-3">
              <div className="-mt-10 grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-[22px] border-4 border-surface bg-surface shadow-sf">
                {o.logo ? <img src={o.logo} alt="" className="size-full object-contain p-1" /> : <span className="text-[30px] font-black text-brass-text">{nm(shop.restaurant.name).slice(0, 1)}</span>}
              </div>
            </div>
            <h1 className="mt-2 truncate text-[26px] font-black leading-tight">{nm(shop.restaurant.name)}</h1>
            {sub2 ? <p className="mt-0.5 truncate text-[13.5px] text-muted">{sub2}</p> : null}
            {about && lang === "ar" ? <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{about}</p> : null}
            {branch && !bState.open && !dine ? (
              <p className="mt-2 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft/50 px-3 py-2 text-[13px] font-semibold text-danger">
                <Clock className="mt-0.5 size-4 shrink-0" />{branchTitle(nm(branch.name), lang)} {t("مقفول دلوقتي", "is closed now")}{bState.line ? ` · ${bState.line}` : ""}
              </p>
            ) : null}
            {hello?.known ? <HelloCard h={hello} t={t} lang={lang} money={money} slug={slug} compact /> : null}
            {!dine ? (
              <div className="mt-3 grid grid-flow-col divide-x divide-line rounded-2xl border border-line rtl:divide-x-reverse" style={{ gridAutoColumns: "1fr" }}>
                {mode === "delivery" ? <Info top={eta ? <span className="num">{eta} {t("د", "min")}</span> : "—"} sub={t("التوصيل", "Delivery")} /> : <Info top={<Store className="mx-auto size-5" />} sub={t("استلام من الفرع", "Pickup")} />}
                {mode === "delivery" ? <Info top={<span className="num">{feeTxt || "—"}</span>} sub={t("رسوم التوصيل", "Delivery fee")} /> : null}
                <Info top={<span className={bState.open ? "text-ok" : "text-danger"}>{bState.open ? t("مفتوح", "Open") : t("مقفول", "Closed")}</span>} sub={bState.line ? <span className="num">{bState.line.split(" · ")[0]}</span> : branch ? branchTitle(nm(branch.name), lang) : "—"} />
              </div>
            ) : null}
            {offers.length && !dine ? (
              <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
                {offers.map((x, i) => <span key={i} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-brass bg-brass-soft px-3 text-[13px] text-ink">{x}</span>)}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div ref={barRef} className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto max-w-3xl px-4 py-2">
          <button type="button" onClick={() => (dine ? undefined : setWhereOpen(true))} className="flex w-full items-center gap-2.5 rounded-2xl bg-surface-2 px-3 py-2 text-start" data-where>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-text">{dine ? <UtensilsCrossed className="size-4" /> : mode === "delivery" ? <MapPin className="size-4" /> : <Store className="size-4" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-bold">{whereLine}</span>
              {dine && branch ? <span className="block truncate text-[11.5px] text-muted">{branchTitle(nm(branch.name), lang)} · {t("الطلب بيوصل للكاشير على طول", "Your order goes straight to the cashier")}</span> : null}
              {mode === "delivery" && branch ? <span className="block truncate text-[11.5px] text-muted">{t("من", "From")} {branchTitle(nm(branch.name), lang)}{zone?.etaMax ? ` · ${zone.etaMin}-${zone.etaMax} ${t("دقيقة", "min")}` : ""}</span> : null}
            </span>
            {dine ? null : <span className="text-[12.5px] font-bold text-brass-text">{t("تغيير", "Change")}</span>}
          </button>
        </div>
      </div>

      {tab === "home" ? (
        <MenuView top={barH} shop={shop} branch={branch} menu={menu} lines={lines} t={t} lang={lang} money={money} onPick={pick}
          banner={!dine && !addr && !zone && mode === "delivery" && o.delivery ? (
            <button type="button" onClick={() => setWhereOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-brass bg-brass-soft p-3 text-start">
              <LocateFixed className="size-5 shrink-0 text-brass-text" />
              <span className="flex-1 text-[13.5px] font-semibold">{t("حدد عنوانك عشان نعرضلك منيو أقرب فرع ووقت التوصيل", "Set your address to see the nearest branch's menu and delivery time")}</span>
            </button>
          ) : null} />
      ) : tab === "orders" ? (
        <OrdersView slug={slug} t={t} lang={lang} money={money} onReorder={reorder} />
      ) : (
        <MeView hello={hello} slug={slug} money={money} shop={shop} t={t} lang={lang} setLang={setLang} me={me} setMe={setMe} addrs={addrs} setAddrs={setAddrs} install={install} />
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
        <div className="mx-auto grid h-16 max-w-3xl grid-cols-4">
          {([["home", t("المنيو", "Menu"), Home], ["orders", t("طلباتي", "Orders"), Receipt], ["points", t("نقاطي", "Points"), Star], ["me", t("حسابي", "Account"), User]] as const).map(([k, label, Icon]) => {
            const on = tab === k;
            return (
              <button key={k} type="button" onClick={() => (k === "points" ? nav(`/r/${slug}/me`) : (setTab(k), window.scrollTo({ top: 0 })))} aria-current={on ? "page" : undefined}
                className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11.5px] font-bold transition-colors", on ? "text-brass-text" : "text-muted")}>
                <Icon className="size-[22px]" strokeWidth={on ? 2.4 : 1.8} />{label}
              </button>
            );
          })}
        </div>
      </nav>

      <OptionSheet item={sheet} groups={menu.groups} mods={menu.mods} offMods={sheet ? [...offModsOf(shop.lists.itemOffMods, sheet.id, menu.channel?.id)] : undefined} t={t} lang={lang} money={money} onClose={() => setSheet(null)}
        onAdd={(mods, qty, notes) => { if (sheet) add(sheet, mods, qty, notes); setSheet(null); }} />

      <Dialog open={firstPick} onClose={() => donePick(null)} size="md" title={t("هتطلب على أنهي عنوان؟", "Deliver to which address?")}
        footer={<Button variant="secondary" size="lg" className="w-full" onClick={() => donePick(null)}>{t("تخطي", "Skip")}</Button>}>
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
        pickBranch={pickBranch} setPickBranch={setPickBranch} branchId={branchId} lines={lines} setCart={setCart} sub={sub} menu={menu} onPick={pick} here={here} onHere={found} me={me} onPlace={place} dine={dine} />
    </div>
  );
}

function Info({ top, sub }: { top: ReactNode; sub: ReactNode }) {
  return (
    <div className="grid min-w-0 place-items-center gap-0.5 px-1 py-2.5 text-center">
      <span className="truncate text-[15px] font-black">{top}</span>
      <span className="truncate text-[11.5px] text-muted">{sub}</span>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-10 place-items-center rounded-full bg-white/95 text-[#111] shadow">{children}</button>;
}

type Menu = ReturnType<typeof shopMenu>;

/** المنيو: بحث + أقسام ثابتة بتتعلم وانت نازل (scroll-spy) + الأصناف */
function MenuView({ top, shop, branch, menu, lines, t, lang, money, onPick, banner }: { top: number; shop: Shop; branch: ShopBranch | null | undefined; menu: Menu; lines: LiveLine[]; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void; banner: ReactNode }) {
  const nm = (n: unknown) => nmL(n, lang);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(menu.cats[0]?.id ?? null);
  const refs = useRef(new Map<string, HTMLElement>());
  const chips = useRef<HTMLDivElement>(null);
  const lock = useRef(0);
  const query = q.trim().toLowerCase();
  const hits = query ? menu.items.filter((i) => [nmL(i.name, "ar"), nmL(i.name, "en"), nmL(i.description, "ar")].some((s) => s.toLowerCase().includes(query))) : [];

  useEffect(() => {
    if (query || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => {
      if (Date.now() < lock.current) return;
      const top = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setCat((top.target as HTMLElement).dataset.cat ?? null);
    }, { rootMargin: `-${top + 100}px 0px -55% 0px` });
    refs.current.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [menu, query, top]);
  useEffect(() => { chips.current?.querySelector(`[data-chip="${cat}"]`)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); }, [cat]);
  const go = (id: string) => {
    setCat(id);
    lock.current = Date.now() + 900;
    const el = refs.current.get(id);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - top - 96, behavior: "smooth" });
  };
  const qtyOf = (id: string) => lines.filter((l) => l.item.id === id).reduce((a, l) => a + l.qty, 0);

  return (
    <>
      <div className="sticky z-10 border-b border-line bg-surface/95 backdrop-blur" style={{ top: top - 1 }}>
        <div className="mx-auto grid max-w-3xl gap-1 px-4 pt-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("دوّر على صنف…", "Search the menu…")} icon={<Search className="size-4" />}
            end={q ? <button type="button" aria-label={t("امسح", "Clear")} onClick={() => setQ("")}><X className="size-4" /></button> : undefined} />
          {!query ? (
            <div ref={chips} className="no-scrollbar -mx-4 flex gap-5 overflow-x-auto px-4" role="tablist">
              {menu.cats.filter((c) => menu.items.some((i) => i.categoryId === c.id)).map((c) => (
                <button key={c.id} type="button" data-chip={c.id} role="tab" aria-selected={cat === c.id} onClick={() => go(c.id)}
                  className={cn("relative h-10 shrink-0 text-[14.5px] font-bold transition-colors", cat === c.id ? "text-ink" : "text-muted")}>
                  {nm(c.name)}
                  {cat === c.id ? <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-brass" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <main className="mx-auto grid max-w-3xl gap-4 pt-4">
        {banner ? <div className="px-4">{banner}</div> : null}
        {!menu.items.length ? <EmptyState icon={<ShoppingBag />} title={t("مفيش أصناف متاحة دلوقتي", "Nothing available right now")} body={t("جرّب تاني بعد شوية", "Please try again later")} /> : null}
        {query ? (
          hits.length ? <div className="divide-y divide-line bg-surface">{hits.map((i) => <ItemCard key={i.id} i={i} n={qtyOf(i.id)} t={t} lang={lang} money={money} onPick={onPick} />)}</div>
            : <EmptyState icon={<Search />} title={t("مفيش نتايج", "No results")} body={t("جرّب كلمة تانية", "Try another word")} />
        ) : menu.cats.map((c) => {
          const items = menu.items.filter((i) => i.categoryId === c.id);
          if (!items.length) return null;
          return (
            <section key={c.id} data-cat={c.id} ref={(el) => { if (el) refs.current.set(c.id, el); else refs.current.delete(c.id); }}>
              <h2 className="px-4 pb-2 text-[19px] font-black">{nm(c.name)}</h2>
              <div className="divide-y divide-line border-y border-line bg-surface">{items.map((i) => <ItemCard key={i.id} i={i} n={qtyOf(i.id)} t={t} lang={lang} money={money} onPick={onPick} />)}</div>
            </section>
          );
        })}
        <ShopFooter shop={shop} branch={branch} t={t} lang={lang} />
      </main>
    </>
  );
}

function ItemCard({ i, n, t, lang, money, onPick }: { i: MenuItem; n: number; t: T; lang: Lang; money: (u: number) => string; onPick: (i: MenuItem) => void }) {
  const nm = (x: unknown) => nmL(x, lang);
  const photo = i.imageUrl ?? menuPhoto(i.name.ar);
  const off = !i.available;
  const pct = i.discount && i.price ? Math.round((i.discount / i.price) * 100) : 0;
  return (
    <button type="button" onClick={() => onPick(i)} disabled={off} data-item={i.id} aria-label={off ? `${nm(i.name)} · ${t("خلص", "Sold out")}` : undefined}
      className={cn("flex w-full items-stretch gap-3 px-4 py-3.5 text-start transition-colors", off ? "cursor-not-allowed" : "active:bg-surface-2")}>
      <span className={cn("flex min-w-0 flex-1 flex-col", off && "opacity-55")}>
        <span className="flex items-center gap-2">
          <span className="text-[16px] font-bold leading-snug">{nm(i.name)}</span>
          {pct > 0 ? <span className="num shrink-0 rounded-md bg-danger-soft px-1.5 py-0.5 text-[11.5px] font-black text-danger" dir="ltr">-{pct}%</span> : null}
        </span>
        {nm(i.description) ? <span className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{nm(i.description)}</span> : null}
        <span className="mt-auto flex items-center gap-2 pt-2">
          <span className={cn("num text-[16px] font-black", off ? "text-muted" : "text-ink")}>{money(i.price - (i.discount ?? 0))}</span>
          {i.discount ? <s className="num text-[13px] text-faint">{money(i.price)}</s> : null}
          {off ? <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[11.5px] font-bold text-muted">{t("خلص", "Sold out")}</span> : null}
        </span>
      </span>
      <span className="relative shrink-0">
        {photo ? <img src={photo} alt="" loading="lazy" className={cn("size-[104px] rounded-2xl bg-surface-2 object-cover", off && "opacity-50 grayscale")} /> : <span className="grid size-[104px] place-items-center rounded-2xl bg-surface-2"><ShoppingBag className="size-7 text-faint" /></span>}
        {off ? null : (
          <span className={cn("absolute -bottom-2 start-[-8px] grid h-9 min-w-9 place-items-center rounded-full px-2 text-[14px] font-black shadow-sf", n ? "bg-brass text-brass-ink" : "bg-surface text-brass-text")}>{n ? <span className="num">{n}</span> : <Plus className="size-5" strokeWidth={2.6} />}</span>
        )}
      </span>
    </button>
  );
}

/** the item's option groups: required / pick one / up to N, options with a counter where they can be picked more than once */
function OptionSheet({ item, groups, mods: modsIn, offMods, t, lang, money, onClose, onAdd }: {
  item: MenuItem | null; groups: ModifierGroup[]; mods: Modifier[]; offMods?: string[]; t: T; lang: Lang; money: (u: number) => string;
  onClose: () => void; onAdd: (mods: { m: Modifier; qty: number }[], qty: number, notes: string) => void;
}) {
  const nm = (n: unknown) => nmL(n, lang);
  const mods = useMemo(() => { const off = new Set(offMods ?? []); return modsIn.filter((m) => !off.has(m.id)); }, [modsIn, offMods]);
  const itemGroups = useMemo(() => (item ? item.modifierGroupIds.map((id) => groups.find((g) => g.id === id)).filter((g): g is ModifierGroup => !!g && mods.some((m) => m.groupId === g.id)) : []), [item, groups, mods]);
  const [picked, setPicked] = useState<Record<string, Record<string, number>>>({});
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!item) return;
    const init: Record<string, Record<string, number>> = {};
    for (const g of itemGroups) init[g.id] = Object.fromEntries(mods.filter((m) => m.groupId === g.id && m.isDefault && m.available).slice(0, Math.max(1, g.max || 1)).map((m) => [m.id, 1]));
    setPicked(init);
    setQty(1);
    setNotes("");
    setTried(false);
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = (gid: string) => Object.values(picked[gid] ?? {}).reduce((a, b) => a + b, 0);
  const limitOf = (m: Modifier) => m.maxQty ?? 1;
  const tap = (g: ModifierGroup, m: Modifier) => setPicked((p) => {
    const cur = { ...(p[g.id] ?? {}) };
    const n = cur[m.id] ?? 0;
    const lim = limitOf(m);
    if (g.max === 1 && lim === 1) return { ...p, [g.id]: n && !groupNeed(g) ? {} : { [m.id]: 1 } };
    if (lim === 1 && n) { delete cur[m.id]; return { ...p, [g.id]: cur }; }
    if (lim !== 0 && n >= lim) return p;
    if (g.max > 0 && total(g.id) >= g.max) return g.max === 1 ? { ...p, [g.id]: { [m.id]: 1 } } : p;
    cur[m.id] = n + 1;
    return { ...p, [g.id]: cur };
  });
  const less = (g: ModifierGroup, m: Modifier) => setPicked((p) => {
    const cur = { ...(p[g.id] ?? {}) };
    if ((cur[m.id] ?? 0) <= 1) delete cur[m.id]; else cur[m.id] -= 1;
    return { ...p, [g.id]: cur };
  });
  const chosen = itemGroups.flatMap((g) => Object.entries(picked[g.id] ?? {}).map(([id, q]) => ({ m: mods.find((x) => x.id === id)!, qty: q })).filter((x) => x.m));
  const missing = itemGroups.filter((g) => total(g.id) < groupNeed(g));
  const unit = item ? unitPrice(item, chosen) : 0;
  const submit = () => {
    setTried(true);
    if (missing.length) return;
    onAdd(chosen, qty, notes.trim());
  };
  const dir = lang === "en" ? "ltr" : "rtl";
  return (
    <Dialog open={!!item} onClose={onClose} size="lg" title={item ? nm(item.name) : ""} description={item ? nm(item.description) || undefined : undefined}
      footer={
        <div className="flex w-full items-center gap-3" dir={dir}>
          <Stepper qty={qty} onMinus={() => setQty((q) => Math.max(1, q - 1))} onPlus={() => setQty((q) => Math.min(50, q + 1))} t={t} />
          <Button size="lg" className="flex-1" onClick={submit}>{t("ضيف للسلة", "Add to cart")} · <span className="num">{money(unit * qty)}</span></Button>
        </div>
      }>
      <div className="grid gap-5" dir={dir}>
        {item && (item.imageUrl ?? menuPhoto(item.name.ar)) ? <img src={item.imageUrl ?? menuPhoto(item.name.ar) ?? undefined} alt="" className="h-44 w-full rounded-2xl object-cover" /> : null}
        {itemGroups.map((g) => {
          const bad = tried && total(g.id) < groupNeed(g);
          return (
            <fieldset key={g.id} className={cn("-mx-2 rounded-2xl p-2", bad && "bg-danger-soft/50 ring-2 ring-danger/40")}>
              <legend className="flex w-full items-center gap-2 text-[15px] font-bold">
                {nm(g.name)}
                <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-bold", groupNeed(g) ? "bg-brass/20 text-ink" : "bg-surface-2 text-muted")}>{groupNeed(g) ? t("مطلوب", "Required") : t("اختياري", "Optional")}</span>
                <span className="text-[12px] font-medium text-muted">{g.max === 1 ? t("اختار واحد", "Pick one") : g.max > 1 ? `${t("لحد", "Up to")} ${g.max}` : ""}</span>
              </legend>
              <div className="mt-2 grid gap-2">
                {mods.filter((m) => m.groupId === g.id).map((m) => {
                  const n = picked[g.id]?.[m.id] ?? 0;
                  const counter = limitOf(m) !== 1;
                  const p = m.price - (m.discount ?? 0);
                  return (
                    <div key={m.id} className="relative">
                      <button type="button" disabled={!m.available} onClick={() => tap(g, m)} aria-pressed={n > 0}
                        className={cn("flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start disabled:opacity-40", n ? "border-brass bg-brass/10" : "border-line bg-surface")}>
                        <span className={cn("num grid size-6 shrink-0 place-items-center border-2 text-[12px] font-black", g.max === 1 && !counter ? "rounded-full" : "rounded-md", n ? "border-brass bg-brass text-brass-ink" : "border-line-strong")}>
                          {n ? (counter ? n : <Check className="size-4" strokeWidth={3} />) : null}
                        </span>
                        <span className="flex-1 text-[14.5px] font-semibold">{nm(m.name)}{!m.available ? ` (${t("خلص", "sold out")})` : ""}</span>
                        {p ? <span className="num text-[13px] text-muted">+{money(p)}</span> : null}
                        {counter && n ? <span className="w-9" /> : null}
                      </button>
                      {counter && n ? <button type="button" aria-label={t("شيل واحد", "Remove one")} onClick={() => less(g, m)} className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg border border-line bg-surface text-[18px] font-bold">−</button> : null}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        <Textarea label={t("ملاحظة على الصنف (اختياري)", "Note for this item (optional)")} value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 200))} className="min-h-16" />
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
  const near = () => { setBusy(true); setDenied(false); locate((p) => { setBusy(false); if (p) onHere(p); else setDenied(true); }); };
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
    });
  };
  const save = () => { setTried(true); if (addrOk(a) && (!other || !a.phone.trim() || egPhone(a.phone))) onSave(other ? a : { ...a, name: "", phone: "" }); };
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
      <Button variant="secondary" icon={<LocateFixed />} loading={busy} onClick={pin}>{a.spot ? t("حدد موقعي تاني", "Update my location") : t("حدد موقعي على الخريطة", "Use my location")}</Button>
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
}) {
  const { step, setStep, shop, t, lang, money, mode, addr, branchId, lines, setCart, sub, menu } = p;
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

  // «ضيف معاها»: the items the restaurant chose, else cheap ready items from categories not in the cart yet
  const upsell = useMemo(() => {
    const inCart = new Set(lines.map((l) => l.item.id));
    const cats = new Set(lines.map((l) => l.item.categoryId));
    const pool = menu.items.filter((i) => i.available && !inCart.has(i.id));
    const chosen = o.upsellIds?.length ? pool.filter((i) => o.upsellIds!.includes(i.id)) : pool.filter((i) => !cats.has(i.categoryId)).sort((a, b) => a.price - b.price);
    return chosen.slice(0, 8);
  }, [lines, menu, o.upsellIds]);

  const [name, setName] = useState(p.me.name);
  const [phone, setPhone] = useState(p.me.phone);
  useEffect(() => { if (step === "confirm") { setName((n) => n || p.me.name); setPhone((x) => x || p.me.phone); } }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [when, setWhen] = useState<"now" | string>("now");
  const slots = useMemo(() => laterSlots(branch), [branch, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const openNow = isOpenNow(branch);
  useEffect(() => { if (step === "confirm" && !openNow && when === "now" && slots[0] && o.later !== false) setWhen(slots[0]); }, [step, openNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const dine = p.dine;
  const dinePay = dineOf(o).pay;
  const pay = dine ? (dinePay.cash || dinePay.card || hasTransfer(dinePay) ? dinePay : { ...dinePay, cash: true }) : payOf(o, branchId);
  const payOpts: { v: PayPick; label: string; sub: string; Icon: typeof Banknote }[] = [
    ...(pay.cash ? [{ v: "cash" as const, label: dine ? t("كاش عند الكاشير", "Cash at the cashier") : t("كاش عند الاستلام", "Cash on delivery"), sub: dine ? t("ادفع لما تستلم طلبك", "Pay when you get your order") : mode === "delivery" ? t("للمندوب", "To the driver") : t("في الفرع", "At the branch"), Icon: Banknote }] : []),
    ...(pay.card ? [{ v: "card" as const, label: dine ? t("كارت عند الكاشير", "Card at the cashier") : t("كارت عند الاستلام", "Card on delivery"), sub: dine ? t("مكنة الفيزا عند الكاشير", "Card machine at the cashier") : mode === "delivery" ? t("مكنة مع المندوب", "Driver brings a card machine") : t("في الفرع", "At the branch"), Icon: CreditCard }] : []),
    ...(hasTransfer(pay) ? [{ v: "wallet" as const, label: t("تحويل (إنستاباي / محفظة)", "Transfer (InstaPay / wallet)"), sub: [pay.instaLink || pay.walletNo ? "InstaPay" : "", pay.vfNo || pay.vfLink ? "Vodafone Cash" : "", pay.walletNo && !pay.instaLink ? pay.walletNo : ""].filter(Boolean).join(" · "), Icon: Wallet }] : []),
  ];
  const [payment, setPayment] = useState<PayPick>("cash");
  useEffect(() => { if (!payOpts.some((x) => x.v === payment) && payOpts[0]) setPayment(payOpts[0].v); }, [branchId, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [coupon, setCoupon] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const phoneOk = !!egPhone(phone);
  const hello = useHello(p.slug, phone);
  useEffect(() => { if (hello?.known && hello.firstName && !name.trim()) setName(hello.firstName); }, [hello]); // eslint-disable-line react-hooks/exhaustive-deps
  const whereOk = mode === "delivery" ? !!addr && addrOk(addr) && !!zone : !!branch && !gone.length;
  const copyNo = async (no?: string) => { try { await navigator.clipboard.writeText(no ?? ""); } catch { /* the number is on screen */ } };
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
  const needReceipt = payment === "wallet" && !receipt;

  const send = async () => {
    setTried(true);
    setError(null);
    if (!lines.length || short || gone.length) return;
    if (!name.trim() || !phoneOk) return setError(t("اكتب اسمك ورقم موبايل صحيح", "Enter your name and a valid mobile number"));
    if (!whereOk) return setStep("where");
    if (!dine && !openNow && when === "now") return setError(t("الفرع مقفول دلوقتي، اختار معاد بعدين", "The branch is closed now, pick a later time"));
    if (needReceipt) return setError(t("ارفع صورة وصل التحويل الأول", "Attach the transfer receipt first"));
    const bits = [
      !dine && when !== "now" ? `⏰ مطلوب الساعة ${slotLabel(when, "ar")}` : "",
      payment === "wallet" ? "💳 دفع بتحويل (الزبون رفع صورة الوصل)" : dine && payment === "card" ? "💳 كارت عند الكاشير" : "",
      note.trim(),
    ].filter(Boolean);
    setBusy(true);
    try {
      const at = mode === "delivery" && addr ? addrText(addr) : null;
      await p.onPlace({
        mode, customer: { name: name.trim(), phone: phone.trim() }, branchId,
        address: at && addr ? { zoneId: addr.zoneId, address: at.address, notes: at.notes } : null,
        lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })),
        note: (dine ? dineNote(dine.table, bits.join(" · ")) : bits.join(" · ")).slice(0, 300), payment: payment === "card" ? "card" : "cash", coupon: coupon.trim(), total: sub + fee, receipt: payment === "wallet" ? receipt : undefined,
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
      <Button size="lg" disabled={!lines.length || !!gone.length || short} onClick={() => setStep(whereOk || dine ? "confirm" : "where")} data-next>
        {t("متابعة", "Continue")} · <span className="num">{money(sub)}</span>
      </Button>
    </div>
  ) : step === "where" ? (
    <div className="flex w-full gap-2" dir={dir}>
      <Button variant="ghost" icon={<Back />} onClick={() => setStep("cart")}>{t("السلة", "Cart")}</Button>
      <Button size="lg" className="flex-1" disabled={!whereOk} onClick={() => setStep("confirm")} data-next>{t("متابعة", "Continue")}</Button>
    </div>
  ) : (
    <div className="grid w-full gap-2" dir={dir}>
      {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-semibold text-danger" role="alert">{error}</p> : null}
      <div className="flex gap-2">
        <Button variant="ghost" icon={<Back />} onClick={() => setStep(dine ? "cart" : "where")}>{t("رجوع", "Back")}</Button>
        <Button size="lg" className="flex-1" onClick={send} loading={busy} disabled={!lines.length || short || !!gone.length || needReceipt || receiptBusy} data-place>
          {dine && (dineOf(o).system ?? "full") === "full" ? t("نادي الجرسون يأكد طلبك", "Call the waiter to confirm") : t("أكّد الطلب", "Place order")} · <span className="num">{money(sub + fee)}</span>
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open={!!step} onClose={() => setStep(null)} size="lg" title={title} footer={footer}>
      <div className="grid gap-4" dir={dir}>
        <ol className={cn("grid gap-1.5", dine ? "grid-cols-2" : "grid-cols-3")} aria-label={t("الخطوات", "Steps")}>
          {steps.map((s, i) => <li key={s} className={cn("h-1.5 rounded-full", i <= at ? "bg-brass" : "bg-surface-2")} />)}
        </ol>

        {step === "cart" ? (
          <>
            {!lines.length ? <EmptyState icon={<ShoppingBag />} title={t("السلة فاضية", "Your cart is empty")} body={t("اختار من المنيو", "Pick something from the menu")} /> : null}
            <ul className="grid gap-2">
              {lines.map((l) => (
                <li key={l.key} className={cn("flex items-start gap-3 rounded-2xl border p-2.5", l.gone ? "border-danger/50 bg-danger-soft/40" : "border-line bg-surface")}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-bold">{nm(l.item.name)}</span>
                    {l.mods.length ? <span className="block text-[12.5px] text-muted">{l.mods.map((x) => `${nm(x.m.name)}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ")}</span> : null}
                    {l.notes ? <span className="block text-[12.5px] text-muted">📝 {l.notes}</span> : null}
                    {l.gone ? <span className="mt-1 block text-[12.5px] font-bold text-danger">{t("مش متاح في الفرع ده دلوقتي", "Not available at this branch now")}</span>
                      : <span className="num mt-1 block text-[14px] font-black text-brass">{money(unitPrice(l.item, l.mods) * l.qty)}</span>}
                  </span>
                  <Stepper qty={l.qty} t={t} trash={l.qty === 1 || l.gone} onMinus={() => setQty(l.key, l.gone ? -99 : -1)} onPlus={() => setQty(l.key, 1)} />
                </li>
              ))}
            </ul>
            {upsell.length && lines.length ? (
              <section className="grid gap-2">
                <h3 className="flex items-center gap-1.5 text-[15px] font-black"><Sparkles className="size-4 text-brass" />{t("ضيف معاها", "Goes well with")}</h3>
                <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {upsell.map((i) => {
                    const photo = i.imageUrl ?? menuPhoto(i.name.ar);
                    return (
                      <button key={i.id} type="button" onClick={() => p.onPick(i)} className="grid w-32 shrink-0 gap-1 rounded-2xl border border-line bg-surface p-2 text-start hover:border-brass">
                        {photo ? <img src={photo} alt="" loading="lazy" className="h-20 w-full rounded-xl object-cover" /> : <span className="grid h-20 place-items-center rounded-xl bg-surface-2"><ShoppingBag className="size-6 text-muted" /></span>}
                        <span className="line-clamp-2 text-[12.5px] font-bold leading-snug">{nm(i.name)}</span>
                        <span className="flex items-center justify-between"><span className="num text-[13px] font-black text-brass">{money(i.price - (i.discount ?? 0))}</span><Plus className="size-4" /></span>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t("الاسم", "Name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={tried && !name.trim() ? t("مطلوب", "Required") : undefined} />
              <Input label={t("رقم الموبايل", "Mobile number")} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" autoComplete="tel" error={tried && !phoneOk ? t("رقم مش صحيح", "Invalid number") : undefined} />
            </div>
            <HelloCard h={hello} t={t} lang={lang} money={money} slug={p.slug} />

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
              {payment === "wallet" ? (
                <div className="grid gap-2.5 rounded-2xl bg-surface-2 p-3 text-[13px]">
                  <p className="font-semibold">{t("1) حوّل الإجمالي", "1) Transfer the total")} <span className="num">{money(sub + fee)}</span></p>
                  <div className="flex flex-wrap gap-2">
                    {pay.instaLink ? <a href={pay.instaLink} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brass px-4 font-bold text-brass-ink"><Wallet className="size-4" />{t("ادفع بإنستاباي", "Pay with InstaPay")}</a> : null}
                    {pay.vfLink ? <a href={pay.vfLink} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#e60000] px-4 font-bold text-white"><Wallet className="size-4" />{t("ادفع فودافون كاش", "Pay with Vodafone Cash")}</a> : null}
                    {pay.walletNo ? <button type="button" onClick={() => void copyNo(pay.walletNo)} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-bold"><Copy className="size-4" />{t("إنستاباي / محفظة", "InstaPay / wallet")}: <span className="num" dir="ltr">{pay.walletNo}</span></button> : null}
                    {pay.vfNo ? <button type="button" onClick={() => void copyNo(pay.vfNo)} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-bold"><Copy className="size-4" />{t("فودافون كاش", "Vodafone Cash")}: <span className="num" dir="ltr">{pay.vfNo}</span></button> : null}
                  </div>
                  <p className="font-semibold">{t("2) ارفع صورة وصل التحويل", "2) Attach the transfer receipt")}</p>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-3", receipt ? "border-ok bg-ok/5" : tried ? "border-danger" : "border-line-strong")}>
                    {receipt ? <img src={receipt} alt="" className="size-16 rounded-lg object-cover" /> : <span className="grid size-16 place-items-center rounded-lg bg-surface"><Receipt className="size-6 text-muted" /></span>}
                    <span className="flex-1">
                      <span className="block font-bold">{receiptBusy ? t("بنجهّز الصورة...", "Preparing...") : receipt ? t("الوصل اترفع ✓", "Receipt attached ✓") : t("اختار صورة الوصل", "Choose the receipt photo")}</span>
                      <span className="block text-[12px] text-muted">{receipt ? t("اضغط لو عايز تغيّرها", "Tap to change it") : t("سكرين شوت من التطبيق أو صورة الإشعار", "A screenshot from the app or the SMS")}</span>
                    </span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pickReceipt(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <p className="text-[12px] text-muted">{t("الكاشير بيشوف الوصل ويتأكد من المبلغ قبل ما الطلب يدخل المطبخ.", "The cashier checks the receipt and amount before the order goes to the kitchen.")}</p>
                </div>
              ) : null}
            </div>

            <Input label={t("كوبون أو كود نقاط (اختياري)", "Coupon or points code (optional)")} value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} dir="ltr" hint={t("الخصم بيتأكد ويتطبق لما المطعم يقبل الطلب", "The discount is checked when the restaurant accepts your order")} />
            <Input label={t("ملاحظات على الطلب (اختياري)", "Order notes (optional)")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 160))} />

            <dl className="grid gap-1.5 rounded-2xl bg-surface-2 p-3 text-[14px]">
              <div className="flex justify-between"><dt>{t("الأصناف", "Items")}</dt><dd className="num font-bold">{money(sub)}</dd></div>
              {mode === "delivery" ? <div className="flex justify-between"><dt>{t("التوصيل", "Delivery")}</dt><dd className="num font-bold">{zone ? (fee ? money(fee) : t("مجاناً", "Free")) : "—"}</dd></div> : null}
              <div className="flex justify-between border-t border-line pt-1.5 text-[16px]"><dt className="font-black">{t("الإجمالي", "Total")}</dt><dd className="num font-black">{money(sub + fee)}</dd></div>
              <p className="text-[12px] text-muted">{t("الإجمالي النهائي (والضريبة والخصومات لو فيه) بيتأكد لما المطعم يقبل طلبك.", "The final total (tax and discounts) is confirmed when the restaurant accepts your order.")}</p>
            </dl>
          </>
        ) : null}
      </div>
    </Dialog>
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
            {h && !live ? <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => onReorder(h)}>{t("اطلبه تاني", "Order again")}</Button> : null}
          </div>
        );
      })}
    </main>
  );
}

function MeView({ hello, slug, money, shop, t, lang, setLang, me, setMe, addrs, setAddrs, install }: {
  hello: OnlineHello | null; slug: string; money: (u: number) => string; shop: Shop; t: T; lang: Lang; setLang: (l: Lang) => void; me: { name: string; phone: string }; setMe: (m: ReturnType<typeof loadMe>) => void; addrs: Addr[]; setAddrs: (a: Addr[]) => void; install: (() => Promise<void>) | null;
}) {
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(me.phone);
  const [saved, setSaved] = useState(false);
  const save = () => { if (!name.trim() || !egPhone(phone)) return; saveMe(name.trim(), phone.trim()); setMe(loadMe()); setSaved(true); setTimeout(() => setSaved(false), 1500); };
  const forget = () => { saveJSON("westeros.online.me", {}); setMe(loadMe()); setName(""); setPhone(""); setAddrs([]); };
  return (
    <main className="mx-auto grid max-w-3xl gap-4 px-4 pt-4">
      <HelloCard h={hello} t={t} lang={lang} money={money} slug={slug} />
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-[16px] font-black">{t("بياناتي", "My details")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t("الاسم", "Name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <Input label={t("رقم الموبايل", "Mobile number")} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" autoComplete="tel" error={phone && !egPhone(phone) ? t("رقم مش صحيح", "Invalid number") : undefined} />
        </div>
        <Button onClick={save} icon={saved ? <Check /> : undefined}>{saved ? t("اتحفظ", "Saved") : t("احفظ", "Save")}</Button>
        <p className="text-[12px] text-muted">{t("بياناتك بتتحفظ على الجهاز ده 90 يوم عشان متكتبهاش كل مرة.", "Your details stay on this device for 90 days.")}</p>
      </section>
      <section className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-[16px] font-black">{t("عناويني", "My addresses")}</h2>
        {!addrs.length ? <p className="text-[13px] text-muted">{t("لسه مفيش عناوين. هتضيفها أول ما تطلب توصيل.", "No addresses yet. You'll add one with your first delivery.")}</p> : null}
        {addrs.map((a) => {
          const Icon = KIND_ICON[a.kind];
          return (
            <div key={a.id} className="flex items-center gap-3 rounded-xl bg-surface-2 p-2.5">
              <Icon className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block font-bold">{addrTitle(a, lang)} · {nmL(shop.zones.find((z) => z.id === a.zoneId)?.name, lang)}</span><span className="block truncate text-[12.5px] text-muted">{a.street}</span></span>
              <button type="button" aria-label={t("امسح", "Delete")} onClick={() => setAddrs(addrs.filter((x) => x.id !== a.id))} className="grid size-9 place-items-center rounded-full border border-line"><Trash2 className="size-4 text-danger" /></button>
            </div>
          );
        })}
      </section>
      <section className="grid gap-2 rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-[16px] font-black">{t("الإعدادات", "Settings")}</h2>
        <div className="grid grid-cols-2 gap-2">
          {(["ar", "en"] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} className={cn("h-11 rounded-xl border font-bold", lang === l ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>{l === "ar" ? "العربي" : "English"}</button>
          ))}
        </div>
        {install ? <Button variant="secondary" icon={<Download />} onClick={install}>{t("ثبّت التطبيق على موبايلك", "Install the app")}</Button> : null}
        <Button variant="ghost" onClick={forget}>{t("امسح بياناتي من الجهاز ده", "Forget me on this device")}</Button>
      </section>
    </main>
  );
}

/** آخر الموقع (Saqr 2026-12-25): بيانات النشاط والفرع من النظام: العنوان، التليفون، واتساب، واللينكات */
function ShopFooter({ shop, branch, t, lang }: { shop: Shop; branch: ShopBranch | null | undefined; t: T; lang: Lang }) {
  const b = shop.online.brand ?? {};
  const nmx = (v: unknown) => nmL(v as Shop["restaurant"]["name"], lang);
  const addr = (branch && nmx(branch.address)) || b.address || "";
  const phone = branch?.phone || b.phone || shop.restaurant.phone || "";
  const wa = (b.whatsapp ?? "").replace(/[^\d]/g, "");
  const waNo = wa.startsWith("0") ? `2${wa}` : wa;
  const url = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u.replace(/^@/, "")}`);
  const social = (u: string | undefined, base: string) => (!u ? "" : /^https?:|\./i.test(u) ? url(u) : `${base}${u.replace(/^@/, "")}`);
  const links = [
    { href: social(b.facebook, "https://facebook.com/"), label: "Facebook" },
    { href: social(b.instagram, "https://instagram.com/"), label: "Instagram" },
    { href: social(b.tiktok, "https://tiktok.com/@"), label: "TikTok" },
    { href: b.website ? url(b.website) : "", label: t("الموقع", "Website") },
  ].filter((l) => l.href);
  return (
    <footer className="mx-4 mb-4 grid gap-2 rounded-2xl border border-line bg-surface p-4 text-center">
      <p className="text-[14px] font-black">{nmL(shop.restaurant.name, lang)}</p>
      {b.about && lang === "ar" ? <p className="text-[12.5px] text-muted">{b.about}</p> : null}
      {addr ? <p className="text-[12.5px] text-muted">{branch ? `${branchTitle(nmx(branch.name), lang)} · ` : ""}{addr}</p> : null}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {phone ? <a href={`tel:${phone}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-bold"><Phone className="size-4" /><span className="num" dir="ltr">{phone}</span></a> : null}
        {waNo ? <a href={`https://wa.me/${waNo}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-bold">WhatsApp</a> : null}
        {links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-line px-3 text-[13px] font-bold">{l.label}</a>)}
      </div>
    </footer>
  );
}
