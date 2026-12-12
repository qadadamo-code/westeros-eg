/**
 * صفحة الطلب أونلاين للزبون /r/:slug (Saqr 2026-12-11): توصيل أو استلام من الفرع → المنيو بأسعار قناة البيع واختيارات
 * كل صنف → السلة → الاسم والموبايل والعنوان → «ابعت الطلب». الطلب بيروح لكاشير الفرع يقبله، والزبون بيتابع من /r/:slug/o/:id.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Bike, Check, ChevronLeft, Gift, LocateFixed, Minus, Phone, Plus, ShoppingBag, Store, Trash2 } from "lucide-react";
import { useRepo } from "@/data/hooks";
import type { LatLng, MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { zoneFor } from "@/modules/delivery/geo";
import { formatMoney, major, type Units } from "@/lib/money";
import { loadJSON, saveJSON } from "@/lib/storage";
import { cn } from "@/lib/cn";
import { Button, Dialog, EmptyState, Input, Spinner, Textarea } from "@/ui";
import { menuPhoto } from "@/data/westeros/menuImages";
import { groupNeed } from "@/modules/pos/requiredOptions";
import { mainBranchOf } from "../menu/menuBranch";
import { egPhone, fetchShop, placeError, placeOnline, shopMenu, unitPrice, zoneFeeFor, type Shop } from "./setup";

const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const nm = (n: unknown) => (typeof n === "string" ? n : (n as { ar?: string; en?: string } | null)?.ar || (n as { en?: string } | null)?.en || "");
type Mode = "delivery" | "takeaway";

/** «حدد منطقتي من موقعي» (Saqr 2026-12-12): لوكيشن الزبون → المنطقة اللي حدودها مرسومة → الرسوم والوقت على طول. */
function LocateMe({ shop, spot, onFound }: { shop: Shop; spot: LatLng | null; onFound: (zoneId: string | null, p: LatLng) => void }) {
  const [state, setState] = useState<"idle" | "busy" | "out" | "denied">("idle");
  const drawn = shop.zones.filter((z) => z.geometry);
  if (!drawn.length || typeof navigator === "undefined" || !navigator.geolocation) return null;
  const go = () => {
    setState("busy");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: Math.round(pos.coords.latitude * 1e5) / 1e5, lng: Math.round(pos.coords.longitude * 1e5) / 1e5 };
        const z = zoneFor(p, drawn.map((x) => ({ ...x, active: true, hours: null, geometry: x.geometry ?? null })));
        setState(z ? "idle" : "out");
        onFound(z?.id ?? null, p);
      },
      () => setState("denied"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };
  return (
    <div className="grid gap-1">
      <Button variant="secondary" icon={<LocateFixed />} loading={state === "busy"} onClick={go}>{spot ? "حدد موقعي تاني" : "حدد منطقتي من موقعي"}</Button>
      {state === "out" ? <p className="text-[12.5px] font-semibold text-danger">موقعك برا مناطق التوصيل المرسومة. اختار أقرب منطقة من القائمة أو اطلب استلام من الفرع.</p>
        : state === "denied" ? <p className="text-[12.5px] text-muted">مقدرناش نوصل لموقعك. اسمح للمتصفح بالموقع أو اختار المنطقة من القائمة.</p>
        : spot ? <p className="text-[12.5px] text-muted">📍 موقعك اتحدد وهيتبعت مع الطلب للمندوب.</p> : null}
    </div>
  );
}
const withSpot = (notes: string, p: LatLng | null) => (p ? `${notes.slice(0, 145)}${notes ? " " : ""}📍 https://maps.google.com/?q=${p.lat},${p.lng}` : notes);
type Line = { key: string; item: MenuItem; mods: { m: Modifier; qty: number }[]; qty: number; notes: string };
type Saved = { name: string; phone: string; zoneId: string; address: string; notes: string };
const SAVED_KEY = "westeros.online.me";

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

  if (shop === undefined) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!shop) return <Center title="الصفحة مش موجودة" body={err ? "اتأكد من اللينك وجرّب تاني" : "اتأكد من اللينك"} />;
  if (!shop.online.on || (!shop.online.delivery && !shop.online.takeaway))
    return <Center title={nm(shop.restaurant.name)} body="الطلب أونلاين مش متاح دلوقتي" phone={shop.restaurant.phone} />;
  return <Store_ shop={shop} slug={slug} onDone={(id) => nav(`/r/${slug}/o/${id}`)} />;
}

function Center({ title, body, phone }: { title: string; body: string; phone?: string | null }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl">
      <EmptyState icon={<ShoppingBag />} title={title} body={body} action={phone ? <a href={`tel:${phone}`} className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 font-bold"><Phone className="size-4" />{phone}</a> : undefined} />
    </div>
  );
}

function Store_({ shop, slug, onDone }: { shop: Shop; slug: string; onDone: (id: string) => void }) {
  const repo = useRepo();
  const o = shop.online;
  const saved = loadJSON<Saved>(SAVED_KEY, { name: "", phone: "", zoneId: "", address: "", notes: "" });
  const tills = shop.branches.filter((b) => !b.isCentral);
  const main = mainBranchOf(shop.branches);
  const [mode, setMode] = useState<Mode>(o.delivery ? "delivery" : "takeaway");
  const [zoneId, setZoneId] = useState(saved.zoneId && shop.zones.some((z) => z.id === saved.zoneId) ? saved.zoneId : "");
  const [spot, setSpot] = useState<LatLng | null>(null);
  const located = (id: string | null, p: LatLng) => { setSpot(p); if (id) setZoneId(id); };
  const [pickBranch, setPickBranch] = useState<string>(o.branchId ?? main ?? tills[0]?.id ?? "");
  const zone = shop.zones.find((z) => z.id === zoneId) ?? null;
  const branchId = mode === "delivery" ? zone?.branchId ?? o.branchId ?? main : pickBranch || main;
  const menu = useMemo(() => shopMenu(shop, mode, branchId ?? null), [shop, mode, branchId]);
  const [cat, setCat] = useState<string | null>(null);
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [checkout, setCheckout] = useState(false);
  const catRefs = useRef(new Map<string, HTMLElement>());

  // the cart follows the menu of the channel/branch: prices refresh, items no longer sold drop out
  useEffect(() => {
    setCart((c) => c.flatMap((l) => {
      const it = menu.items.find((i) => i.id === l.item.id);
      if (!it) return [];
      return [{ ...l, item: it, mods: l.mods.map((x) => ({ ...x, m: menu.mods.find((m) => m.id === x.m.id) ?? x.m })) }];
    }));
  }, [menu]);

  const sub = cart.reduce((a, l) => a + unitPrice(l.item, l.mods) * l.qty, 0);
  const count = cart.reduce((a, l) => a + l.qty, 0);
  const add = (item: MenuItem, mods: { m: Modifier; qty: number }[], qty: number, notes: string) => {
    const key = `${item.id}|${mods.map((x) => `${x.m.id}x${x.qty}`).sort().join(",")}|${notes}`;
    setCart((c) => (c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l)) : [...c, { key, item, mods, qty, notes }]));
  };
  const pick = (item: MenuItem) => {
    if (!item.available) return;
    const gs = item.modifierGroupIds.filter((g) => menu.groups.some((x) => x.id === g) && menu.mods.some((m) => m.groupId === g));
    if (gs.length) setSheet(item);
    else add(item, [], 1, "");
  };
  const go = (id: string) => {
    setCat(id);
    catRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-dvh bg-bg pb-28 text-ink" dir="rtl">
      <header className="relative overflow-hidden border-b border-line bg-surface px-4 pb-4 pt-6">
        <div className="pointer-events-none absolute inset-0 opacity-[0.08]" style={{ background: `radial-gradient(circle at 80% 0%, ${shop.restaurant.brandColor || "#c9a227"}, transparent 60%)` }} />
        <div className="relative mx-auto grid max-w-3xl gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-[26px] font-black leading-tight">{nm(shop.restaurant.name)}</h1>
              {o.welcome ? <p className="mt-1 text-[14px] text-muted">{o.welcome}</p> : null}
            </div>
            {shop.restaurant.phone ? <a href={`tel:${shop.restaurant.phone}`} aria-label="اتصل بالمطعم" className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface-2"><Phone className="size-5" /></a> : null}
          </div>
          {o.delivery && o.takeaway ? (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الطلب">
              {([["delivery", "توصيل", Bike], ["takeaway", "استلام من الفرع", Store]] as const).map(([v, label, Icon]) => (
                <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
                  className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border text-[15px] font-bold transition-colors", mode === v ? "border-brass bg-brass/15 text-ink" : "border-line bg-surface-2 text-muted")}>
                  <Icon className="size-5" />{label}
                </button>
              ))}
            </div>
          ) : null}
          {mode === "delivery" ? (
            <label className="grid gap-1 text-[13px] font-semibold text-ink-2">
              منطقتك
              <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} className="h-12 rounded-2xl border border-line bg-surface-2 px-3 text-[15px] font-semibold text-ink">
                <option value="">اختار المنطقة…</option>
                {shop.zones.map((z) => <option key={z.id} value={z.id}>{nm(z.name)} · توصيل {money(z.fee)}{z.etaMax ? ` · ${z.etaMin}-${z.etaMax} دقيقة` : ""}</option>)}
              </select>
            </label>
          ) : null}
          {mode === "delivery" ? (
            <LocateMe shop={shop} spot={spot} onFound={located} />
          ) : tills.length > 1 ? (
            <label className="grid gap-1 text-[13px] font-semibold text-ink-2">
              الفرع
              <select value={pickBranch} onChange={(e) => setPickBranch(e.target.value)} className="h-12 rounded-2xl border border-line bg-surface-2 px-3 text-[15px] font-semibold text-ink">
                {tills.map((b) => <option key={b.id} value={b.id}>{nm(b.name)}{nm(b.address) ? ` · ${nm(b.address)}` : ""}</option>)}
              </select>
            </label>
          ) : null}
          {o.firstOrder.on && o.firstOrder.value > 0 ? (
            <p className="flex items-center gap-2 rounded-2xl bg-brass/15 px-3 py-2 text-[13.5px] font-semibold"><Gift className="size-4 shrink-0 text-brass" />أول طلب أونلاين ليك؟ خصم {o.firstOrder.kind === "pct" ? `${o.firstOrder.value}%` : money(major(o.firstOrder.value))} عليه</p>
          ) : null}
        </div>
      </header>

      <nav className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur" aria-label="الأقسام">
        <div className="no-scrollbar mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 py-2.5">
          {menu.cats.map((c) => (
            <button key={c.id} type="button" onClick={() => go(c.id)} className={cn("h-9 shrink-0 rounded-full border px-4 text-[13.5px] font-bold", cat === c.id ? "border-brass bg-brass text-black" : "border-line bg-surface")}>{nm(c.name)}</button>
          ))}
        </div>
      </nav>

      <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-4">
        {!menu.items.length ? <EmptyState icon={<ShoppingBag />} title="مفيش أصناف متاحة دلوقتي" body="جرّب تاني بعد شوية" /> : null}
        {menu.cats.map((c) => (
          <section key={c.id} ref={(el) => { if (el) catRefs.current.set(c.id, el); }} className="scroll-mt-16">
            <h2 className="mb-2 text-[18px] font-black">{nm(c.name)}</h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {menu.items.filter((i) => i.categoryId === c.id).map((i) => {
                const n = cart.filter((l) => l.item.id === i.id).reduce((a, l) => a + l.qty, 0);
                return (
                  <button key={i.id} type="button" onClick={() => pick(i)} disabled={!i.available} data-item={i.id}
                    className="flex min-h-24 items-stretch gap-3 rounded-2xl border border-line bg-surface p-2.5 text-start transition-colors hover:border-brass disabled:opacity-50">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15.5px] font-bold leading-snug">{nm(i.name)}</span>
                      {nm(i.description) ? <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-muted">{nm(i.description)}</span> : null}
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className="num text-[15px] font-black text-brass">{money(i.price - (i.discount ?? 0))}</span>
                        {i.discount ? <s className="num text-[12.5px] text-muted">{money(i.price)}</s> : null}
                        {!i.available ? <span className="text-[12px] font-bold text-danger">خلص</span> : null}
                      </span>
                    </span>
                    <span className="relative shrink-0">
                      {(i.imageUrl ?? menuPhoto(i.name.ar)) ? <img src={i.imageUrl ?? menuPhoto(i.name.ar) ?? undefined} alt="" loading="lazy" className="size-24 rounded-xl object-cover" /> : <span className="grid size-24 place-items-center rounded-xl bg-surface-2"><ShoppingBag className="size-7 text-muted" /></span>}
                      <span className={cn("absolute -bottom-1.5 start-1/2 grid h-8 min-w-8 -translate-x-1/2 place-items-center rounded-full px-2 text-[14px] font-black shadow", n ? "bg-brass text-black" : "border border-line bg-surface")}>{n ? <span className="num">{n}</span> : <Plus className="size-4" />}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      {count ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 p-3 backdrop-blur">
          <button type="button" onClick={() => setCheckout(true)} className="mx-auto flex h-14 w-full max-w-3xl items-center gap-3 rounded-2xl bg-brass px-4 text-black" data-cart>
            <span className="num grid size-8 place-items-center rounded-full bg-black/15 text-[15px] font-black">{count}</span>
            <span className="flex-1 text-start text-[16px] font-black">كمّل الطلب</span>
            <span className="num text-[16px] font-black">{money(sub)}</span>
            <ChevronLeft className="size-5" />
          </button>
        </div>
      ) : null}

      <OptionSheet item={sheet} groups={menu.groups} mods={menu.mods} offMods={sheet ? shop.lists.itemOffMods?.[sheet.id] : undefined} onClose={() => setSheet(null)}
        onAdd={(mods, qty, notes) => { if (sheet) add(sheet, mods, qty, notes); setSheet(null); }} />
      <Checkout open={checkout} onClose={() => setCheckout(false)} shop={shop} mode={mode} zoneId={zoneId} setZoneId={setZoneId} spot={spot} located={located} branchId={branchId ?? null}
        cart={cart} setCart={setCart} sub={sub} saved={saved}
        onPlace={async (input) => {
          const r = await placeOnline(repo, slug, input);
          saveJSON(SAVED_KEY, { name: input.customer.name, phone: input.customer.phone, zoneId: input.address?.zoneId ?? zoneId, address: input.address?.address ?? saved.address, notes: (input.address?.notes ?? saved.notes).replace(/\s*📍 https:\/\/maps\.google\.com\S*/g, "") });
          const mine = loadJSON<string[]>(`westeros.online.orders.${slug}`, []);
          saveJSON(`westeros.online.orders.${slug}`, [r.id, ...mine].slice(0, 10));
          onDone(r.id);
        }} />
    </div>
  );
}

/** the item's option groups: required / pick one / up to N, options with a counter where they can be picked more than once */
function OptionSheet({ item, groups, mods: modsIn, offMods, onClose, onAdd }: {
  item: MenuItem | null; groups: ModifierGroup[]; mods: Modifier[]; offMods?: string[];
  onClose: () => void; onAdd: (mods: { m: Modifier; qty: number }[], qty: number, notes: string) => void;
}) {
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
  return (
    <Dialog open={!!item} onClose={onClose} size="lg" title={item ? nm(item.name) : ""} description={item ? nm(item.description) || undefined : undefined}
      footer={
        <div className="flex w-full items-center gap-3">
          <div className="flex items-center gap-1 rounded-full border border-line p-1">
            <button type="button" aria-label="قلل" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid size-9 place-items-center rounded-full bg-surface-2"><Minus className="size-4" /></button>
            <span className="num w-8 text-center text-[16px] font-black">{qty}</span>
            <button type="button" aria-label="زوّد" onClick={() => setQty((q) => Math.min(50, q + 1))} className="grid size-9 place-items-center rounded-full bg-surface-2"><Plus className="size-4" /></button>
          </div>
          <Button size="lg" className="flex-1" onClick={submit}>ضيف للسلة · <span className="num">{money(unit * qty)}</span></Button>
        </div>
      }>
      <div className="grid gap-5" dir="rtl">
        {item && (item.imageUrl ?? menuPhoto(item.name.ar)) ? <img src={item.imageUrl ?? menuPhoto(item.name.ar) ?? undefined} alt="" className="h-44 w-full rounded-2xl object-cover" /> : null}
        {itemGroups.map((g) => {
          const bad = tried && total(g.id) < groupNeed(g);
          return (
            <fieldset key={g.id} className={cn("-mx-2 rounded-2xl p-2", bad && "bg-danger-soft/50 ring-2 ring-danger/40")}>
              <legend className="flex w-full items-center gap-2 text-[15px] font-bold">
                {nm(g.name)}
                <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-bold", groupNeed(g) ? "bg-brass/20 text-ink" : "bg-surface-2 text-muted")}>{groupNeed(g) ? "مطلوب" : "اختياري"}</span>
                <span className="text-[12px] font-medium text-muted">{g.max === 1 ? "اختار واحد" : g.max > 1 ? `لحد ${g.max}` : ""}</span>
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
                        <span className={cn("num grid size-6 shrink-0 place-items-center border-2 text-[12px] font-black", g.max === 1 && !counter ? "rounded-full" : "rounded-md", n ? "border-brass bg-brass text-black" : "border-line-strong")}>
                          {n ? (counter ? n : <Check className="size-4" strokeWidth={3} />) : null}
                        </span>
                        <span className="flex-1 text-[14.5px] font-semibold">{nm(m.name)}{!m.available ? " (خلص)" : ""}</span>
                        {p ? <span className="num text-[13px] text-muted">+{money(p)}</span> : null}
                        {counter && n ? <span className="w-9" /> : null}
                      </button>
                      {counter && n ? <button type="button" aria-label="شيل واحد" onClick={() => less(g, m)} className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg border border-line bg-surface text-[18px] font-bold">−</button> : null}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        <Textarea label="ملاحظة على الصنف (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 200))} className="min-h-16" />
      </div>
    </Dialog>
  );
}

function Checkout({ open, onClose, shop, mode, zoneId, setZoneId, spot, located, branchId, cart, setCart, sub, saved, onPlace }: {
  open: boolean; onClose: () => void; shop: Shop; mode: Mode; zoneId: string; setZoneId: (v: string) => void; spot: LatLng | null; located: (zoneId: string | null, p: LatLng) => void; branchId: string | null;
  cart: Line[]; setCart: (f: (c: Line[]) => Line[]) => void; sub: number; saved: Saved;
  onPlace: (input: Parameters<typeof placeOnline>[2]) => Promise<void>;
}) {
  const o = shop.online;
  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [address, setAddress] = useState(saved.address);
  const [addrNotes, setAddrNotes] = useState(saved.notes);
  const [note, setNote] = useState("");
  const [coupon, setCoupon] = useState("");
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const zone = shop.zones.find((z) => z.id === zoneId) ?? null;
  const fee = mode === "delivery" ? zoneFeeFor(zone, sub) : 0;
  const minOrder = Math.max(major(o.minOrder || 0), mode === "delivery" ? zone?.minOrder ?? 0 : 0);
  const short = minOrder > 0 && sub < minOrder;
  const phoneOk = !!egPhone(phone);
  const setQty = (key: string, d: number) => setCart((c) => c.flatMap((l) => (l.key !== key ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(50, l.qty + d) }])));

  const send = async () => {
    setTried(true);
    setError(null);
    if (!cart.length || short) return;
    if (!name.trim() || !phoneOk) return setError("اكتب اسمك ورقم موبايل صحيح");
    if (mode === "delivery" && (!zone || !address.trim())) return setError("اختار المنطقة واكتب العنوان");
    setBusy(true);
    try {
      await onPlace({
        mode, customer: { name: name.trim(), phone: phone.trim() }, branchId,
        address: mode === "delivery" ? { zoneId, address: address.trim(), notes: withSpot(addrNotes.trim(), spot) } : null,
        lines: cart.map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })),
        note: note.trim(), payment, coupon: coupon.trim(), total: sub + fee,
      });
    } catch (e) {
      setError(placeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="طلبك"
      footer={
        <div className="grid w-full gap-2">
          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-semibold text-danger" role="alert">{error}</p> : null}
          <Button size="lg" onClick={send} loading={busy} disabled={!cart.length || short} data-place>
            ابعت الطلب · <span className="num">{money(sub + fee)}</span>
          </Button>
        </div>
      }>
      <div className="grid gap-4" dir="rtl">
        <ul className="grid gap-2">
          {cart.map((l) => (
            <li key={l.key} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-bold">{nm(l.item.name)}</span>
                {l.mods.length ? <span className="block text-[12.5px] text-muted">{l.mods.map((x) => `${nm(x.m.name)}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ")}</span> : null}
                {l.notes ? <span className="block text-[12.5px] text-muted">📝 {l.notes}</span> : null}
                <span className="num mt-1 block text-[14px] font-black text-brass">{money(unitPrice(l.item, l.mods) * l.qty)}</span>
              </span>
              <span className="flex items-center gap-1 rounded-full border border-line p-1">
                <button type="button" aria-label="زوّد" onClick={() => setQty(l.key, 1)} className="grid size-8 place-items-center rounded-full bg-surface-2"><Plus className="size-4" /></button>
                <span className="num w-6 text-center font-black">{l.qty}</span>
                <button type="button" aria-label={l.qty === 1 ? "شيل" : "قلل"} onClick={() => setQty(l.key, -1)} className="grid size-8 place-items-center rounded-full bg-surface-2">{l.qty === 1 ? <Trash2 className="size-4 text-danger" /> : <Minus className="size-4" />}</button>
              </span>
            </li>
          ))}
        </ul>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="الاسم" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={tried && !name.trim() ? "مطلوب" : undefined} />
          <Input label="رقم الموبايل" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" autoComplete="tel" error={tried && !phoneOk ? "رقم مش صحيح" : undefined} />
        </div>
        {mode === "delivery" ? (
          <div className="grid gap-3">
            <label className="grid gap-1 text-[13px] font-semibold text-ink-2">
              المنطقة
              <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={cn("h-12 rounded-2xl border bg-surface-2 px-3 text-[15px] font-semibold text-ink", tried && !zone ? "border-danger" : "border-line")}>
                <option value="">اختار المنطقة…</option>
                {shop.zones.map((z) => <option key={z.id} value={z.id}>{nm(z.name)} · {money(z.fee)}</option>)}
              </select>
            </label>
            <LocateMe shop={shop} spot={spot} onFound={located} />
            <Input label="العنوان بالتفصيل" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الشارع، رقم العمارة، الدور، الشقة" autoComplete="street-address" error={tried && !address.trim() ? "مطلوب" : undefined} />
            <Input label="علامة مميزة (اختياري)" value={addrNotes} onChange={(e) => setAddrNotes(e.target.value)} />
          </div>
        ) : null}
        <Input label="ملاحظات على الطلب (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Input label="كوبون خصم (اختياري)" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} dir="ltr" hint="الخصم بيتأكد ويتطبق لما المطعم يقبل الطلب" />
        {o.payCard ? (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="الدفع">
            {([["cash", "كاش عند الاستلام"], ["card", "كارت عند الاستلام"]] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={payment === v} onClick={() => setPayment(v)} className={cn("h-11 rounded-xl border text-[14px] font-bold", payment === v ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>{label}</button>
            ))}
          </div>
        ) : <p className="text-[13px] text-muted">الدفع كاش عند الاستلام</p>}

        <dl className="grid gap-1.5 rounded-2xl bg-surface-2 p-3 text-[14px]">
          <div className="flex justify-between"><dt>الأصناف</dt><dd className="num font-bold">{money(sub)}</dd></div>
          {mode === "delivery" ? <div className="flex justify-between"><dt>التوصيل</dt><dd className="num font-bold">{zone ? (fee ? money(fee) : "مجاناً") : "—"}</dd></div> : null}
          <div className="flex justify-between border-t border-line pt-1.5 text-[16px]"><dt className="font-black">الإجمالي</dt><dd className="num font-black">{money(sub + fee)}</dd></div>
          {short ? <p className="text-[13px] font-semibold text-danger">أقل طلب {money(minOrder)}</p> : null}
          <p className="text-[12px] text-muted">الإجمالي النهائي (والضريبة والخصومات لو فيه) بيتأكد لما المطعم يقبل طلبك.</p>
        </dl>
      </div>
    </Dialog>
  );
}
