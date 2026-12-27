/**
 * التسويق ← «ركّب صنفك بنفسك» (Saqr 2026-12-26): الأصناف اللي الزبون بيبنيها طبقة طبقة على الموقع،
 * وشكل كل إضافة كطبقة: صورتها من الجنب (PNG بخلفية فاضية) أو رسمة جاهزة حسب نوعها.
 */
import { useMemo, useRef, useState } from "react";
import { Eye, Layers, Plus, Upload, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { ByoKind, OnlineByo } from "@/data/productionTypes";
import type { MenuItem } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { Button, Card, Input, Select, useToast } from "@/ui";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { uploadHallMedia } from "../hall/media";
import { onlineOf } from "./setup";
import { LayerThumb } from "./ByoArt";
import { ByoSheet } from "./ByoSheet";
import { guessKind, lookOf } from "./byo";

const KINDS: { value: ByoKind; label: string }[] = [
  { value: "bun", label: "خبز" }, { value: "patty", label: "لحمة" }, { value: "chicken", label: "فراخ" }, { value: "cheese", label: "جبنة" },
  { value: "lettuce", label: "خس / ورق" }, { value: "tomato", label: "طماطم" }, { value: "onion", label: "بصل" }, { value: "pickle", label: "مخلل / هالابينو" },
  { value: "bacon", label: "بيكون / لحوم باردة" }, { value: "egg", label: "بيض" }, { value: "sauce", label: "صوص" }, { value: "mushroom", label: "مشروم" },
  { value: "avocado", label: "أفوكادو" }, { value: "other", label: "طبقة تانية" }, { value: "none", label: "مش طبقة (جنب البرجر)" },
];
const ar = (n: unknown) => (n && typeof n === "object" ? (n as { ar?: string }).ar ?? "" : String(n ?? ""));

export default function ByoSettings({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const repo = useRepo();
  const { restaurant } = useSession();
  const { toast } = useToast();
  const mfg = useLive("mfgSettings").data[0];
  const items = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const groups = useLive("modifierGroups").data;
  const mods = useLive("modifiers", { orderBy: [{ field: "sort" }] }).data;
  const byo: OnlineByo = onlineOf(listsOf(mfg)).byo ?? { items: [] };
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<MenuItem | null>(null);
  const [busy, setBusy] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const target = useRef("");

  const save = async (next: OnlineByo) => {
    if (readOnly || !mfg) return;
    const lists = listsOf(mfg);
    await db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...onlineOf(lists), byo: next } } });
  };
  const setLayer = (id: string, p: { img?: string | null; kind?: ByoKind }) => void save({ ...byo, layers: { ...(byo.layers ?? {}), [id]: { ...(byo.layers?.[id] ?? {}), ...p } } });
  const toggle = (id: string) => void save({ ...byo, items: byo.items.includes(id) ? byo.items.filter((x) => x !== id) : [...byo.items, id] });
  const upload = async (f: File | undefined) => {
    const id = target.current;
    if (!f || !restaurant || !id) return;
    setBusy(id);
    const r = await uploadHallMedia(repo, restaurant.id, f);
    setBusy("");
    if ("error" in r) toast({ tone: "error", title: r.error });
    else { setLayer(id, { img: r.url }); toast({ tone: "success", title: "اتحفظت الصورة" }); }
  };

  const withOptions = items.filter((i) => i.modifierGroupIds.length);
  const chosen = byo.items.map((id) => items.find((i) => i.id === id)).filter((i): i is MenuItem => !!i);
  const found = useMemo(() => {
    const s = q.trim();
    return withOptions.filter((i) => !byo.items.includes(i.id) && (!s || ar(i.name).includes(s))).slice(0, s ? 30 : 12);
  }, [withOptions, byo.items, q]);
  const money = (u: number) => formatMoney(u as Units, { lang: "ar" });

  return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <Head icon={<Layers />} title="ركّب صنفك بنفسك"
          help="الزبون على الموقع بيبني الصنف طبقة طبقة: كل إضافة بيختارها بتسقط على البرجر والسعر بيتحدث. الطبقات هي مجموعات إضافات الصنف نفسها بترتيبها، فمفيش حاجة تتعمل تاني في المنيو." />
        <p className="text-[13px] text-muted">اختار الأصناف اللي الزبون يركّبها بنفسه. بيظهر له كارت كبير فوق المنيو، وعلى الصنف شارة «ركّبه بنفسك».</p>
        {chosen.length ? (
          <div className="flex flex-wrap gap-2">
            {chosen.map((i) => (
              <span key={i.id} className="inline-flex h-10 items-center gap-2 rounded-xl border border-brass bg-brass/10 ps-3 pe-1.5 text-[13.5px] font-bold">
                🧩 {ar(i.name)}
                <Button size="sm" variant="ghost" icon={<Eye />} onClick={() => setPreview(i)} aria-label="جرّبه زي الزبون" />
                {readOnly ? null : <Button size="sm" variant="ghost" icon={<X />} onClick={() => toggle(i.id)} aria-label="شيله" />}
              </span>
            ))}
          </div>
        ) : <p className="text-[13px] font-semibold text-muted">لسه مفيش أصناف.</p>}
        {readOnly ? null : (
          <div className="grid gap-2">
            <Input label="ضيف صنف" placeholder="دوّر باسم الصنف (الأصناف اللي ليها إضافات بس)" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {found.map((i) => (
                <button key={i.id} type="button" onClick={() => toggle(i.id)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-[13px] font-semibold">
                  <Plus className="size-4" />{ar(i.name)}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="max-w-56">
          <Input label="أقصى عدد طبقات" type="number" min={3} max={30} value={String(byo.max ?? 12)} disabled={readOnly}
            onChange={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 3 && n <= 30) void save({ ...byo, max: n }); }} />
        </div>
      </Card>

      <input ref={file} type="file" accept="image/png,image/webp,image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />

      {chosen.map((i) => (
        <Card key={i.id} className="grid gap-3 p-4">
          <Head title={<>شكل طبقات «{ar(i.name)}»</>} help="ارفع لكل إضافة صورتها من الجنب على خلفية فاضية (PNG)، زي ما بتبان وهي جوه البرجر. لحد ما ترفعها بتظهر رسمة جاهزة حسب نوعها، والنوع بيتخمّن من الاسم وتقدر تغيّره."
            action={<Button size="sm" variant="secondary" icon={<Eye />} onClick={() => setPreview(i)}>جرّبه زي الزبون</Button>} />
          {i.modifierGroupIds.map((gid) => groups.find((g) => g.id === gid)).filter((g) => !!g).map((g) => (
            <div key={g!.id} className="grid gap-2">
              <p className="text-[13.5px] font-bold text-muted">{ar(g!.name)}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {mods.filter((m) => m.groupId === g!.id).map((m) => {
                  const look = lookOf(byo, m, g);
                  const set = byo.layers?.[m.id];
                  return (
                    <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-2.5">
                      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#141924]">
                        {look.img ? <img src={look.img} alt="" className="size-12 object-contain" /> : look.kind === "none" ? <span className="text-[11px] text-white/60">—</span> : <LayerThumb kind={look.kind} w={46} />}
                      </span>
                      <span className="grid min-w-0 flex-1 gap-1.5">
                        <span className="truncate text-[14px] font-bold">{ar(m.name)}</span>
                        <Select aria-label="نوع الطبقة" value={look.kind} disabled={readOnly}
                          options={KINDS.map((k) => ({ ...k, label: k.value === guessKind(m, g) && !set?.kind ? `${k.label} (تلقائي)` : k.label }))}
                          onChange={(e) => setLayer(m.id, { kind: e.target.value as ByoKind })} />
                      </span>
                      {readOnly ? null : (
                        <span className="grid shrink-0 gap-1">
                          <Button size="sm" variant="secondary" icon={<Upload />} loading={busy === m.id} onClick={() => { target.current = m.id; file.current?.click(); }}>{look.img ? "غيّر" : "صورة"}</Button>
                          {look.img ? <Button size="sm" variant="ghost" icon={<X />} onClick={() => setLayer(m.id, { img: null })}>شيل</Button> : null}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </Card>
      ))}

      <ByoSheet item={preview} groups={groups} mods={mods} byo={byo} t={(a) => a} lang="ar" money={money} count={0}
        onClose={() => setPreview(null)} onAdd={() => undefined} onCart={() => setPreview(null)} />
    </div>
  );
}
