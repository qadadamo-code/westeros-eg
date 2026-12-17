/**
 * كارت الوصفة للشيف (Saqr 2026-12-12, suggestion 7): numbered steps with a photo each, time and temperature, the
 * finished look, the tools and a short video link. Written with the recipe; the chef opens it «خطوة بخطوة» in big type
 * while making the product.
 */
import { useState } from "react";
import { ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, Clock, Footprints, ImagePlus, ListOrdered, Plus, Thermometer, Trash2, Video, Wrench, X } from "lucide-react";
import type { MfgProduct, RecipeCard, RecipeStep } from "@/data/types";
import { cn } from "@/lib/cn";
import { uuid } from "@/lib/id";
import { Button, Dialog, Input } from "@/ui";
import { readImage } from "@/modules/inventory/bits";

export const cardOf = (p: Pick<MfgProduct, "setup"> | null | undefined): RecipeCard | null => {
  const c = p?.setup?.card;
  return c && (c.steps?.length || c.finalPhoto || c.tools?.trim() || c.video?.trim()) ? c : null;
};
export const emptyCard = (): RecipeCard => ({ steps: [], finalPhoto: null, tools: "", video: "" });
export const cleanCard = (c: RecipeCard): RecipeCard | null => {
  const steps = c.steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text || s.photo);
  const out = { steps, finalPhoto: c.finalPhoto ?? null, tools: (c.tools ?? "").trim(), video: (c.video ?? "").trim() };
  return steps.length || out.finalPhoto || out.tools || out.video ? out : null;
};

function PhotoPick({ value, onChange, label, big }: { value: string | null | undefined; onChange: (v: string | null) => void; label: string; big?: boolean }) {
  return (
    <span className="relative inline-flex">
      <label className={cn("grid cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-line bg-surface-2/60 text-muted hover:bg-surface-2", big ? "size-28" : "size-20")} title={label}>
        {value ? <img src={value} alt="" className="size-full object-cover" /> : <span className="grid place-items-center gap-1 text-[11px] font-semibold">{big ? <ImagePlus className="size-6" /> : <Camera className="size-5" />}{label}</span>}
        <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange(await readImage(f, 900, 0.8)); }} />
      </label>
      {value ? <button type="button" aria-label="شيل الصورة" onClick={() => onChange(null)} className="absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-danger text-white shadow"><X className="size-3.5" /></button> : null}
    </span>
  );
}

/** in الوصفات: the card's steps, photos, tools and video */
export function RecipeCardEditor({ card, onChange }: { card: RecipeCard; onChange: (c: RecipeCard) => void }) {
  const set = (i: number, patch: Partial<RecipeStep>) => onChange({ ...card, steps: card.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => { const st = [...card.steps]; const [x] = st.splice(i, 1); st.splice(i + d, 0, x); onChange({ ...card, steps: st }); };
  return (
    <section className="grid gap-3 rounded-2xl border border-line p-3.5">
      <h4 className="flex items-center gap-2 text-[14.5px] font-bold"><ListOrdered className="size-4 text-brass-text" />طريقة التصنيع <span className="text-[12.5px] font-normal text-muted">(خطوات التجهيز بالصور، بتظهر للشيف في «تصنيع صنف» ويعلّم على كل خطوة)</span></h4>
      <ol className="grid gap-2">
        {card.steps.map((s, i) => (
          <li key={s.id} className="grid gap-2 rounded-xl border border-line bg-surface p-2.5 sm:grid-cols-[auto_1fr_auto]">
            <span className="num grid size-8 place-items-center rounded-full bg-brass text-[14px] font-bold text-white">{i + 1}</span>
            <div className="grid gap-2">
              <textarea rows={2} dir="auto" placeholder="اكتب الخطوة: مثلاً «حمّي الزيت وحط البصل لحد ما يدهب»" value={s.text} onChange={(e) => set(i, { text: e.target.value })}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-[14.5px] outline-none focus:border-primary" />
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="الوقت بالدقايق" icon={<Clock />} inputMode="numeric" dir="ltr" wrapClassName="w-32" placeholder="دقايق" value={s.minutes ?? ""} onChange={(e) => set(i, { minutes: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} />
                <Input aria-label="الحرارة" icon={<Thermometer />} inputMode="numeric" dir="ltr" wrapClassName="w-32" placeholder="°C" value={s.tempC ?? ""} onChange={(e) => set(i, { tempC: e.target.value ? Number(e.target.value.replace(/[^\d-]/g, "")) : null })} />
              </div>
            </div>
            <div className="flex items-start gap-1.5">
              <PhotoPick value={s.photo} onChange={(photo) => set(i, { photo })} label="صورة" />
              <span className="grid gap-1">
                <button type="button" aria-label="لفوق" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30"><ArrowUp className="size-4" /></button>
                <button type="button" aria-label="لتحت" disabled={i === card.steps.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30"><ArrowDown className="size-4" /></button>
                <button type="button" aria-label="حذف الخطوة" onClick={() => onChange({ ...card, steps: card.steps.filter((_, j) => j !== i) })} className="grid size-7 place-items-center rounded-lg text-danger hover:bg-danger-soft"><Trash2 className="size-4" /></button>
              </span>
            </div>
          </li>
        ))}
      </ol>
      <Button variant="secondary" size="sm" icon={<Plus />} className="w-fit" onClick={() => onChange({ ...card, steps: [...card.steps, { id: uuid(), text: "", photo: null, minutes: null, tempC: null }] })}>ضيف خطوة</Button>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="grid gap-1"><span className="text-[12.5px] font-semibold text-muted">الشكل النهائي</span><PhotoPick big value={card.finalPhoto} onChange={(finalPhoto) => onChange({ ...card, finalPhoto })} label="صورة المنتج" /></div>
        <div className="grid content-start gap-2">
          <Input label="الأدوات" icon={<Wrench />} placeholder="مثلاً: قدرة 20 لتر، خلاط، ميزان" value={card.tools ?? ""} onChange={(e) => onChange({ ...card, tools: e.target.value })} />
          <Input label="فيديو قصير (لينك)" icon={<Video />} dir="ltr" placeholder="https://..." value={card.video ?? ""} onChange={(e) => onChange({ ...card, video: e.target.value })} />
        </div>
      </div>
    </section>
  );
}

/** في تصنيع صنف: the big button that opens the steps */
export function StepsButton({ product }: { product: MfgProduct | null | undefined }) {
  const [open, setOpen] = useState(false);
  const card = cardOf(product);
  if (!product || !card) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border-2 border-brass bg-brass/10 p-4 text-start transition hover:bg-brass/15">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brass text-white"><Footprints className="size-6" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold">خطوة بخطوة</span><span className="block text-[13px] text-muted">{card.steps.length} خطوة{card.tools ? ` · ${card.tools}` : ""}</span></span>
        <ChevronLeft className="size-6 text-brass-text" />
      </button>
      {open ? <StepByStep product={product} card={card} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function StepByStep({ product, card, onClose }: { product: MfgProduct; card: RecipeCard; onClose: () => void }) {
  const total = card.steps.length + (card.finalPhoto ? 1 : 0);
  const [i, setI] = useState(0);
  const step = card.steps[i];
  const last = i >= total - 1;
  return (
    <Dialog open onClose={onClose} size="xl" title={product.name.ar} description={card.tools ? `الأدوات: ${card.tools}` : undefined}
      footer={
        <div className="flex items-center gap-2">
          <Button size="lg" variant="ghost" icon={<ChevronRight />} disabled={i === 0} onClick={() => setI((n) => n - 1)}>السابق</Button>
          <div className="mx-auto flex gap-1.5">{Array.from({ length: total }, (_, k) => <button key={k} type="button" aria-label={`خطوة ${k + 1}`} onClick={() => setI(k)} className={cn("h-2.5 rounded-full transition-all", k === i ? "w-7 bg-brass" : k < i ? "w-2.5 bg-ok" : "w-2.5 bg-line-strong")} />)}</div>
          {last ? <Button size="lg" onClick={onClose}>خلصت</Button> : <Button size="lg" onClick={() => setI((n) => n + 1)}>التالي <ChevronLeft className="size-5" /></Button>}
        </div>
      }>
      {step ? (
        <div className="grid gap-4">
          <div className="flex items-start gap-4">
            <span className="num grid size-14 shrink-0 place-items-center rounded-2xl bg-brass text-[26px] font-extrabold text-white">{i + 1}</span>
            <p className="whitespace-pre-wrap pt-1 text-[24px] font-bold leading-relaxed sm:text-[28px]" dir="auto">{step.text}</p>
          </div>
          {step.minutes || step.tempC != null ? (
            <div className="flex flex-wrap gap-2">
              {step.minutes ? <span className="inline-flex items-center gap-2 rounded-2xl bg-info-soft px-4 py-2 text-[20px] font-bold text-info"><Clock className="size-6" /><span className="num">{step.minutes}</span> دقيقة</span> : null}
              {step.tempC != null ? <span className="inline-flex items-center gap-2 rounded-2xl bg-danger-soft px-4 py-2 text-[20px] font-bold text-danger"><Thermometer className="size-6" /><span className="num">{step.tempC}°</span></span> : null}
            </div>
          ) : null}
          {step.photo ? <img src={step.photo} alt="" className="max-h-[50vh] w-full rounded-2xl object-contain" /> : null}
        </div>
      ) : card.finalPhoto ? (
        <div className="grid gap-3">
          <p className="text-[24px] font-bold">الشكل النهائي</p>
          <img src={card.finalPhoto} alt="" className="max-h-[55vh] w-full rounded-2xl object-contain" />
        </div>
      ) : null}
      {card.video ? <a href={card.video} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-[14px] font-semibold text-primary hover:underline"><Video className="size-4" />شوف الفيديو</a> : null}
    </Dialog>
  );
}
