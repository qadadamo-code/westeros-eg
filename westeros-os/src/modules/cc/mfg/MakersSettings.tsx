/**
 * إعدادات التشغيل ← التصنيع ← مين بيصنّع (Saqr 2026-12-22): بتختار المستخدمين اللي يقدروا يصنّعوا، ولكل واحد المنتجات
 * المسموحاله (أو كل المنتجات). المالك بيصنّع دايماً. من 2026-12-29: اختيار بالبحث والفلتر، والمختارين في جدول (القسم، المدير، الشيفت).
 */
import { useMemo, useState } from "react";
import { Check, ChefHat, Search, Trash2, UserPlus } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { Membership, MfgSettings } from "@/data/types";
import type { HrDoc } from "@/data/hrDocTypes";
import { cn } from "@/lib/cn";
import { searchHit } from "@/lib/search";
import { Button, Card, Dialog, EmptyState, IconButton, Input, Select, Switch, Table, type Column } from "@/ui";
import { categoriesOf } from "@/modules/production/defaults";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { useHrx, type Hrx } from "../hr/useHrx";
import type { JobShift } from "../hr/rota";

const jobShifts = (j: HrDoc | null | undefined): JobShift[] => ((j?.data as { shifts?: JobShift[] } | undefined)?.shifts ?? []);

type By = Record<string, string[]>;
/** «كل المنتجات» (Saqr 2026-12-29: الموظف الرابع بيظهر ثانية وبيختفي): قائمة فاضية كانت بتتشال من المسودة كأنها مش تعديل،
 *  فالموظف الجديد بكل المنتجات بيتسجل ["*"] */
export const ALL_PRODUCTS = "*";
const allOf = (ids: string[] | undefined) => !ids?.length || ids.includes(ALL_PRODUCTS);

export function MakersSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  const hrx = useHrx();
  const members = hrx.members.filter((m) => m.active && m.role !== "owner").sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const products = useLive("mfgProducts").data.filter((p) => p.active);
  const cats = categoriesOf(settings);
  // بيتمسك مسودة لحد «حفظ التعديلات» تحت زي باقي اعدادات التشغيل (Saqr 2026-12-27)
  const on = !!lists.makers?.on;
  const by: By = lists.makers?.by ?? {};
  const [pick, setPick] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const write = (next: { on: boolean; by: By }) => void db.update("mfgSettings", settings.id, { lists: { ...listsOf(settings), makers: next } });
  const setOn = (v: boolean) => write({ on: v, by });
  const setBy = (f: (b: By) => By) => write({ on, by: f(by) });
  const nameOf = useMemo(() => new Map(products.map((p) => [p.id, p.name.ar])), [products]);
  const picked = pick ? members.find((m) => m.id === pick) : null;
  const info = (m: Membership) => {
    const f = hrx.fileOfMember(m.id);
    const job = hrx.jobOf(m.id);
    const sh = jobShifts(job).find((x) => x.id === f.shiftId) ?? null;
    return { dept: hrx.deptOf(m.id)?.name ?? "—", job: job?.name ?? "", manager: f.managerId ? hrx.name(f.managerId) : "—", shift: sh ? `${sh.name} (${sh.start}–${sh.end})` : "—" };
  };
  const chosen = members.filter((m) => by[m.id] !== undefined);
  const cols: Column<Membership>[] = [
    { key: "name", header: "الموظف", cell: (m) => <div className="grid"><b>{m.name}</b><span className="text-[12px] text-muted">{info(m).job || hrx.workplace(m)}</span></div> },
    { key: "dept", header: "قسم العمل", cell: (m) => info(m).dept },
    { key: "mgr", header: "المدير المباشر", cell: (m) => info(m).manager, hideOnMobile: true },
    { key: "shift", header: "الشيفت", cell: (m) => info(m).shift, hideOnMobile: true },
    { key: "prod", header: "المنتجات المسموحة", cell: (m) => { const mine = by[m.id] ?? []; return <span className="line-clamp-2 text-[13px]">{allOf(mine) ? "كل المنتجات" : mine.map((id) => nameOf.get(id) ?? "").filter(Boolean).join("، ")}</span>; } },
    { key: "act", header: "", align: "end", cell: (m) => readOnly ? null : (
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="secondary" onClick={() => setPick(m.id)}>المنتجات</Button>
        <IconButton label="شيله" onClick={() => setBy((b) => { const n = { ...b }; delete n[m.id]; return n; })}><Trash2 /></IconButton>
      </div>
    ) },
  ];
  return (
    <Card className="grid gap-4 p-4">
      <Head title="مين بيصنّع" help="لو شغّلت التحديد، بس الموظفين اللي في الجدول يقدروا يعملوا «تصنيع صنف»، وكل واحد بيشوف المنتجات المسموحاله بس. على جهاز المطبخ المركزي بيظهر بس اللي الجهاز والمستخدم سامحين بيه مع بعض." />
      <Switch checked={on} disabled={readOnly} onChange={setOn} label="تحديد مين بيصنّع" description={on ? "بس الموظفين اللي في الجدول بيصنّعوا (والمالك)" : "كل اللي عنده صلاحية التصنيع بيصنّع كل المنتجات"} />
      {on ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13.5px] text-muted">{chosen.length ? `${chosen.length} موظف بيصنّع` : "لسه ما اخترتش حد"}</span>
            {!readOnly ? <Button size="sm" icon={<UserPlus />} onClick={() => setAdding(true)}>اختار الموظفين</Button> : null}
          </div>
          <Table columns={cols} rows={chosen} rowKey={(m) => m.id} dense empty={<EmptyState compact icon={<ChefHat />} title="مفيش حد بيصنّع" body="دوس «اختار الموظفين»" />} />
        </>
      ) : null}
      {adding ? <MembersPick hrx={hrx} members={members} value={chosen.map((m) => m.id)} info={info} onClose={() => setAdding(false)}
        onSave={(ids) => { setBy((b) => { const n: By = {}; for (const id of ids) n[id] = b[id]?.length ? b[id] : [ALL_PRODUCTS]; return n; }); setAdding(false); }} /> : null}
      {picked ? <ProductsPick name={picked.name} value={allOf(by[picked.id]) ? [] : by[picked.id]} products={products} cats={cats} onClose={() => setPick(null)} onSave={(ids) => { setBy((b) => ({ ...b, [picked.id]: ids })); setPick(null); }} /> : null}
    </Card>
  );
}

/** اختيار الموظفين بالبحث والفلتر (Saqr 2026-12-29) */
function MembersPick({ hrx, members, value, info, onClose, onSave }: { hrx: Hrx; members: Membership[]; value: string[]; info: (m: Membership) => { dept: string; job: string; manager: string; shift: string }; onClose: () => void; onSave: (ids: string[]) => void }) {
  const [sel, setSel] = useState(() => new Set(value));
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [job, setJob] = useState("");
  const [branch, setBranch] = useState("");
  const [only, setOnly] = useState<"" | "on" | "off">("");
  const n = q.trim().toLowerCase();
  const list = members.filter((m) => {
    const f = hrx.fileOfMember(m.id);
    if (dept && f.departmentId !== dept) return false;
    if (job && f.jobId !== job) return false;
    if (branch && m.branchIds.length && !m.branchIds.includes(branch)) return false;
    if (only === "on" && !sel.has(m.id)) return false;
    if (only === "off" && sel.has(m.id)) return false;
    return searchHit(n, m.name, m.fullName ?? "", m.phone ?? "", f.employeeNo, info(m).job);
  });
  const all = list.length > 0 && list.every((m) => sel.has(m.id));
  const flip = (ids: string[], v: boolean) => setSel((s) => { const x = new Set(s); ids.forEach((id) => (v ? x.add(id) : x.delete(id))); return x; });
  return (
    <Dialog open onClose={onClose} size="lg" title="اختار الموظفين اللي بيصنّعوا"
      footer={<div className="flex flex-wrap items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">{sel.size} مختار</span><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={() => onSave([...sel])}>تمام</Button></div>}>
      <div className="grid gap-3">
        <Input icon={<Search />} placeholder="ابحث بالاسم أو الكود أو الموبايل أو الوظيفة" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Select label="القسم" value={dept} onChange={(e) => setDept(e.target.value)} options={[{ value: "", label: "كل الأقسام" }, ...hrx.departments.map((d) => ({ value: d.id, label: d.name }))]} />
          <Select label="الوظيفة" value={job} onChange={(e) => setJob(e.target.value)} options={[{ value: "", label: "كل الوظايف" }, ...hrx.jobs.map((j) => ({ value: j.id, label: j.name }))]} />
          <Select label="الفرع" value={branch} onChange={(e) => setBranch(e.target.value)} options={[{ value: "", label: "كل الفروع" }, ...hrx.branches.map((b) => ({ value: b.id, label: b.name.ar }))]} />
          <Select label="عرض" value={only} onChange={(e) => setOnly(e.target.value as "" | "on" | "off")} options={[{ value: "", label: "الكل" }, { value: "on", label: "المختارين" }, { value: "off", label: "غير المختارين" }]} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-muted">{list.length} موظف</span>
          {list.length ? <button type="button" className="text-[12.5px] font-semibold text-primary" onClick={() => flip(list.map((m) => m.id), !all)}>{all ? "شيل اللي ظاهرين" : "اختار اللي ظاهرين"}</button> : null}
        </div>
        {!list.length ? <EmptyState compact icon={<Search />} title="مفيش موظف بالبحث ده" /> : (
          <ul className="grid gap-1.5">
            {list.map((m) => {
              const on = sel.has(m.id);
              const x = info(m);
              return (
                <li key={m.id}>
                  <button type="button" aria-pressed={on} onClick={() => flip([m.id], !on)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-2.5 text-start", on ? "border-primary bg-primary/10" : "border-line")}>
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-lg border", on ? "border-primary bg-primary text-black" : "border-line")}>{on ? <Check className="size-4" /> : null}</span>
                    <span className="grid min-w-0 flex-1">
                      <b className="truncate">{m.name}</b>
                      <span className="truncate text-[12px] text-muted">{[x.job, x.dept !== "—" ? x.dept : "", x.shift !== "—" ? x.shift : ""].filter(Boolean).join(" · ") || hrx.workplace(m)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function ProductsPick({ name, value, products, cats, onClose, onSave }: { name: string; value: string[]; products: { id: string; name: { ar: string }; code: string; category: string }[]; cats: { id: string; name: { ar: string } }[]; onClose: () => void; onSave: (ids: string[]) => void }) {
  // «كل المنتجات» (Saqr 2026-12-29 «مش شغال»): بيعلّم كل المنتجات قدامك، وكلهم متعلمين بيتحفظ «كل المنتجات»
  const [sel, setSel] = useState(() => new Set(value.length ? value : products.map((p) => p.id)));
  const everyOn = products.length > 0 && products.every((p) => sel.has(p.id));
  const [q, setQ] = useState("");
  const n = q.trim().toLowerCase();
  const groups = cats.map((c) => ({ c, list: products.filter((p) => p.category === c.id && searchHit(n, p.name.ar, p.code)) })).filter((g) => g.list.length);
  const other = products.filter((p) => !cats.some((c) => c.id === p.category) && searchHit(n, p.name.ar, p.code));
  if (other.length) groups.push({ c: { id: "_", name: { ar: "بدون فئة" } }, list: other });
  const flip = (ids: string[], v: boolean) => setSel((s) => { const x = new Set(s); ids.forEach((id) => (v ? x.add(id) : x.delete(id))); return x; });
  return (
    <Dialog open onClose={onClose} size="lg" title={`المنتجات المسموحة لـ ${name}`} description="علّم المنتجات اللي يقدر يصنّعها، أو «كل المنتجات»"
      footer={<div className="flex flex-wrap items-center justify-end gap-2"><span className="me-auto text-[13px] text-muted">{everyOn ? "كل المنتجات" : `${sel.size} منتج`}</span><Button variant="outline" onClick={() => setSel(everyOn ? new Set() : new Set(products.map((p) => p.id)))}>{everyOn ? "شيل الكل" : "كل المنتجات"}</Button><Button disabled={!sel.size} onClick={() => onSave(everyOn ? [ALL_PRODUCTS] : [...sel])}>تمام</Button></div>}>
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
