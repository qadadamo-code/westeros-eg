/** محرر كارت QR الترابيزات (Saqr 2026-12-29): تدوس على التصميم بيفتح شاشة تعدّل فيها كل حاجة: المقاس، الألوان، الكود، اللوجو، وكل نص (كلامه، حجمه، خطه، لونه). */
import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, RotateCcw } from "lucide-react";
import type { CardFont, CardStyle, CardTextKey, CardTextStyle, HallSystem } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { Button, Dialog, Input, Select } from "@/ui";
import { CARD_CSS, CARD_FONTS, DESIGN_LABEL, TEXT_LABEL, cardFontsHref, cardHtml, cardSize, cardStyleCss, textsOf, type CardBrand, type CardDesign, type CardTexts, type TableCardSetup } from "./tableCards";

/** loads the Google fonts a card style uses (free, once each) */
export function useCardFonts(st: CardStyle | undefined) {
  const href = cardFontsHref(st);
  useEffect(() => {
    if (document.querySelector(`link[href="${href}"]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href;
    document.head.appendChild(l);
  }, [href]);
}

/** a card drawn at a given pixel width (any card size) */
export function CardPreview({ c, system, b, url, table, width, className }: { c: TableCardSetup; system: HallSystem; b: CardBrand; url: string; table: string; width: number; className?: string }) {
  const st = c.styles?.[c.design];
  const { w, h } = cardSize(st);
  const px = w * 3.7795;
  const k = width / px;
  return (
    <div className={cn("overflow-hidden", className)} style={{ width, height: h * 3.7795 * k }}>
      <style>{cardStyleCss(c.design, st)}</style>
      <div className="origin-top-right" style={{ transform: `scale(${k})`, width: px }} dangerouslySetInnerHTML={{ __html: cardHtml(c, system, b, url, table) }} />
    </div>
  );
}

const FONT_OPTS = [{ value: "", label: "خط التصميم" }, ...(Object.keys(CARD_FONTS) as CardFont[]).map((f) => ({ value: f, label: CARD_FONTS[f].label }))];
const SIZES = [{ label: "الأصلي 95×135", w: 95, h: 135 }, { label: "A6 105×148", w: 105, h: 148 }, { label: "كوستر مربع 95×95", w: 95, h: 95 }, { label: "ستاند صغير 80×120", w: 80, h: 120 }, { label: "A5 148×210", w: 148, h: 210 }];

export function CardEditor({ card, design, system, b, url, table, full, onClose, onSave }: {
  card: TableCardSetup; design: CardDesign; system: HallSystem; b: CardBrand; url: string; table: string; full: boolean;
  onClose: () => void; onSave: (c: TableCardSetup) => void;
}) {
  const [tx, setTx] = useState<CardTexts>(() => textsOf(design === card.design ? card : { design }, system));
  const [st, setSt] = useState<CardStyle>(() => card.styles?.[design] ?? {});
  const live: TableCardSetup = useMemo(() => ({ design, texts: tx, lang: card.lang, styles: { ...card.styles, [design]: st } }), [design, tx, card.lang, card.styles, st]);
  useCardFonts(st);
  const put = (p: Partial<CardStyle>) => setSt((x) => ({ ...x, ...p }));
  const putT = (k: CardTextKey, p: Partial<CardTextStyle>) => setSt((x) => ({ ...x, t: { ...x.t, [k]: { ...x.t?.[k], ...p } } }));
  const { w, h } = cardSize(st);
  const keys: CardTextKey[] = ["name", "head", "sub", ...(design === 2 ? (["steps"] as CardTextKey[]) : []), "foot"];
  const num = (v: string, min: number, max: number) => (v === "" ? undefined : Math.max(min, Math.min(max, Number(v) || 0)));
  const color = (label: string, v: string | undefined, set: (v: string | undefined) => void, dflt = "#000000") => (
    <label className="grid gap-1 text-[12.5px] font-bold">
      {label}
      <span className="flex items-center gap-1.5">
        <input type="color" value={v || dflt} onChange={(e) => set(e.target.value)} className="h-9 w-12 rounded" />
        {v ? <button type="button" className="text-[11px] text-muted underline" onClick={() => set(undefined)}>الأصلي</button> : <span className="text-[11px] text-muted">الأصلي</span>}
      </span>
    </label>
  );
  const text = (k: CardTextKey) => {
    const t = st.t?.[k] ?? {};
    const content = k === "head" || k === "sub" || (k === "foot" && !full)
      ? <Input label="الكلام" value={tx[k as "head" | "sub" | "foot"]} maxLength={80} onChange={(e) => setTx({ ...tx, [k]: e.target.value })} />
      : k === "steps"
        ? <div className="grid gap-2 sm:grid-cols-2">{tx.steps.map((s, i) => <Input key={i} label={`خطوة ${i + 1}`} value={s} maxLength={40} onChange={(e) => setTx({ ...tx, steps: tx.steps.map((x, j) => (j === i ? e.target.value : x)) })} />)}</div>
        : <p className="text-[12px] text-muted">{k === "name" ? "الاسم من ملف الشركة." : "رقم الترابيزة بيتكتب لوحده على كل كارت."}</p>;
    return (
      <div key={k} className={cn("grid gap-2 rounded-2xl border p-3", t.hide ? "border-dashed border-line opacity-60" : "border-line")}>
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[13.5px] font-bold">{TEXT_LABEL[k]}</span>
          <Button size="sm" variant="ghost" icon={t.hide ? <EyeOff /> : <Eye />} onClick={() => putT(k, { hide: !t.hide })}>{t.hide ? "مخفي" : "ظاهر"}</Button>
        </div>
        {t.hide ? null : <>
          {content}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Input label="الحجم (مم)" type="number" step="0.2" min={1.5} max={30} dir="ltr" value={t.size == null ? "" : String(t.size)} placeholder="الأصلي" onChange={(e) => putT(k, { size: num(e.target.value, 1.5, 30) })} />
            <Select label="الخط" value={t.font ?? ""} options={FONT_OPTS} onChange={(e) => putT(k, { font: (e.target.value || undefined) as CardFont | undefined })} />
            <Select label="السُمك" value={t.bold == null ? "" : t.bold ? "1" : "0"} options={[{ value: "", label: "الأصلي" }, { value: "1", label: "عريض" }, { value: "0", label: "عادي" }]} onChange={(e) => putT(k, { bold: e.target.value === "" ? undefined : e.target.value === "1" })} />
            {color("اللون", t.color, (v) => putT(k, { color: v }))}
          </div>
        </>}
      </div>
    );
  };
  const preview = Math.min(320, 320 * (w / h) * 1.42);
  return (
    <Dialog open onClose={onClose} size="2xl" title={`تعديل الكارت · ${DESIGN_LABEL[design]}`}
      footer={<div className="flex w-full gap-2">
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="ghost" icon={<RotateCcw />} onClick={() => { setSt({}); setTx(textsOf({ design }, system)); }}>رجّع الأصلي</Button>
        <Button className="flex-1" onClick={() => onSave({ ...live, styles: { ...card.styles, [design]: Object.keys(st).length ? st : undefined } })}>اعتمد التصميم ده</Button>
      </div>}>
      <style>{CARD_CSS}</style>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="grid content-start gap-4">
          <section className="grid gap-3 rounded-2xl border border-line p-3">
            <span className="text-[14px] font-bold">الكارت</span>
            <div className="flex flex-wrap gap-2">
              {SIZES.map((x) => <button key={x.label} type="button" onClick={() => put({ w: x.w === 95 && x.h === 135 ? undefined : x.w, h: x.w === 95 && x.h === 135 ? undefined : x.h })}
                className={cn("h-9 rounded-full border px-3 text-[12.5px] font-bold", w === x.w && h === x.h ? "border-brass bg-brass/15" : "border-line bg-surface-2 text-muted")}>{x.label}</button>)}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input label="العرض (مم)" type="number" min={50} max={200} dir="ltr" value={String(w)} onChange={(e) => put({ w: num(e.target.value, 50, 200) })} />
              <Input label="الطول (مم)" type="number" min={50} max={290} dir="ltr" value={String(h)} onChange={(e) => put({ h: num(e.target.value, 50, 290) })} />
              <Input label="دوران الركن (مم)" type="number" min={0} max={30} dir="ltr" value={st.radius == null ? "" : String(st.radius)} placeholder="الأصلي" onChange={(e) => put({ radius: num(e.target.value, 0, 30) })} />
              <Input label="المسافة من الحافة (مم)" type="number" min={0} max={25} dir="ltr" value={st.pad == null ? "" : String(st.pad)} placeholder="الأصلي" onChange={(e) => put({ pad: num(e.target.value, 0, 25) })} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {color("الخلفية", st.bg, (bg) => put({ bg }), design === 1 ? "#0c0c0c" : design === 2 ? "#F8BB18" : "#faf7f0")}
              {color("لون تاني (تدرّج)", st.bg2, (bg2) => put({ bg2 }), design === 2 ? "#e08a00" : "#ffffff")}
              {color("اللون المميز", st.accent, (accent) => put({ accent }), "#F8BB18")}
              {color("لون الإطار", st.borderColor, (borderColor) => put({ borderColor }), "#F8BB18")}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input label="سُمك الإطار (مم، 0 = من غير)" type="number" step="0.1" min={0} max={5} dir="ltr" value={st.border == null ? "" : String(st.border)} placeholder="الأصلي" onChange={(e) => put({ border: num(e.target.value, 0, 5) })} />
              <Select label="خط الكارت كله" value={st.font ?? ""} options={FONT_OPTS} onChange={(e) => put({ font: (e.target.value || undefined) as CardFont | undefined })} />
            </div>
          </section>
          <section className="grid gap-3 rounded-2xl border border-line p-3">
            <span className="text-[14px] font-bold">الكود واللوجو</span>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Input label="حجم الكود (مم)" type="number" min={20} max={150} dir="ltr" value={st.qr == null ? "" : String(st.qr)} placeholder="الأصلي" onChange={(e) => put({ qr: num(e.target.value, 20, 150) })} />
              {color("لون الكود", st.qrColor, (qrColor) => put({ qrColor }))}
              <Input label="حجم اللوجو (مم)" type="number" min={5} max={80} dir="ltr" value={st.logo == null ? "" : String(st.logo)} placeholder="الأصلي" onChange={(e) => put({ logo: num(e.target.value, 5, 80) })} />
              <Button className="self-end" variant="ghost" icon={st.hideLogo ? <EyeOff /> : <Eye />} onClick={() => put({ hideLogo: !st.hideLogo })}>{st.hideLogo ? "اللوجو مخفي" : "اللوجو ظاهر"}</Button>
            </div>
            <p className="text-[12px] text-muted">خلّي الكود 30 مم على الأقل ولونه غامق على خلفية فاتحة عشان الموبايل يقراه بسهولة.</p>
          </section>
          <section className="grid gap-2">
            <span className="text-[14px] font-bold">النصوص</span>
            {keys.map(text)}
          </section>
        </div>
        <div className="grid content-start justify-items-center gap-2 self-start lg:sticky lg:top-0">
          <span className="text-[12.5px] font-bold text-muted">معاينة {w}×{h} مم{full ? ` · ترابيزة ${table}` : ""}</span>
          <CardPreview c={live} system={system} b={b} url={url} table={table} width={preview} className="rounded-[10px] shadow-lg" />
        </div>
      </div>
    </Dialog>
  );
}
