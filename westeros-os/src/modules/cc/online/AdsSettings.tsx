/** التسويق ← إعلانات الموقع (Saqr 2026-12-26): بوب أب، بانر ثابت فوق المنيو، وبانر في السلة؛ كل إعلان بإعداداته الكاملة. */
import { useRef, useState } from "react";
import { Image as ImageIcon, Megaphone, PanelTop, Pencil, Plus, ShoppingCart, Trash2, Upload, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { ShopAd, ShopAdKind } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { Button, Card, Dialog, Input, Select, Switch, Textarea, useToast } from "@/ui";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { isVideo, uploadHallMedia } from "../hall/media";
import { onlineOf } from "./setup";
import { adLive, blankAd } from "./ads";

const KINDS: { kind: ShopAdKind; label: string; help: string; icon: typeof Megaphone }[] = [
  { kind: "popup", label: "بوب أب", help: "نافذة بتظهر فوق الموقع بعد ما يفتح بثواني", icon: Megaphone },
  { kind: "banner", label: "بانر ثابت", help: "شريط إعلانات فوق المنيو بيقلّب لوحده", icon: PanelTop },
  { kind: "cart", label: "بانر في السلة", help: "بيظهر جوا السلة قبل ما الزبون يكمّل", icon: ShoppingCart },
];
const DAYS = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];

export default function AdsSettings({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const mfg = useLive("mfgSettings").data[0];
  const o = onlineOf(listsOf(mfg));
  const ads = o.ads ?? [];
  const [edit, setEdit] = useState<ShopAd | null>(null);
  const save = async (list: ShopAd[]) => {
    if (readOnly || !mfg) return;
    const lists = listsOf(mfg);
    await db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...onlineOf(lists), ads: list } } });
  };
  const put = async (a: ShopAd) => {
    await save(ads.some((x) => x.id === a.id) ? ads.map((x) => (x.id === a.id ? a : x)) : [...ads, a]);
    toast({ tone: "success", title: "اتحفظ الإعلان" });
    setEdit(null);
  };
  const now = new Date();
  return (
    <div className="grid gap-4">
      {KINDS.map((k) => {
        const list = ads.filter((a) => a.kind === k.kind).sort((x, y) => x.sort - y.sort);
        return (
          <Card key={k.kind} className="grid gap-3 p-4">
            <Head icon={<k.icon />} title={k.label} help={k.help}
              action={readOnly ? undefined : <Button size="sm" icon={<Plus />} onClick={() => setEdit(blankAd(k.kind, list.length))}>إعلان جديد</Button>} />
            {!list.length ? <p className="text-[13px] text-muted">مفيش إعلانات من النوع ده.</p> : null}
            {list.map((a) => {
              const live = adLive(a, { kind: a.kind, branchId: a.branchIds?.[0] ?? null, mode: a.modes?.[0] ?? "delivery", known: a.audience === "members", now });
              return (
                <div key={a.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-2.5">
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-3" style={{ background: !a.media ? a.color || undefined : undefined }}>
                    {a.media ? (isVideo(a.media) ? <video src={a.media} muted className="size-full object-cover" /> : <img src={a.media} alt="" className="size-full object-cover" />) : <ImageIcon className="size-5 text-muted" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{a.name || a.title || "إعلان"}</span>
                    <span className="block truncate text-[12.5px] text-muted">{[a.title, a.from || a.to ? `${a.from || "…"} ← ${a.to || "…"}` : "", a.start && a.end ? `${a.start}–${a.end}` : ""].filter(Boolean).join(" · ")}</span>
                    <span className={cn("mt-0.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold", live ? "bg-ok/15 text-ok" : "bg-surface-3 text-muted")}>{!a.on ? "موقوف" : live ? "ظاهر دلوقتي" : "مش في وقته"}</span>
                  </span>
                  {readOnly ? null : (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Switch checked={a.on} onChange={(on) => void save(ads.map((x) => (x.id === a.id ? { ...x, on } : x)))} label="" />
                      <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEdit(a)} aria-label="عدّل" />
                      <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => void save(ads.filter((x) => x.id !== a.id))} aria-label="امسح" />
                    </span>
                  )}
                </div>
              );
            })}
          </Card>
        );
      })}
      {edit ? <AdDialog ad={edit} onClose={() => setEdit(null)} onSave={put} /> : null}
    </div>
  );
}

function AdDialog({ ad, onClose, onSave }: { ad: ShopAd; onClose: () => void; onSave: (a: ShopAd) => Promise<void> }) {
  const repo = useRepo();
  const { restaurant, branches } = useSession();
  const menuItems = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const menuCats = useLive("menuCategories", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const { toast } = useToast();
  const [a, setA] = useState(ad);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const put = (p: Partial<ShopAd>) => setA((x) => ({ ...x, ...p }));
  const tills = branches.filter((b) => !b.isCentral);
  const kind = KINDS.find((k) => k.kind === a.kind)!;
  const toggle = <T,>(list: T[] | undefined, v: T) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v]);
  const upload = async (f: File | undefined) => {
    if (!f || !restaurant) return;
    setUp(true);
    const r = await uploadHallMedia(repo, restaurant.id, f);
    setUp(false);
    if ("error" in r) toast({ tone: "error", title: r.error });
    else put({ media: r.url });
  };
  const ok = !!(a.title.trim() || a.media);
  const link = a.link ?? { type: "none" };
  return (
    <Dialog open onClose={onClose} size="lg" title={`${ad.title ? "تعديل" : "إعلان جديد"} · ${kind.label}`}
      footer={<div className="flex w-full gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button className="flex-1" disabled={!ok} loading={busy} onClick={async () => { setBusy(true); await onSave({ ...a, name: a.name.trim() || a.title.trim() }); setBusy(false); }}>احفظ</Button></div>}>
      <div className="grid gap-4">
        <section className="grid gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => file.current?.click()} className="relative grid aspect-[16/9] w-48 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-line bg-surface-2" style={{ background: !a.media ? a.color || undefined : undefined }}>
              {a.media ? (isVideo(a.media) ? <video src={a.media} muted autoPlay loop className="size-full object-cover" /> : <img src={a.media} alt="" className="size-full object-cover" />) : <span className="grid justify-items-center gap-1 text-[12.5px] text-muted"><Upload className="size-5" />صورة أو فيديو</span>}
            </button>
            <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
            <div className="grid gap-2">
              <Button size="sm" variant="secondary" icon={<Upload />} loading={up} onClick={() => file.current?.click()}>{a.media ? "غيّر الصورة" : "ارفع صورة/فيديو"}</Button>
              {a.media ? <Button size="sm" variant="ghost" icon={<X />} onClick={() => put({ media: "" })}>شيل الصورة</Button> : null}
              <label className="flex items-center gap-2 text-[12.5px] text-muted">لون الخلفية <input type="color" value={a.color || "#111111"} onChange={(e) => put({ color: e.target.value })} className="h-8 w-10 rounded" /></label>
            </div>
          </div>
          <p className="text-[12px] text-muted">{a.kind === "popup" ? "مقاس مناسب: مربع أو طولي 4:5" : "مقاس مناسب: عرضي 16:9 أو 3:1"}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="العنوان" value={a.title} onChange={(e) => put({ title: e.target.value.slice(0, 60) })} placeholder="مثلاً: وجبة الأسبوع بـ 199" />
            <Input label="اسم داخلي (اختياري)" value={a.name} onChange={(e) => put({ name: e.target.value.slice(0, 40) })} />
          </div>
          <Textarea label="الوصف (اختياري)" value={a.body ?? ""} onChange={(e) => put({ body: e.target.value.slice(0, 200) })} rows={2} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="كلمة الزرار" value={a.cta ?? ""} onChange={(e) => put({ cta: e.target.value.slice(0, 24) })} placeholder="اطلبها دلوقتي" />
            <Select label="الزرار بيودّي على" value={link.type} options={[{ value: "none", label: "مفيش (بيقفل الإعلان)" }, { value: "item", label: "صنف" }, { value: "category", label: "فئة" }, { value: "url", label: "رابط" }]}
              onChange={(e) => put({ link: { type: e.target.value as "none" } })} />
            {link.type === "item" ? <Select label="الصنف" value={link.id ?? ""} options={[{ value: "", label: "اختار…" }, ...menuItems.map((i) => ({ value: i.id, label: i.name.ar }))]} onChange={(e) => put({ link: { type: "item", id: e.target.value } })} />
              : link.type === "category" ? <Select label="الفئة" value={link.id ?? ""} options={[{ value: "", label: "اختار…" }, ...menuCats.map((c) => ({ value: c.id, label: c.name.ar }))]} onChange={(e) => put({ link: { type: "category", id: e.target.value } })} />
              : link.type === "url" ? <Input label="الرابط" dir="ltr" value={link.url ?? ""} onChange={(e) => put({ link: { type: "url", url: e.target.value.trim() } })} placeholder="https://" /> : null}
          </div>
        </section>

        <section className="grid gap-3 rounded-2xl border border-line p-3">
          <h3 className="font-black">يظهر لمين وفين</h3>
          {tills.length > 1 ? (
            <div className="grid gap-1.5">
              <span className="text-[13px] font-semibold text-ink-2">الفروع <span className="text-muted">(من غير اختيار = كل الفروع)</span></span>
              <div className="flex flex-wrap gap-2">{tills.map((b) => <Chip key={b.id} on={!!a.branchIds?.includes(b.id)} onClick={() => put({ branchIds: toggle(a.branchIds, b.id) })}>{b.name.ar}</Chip>)}</div>
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <span className="text-[13px] font-semibold text-ink-2">نوع الطلب</span>
            <div className="flex flex-wrap gap-2">
              <Chip on={!!a.modes?.includes("delivery")} onClick={() => put({ modes: toggle(a.modes, "delivery") })}>توصيل</Chip>
              <Chip on={!!a.modes?.includes("takeaway")} onClick={() => put({ modes: toggle(a.modes, "takeaway") })}>استلام</Chip>
              {!a.modes?.length ? <span className="self-center text-[12px] text-muted">الاتنين</span> : null}
            </div>
          </div>
          <Select label="الزباين" value={a.audience ?? "all"} options={[{ value: "all", label: "كل الزباين" }, { value: "new", label: "الزبون الجديد بس" }, { value: "members", label: "أعضاء النقاط بس" }]} onChange={(e) => put({ audience: e.target.value as "all" })} />
        </section>

        <section className="grid gap-3 rounded-2xl border border-line p-3">
          <h3 className="font-black">المدة والمواعيد</h3>
          <div className="grid grid-cols-2 gap-3">
            <Input label="من يوم" type="date" value={a.from ?? ""} onChange={(e) => put({ from: e.target.value })} dir="ltr" />
            <Input label="لحد يوم" type="date" value={a.to ?? ""} onChange={(e) => put({ to: e.target.value })} dir="ltr" />
            <Input label="من الساعة" type="time" value={a.start ?? ""} onChange={(e) => put({ start: e.target.value })} dir="ltr" />
            <Input label="لحد الساعة" type="time" value={a.end ?? ""} onChange={(e) => put({ end: e.target.value })} dir="ltr" />
          </div>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-semibold text-ink-2">أيام الأسبوع <span className="text-muted">(من غير اختيار = كل يوم)</span></span>
            <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <Chip key={d} on={!!a.days?.includes(i)} onClick={() => put({ days: toggle(a.days, i) })}>{d}</Chip>)}</div>
          </div>
        </section>

        {a.kind === "popup" ? (
          <section className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
            <Select label="يظهر كام مرة" value={a.every ?? "day"} options={[{ value: "visit", label: "كل ما يفتح الموقع" }, { value: "day", label: "مرة في اليوم" }, { value: "once", label: "مرة واحدة بس" }]} onChange={(e) => put({ every: e.target.value as "day" })} />
            <Input label="يظهر بعد (ثواني)" type="number" min={0} max={30} value={String(a.delay ?? 2)} onChange={(e) => put({ delay: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} />
          </section>
        ) : null}
        {a.kind === "cart" ? (
          <section className="grid gap-2 rounded-2xl border border-line p-3">
            <Input label="يظهر لما السلة أقل من (جنيه، اختياري)" type="number" min={0} value={a.under ? String(a.under) : ""} onChange={(e) => put({ under: Math.max(0, Number(e.target.value) || 0) || undefined })} />
            <p className="text-[12px] text-muted">مثلاً «زوّد طلبك لـ 300 وخد مشروب هدية»: يختفي أول ما السلة توصل 300.</p>
          </section>
        ) : null}
      </div>
    </Dialog>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("h-9 rounded-full border px-3 text-[13px] font-bold", on ? "border-brass bg-brass/15 text-ink" : "border-line bg-surface-2 text-muted")}>{children}</button>;
}

