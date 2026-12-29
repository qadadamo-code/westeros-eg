/** التسويق ← الإعلانات ← إعلانات الشاشات (Saqr 2026-12-29): شاشات سمارت في المطعم، كل شاشة بلينك وشرايحها ومواعيدها. */
import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Image as ImageIcon, Monitor, Pencil, Plus, Trash2, Type, Upload, UtensilsCrossed, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { AdScreen, ScreenSlide } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { Button, Card, Dialog, Input, Select, Switch, Textarea, useToast } from "@/ui";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { isVideo, uploadHallMedia } from "../hall/media";
import { onlineOf } from "./setup";
import { blankScreen, blankSlide, screenSlides, screenUrl, slideLive } from "./screens";
import { SlideView, type ScreenItem } from "./ScreenView";

const DAYS = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const TYPES: { type: ScreenSlide["type"]; label: string; icon: typeof ImageIcon }[] = [
  { type: "media", label: "صورة أو فيديو", icon: ImageIcon },
  { type: "item", label: "صنف من المنيو", icon: UtensilsCrossed },
  { type: "text", label: "نص", icon: Type },
];
const toggle = <T,>(list: T[] | undefined, v: T) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v]);

function useItems() {
  const items = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const map = useMemo(() => new Map<string, ScreenItem>(items.map((i) => [i.id, { id: i.id, name: i.name.ar, price: i.price, discount: i.discount ?? 0, imageUrl: i.imageUrl, desc: i.description?.ar ?? "" }])), [items]);
  return { items, map };
}

export default function ScreenSettings({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const { restaurant, branches } = useSession();
  const mfg = useLive("mfgSettings").data[0];
  const o = onlineOf(listsOf(mfg));
  const screens = o.screens ?? [];
  const { map } = useItems();
  const [edit, setEdit] = useState<AdScreen | null>(null);
  const save = async (list: AdScreen[]) => {
    if (readOnly || !mfg) return;
    const lists = listsOf(mfg);
    await db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...onlineOf(lists), screens: list } } });
  };
  const put = async (s: AdScreen) => {
    await save(screens.some((x) => x.id === s.id) ? screens.map((x) => (x.id === s.id ? s : x)) : [...screens, s]);
    setEdit(null);
  };
  const slug = restaurant?.slug ?? "";
  const copy = (s: AdScreen) => { void navigator.clipboard?.writeText(screenUrl(slug, s.id)); toast({ tone: "success", title: "اتنسخ لينك الشاشة" }); };
  const now = new Date();
  const branchName = (id: string | null) => (id ? branches.find((b) => b.id === id)?.name.ar : null) ?? "كل الفروع";
  return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <Head icon={<Monitor />} title="شاشات العرض في المطعم" help="كل شاشة ليها لينك: افتحه على متصفح التلفزيون السمارت أو جهاز العرض واضغط على الشاشة مرة عشان تملى الشاشة. الشرايح بتلف لوحدها، والتعديلات بتوصل للشاشة في خلال 3 دقايق، ولو النت فصل بتكمل بآخر نسخة."
          action={readOnly ? undefined : <Button size="sm" icon={<Plus />} onClick={() => setEdit(blankScreen(screens.length + 1))}>شاشة جديدة</Button>} />
        {!screens.length ? <p className="text-[13px] text-muted">مفيش شاشات لسه. اعمل شاشة وحط فيها صور وفيديوهات وأصناف من المنيو بأسعارها.</p> : null}
        {screens.map((s) => {
          const live = screenSlides(s, now, new Set(map.keys()));
          const first = live[0] ?? s.slides[0];
          return (
            <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 p-2.5">
              <span className={cn("relative shrink-0 overflow-hidden rounded-xl bg-black", s.orient === "v" ? "h-24 w-[54px]" : "h-[54px] w-24")}>
                {first ? <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: s.orient === "v" ? 540 : 960, height: s.orient === "v" ? 960 : 540, transform: `scale(${0.1})` }}><SlideView slide={first} screen={s} items={map} still u={5.4} /></span> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{s.name}</span>
                <span className="block truncate text-[12.5px] text-muted">{[branchName(s.branchId), s.orient === "v" ? "طولي" : "عرضي", `${s.slides.length} شريحة`, s.start && s.end ? `${s.start}–${s.end}` : ""].filter(Boolean).join(" · ")}</span>
                <span className={cn("mt-0.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold", live.length ? "bg-ok/15 text-ok" : "bg-surface-3 text-muted")}>{!s.on ? "موقوفة" : live.length ? `شغالة · ${live.length} شريحة دلوقتي` : "مفيش شرايح في وقتها"}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="ghost" icon={<Copy />} onClick={() => copy(s)}>اللينك</Button>
                <Button size="sm" variant="ghost" icon={<ExternalLink />} onClick={() => window.open(screenUrl(slug, s.id), "_blank")} aria-label="افتح الشاشة" />
                {readOnly ? null : <>
                  <Switch checked={s.on} onChange={(on) => void save(screens.map((x) => (x.id === s.id ? { ...x, on } : x)))} label="" />
                  <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEdit(s)} aria-label="عدّل" />
                  <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => void save(screens.filter((x) => x.id !== s.id))} aria-label="امسح" />
                </>}
              </span>
            </div>
          );
        })}
      </Card>
      {edit ? <ScreenDialog screen={edit} onClose={() => setEdit(null)} onSave={put} /> : null}
    </div>
  );
}

function ScreenDialog({ screen, onClose, onSave }: { screen: AdScreen; onClose: () => void; onSave: (s: AdScreen) => Promise<void> }) {
  const { branches } = useSession();
  const { items, map } = useItems();
  const [s, setS] = useState(screen);
  const [sel, setSel] = useState<string | null>(screen.slides[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<AdScreen>) => setS((x) => ({ ...x, ...p }));
  const putSlide = (id: string, p: Partial<ScreenSlide>) => setS((x) => ({ ...x, slides: x.slides.map((y) => (y.id === id ? { ...y, ...p } : y)) }));
  const add = (type: ScreenSlide["type"]) => { const n = blankSlide(type); setS((x) => ({ ...x, slides: [...x.slides, n] })); setSel(n.id); };
  const move = (i: number, d: -1 | 1) => setS((x) => { const a = [...x.slides]; const j = i + d; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, slides: a }; });
  const cur = s.slides.find((x) => x.id === sel) ?? null;
  const tills = branches.filter((b) => !b.isCentral);
  const v = s.orient === "v";
  const W = v ? 220 : 400, H = v ? 391 : 225, base = v ? 540 : 960;
  return (
    <Dialog open onClose={onClose} size="2xl" title={screen.slides.length ? `تعديل · ${screen.name}` : "شاشة جديدة"}
      footer={<div className="flex w-full gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button className="flex-1" loading={busy} disabled={!s.name.trim()} onClick={async () => { setBusy(true); await onSave({ ...s, name: s.name.trim() }); setBusy(false); }}>احفظ الشاشة</Button></div>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="grid content-start gap-4">
          <section className="grid gap-3 rounded-2xl border border-line p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="اسم الشاشة" value={s.name} onChange={(e) => put({ name: e.target.value.slice(0, 40) })} placeholder="مثلاً: شاشة الكاشير" />
              <Select label="الفرع" value={s.branchId ?? ""} options={[{ value: "", label: "كل الفروع" }, ...tills.map((b) => ({ value: b.id, label: b.name.ar }))]} onChange={(e) => put({ branchId: e.target.value || null })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-bold">اتجاه الشاشة</span>
              <Chip on={!v} onClick={() => put({ orient: "h" })}>عرضي ▭</Chip>
              <Chip on={v} onClick={() => put({ orient: "v" })}>طولي ▯</Chip>
              {v ? <label className="flex items-center gap-2 text-[12.5px] text-muted"><Switch checked={!!s.rotate} onChange={(rotate) => put({ rotate })} label="" />التلفزيون مش بيلف الصورة، لفّها من هنا</label> : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Input label="مدة الشريحة (ثانية)" type="number" min={3} max={120} value={String(s.secs)} onChange={(e) => put({ secs: Math.max(3, Math.min(120, Number(e.target.value) || 8)) })} />
              <Select label="الانتقال" value={s.fx ?? "fade"} options={[{ value: "fade", label: "تلاشي" }, { value: "slide", label: "انزلاق" }, { value: "zoom", label: "زووم" }]} onChange={(e) => put({ fx: e.target.value as "fade" })} />
              <Input label="تشتغل من الساعة" type="time" dir="ltr" value={s.start ?? ""} onChange={(e) => put({ start: e.target.value })} />
              <Input label="لحد الساعة" type="time" dir="ltr" value={s.end ?? ""} onChange={(e) => put({ end: e.target.value })} />
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-[13px]"><Switch checked={!!s.logo} onChange={(logo) => put({ logo })} label="" />اللوجو في الركن</label>
              <label className="flex items-center gap-2 text-[13px]"><Switch checked={!!s.clock} onChange={(clock) => put({ clock })} label="" />الساعة</label>
            </div>
            <Input label="شريط نص متحرك تحت (اختياري)" value={s.ticker ?? ""} onChange={(e) => put({ ticker: e.target.value.slice(0, 200) })} placeholder="مثلاً: اطلب من الموقع ووفّر 10%" />
          </section>

          <section className="grid gap-2 rounded-2xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 text-[14px] font-bold">الشرايح ({s.slides.length})</span>
              {TYPES.map((t) => <Button key={t.type} size="sm" variant="ghost" icon={<t.icon />} onClick={() => add(t.type)}>{t.label}</Button>)}
            </div>
            {!s.slides.length ? <p className="text-[13px] text-muted">زوّد أول شريحة: صورة أو فيديو، صنف من المنيو بسعره، أو نص.</p> : null}
            {s.slides.map((x, i) => {
              const t = TYPES.find((y) => y.type === x.type)!;
              const label = x.type === "item" ? (x.itemId ? map.get(x.itemId)?.name : null) ?? "اختار صنف" : x.title?.trim() || (x.type === "media" ? (x.media ? (isVideo(x.media) ? "فيديو" : "صورة") : "ارفع صورة أو فيديو") : "نص");
              return (
                <div key={x.id} className={cn("flex items-center gap-2 rounded-xl border p-2", sel === x.id ? "border-brass bg-brass/10" : "border-line bg-surface-2")}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => setSel(x.id)}>
                    <t.icon className="size-4 shrink-0 text-muted" />
                    <span className="truncate text-[13.5px] font-bold">{i + 1}. {label}</span>
                    {!slideLive(x, new Date(), new Set(map.keys())) ? <span className="shrink-0 rounded-md bg-surface-3 px-1.5 text-[11px] text-muted">{x.on ? "مش في وقتها" : "موقوفة"}</span> : null}
                  </button>
                  <Switch checked={x.on} onChange={(on) => putSlide(x.id, { on })} label="" />
                  <Button size="sm" variant="ghost" icon={<ArrowUp />} onClick={() => move(i, -1)} aria-label="لفوق" disabled={i === 0} />
                  <Button size="sm" variant="ghost" icon={<ArrowDown />} onClick={() => move(i, 1)} aria-label="لتحت" disabled={i === s.slides.length - 1} />
                  <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setS((y) => ({ ...y, slides: y.slides.filter((z) => z.id !== x.id) }))} aria-label="امسح" />
                </div>
              );
            })}
          </section>

          {cur ? <SlideForm key={cur.id} slide={cur} items={items} put={(p) => putSlide(cur.id, p)} /> : null}
        </div>

        <div className="grid content-start justify-items-center gap-2 self-start lg:sticky lg:top-0">
          <span className="text-[12.5px] font-bold text-muted">معاينة</span>
          <div className="relative overflow-hidden rounded-xl border-4 border-[#222] bg-black shadow-lg" style={{ width: W, height: H }}>
            {cur ? <div className="absolute left-0 top-0 origin-top-left" style={{ width: base, height: base * H / W, transform: `scale(${W / base})` }}><SlideView key={cur.id} slide={cur} screen={s} items={map} u={5.4} /></div>
              : <div className="grid size-full place-items-center text-[12px] text-white/40">اختار شريحة</div>}
            {s.ticker?.trim() ? <div className="absolute inset-x-0 bottom-0 truncate bg-[#d4a64a] px-2 text-[10px] font-bold text-black" dir="rtl">{s.ticker}</div> : null}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function SlideForm({ slide: x, items, put }: { slide: ScreenSlide; items: { id: string; name: { ar: string } }[]; put: (p: Partial<ScreenSlide>) => void }) {
  const repo = useRepo();
  const { restaurant } = useSession();
  const { toast } = useToast();
  const [up, setUp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f || !restaurant) return;
    setUp(true);
    const r = await uploadHallMedia(repo, restaurant.id, f);
    setUp(false);
    if ("error" in r) toast({ tone: "error", title: r.error });
    else put({ media: r.url });
  };
  return (
    <section className="grid gap-3 rounded-2xl border border-brass/50 p-3">
      <span className="text-[14px] font-bold">إعدادات الشريحة</span>
      {x.type === "media" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Upload />} loading={up} onClick={() => file.current?.click()}>{x.media ? "غيّر الصورة/الفيديو" : "ارفع صورة أو فيديو"}</Button>
          {x.media ? <Button variant="ghost" icon={<X />} onClick={() => put({ media: "" })}>شيلها</Button> : null}
          <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
          <p className="w-full text-[12px] text-muted">أحسن مقاس: 1920×1080 للعرضي و1080×1920 للطولي. الفيديو بيشتغل من غير صوت.</p>
        </div>
      ) : null}
      {x.type === "item" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="الصنف" value={x.itemId ?? ""} options={[{ value: "", label: "اختار…" }, ...items.map((i) => ({ value: i.id, label: i.name.ar }))]} onChange={(e) => put({ itemId: e.target.value })} />
          <label className="flex items-center gap-2 self-end pb-2 text-[13px]"><Switch checked={x.price !== false} onChange={(price) => put({ price })} label="" />يظهر السعر (بيتحدث لوحده مع المنيو)</label>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={x.type === "item" ? "عنوان بدل اسم الصنف (اختياري)" : x.type === "media" ? "عنوان على الصورة (اختياري)" : "العنوان"} value={x.title ?? ""} onChange={(e) => put({ title: e.target.value.slice(0, 60) })} />
        <label className="flex items-end gap-2 text-[12.5px] text-muted">لون الخلفية <input type="color" value={x.color || "#111111"} onChange={(e) => put({ color: e.target.value })} className="h-9 w-12 rounded" /></label>
      </div>
      <Textarea label={x.type === "item" ? "وصف (اختياري، فاضي = وصف الصنف)" : "نص تحت العنوان (اختياري)"} rows={2} value={x.body ?? ""} onChange={(e) => put({ body: e.target.value.slice(0, 200) })} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label={x.type === "media" ? "المدة (ثانية، 0 = الفيديو لآخره)" : "المدة (ثانية، فاضي = مدة الشاشة)"} type="number" min={0} max={300} value={x.secs == null ? "" : String(x.secs)} onChange={(e) => put({ secs: e.target.value === "" ? undefined : Math.max(0, Math.min(300, Number(e.target.value) || 0)) })} />
        <Input label="من يوم" type="date" dir="ltr" value={x.from ?? ""} onChange={(e) => put({ from: e.target.value })} />
        <Input label="لحد يوم" type="date" dir="ltr" value={x.to ?? ""} onChange={(e) => put({ to: e.target.value })} />
        <Input label="من الساعة" type="time" dir="ltr" value={x.start ?? ""} onChange={(e) => put({ start: e.target.value })} />
        <Input label="لحد الساعة" type="time" dir="ltr" value={x.end ?? ""} onChange={(e) => put({ end: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <span className="text-[12.5px] text-muted">أيام العرض (فاضي = كل يوم)</span>
        <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <Chip key={d} on={!!x.days?.includes(i)} onClick={() => put({ days: toggle(x.days, i) })}>{d}</Chip>)}</div>
      </div>
    </section>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("h-9 rounded-full border px-3 text-[13px] font-bold", on ? "border-brass bg-brass/15 text-ink" : "border-line bg-surface-2 text-muted")}>{children}</button>;
}
