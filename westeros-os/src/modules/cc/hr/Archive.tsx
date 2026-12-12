/** سجل الشيت القديم (Mohammed 2026-12-12): استيراد شيت «الموظفين 2026» كسجل لكل موظف حالي وسابق: بياناته، مسحوباته وجزاءاته،
 *  بصماته، علامات أيامه، وقسائم رواتبه. معاينة الأول وبعدين «احفظ» (قاعدة الاستيراد بتاعته). للعرض بس: مفيش قيود ولا خصومات. */
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Archive as ArchiveIcon, FileUp, Search } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import { useDb, useLive } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, Input, Select, Table, Tabs, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { readWorkbook } from "../xlsx";
import { K, dataOf } from "./model";
import { applyPeople, groupPeople, guessRole, matchPeople, type Person } from "./sheetApply";
import { archiveTotals, normName, parseWorkbook, type ArchivePeriod } from "./sheetImport";
import { userTypesOf } from "../lib";
import { useCc } from "../useCc";
import { useHrx, type Hrx } from "./useHrx";
import { dmy, err } from "./ui";

export type ArchiveData = ArchivePeriod & { importedAt: string; by: string };
const egp = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const canPay = (hrx: Hrx) => hrx.may("hr.salary") || hrx.staff?.role === "owner";

export default function Archive() {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const rights = useArea();
  const file = useRef<HTMLInputElement>(null);
  const cc = useCc();
  const types = useMemo(() => userTypesOf(cc.lists), [cc.lists]);
  const [preview, setPreview] = useState<(ReturnType<typeof parseWorkbook> & { people: Person[] }) | null>(null);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "current" | "former">("all");
  const [open, setOpen] = useState<HrDoc | null>(null);
  const archive = useLive("hrDocs", { where: { kind: K.archive } }).data;
  const rows = useMemo(() => archive
    .filter((d) => { const a = dataOf<ArchiveData>(d); return (show === "all" || (show === "current") === a.current) && (!q || normName(a.name).includes(normName(q)) || a.empNo.includes(q)); })
    .sort((a, b) => Number(dataOf<ArchiveData>(b).current) - Number(dataOf<ArchiveData>(a).current) || (dataOf<ArchiveData>(b).start).localeCompare(dataOf<ArchiveData>(a).start)), [archive, q, show]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = parseWorkbook(await readWorkbook(f));
      const people = matchPeople(groupPeople(r.periods), hrx.members, hrx.profileBy);
      setRoles(Object.fromEntries([...new Set(r.periods.map((p) => p.job))].map((j) => [j, guessRole(j, types)])));
      setPreview({ ...r, people });
    }
    catch (e) { toast({ tone: "error", title: "تعذر قراية الملف", description: `لازم يكون ملف Excel (.xlsx). ${err(e)}` }); }
    if (file.current) file.current.value = "";
  };
  const save = async () => {
    if (!preview) return;
    setSaving("بيبدأ…");
    try {
      // the branch most of the staff work at (one branch now)
      const count = new Map<string, number>();
      for (const m of hrx.members) for (const b of m.branchIds) count.set(b, (count.get(b) ?? 0) + 1);
      const main = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const r = await applyPeople(db, preview.people, {
        hrx, types, roleOfJob: roles, branchIds: main ? [main] : [], settings: cc.prod.settings ? { id: cc.prod.settings.id, chefCodes: cc.prod.settings.chefCodes } : null,
        lists: cc.lists as never, by: hrx.staff?.name ?? "", onStep: (d, t) => setSaving(`${d} من ${t}`),
      });
      toast({ tone: r.problems.length ? "warn" : "success", title: `اتدخل ${r.added} موظف جديد واتربط ${r.linked} بمستخدمين موجودين`, description: r.problems.join(" · ") || undefined });
      setPreview(null);
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
    setSaving(null);
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<ArchiveIcon />} title="سجل الشيت القديم" subtitle="كل موظف حالي وسابق من شيت «الموظفين»: بياناته ومسحوباته وجزاءاته وبصماته وغيابه وقسائم رواتبه. للعرض بس، مفيش حاجة بتتخصم أو تتقيد منه."
          action={rights.add ? <><input ref={file} type="file" accept=".xlsx" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} /><Button size="sm" icon={<FileUp />} onClick={() => file.current?.click()}>استيراد الشيت (Excel)</Button></> : null} />
        <div className="grid gap-3 px-5 pb-5">
          <p className="text-xs text-[var(--text-muted)]">من جوجل شيت: ملف ← تنزيل ← Microsoft Excel (.xlsx)، وبعدين ارفعه هنا. هتشوف معاينة قبل أي حفظ.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Input label="" placeholder="دوّر بالاسم أو الرقم" value={q} onChange={(e) => setQ(e.target.value)} icon={<Search />} />
            <Tabs label="الحالة" value={show} onChange={setShow} items={[{ value: "all", label: "الكل" }, { value: "current", label: "الحاليين" }, { value: "former", label: "السابقين" }]} />
          </div>
          <Table rows={rows} rowKey={(d) => d.id} empty="لسه مفيش سجل. استورد الشيت."
            onRowClick={(d) => setOpen(d)}
            columns={[
              { key: "n", header: "الاسم", cell: (d) => { const a = dataOf<ArchiveData>(d); return <span className="font-semibold">{a.name}{a.empNo ? <span className="ms-1 text-xs text-[var(--text-muted)]">#{a.empNo}</span> : null}</span>; } },
              { key: "j", header: "الوظيفة", hideOnMobile: true, cell: (d) => dataOf<ArchiveData>(d).job },
              { key: "p", header: "المدة", cell: (d) => { const a = dataOf<ArchiveData>(d); return `${dmy(a.start)} ← ${a.end ? dmy(a.end) : "لحد دلوقتي"}`; } },
              { key: "s", header: "الحالة", cell: (d) => dataOf<ArchiveData>(d).current ? <Badge size="sm" tone="ok">حالي</Badge> : <Badge size="sm" tone="neutral">سابق</Badge> },
              { key: "u", header: "المستخدم", hideOnMobile: true, cell: (d) => d.memberId ? <Link to={`/hr/e/${d.memberId}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{hrx.name(d.memberId)}</Link> : <span className="text-[var(--text-muted)]">مش مربوط</span> },
              { key: "a", header: "مسحوبات / جزاءات", align: "end", hideOnMobile: true, cell: (d) => { const t = archiveTotals(dataOf<ArchiveData>(d)); return canPay(hrx) ? `${egp(t.advances)} / ${egp(t.penalties)}` : "••••"; } },
            ]} />
        </div>
      </Card>

      <Dialog open={!!preview} onClose={() => setPreview(null)} size="2xl" title="معاينة إدخال الموظفين من الشيت" description="كل واحد هيبقى مستخدم من غير PIN، وملف موارد بشرية، وموظف في الرواتب، وعقد لكل فترة شغل، وسجله القديم. اللي موجودين بنكمّل الخانات الفاضية بس. مفيش حاجة اتحفظت لسه."
        footer={<><Button variant="ghost" disabled={!!saving} onClick={() => setPreview(null)}>إلغاء</Button><Button loading={!!saving} disabled={!preview?.people.length} onClick={() => void save()}>{saving ?? "أدخل الموظفين في السستم"}</Button></>}>
        {preview ? (
          <div className="grid gap-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone="info">{preview.periods.filter((p) => p.current).length} حالي</Badge>
              <Badge tone="neutral">{preview.periods.filter((p) => !p.current).length} فترة سابقة</Badge>
              <Badge tone="info">{preview.counts.advances} مسحوبات وجزاءات</Badge>
              <Badge tone="info">{preview.counts.punches} بصمة</Badge>
              <Badge tone="info">{preview.counts.marks} علامة يوم</Badge>
              <Badge tone="info">{preview.counts.payslips} قسيمة راتب</Badge>
              <Badge tone="warn">{preview.people.filter((p) => p.memberId).length} موجودين بالفعل</Badge>
            </div>
            {preview.problems.length ? <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">{preview.problems.map((p) => <div key={p}>• {p}</div>)}</div> : null}
            <div className="grid gap-2 rounded-xl border border-[var(--border)] p-3">
              <div className="font-semibold">دور كل وظيفة في السستم (بيحدد الشاشات والصلاحيات)</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.keys(roles).map((job) => (
                  <Select key={job} label={job} value={roles[job]} onChange={(e) => setRoles({ ...roles, [job]: e.target.value })}
                    options={types.map((t) => ({ value: t.id, label: t.name }))} />
                ))}
              </div>
            </div>
            <Table rows={preview.people} rowKey={(p) => p.key} empty="مفيش موظفين في الملف."
              columns={[
                { key: "n", header: "الاسم", cell: (p) => <span className="font-semibold">{p.name}</span> },
                { key: "j", header: "الوظيفة", hideOnMobile: true, cell: (p) => p.last.job },
                { key: "d", header: "المدة", cell: (p) => p.periods.map((x) => `${dmy(x.start)} ← ${x.end ? dmy(x.end) : "لحد دلوقتي"}`).join(" · ") },
                { key: "s", header: "الراتب", align: "end", hideOnMobile: true, cell: (p) => (canPay(hrx) ? (p.last.daily ? `يومية ${egp(p.last.day)}` : egp(p.last.salary)) : "••••") },
                { key: "x", header: "في السستم", cell: (p) => p.memberId ? <Badge size="sm" tone="info">موجود ({hrx.name(p.memberId)}، بـ{p.how})</Badge> : <Badge size="sm" tone={p.current ? "ok" : "neutral"}>{p.current ? "هيتضاف" : "هيتضاف موقوف"}</Badge> },
              ]} />
          </div>
        ) : null}
      </Dialog>
      <ArchiveDialog doc={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** سجل فترة واحدة: البيانات، المسحوبات، البصمات، الأيام، الرواتب */
export function ArchiveDialog({ doc, onClose }: { doc: HrDoc | null; onClose: () => void }) {
  const hrx = useHrx();
  const [tab, setTab] = useState<"info" | "adv" | "punch" | "days" | "pay">("info");
  const a = doc ? dataOf<ArchiveData>(doc) : null;
  const pay = canPay(hrx);
  const t = a ? archiveTotals(a) : null;
  const marks = a ? Object.entries(a.marks).sort(([x], [y]) => x.localeCompare(y)) : [];
  return (
    <Dialog open={!!doc} onClose={onClose} size="xl" title={a?.name ?? ""} description={a ? `${a.job} · ${dmy(a.start)} ← ${a.end ? dmy(a.end) : "لحد دلوقتي"} · من الشيت القديم` : ""}>
      {a && t ? (
        <div className="grid gap-3 text-sm">
          <Tabs label="السجل" value={tab} onChange={setTab} items={[
            { value: "info", label: "البيانات" }, { value: "adv", label: "المسحوبات والجزاءات", count: a.advances.length },
            { value: "punch", label: "البصمات", count: a.punches.length }, { value: "days", label: "الأيام", count: marks.length }, { value: "pay", label: "الرواتب", count: a.payslips.length },
          ]} />
          {tab === "info" ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {([
                ["رقم الموظف", a.empNo], ["رقم البطاقة / الجواز", a.nationalId], ["الجنسية", a.nationality], ["تاريخ الميلاد", a.birth.length === 10 ? dmy(a.birth) : a.birth], ["التليفون", a.phone],
                ["ساعات الدوام", a.hours], ["الراتب", pay ? (a.daily ? `يومية ${egp(a.day)}` : egp(a.salary)) : "••••"], ["اليوم / الساعة / الإضافي", pay ? `${egp(a.day)} / ${egp(a.hour)} / ${egp(a.otHour)}` : "••••"],
                ["بداية الشيفت المسائي", a.eveningStart], ["حد السلف الشهري", pay ? egp(a.advanceLimit) : "••••"], ["إجمالي المسحوبات", pay ? egp(t.advances) : "••••"], ["إجمالي الجزاءات", pay ? egp(t.penalties) : "••••"],
                ["أيام الغياب المتعلمة", String(t.absent)], ["ملاحظات", a.note],
              ] as [string, string][]).map(([k, v]) => <div key={k}><div className="text-xs text-[var(--text-muted)]">{k}</div><div className="font-medium">{v || "—"}</div></div>)}
            </div>
          ) : tab === "adv" ? (
            <Table rows={a.advances.map((x, i) => ({ ...x, i }))} rowKey={(x) => `${x.date}-${x.i}`} empty="مفيش."
              columns={[{ key: "d", header: "التاريخ", cell: (x) => dmy(x.date) }, { key: "a", header: "مسحوبات", align: "end", cell: (x) => (x.amount ? (pay ? egp(x.amount) : "••••") : "") },
                { key: "p", header: "جزاء", align: "end", cell: (x) => (x.penalty ? (pay ? egp(x.penalty) : "••••") : "") }, { key: "n", header: "ملاحظات", cell: (x) => x.note }]} />
          ) : tab === "punch" ? (
            <Table rows={a.punches} rowKey={(x) => x.date} empty="مفيش بصمات في الشيت (البصمات كانت لشهر نوفمبر بس)."
              columns={[{ key: "d", header: "اليوم", cell: (x) => dmy(x.date) }, { key: "i", header: "حضور", cell: (x) => x.in || (x.mark === "غ" ? "غياب" : "—") }, { key: "o", header: "انصراف", cell: (x) => x.out || "—" },
                { key: "h", header: "ساعات", cell: (x) => x.hours }, { key: "l", header: "تأخير", cell: (x) => (x.late && x.late !== "0:00" ? x.late : "") },
                { key: "w", header: "اليومية", align: "end", hideOnMobile: true, cell: (x) => (pay ? egp(x.wage) : "••••") }, { key: "m", header: "", cell: (x) => x.mark }]} />
          ) : tab === "days" ? (
            <Table rows={marks} rowKey={([d]) => d} empty="مفيش علامات."
              columns={[{ key: "d", header: "اليوم", cell: ([d]) => dmy(d) }, { key: "m", header: "العلامة", cell: ([, m]) => <span className="font-semibold">{m}</span> }]} />
          ) : (
            pay ? a.payslips.length ? a.payslips.map((s) => (
              <div key={s.month} className="rounded-lg border border-[var(--border)] p-3">
                <div className="mb-2 font-semibold">راتب {s.month}</div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">{s.cells.map(([k, v]) => <div key={k}><span className="text-xs text-[var(--text-muted)]">{k}: </span>{v}</div>)}</div>
              </div>
            )) : <p className="text-[var(--text-muted)]">مفيش قسائم في الشيت.</p> : <p>••••</p>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
