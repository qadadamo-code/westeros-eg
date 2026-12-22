/**
 * إعدادات التشغيل ← التصنيع ← مين بيصنّع (Saqr 2026-12-22): بتختار المستخدمين اللي يقدروا يصنّعوا، ولكل واحد المنتجات
 * المسموحاله (أو كل المنتجات). المالك بيصنّع دايماً.
 */
import { useMemo, useState } from "react";
import { ChefHat, Save, Search } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { MfgSettings } from "@/data/types";
import { cn } from "@/lib/cn";
import { searchHit } from "@/lib/search";
import { Button, Card, Dialog, EmptyState, Input, Switch, useToast } from "@/ui";
import { categoriesOf } from "@/modules/production/defaults";
import { Head } from "../Help";
import { listsOf } from "../lib";

type By = Record<string, string[]>;

export function MakersSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const lists = listsOf(settings);
  const members = useLive("memberships").data.filter((m) => m.active && m.role !== "owner").sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const products = useLive("mfgProducts").data.filter((p) => p.active);
  const cats = categoriesOf(settings);
  const [on, setOn] = useState(!!lists.makers?.on);
  const [by, setBy] = useState<By>(() => ({ ...(lists.makers?.by ?? {}) }));
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify({ on, by }) !== JSON.stringify({ on: !!lists.makers?.on, by: lists.makers?.by ?? {} });
  const save = async () => {
    setBusy(true);
    try {
      await db.update("mfgSettings", settings.id, { lists: { ...listsOf(settings), makers: { on, by } } });
      toast({ tone: "success", title: "اتحفظ مين بيصنّع" });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const nameOf = useMemo(() => new Map(products.map((p) => [p.id, p.name.ar])), [products]);
  const picked = pick ? members.find((m) => m.id === pick) : null;
  return (
    <Card className="grid gap-4 p-4">
      <Head title="مين بيصنّع" help="لو شغّلت التحديد، بس المستخدمين المعلَّمين هنا يقدروا يعملوا «تصنيع صنف»، وكل واحد بيشوف المنتجات المسموحاله بس. على جهاز المطبخ المركزي بيظهر بس اللي الجهاز والمستخدم سامحين بيه مع بعض." />
      <Switch checked={on} disabled={readOnly} onChange={setOn} label="تحديد مين بيصنّع" description={on ? "بس المستخدمين المعلَّمين تحت بيصنّعوا (والمالك)" : "كل اللي عنده صلاحية التصنيع بيصنّع كل المنتجات"} />
      {on ? (
        !members.length ? <EmptyState compact icon={<ChefHat />} title="مفيش مستخدمين" /> : (
          <ul className="grid gap-2">
            {members.map((m) => {
              const mine = by[m.id];
              const can = mine !== undefined;
              return (
                <li key={m.id} className={cn("grid gap-2 rounded-2xl border p-3 sm:grid-cols-[1fr_auto] sm:items-center", can ? "border-primary/40" : "border-line")}>
                  <Switch checked={can} disabled={readOnly} onChange={(v) => setBy((b) => { const n = { ...b }; if (v) n[m.id] = []; else delete n[m.id]; return n; })}
                    label={m.name} description={!can ? "ما بيصنّعش" : !mine.length ? "كل المنتجات" : mine.map((id) => nameOf.get(id) ?? "").filter(Boolean).join("، ")} />
                  {can ? <Button size="sm" variant="secondary" disabled={readOnly} onClick={() => setPick(m.id)}>المنتجات المسموحة</Button> : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}
      {!readOnly ? <div className="flex justify-end"><Button icon={<Save />} loading={busy} disabled={!dirty} onClick={() => void save()}>حفظ</Button></div> : null}
      {picked ? <ProductsPick name={picked.name} value={by[picked.id] ?? []} products={products} cats={cats} onClose={() => setPick(null)} onSave={(ids) => { setBy((b) => ({ ...b, [picked.id]: ids })); setPick(null); }} /> : null}
    </Card>
  );
}

function ProductsPick({ name, value, products, cats, onClose, onSave }: { name: string; value: string[]; products: { id: string; name: { ar: string }; code: string; category: string }[]; cats: { id: string; name: { ar: string } }[]; onClose: () => void; onSave: (ids: string[]) => void }) {
  const [sel, setSel] = useState(() => new Set(value));
  const [q, setQ] = useState("");
  const n = q.trim().toLowerCase();
  const groups = cats.map((c) => ({ c, list: products.filter((p) => p.category === c.id && searchHit(n, p.name.ar, p.code)) })).filter((g) => g.list.length);
  const other = products.filter((p) => !cats.some((c) => c.id === p.category) && searchHit(n, p.name.ar, p.code));
  if (other.length) groups.push({ c: { id: "_", name: { ar: "بدون فئة" } }, list: other });
  const flip = (ids: string[], v: boolean) => setSel((s) => { const x = new Set(s); ids.forEach((id) => (v ? x.add(id) : x.delete(id))); return x; });
  return (
    <Dialog open onClose={onClose} size="lg" title={`المنتجات المسموحة لـ ${name}`} description="ما تختارش ولا منتج = كل المنتجات"
      footer={<div className="flex flex-wrap items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">{sel.size ? `${sel.size} منتج` : "كل المنتجات"}</span><Button variant="ghost" onClick={() => setSel(new Set())}>كل المنتجات</Button><Button onClick={() => onSave([...sel])}>تمام</Button></div>}>
      <div className="grid gap-3">
        <Input icon={<Search />} placeholder="ابحث باسم المنتج أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
        {groups.map(({ c, list }) => {
          const all = list.every((p) => sel.has(p.id));
          return (
            <section key={c.id} className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[14px] font-bold">{c.name.ar}</h4>
                <button type="button" className="text-[12.5px] font-semibold text-primary" onClick={() => flip(list.map((p) => p.id), !all)}>{all ? "شيل الفئة" : "الفئة كلها"}</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.map((p) => {
                  const on = sel.has(p.id);
                  return <button key={p.id} type="button" aria-pressed={on} onClick={() => flip([p.id], !on)} className={cn("rounded-full border px-3 py-1.5 text-[13px] font-semibold", on ? "border-primary bg-primary/15 text-primary" : "border-line text-ink-3")}>{p.name.ar}</button>;
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
