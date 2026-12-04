/**
 * المنيو > خيارات إضافية > مجموعة خيارات (Saqr 2026-12-04 21:01): كل مجموعات الخيارات في مكان واحد. من هنا تعرّف المجموعة،
 * تربطها بالأصناف أو تشيلها منها بسهولة، وتظهرها أو تخفيها عن كل الأصناف المربوطة بيها مرة واحدة.
 * المخفية بتفضل ظاهرة في كرت الصنف (بعلامة «مخفية») وبتختفي من الكاشير والكول سنتر والكشك.
 */
import { useMemo, useState } from "react";
import { Link2, Pencil, Plus, Search } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { MenuCategory, MenuItem, Modifier, ModifierGroup } from "@/data/types";
import { inChunks } from "@/lib/batch";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, IconButton, Input, Switch, useToast } from "@/ui";
import { listsOf } from "../lib";
import { GroupDialog } from "./GroupDialog";

export function OptionGroups({ readOnly, groups, mods, items, cats }: { readOnly: boolean; groups: ModifierGroup[]; mods: Modifier[]; items: MenuItem[]; cats: MenuCategory[] }) {
  const db = useDb();
  const { toast } = useToast();
  const settings = useLive("mfgSettings").data[0];
  const lists = listsOf(settings);
  const off = useMemo(() => new Set(lists.offGroups ?? []), [lists.offGroups]);
  const [edit, setEdit] = useState<ModifierGroup | "new" | null>(null);
  const [link, setLink] = useState<ModifierGroup | null>(null);
  const [q, setQ] = useState("");
  const linked = (g: ModifierGroup) => items.filter((i) => i.modifierGroupIds.includes(g.id));
  const shown = groups.filter((g) => !q.trim() || g.name.ar.includes(q.trim()) || g.name.en.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = async (g: ModifierGroup, on: boolean) => {
    if (!settings) return;
    const next = new Set(off);
    if (on) next.delete(g.id);
    else next.add(g.id);
    await db.update("mfgSettings", settings.id, { lists: { ...lists, offGroups: [...next] } });
    toast({ tone: "success", title: on ? `«${g.name.ar}» ظاهرة في الأصناف المربوطة` : `«${g.name.ar}» اتخفت من الأصناف المربوطة` });
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-56 flex-1"><Input placeholder="دوّر على مجموعة" value={q} onChange={(e) => setQ(e.target.value)} icon={<Search />} aria-label="بحث" /></div>
        {!readOnly ? <Button variant="brass" icon={<Plus />} onClick={() => setEdit("new")}>مجموعة جديدة</Button> : null}
      </div>
      {!shown.length ? <EmptyState icon={<Link2 />} title="مفيش مجموعات خيارات" body="اعمل مجموعة (زي «الإضافات» أو «الصوص») واربطها بالأصناف." className="rounded-[24px] border border-dashed border-line py-12" /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((g) => {
            const opts = mods.filter((m) => m.groupId === g.id);
            const its = linked(g);
            const on = !off.has(g.id);
            return (
              <Card key={g.id} className={cn("grid content-start gap-2 p-3", !on && "opacity-70")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{g.name.ar}{g.name.en && g.name.en !== g.name.ar ? <span className="mx-1.5 text-[12px] text-muted" dir="ltr">{g.name.en}</span> : null}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge size="sm" tone={g.required ?? g.min > 0 ? "brass" : undefined}>{g.required ?? g.min > 0 ? "مطلوب" : "اختياري"}</Badge>
                      <Badge size="sm">{g.multi ?? g.max > 1 ? `أكتر من خيار (لحد ${g.max})` : "خيار واحد"}</Badge>
                      {!on ? <Badge size="sm" tone="danger">مخفية</Badge> : null}
                    </div>
                  </div>
                  {!readOnly ? <IconButton size="sm" label="تعديل المجموعة" onClick={() => setEdit(g)}><Pencil /></IconButton> : null}
                </div>
                <p className="text-[13px] text-muted">{opts.length ? opts.map((m) => m.name.ar).join(" · ") : "مفيش خيارات"}</p>
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
                  <Button size="sm" variant="secondary" icon={<Link2 />} disabled={readOnly} onClick={() => setLink(g)}>الأصناف ({its.length})</Button>
                  <span className="flex-1" />
                  <Switch checked={on} disabled={readOnly} onChange={(v) => void toggle(g, v)} label="ظاهرة" />
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {edit ? <GroupDialog key={edit === "new" ? "new" : edit.id} item={null} group={edit === "new" ? null : edit} mods={mods} onClose={() => setEdit(null)} onCreated={(g) => setLink(g)} /> : null}
      {link ? <LinkDialog group={link} items={items} cats={cats} onClose={() => setLink(null)} /> : null}
    </div>
  );
}

/** ربط المجموعة بالأصناف: علّم على الأصناف اللي المجموعة تظهر فيها */
function LinkDialog({ group, items, cats, onClose }: { group: ModifierGroup; items: MenuItem[]; cats: MenuCategory[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [sel, setSel] = useState(() => new Set(items.filter((i) => i.modifierGroupIds.includes(group.id)).map((i) => i.id)));
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const byCat = cats.map((c) => ({ c, its: items.filter((i) => i.categoryId === c.id && (!q.trim() || i.name.ar.includes(q.trim()) || i.name.en.toLowerCase().includes(q.trim().toLowerCase()))) })).filter((x) => x.its.length);
  const flip = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setCat = (its: MenuItem[], on: boolean) => setSel((s) => { const n = new Set(s); for (const i of its) if (on) n.add(i.id); else n.delete(i.id); return n; });
  const save = async () => {
    setBusy(true);
    try {
      const changes = items.filter((i) => i.modifierGroupIds.includes(group.id) !== sel.has(i.id));
      await inChunks(changes, (i) => db.update("menuItems", i.id, { modifierGroupIds: sel.has(i.id) ? [...i.modifierGroupIds, group.id] : i.modifierGroupIds.filter((x) => x !== group.id) }));
      toast({ tone: "success", title: changes.length ? `اتعدل ربط ${changes.length} صنف` : "مفيش تغيير" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={`ربط «${group.name.ar}» بالأصناف`} description={`${sel.size} صنف متعلم عليه`}
      footer={<Button block size="lg" loading={busy} onClick={() => void save()}>احفظ</Button>}>
      <div className="grid gap-3">
        <Input placeholder="دوّر على صنف" value={q} onChange={(e) => setQ(e.target.value)} icon={<Search />} aria-label="بحث عن صنف" />
        {byCat.map(({ c, its }) => {
          const all = its.every((i) => sel.has(i.id));
          return (
            <div key={c.id} className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-bold">{c.name.ar}</span>
                <button type="button" className="text-[12.5px] font-semibold text-primary" onClick={() => setCat(its, !all)}>{all ? "شيل الكل" : "علّم الكل"}</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {its.map((i) => {
                  const on = sel.has(i.id);
                  return (
                    <button key={i.id} type="button" role="checkbox" aria-checked={on} onClick={() => flip(i.id)}
                      className={cn("rounded-full border px-3 py-1.5 text-[13.5px] font-semibold", on ? "border-brass bg-brass/15 text-brass-text" : "border-line text-muted hover:text-ink")}>
                      {on ? "✓ " : ""}{i.name.ar}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
