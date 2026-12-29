/** شريحة واحدة على شاشة العرض (Saqr 2026-12-29). نفس الرسم في شاشة المطعم وفي معاينة الإعدادات. */
import type { AdScreen, ScreenSlide } from "@/data/productionTypes";
import { formatMoney, type Units } from "@/lib/money";
import { isVideo } from "../hall/media";

export type ScreenItem = { id: string; name: string; price: number; discount?: number; imageUrl: string | null; desc?: string };

const money = (u: number) => formatMoney(u as Units, { lang: "ar", compact: true });

export function SlideView({ slide: x, screen, items, onEnded, still, u }: {
  slide: ScreenSlide; screen: Pick<AdScreen, "orient">; items: Map<string, ScreenItem>; onEnded?: () => void; still?: boolean;
  /** 1% of the shorter side of the box, in px (the TV page and the small preview both scale by it) */
  u: number;
}) {
  const v = screen.orient === "v";
  const m = (n: number) => `${n * u}px`;
  if (x.type === "media" && x.media) {
    return (
      <div className="relative size-full bg-black">
        {isVideo(x.media)
          ? <video key={x.id} src={x.media} className="size-full object-contain" muted playsInline autoPlay={!still} loop={x.secs !== 0 && !onEnded} onEnded={onEnded} />
          : <img src={x.media} alt="" className="size-full object-contain" />}
        {x.title?.trim() ? <Caption title={x.title} body={x.body} m={m} /> : null}
      </div>
    );
  }
  if (x.type === "item") {
    const it = x.itemId ? items.get(x.itemId) : undefined;
    if (!it) return <div className="size-full" style={{ background: x.color || "#0b0b0b" }} />;
    const off = (it.discount ?? 0) > 0;
    return (
      <div className={v ? "grid size-full grid-rows-[1.2fr_1fr]" : "grid size-full grid-cols-[1.15fr_1fr]"} style={{ background: x.color || "#0b0b0b" }}>
        <div className="relative grid place-items-center overflow-hidden p-[4%]">
          {it.imageUrl ? <img src={it.imageUrl} alt="" className="max-h-full max-w-full object-contain" style={{ filter: `drop-shadow(0 ${m(2)} ${m(4)} rgba(0,0,0,.55))` }} /> : null}
        </div>
        <div className="grid content-center p-[6%] text-white" dir="rtl" style={{ gap: m(2.2) }}>
          <h2 className="font-black leading-[1.15]" style={{ fontSize: v ? m(7.5) : m(6.4) }}>{x.title?.trim() || it.name}</h2>
          {(x.body?.trim() || it.desc) ? <p className="leading-snug text-white/75" style={{ fontSize: m(3) }}>{x.body?.trim() || it.desc}</p> : null}
          {x.price !== false ? (
            <div className="flex flex-wrap items-end" style={{ marginTop: m(1), gap: m(2) }}>
              <span className="num bg-[#d4a64a] font-black text-black" style={{ fontSize: m(6.5), borderRadius: m(2), padding: `${m(1.2)} ${m(3)}` }}>{money(it.price - (it.discount ?? 0))}</span>
              {off ? <span className="num text-white/55 line-through" style={{ fontSize: m(3.6) }}>{money(it.price)}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div className="grid size-full place-items-center p-[8%] text-center text-white" dir="rtl" style={{ background: x.color || "#111" }}>
      <div className="grid" style={{ gap: m(3) }}>
        <h2 className="font-black leading-[1.15]" style={{ fontSize: v ? m(9) : m(8) }}>{x.title}</h2>
        {x.body?.trim() ? <p className="whitespace-pre-line leading-snug text-white/80" style={{ fontSize: m(4) }}>{x.body}</p> : null}
      </div>
    </div>
  );
}

function Caption({ title, body, m }: { title: string; body?: string; m: (n: number) => string }) {
  return (
    <div className="absolute inset-x-0 bottom-0 grid bg-gradient-to-t from-black/85 to-transparent text-white" dir="rtl" style={{ gap: m(1), padding: m(4), paddingTop: m(10) }}>
      <h2 className="font-black" style={{ fontSize: m(6) }}>{title}</h2>
      {body?.trim() ? <p className="text-white/80" style={{ fontSize: m(3) }}>{body}</p> : null}
    </div>
  );
}
