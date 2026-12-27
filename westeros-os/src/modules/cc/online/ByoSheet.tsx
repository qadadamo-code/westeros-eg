/**
 * شاشة «ركّب صنفك بنفسك» (Saqr 2026-12-26): البرجر بيتبني قدام الزبون طبقة طبقة، كل إضافة بتسقط من فوق،
 * تبويبات بمجموعات إضافات الصنف، والسعر بيتحدث مباشرة. في الآخر الخبزة العليا بتقفل البرجر.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Minus, RotateCcw, ShoppingBag } from "lucide-react";
import type { MenuItem, Modifier, ModifierGroup } from "@/data/types";
import type { OnlineByo } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { fixGroup, groupNeed } from "@/modules/pos/requiredOptions";
import { ART_H, LayerArt, LayerThumb, byoAccent } from "./ByoArt";
import { KIND_H, byoMax, lookOf, stackOf, type ByoLayer } from "./byo";
import { unitPrice } from "./setup";
import { nmL, type Lang } from "./shopKit";

type T = (ar: string, en: string) => string;
type Picked = Record<string, Record<string, number>>;
const W = 236;
const S = W / 200;
const TOP_T = 62;

export function ByoSheet({ item, groups, mods: modsIn, offMods, byo, t, lang, money, count, onClose, onAdd, onCart }: {
  item: MenuItem | null; groups: ModifierGroup[]; mods: Modifier[]; offMods?: string[]; byo: OnlineByo | undefined; t: T; lang: Lang; money: (u: number) => string; count: number;
  onClose: () => void; onAdd: (mods: { m: Modifier; qty: number }[], qty: number, notes: string) => void; onCart: () => void;
}) {
  const nm = (n: unknown) => nmL(n, lang);
  const mods = useMemo(() => { const off = new Set(offMods ?? []); return modsIn.filter((m) => !off.has(m.id)); }, [modsIn, offMods]);
  const itemGroups = useMemo(() => (item ? item.modifierGroupIds.map((id) => groups.find((g) => g.id === id)).filter((g): g is ModifierGroup => !!g && mods.some((m) => m.groupId === g.id)).map((g) => fixGroup(g, modsIn)) : []), [item, groups, mods, modsIn]);
  const defaults = (): Picked => Object.fromEntries(itemGroups.map((g) => [g.id, Object.fromEntries(mods.filter((m) => m.groupId === g.id && m.isDefault && m.available).slice(0, Math.max(1, g.max || 1)).map((m) => [m.id, 1]))]));
  const [picked, setPicked] = useState<Picked>({});
  const [tab, setTab] = useState(0);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState(false);
  const [undo, setUndo] = useState<{ prev: Picked; name: string } | null>(null);
  const [hint, setHint] = useState("");
  useEffect(() => {
    if (!item) return;
    setPicked(defaults());
    setTab(0); setTried(false); setAdded(false); setUndo(null); setHint("");
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!undo) return; const x = setTimeout(() => setUndo(null), 4500); return () => clearTimeout(x); }, [undo]);
  useEffect(() => { if (!hint) return; const x = setTimeout(() => setHint(""), 2200); return () => clearTimeout(x); }, [hint]);

  const max = byoMax(byo);
  const total = (p: Picked, gid: string) => Object.values(p[gid] ?? {}).reduce((a, b) => a + b, 0);
  const next = (p: Picked, g: ModifierGroup, m: Modifier): Picked => {
    const cur = { ...(p[g.id] ?? {}) };
    const n = cur[m.id] ?? 0;
    const lim = m.maxQty ?? 1;
    if (g.max === 1 && lim === 1) return { ...p, [g.id]: n && !groupNeed(g) ? {} : { [m.id]: 1 } };
    if (lim === 1 && n) { delete cur[m.id]; return { ...p, [g.id]: cur }; }
    if (lim !== 0 && n >= lim) return p;
    if (g.max > 0 && total(p, g.id) >= g.max) return g.max === 1 ? { ...p, [g.id]: { [m.id]: 1 } } : p;
    cur[m.id] = n + 1;
    return { ...p, [g.id]: cur };
  };
  const stack = useMemo(() => stackOf(itemGroups, picked, mods, byo), [itemGroups, picked, mods, byo]);
  const tap = (gi: number, g: ModifierGroup, m: Modifier) => {
    if (!m.available || added) return;
    const had = picked[g.id]?.[m.id] ?? 0;
    const p = next(picked, g, m);
    if (p === picked) { setHint(t("ده أقصى عدد من الإضافة دي", "That's the most of this one")); return; }
    const grow = stackOf(itemGroups, p, mods, byo).layers.length;
    if (grow > stack.layers.length && grow > max) { setHint(t("كده وصل لأعلى طول ممكن", "That's as tall as it goes")); return; }
    if ((p[g.id]?.[m.id] ?? 0) < had) setUndo({ prev: picked, name: nm(m.name) });
    setPicked(p);
    setTried(false);
    if (g.max === 1 && !had && gi < itemGroups.length - 1) setTimeout(() => setTab((x) => (x === gi ? gi + 1 : x)), 450);
  };
  const less = (g: ModifierGroup, m: Modifier) => {
    if (added) return;
    const cur = { ...(picked[g.id] ?? {}) };
    if ((cur[m.id] ?? 0) <= 1) delete cur[m.id]; else cur[m.id] -= 1;
    setUndo({ prev: picked, name: nm(m.name) });
    setPicked({ ...picked, [g.id]: cur });
  };
  const chosen = itemGroups.flatMap((g) => Object.entries(picked[g.id] ?? {}).map(([id, q]) => ({ m: mods.find((x) => x.id === id)!, qty: q })).filter((x) => x.m));
  const missing = itemGroups.findIndex((g) => total(picked, g.id) < groupNeed(g) || Object.entries(picked[g.id] ?? {}).some(([id, q]) => q > 0 && q < (mods.find((m) => m.id === id)?.minQty ?? 0)));
  const price = item ? unitPrice(item, chosen) : 0;
  const base = item ? unitPrice(item, []) : 0;
  const submit = () => {
    setTried(true);
    if (missing >= 0) { setTab(missing); setHint(t("فاضل تختار", "Still to choose") + ": " + nm(itemGroups[missing].name)); return; }
    onAdd(chosen, 1, "");
    setAdded(true);
  };
  const again = () => { setPicked(defaults()); setTab(0); setAdded(false); setTried(false); };

  // البرجر: الطبقات بتسقط لما تتضاف؛ ولو طوّل عن المسرح بيصغر عشان يفضل باين كله
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageH, setStageH] = useState(300);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageH(el.clientHeight));
    ro.observe(el);
    setStageH(el.clientHeight);
    return () => ro.disconnect();
  }, [item?.id]);
  const bottom: ByoLayer = stack.bun ?? { kind: "bun", img: null, key: "bun:default", modId: "", h: KIND_H.bun };
  const topKey = `top:${bottom.modId}`;
  const all = [bottom, ...stack.layers];
  const height = all.reduce((a, l) => a + l.h * S, 0) + (added ? TOP_T : 0);
  const scale = Math.min(1, Math.max(0.35, (stageH - 70) / Math.max(1, height)));

  if (!item) return null;
  const dir = lang === "en" ? "ltr" : "rtl";
  const g = itemGroups[tab];
  const Back = lang === "en" ? ArrowLeft : ArrowRight;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0c0f16] text-white" style={byoAccent()} dir={dir} role="dialog" aria-modal aria-label={nm(item.name)}>
      <style>{`@keyframes byoDrop{0%{transform:translateY(-60vh) rotate(-7deg);opacity:0}55%{opacity:1}70%{transform:translateY(5px) rotate(1deg)}85%{transform:translateY(-2px)}100%{transform:none;opacity:1}}
.byo-drop{animation:byoDrop .6s cubic-bezier(.22,.9,.3,1) both}
@keyframes byoPop{0%{transform:scale(.6);opacity:0}100%{transform:none;opacity:1}}.byo-pop{animation:byoPop .25s ease-out both}
@media (prefers-reduced-motion: reduce){.byo-drop,.byo-pop{animation:none}}`}</style>
      <header className="flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
        <button type="button" onClick={onClose} aria-label={t("رجوع", "Back")} className="grid size-10 place-items-center rounded-full bg-white/10"><Back className="size-5" /></button>
        <h2 className="min-w-0 flex-1 truncate text-center text-[20px] font-black">
          {t("ركّب", "Build your")} <span className="text-[var(--byo)]">{nm(item.name)}</span>
        </h2>
        <button type="button" onClick={again} aria-label={t("ابدأ من الأول", "Start over")} className="grid size-10 place-items-center rounded-full bg-white/10"><RotateCcw className="size-[18px]" /></button>
        <button type="button" onClick={onCart} aria-label={t("السلة", "Cart")} className="relative grid size-10 place-items-center rounded-full bg-white/10">
          <ShoppingBag className="size-[18px]" />
          {count ? <span className="num absolute -end-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[var(--byo)] px-1 text-[11px] font-black text-[var(--byo-ink)]">{count}</span> : null}
        </button>
      </header>

      <div ref={stageRef} className="relative min-h-[240px] flex-1 overflow-hidden" style={{ background: "radial-gradient(70% 60% at 50% 62%, color-mix(in srgb, var(--sf-brass) 22%, #1c2333), #0c0f16 75%)" }}>
        <div className="absolute bottom-[26px] left-1/2 h-[46px] w-[270px] -translate-x-1/2 rounded-[50%]" style={{ background: "radial-gradient(closest-side, #3b4250, #20252f 70%, #171b22)", boxShadow: "0 18px 30px rgba(0,0,0,.55)" }} />
        <div className="absolute bottom-[44px] left-1/2 flex flex-col items-center transition-transform duration-500" style={{ transform: `translateX(-50%) scale(${scale})`, transformOrigin: "bottom center" }}>
          {added ? <Layer key={topKey} l={{ kind: "bun", img: bottom.img, key: topKey, modId: bottom.modId, h: 0 }} top z={200} /> : null}
          {[...all].reverse().map((l, i, arr) => <Layer key={l.key} l={l} z={arr.length - i} />)}
        </div>
        {undo ? (
          <div className="byo-pop absolute inset-x-0 top-3 flex justify-center px-4">
            <span className="flex items-center gap-3 rounded-full bg-white px-4 py-2 text-[13.5px] font-bold text-[#111] shadow-lg">
              {t("اتشال", "Removed")} {undo.name}
              <button type="button" className="text-[#b07800] underline" onClick={() => { setPicked(undo.prev); setUndo(null); }}>{t("تراجع", "Undo")}</button>
            </span>
          </div>
        ) : hint ? (
          <div className="byo-pop absolute inset-x-0 top-3 flex justify-center px-4" role="status"><span className="rounded-full bg-white px-4 py-2 text-[13.5px] font-bold text-[#111] shadow-lg">{hint}</span></div>
        ) : null}
        {added ? <p className="byo-pop absolute inset-x-0 bottom-2 text-center text-[13px] font-bold text-white/80">{t("اتضاف لطلبك ✓", "Added to your order ✓")}</p> : null}
      </div>

      <div className="rounded-t-[26px] bg-[#141924] pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgba(0,0,0,.35)]">
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-4" role="tablist">
          {itemGroups.map((x, i) => {
            const n = total(picked, x.id);
            const bad = tried && n < groupNeed(x);
            return (
              <button key={x.id} type="button" role="tab" aria-selected={i === tab} onClick={() => setTab(i)}
                className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-bold transition-colors", i === tab ? "bg-white text-[#111]" : "bg-white/10 text-white/80", bad && "ring-2 ring-danger")}>
                {nm(x.name)}
                {n ? <span className={cn("num grid size-5 place-items-center rounded-full text-[11px] font-black", i === tab ? "bg-[#111] text-white" : "bg-[var(--byo)] text-[var(--byo-ink)]")}>{n}</span> : groupNeed(x) ? <span className={cn("size-1.5 rounded-full", i === tab ? "bg-[#111]" : "bg-[var(--byo)]")} /> : null}
              </button>
            );
          })}
        </div>
        {g ? (
          <>
            <p className="px-4 pt-2 text-[12.5px] text-white/60">
              {nm(g.name)} · {groupNeed(g) ? t("مطلوب", "Required") : t("اختياري", "Optional")}{g.max === 1 ? ` · ${t("اختار واحد", "Pick one")}` : g.max > 1 ? ` · ${t("لحد", "Up to")} ${g.max}` : ""}
            </p>
            <div className="no-scrollbar grid auto-cols-[76px] grid-flow-col grid-rows-[auto] gap-x-2 overflow-x-auto px-4 pb-2 pt-3" key={g.id}>
              {mods.filter((m) => m.groupId === g.id).map((m) => {
                const n = picked[g.id]?.[m.id] ?? 0;
                const look = lookOf(byo, m, g);
                const p = m.price - (m.discount ?? 0);
                return (
                  <div key={m.id} className="byo-pop relative flex flex-col items-center gap-1">
                    <button type="button" disabled={!m.available} onClick={() => tap(tab, g, m)} aria-pressed={n > 0} aria-label={nm(m.name)}
                      className={cn("grid size-[64px] place-items-center overflow-hidden rounded-full bg-white/[.07] transition-all disabled:opacity-35", n ? "ring-[3px] ring-[var(--byo)]" : "ring-1 ring-white/10")}>
                      {look.img ? <img src={look.img} alt="" className="size-[52px] object-contain" />
                        : look.kind === "none" ? <span className="text-[20px] font-black text-white/70">{nm(m.name).slice(0, 1)}</span>
                        : <LayerThumb kind={look.kind} w={50} />}
                    </button>
                    {n > 1 || (n && (m.maxQty ?? 1) !== 1) ? <span className="num absolute -top-1 end-1 grid size-5 place-items-center rounded-full bg-[var(--byo)] text-[11px] font-black text-[var(--byo-ink)]">{n}</span>
                      : n ? <span className="absolute -top-1 end-1 grid size-5 place-items-center rounded-full bg-[var(--byo)] text-[var(--byo-ink)]"><Check className="size-3" strokeWidth={3.5} /></span> : null}
                    {n && (g.max !== 1 || (m.maxQty ?? 1) !== 1) ? (
                      <button type="button" aria-label={t("شيل واحد", "Remove one")} onClick={() => less(g, m)} className="absolute start-0 top-[38px] grid size-6 place-items-center rounded-full bg-danger text-white shadow"><Minus className="size-3.5" strokeWidth={3} /></button>
                    ) : null}
                    <span className="line-clamp-2 w-full text-center text-[11.5px] font-semibold leading-tight">{nm(m.name)}{!m.available ? ` (${t("خلص", "sold out")})` : ""}</span>
                    {p ? <span className="num text-[11px] text-white/55">+{money(p * Math.max(n, 1))}</span> : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
        <div className="flex items-center gap-2 px-4 pb-3 pt-1">
          {added ? (
            <>
              <button type="button" onClick={again} className="h-[52px] flex-1 rounded-2xl bg-white/10 text-[15px] font-black">{t("اعمل واحد تاني", "Make another")}</button>
              <button type="button" onClick={onCart} className="h-[52px] flex-[1.3] rounded-2xl bg-[var(--byo)] text-[15px] font-black text-[var(--byo-ink)]">{t("عرض السلة", "View cart")}{count ? <> · <span className="num">{count}</span></> : null}</button>
            </>
          ) : (
            <button type="button" onClick={submit} className="flex h-[52px] w-full items-center gap-3 rounded-2xl bg-[var(--byo)] px-4 text-[var(--byo-ink)] shadow-lg">
              <span className="flex-1 text-start text-[16px] font-black">{t("ضيف للطلب", "Add to order")}</span>
              {price > base ? <span className="num text-[12.5px] font-bold opacity-75">+{money(price - base)}</span> : null}
              <span className="num text-[16px] font-black">{money(price)}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** الطبقة بتسقط مرة واحدة لما تتركّب (الأنيميشن بيشتغل عند ظهورها بس) */
function Layer({ l, z, top }: { l: ByoLayer; z: number; top?: boolean }) {
  const kind = top ? "top" : l.kind;
  const t = top ? TOP_T : l.h * S;
  const artH = ART_H[kind] * S;
  return (
    <div className="byo-drop relative" style={{ height: t, width: W, zIndex: z }}>
      {l.img && !top ? (
        <img src={l.img} alt="" draggable={false} className="pointer-events-none absolute left-1/2 max-w-none -translate-x-1/2 select-none"
          style={{ width: W * 1.04, bottom: -t * 0.2 }} />
      ) : (
        <LayerArt kind={kind} style={{ position: "absolute", left: 0, width: W, height: artH, bottom: -(artH - t) / 2 }} />
      )}
    </div>
  );
}
