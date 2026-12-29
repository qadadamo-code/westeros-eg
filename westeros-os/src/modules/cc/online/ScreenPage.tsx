/**
 * شاشة العرض في المطعم (Saqr 2026-12-29): لينك بيتفتح على متصفح التلفزيون السمارت أو أي شاشة عرض.
 * بتلف الشرايح لوحدها، وبتسحب التعديلات كل 3 دقايق، وبتشتغل من آخر نسخة محفوظة لو النت فصل.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useRepo } from "@/data/hooks";
import type { AdScreen } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { fetchShop, type Shop } from "./setup";
import { screenSlides, slideMs } from "./screens";
import { SlideView, type ScreenItem } from "./ScreenView";

const REFRESH = 3 * 60_000;
type Snap = { screen: AdScreen; items: ScreenItem[]; logo: string | null; name: string };

function snapOf(shop: Shop, id: string): Snap | null {
  const screen = (shop.online.screens ?? []).find((s) => s.id === id);
  if (!screen) return null;
  const want = new Set(screen.slides.map((x) => x.itemId).filter(Boolean) as string[]);
  const items = shop.items.filter((i) => want.has(i.id)).map((i) => ({ id: i.id, name: i.name.ar, price: i.price, discount: i.discount ?? 0, imageUrl: i.imageUrl, desc: i.description?.ar ?? "" }));
  return { screen, items, logo: shop.online.logo ?? null, name: typeof shop.restaurant.name === "string" ? shop.restaurant.name : shop.restaurant.name.ar };
}

export default function ScreenPage() {
  const { restaurantSlug = "", screenId = "" } = useParams();
  const repo = useRepo();
  const key = `westeros.screen.${restaurantSlug}.${screenId}`;
  const [snap, setSnap] = useState<Snap | null>(() => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } });
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [u, setU] = useState(() => Math.min(innerWidth, innerHeight) / 100);
  useEffect(() => { const f = () => setU(Math.min(innerWidth, innerHeight) / 100); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);

  useEffect(() => {
    let dead = false;
    const pull = async () => {
      try {
        const shop = await fetchShop(repo, restaurantSlug);
        if (dead || !shop) return;
        const s = snapOf(shop, screenId);
        if (!s) { setMissing(true); return; }
        setMissing(false);
        setSnap(s);
        try { localStorage.setItem(key, JSON.stringify(s)); } catch { /* full */ }
      } catch { /* offline: keep the last copy */ }
    };
    void pull();
    const t = setInterval(() => void pull(), REFRESH);
    const c = setInterval(() => setNow(new Date()), 30_000);
    return () => { dead = true; clearInterval(t); clearInterval(c); };
  }, [repo, restaurantSlug, screenId, key]);

  // keep the TV awake
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<unknown> } };
    void nav.wakeLock?.request("screen").catch(() => undefined);
  }, []);

  const items = useMemo(() => new Map((snap?.items ?? []).map((i) => [i.id, i])), [snap]);
  const slides = useMemo(() => (snap ? screenSlides(snap.screen, now, new Set(items.keys())) : []), [snap, now, items]);
  const [i, setI] = useState(0);
  const cur = slides.length ? slides[i % slides.length] : null;
  const next = () => setI((n) => (slides.length ? (n + 1) % slides.length : 0));
  const ms = cur && snap ? slideMs(snap.screen, cur) : 0;
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    clearTimeout(timer.current);
    if (cur && ms > 0 && slides.length > 1) timer.current = setTimeout(next, ms);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id, ms, slides.length]);

  const full = () => { const d = document.documentElement; if (!document.fullscreenElement) void d.requestFullscreen?.().catch(() => undefined); };
  const s = snap?.screen;
  const fx = s?.fx ?? "fade";
  const rot = !!(s?.orient === "v" && s.rotate);

  return (
    <div onClick={full} className="fixed inset-0 overflow-hidden bg-black text-white" style={{ cursor: "none" }}>
      <style>{`@keyframes scr-fade{from{opacity:0}to{opacity:1}}@keyframes scr-slide{from{opacity:0;transform:translateX(-6%)}to{opacity:1;transform:none}}@keyframes scr-zoom{from{opacity:0;transform:scale(1.08)}to{opacity:1;transform:none}}`}</style>
      <div className={cn("absolute", rot ? "left-1/2 top-1/2 h-[100vw] w-[100vh] -translate-x-1/2 -translate-y-1/2 rotate-90" : "inset-0")}>
        {cur && s ? (
          <div key={`${cur.id}:${i}`} className="absolute inset-0" style={{ animation: `scr-${fx} .9s ease both` }}>
            <SlideView slide={cur} screen={s} items={items} u={u} onEnded={slides.length > 1 ? next : undefined} />
          </div>
        ) : (
          <div className="grid size-full place-items-center text-center text-white/40" dir="rtl">
            {missing ? <p className="text-[3vmin]">الشاشة دي اتمسحت أو اللينك غلط</p> : snap ? null : <p className="text-[3vmin]">بيحمّل…</p>}
          </div>
        )}
        {s?.logo && snap?.logo && cur ? <img src={snap.logo} alt="" className="absolute end-[2.5vmin] top-[2.5vmin] h-[9vmin] w-auto rounded-[1.5vmin] object-contain drop-shadow-lg" /> : null}
        {s?.clock && cur ? <span className="num absolute start-[2.5vmin] top-[2.5vmin] rounded-[1.5vmin] bg-black/55 px-[2vmin] py-[.8vmin] font-bold" style={{ fontSize: "3vmin" }}>{now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span> : null}
        {s?.ticker?.trim() && cur ? (
          <div className="absolute inset-x-0 bottom-0 h-[6.5vmin] overflow-hidden bg-[#d4a64a] font-bold text-black" dir="rtl" style={{ fontSize: "3.2vmin" }}>
            <style>{`@keyframes scr-tick{from{transform:translateX(-100%)}to{transform:translateX(100vw)}}`}</style>
            <div className="absolute left-0 top-0 flex h-full items-center whitespace-nowrap" style={{ animation: `scr-tick ${Math.max(14, s.ticker.length / 3)}s linear infinite` }}>{s.ticker}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
