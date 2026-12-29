/** إعدادات الموارد البشرية: every list the HR screens choose from, editable (add, rename, stop, reorder, delete). */
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Award, CalendarDays, ClipboardCheck, Clock4, FileSignature, Gift, Plus, ShieldAlert, SlidersHorizontal, Trash2, UserPlus, Users } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { useSession } from "@/auth/session";
import type { PrintSetup } from "@/data/types";
import { hallOf } from "../hall/setup";
import { listsOf } from "../lib";
import { withPrintAll } from "../print/setup";
import { Button, Card, CardHeader, IconButton, Input, Skeleton, Switch, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { TabBar } from "./look";
import { ACTION_LABEL, type Checklist, type Criterion, type LeaveType, type Opt, type Penalty, type RequestType, type TaskTpl, type Violation, type HrSettings, newId, STEP_LABEL, type Approver } from "./model";
import { saveSettings } from "./ops";
import { BYLAW_PENALTIES } from "./policy";
import { useHrx } from "./useHrx";
import { DraftScope, useDraftGuard, useDrafts } from "../Drafts";
import { ContractRules } from "./ContractRules";
import { err, ListEditor, ReadOnlyNote, Sel } from "./ui";

const TasksSettings = lazy(() => import("../tasks/TasksSettings"));

const WHO = [{ value: "hr", label: "الموارد البشرية" }, { value: "direct", label: "المدير المباشر" }, { value: "employee", label: "الموظف نفسه" }];

export default function Settings() {
  // كل الإعدادات بتتمسك مسودة لحد «حفظ التعديلات» وما بيتنقلش لتبويب تاني قبل الحفظ (Saqr 2026-12-27)
  return <DraftScope tables={["hrDocs", "mfgSettings"]}><Body /></DraftScope>;
}

function Body() {
  const guard = useDraftGuard();
  const hrx = useHrx();
  const db = useDb();
  const readOnly = !useArea().edit;
  const s = hrx.settings;
  const put = <K extends keyof HrSettings>(k: K) => async (v: HrSettings[K]) => { await saveSettings(db, hrx, { [k]: v } as Partial<HrSettings>); };
  const opt = (k: keyof HrSettings, title: string, subtitle?: string) => (
    <ListEditor<Opt> title={title} subtitle={subtitle} readOnly={readOnly} items={s[k] as Opt[]} onSave={put(k) as (v: Opt[]) => Promise<void>} cols={[{ key: "name", label: "الاسم", type: "text" }]} blank={() => ({ id: "", name: "", active: true })} />
  );
  const [tab, setTab] = useState<Tab>(() => { try { return (localStorage.getItem(TAB_KEY) as Tab) || "general"; } catch { return "general"; } });
  const pick = (t: Tab) => guard(() => { setTab(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* ignore */ } });
  const two = "sf-masonry";
  return (
    <div className="grid gap-4">
      <ReadOnlyNote show={readOnly} what="تعديل إعدادات الموارد البشرية" />
      <TabBar label="أقسام الإعدادات" value={tab} onChange={pick} items={TABS.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))} />

      {tab === "general" ? <General readOnly={readOnly} /> : null}

      {tab === "contracts" ? <>
        <div className={two}>
          {opt("contractTypes", "أنواع العقود")}
          <ListEditor title="أنواع المستندات" subtitle="اللي ليها تاريخ انتهاء بيطلع لها تنبيه، والمطلوبة بتظهر ناقصة في ملف الموظف." readOnly={readOnly} items={s.docTypes} onSave={put("docTypes")}
            cols={[{ key: "name", label: "المستند", type: "text" }, { key: "expires", label: "بينتهي", type: "switch" }, { key: "required", label: "مطلوب", type: "switch" }]} blank={() => ({ id: "", name: "", active: true, expires: false, required: false })} />
        </div>
        <ContractRules hrx={hrx} readOnly={readOnly} />
      </> : null}

      {tab === "leave" ? <div className={two}>
        <ListEditor<LeaveType> title="أنواع الإجازات" subtitle="الرصيد السنوي لكل نوع، وبيتحسب من الطلبات المعتمدة." readOnly={readOnly} items={s.leaveTypes} onSave={put("leaveTypes")}
          cols={[{ key: "name", label: "النوع", type: "text" }, { key: "days", label: "أيام/سنة", type: "number", width: "w-20" }, { key: "paid", label: "مدفوعة", type: "switch" }, { key: "carry", label: "بتترحل", type: "switch" }]} blank={() => ({ id: "", name: "", active: true, days: 0, paid: true, carry: false })} />
        <ListEditor<RequestType> title="أنواع الطلبات وسلسلة الموافقات" subtitle="كل نوع ليه خطوات موافقة بالترتيب، من «التفاصيل»." readOnly={readOnly} items={s.requestTypes} onSave={put("requestTypes")}
          cols={[{ key: "name", label: "النوع", type: "text" }, { key: "dates", label: "تواريخ", type: "switch" }, { key: "money", label: "مبلغ", type: "switch" }]}
          blank={() => ({ id: "", name: "", active: true, steps: ["direct", "hr"] })}
          render={(r, set) => <RequestTypeEditor r={r} set={set} readOnly={readOnly} />} />
      </div> : null}

      {tab === "hiring" ? <div className={two}>
        {opt("stages", "مراحل التوظيف", "المتقدم بيتنقل بينها بالترتيب. «تم التعيين» و«مرفوض» بيقفلوا الطلب.")}
        {opt("sources", "مصادر المتقدمين")}
        <ListEditor<Checklist> title="قوائم استلام الموظف الجديد" subtitle="مهام أول أيام الموظف، ومين مسؤول عن كل مهمة، وبعد كام يوم." readOnly={readOnly} items={s.onboarding} onSave={put("onboarding")}
          cols={[{ key: "name", label: "اسم القائمة", type: "text" }]} blank={() => ({ id: "", name: "", active: true, tasks: [] })}
          render={(r, set) => <TasksEditor tasks={r.tasks} onChange={(tasks) => set({ ...r, tasks })} readOnly={readOnly} />} />
      </div> : null}

      {tab === "review" ? <div className={two}>
        <ListEditor<Criterion> title="معايير التقييم" subtitle="كل معيار من 5، والوزن بيحدد أهميته في النتيجة." readOnly={readOnly} items={s.criteria} onSave={put("criteria")}
          cols={[{ key: "name", label: "المعيار", type: "text" }, { key: "weight", label: "الوزن", type: "number", width: "w-20" }, { key: "help", label: "شرح للمقيم", type: "text" }]} blank={() => ({ id: "", name: "", active: true, weight: 10 })} />
        {opt("courseCategories", "تصنيفات التدريب")}
      </div> : null}

      {tab === "exit" ? <div className={two}>
        <div className="grid gap-4">
          {!readOnly ? <BylawPenalties /> : null}
          <ListEditor<Violation> title="المخالفات وسلم الجزاءات" subtitle="أول مرة كذا، تاني مرة كذا… والعد بيتصفر بعد عدد الشهور." readOnly={readOnly} items={s.violations} onSave={put("violations")}
            cols={[{ key: "name", label: "المخالفة", type: "text" }, { key: "resetMonths", label: "يتصفر (شهر)", type: "number", width: "w-24" }]} blank={() => ({ id: "", name: "", active: true, resetMonths: 6, ladder: [{ action: "written", days: 0 }] })}
            render={(r, set) => <LadderEditor ladder={r.ladder} onChange={(ladder) => set({ ...r, ladder })} readOnly={readOnly} />} />
        </div>
        <div className="grid gap-4">
          {opt("exitReasons", "أسباب ترك العمل")}
          {opt("exitQuestions", "أسئلة مقابلة الخروج")}
          <Card>
            <CardHeader title="مهام إخلاء الطرف" subtitle="بتتعمل لكل موظف بتنتهي خدمته قبل صرف مستحقاته." />
            <div className="px-5 pb-5"><TasksEditor tasks={s.clearance} onChange={(t) => put("clearance")(t)} readOnly={readOnly} save /></div>
          </Card>
        </div>
      </div> : null}
      {tab === "tasks" ? <StaffTasks readOnly={readOnly} /> : null}
    </div>
  );
}

/** مهام الموظفين (قوالب المهام اليومية بالصور) اتنقلت من اعدادات التشغيل للموارد البشرية (Saqr 2026-12-29) */
function StaffTasks({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const row = useLive("mfgSettings").data[0];
  const { branches, branchId } = useSession();
  if (!row) return <Skeleton className="h-40" />;
  const lists = listsOf(row);
  const ids = branches.map((b) => b.id);
  const ref = branchId && ids.includes(branchId) ? branchId : ids[0] ?? "";
  const save = (p: Partial<PrintSetup>) => db.update("mfgSettings", row.id, { lists: withPrintAll(lists, ids.length ? ids : [ref], p) });
  return <Suspense fallback={<Skeleton className="h-40" />}><TasksSettings hall={hallOf(lists, ref)} save={save} readOnly={readOnly} branchId={ref} /></Suspense>;
}

type Tab = "general" | "contracts" | "leave" | "hiring" | "review" | "exit" | "tasks";
const TAB_KEY = "westeros.hrSettingsTab";
const TABS: { value: Tab; label: string; icon: ReactNode }[] = [
  { value: "general", label: "عام", icon: <SlidersHorizontal /> },
  { value: "contracts", label: "العقود والمستندات", icon: <FileSignature /> },
  { value: "leave", label: "الإجازات والطلبات", icon: <CalendarDays /> },
  { value: "hiring", label: "التوظيف", icon: <UserPlus /> },
  { value: "review", label: "التقييم والتدريب", icon: <Award /> },
  { value: "exit", label: "الجزاءات ونهاية الخدمة", icon: <ShieldAlert /> },
  { value: "tasks", label: "مهام الموظفين", icon: <ClipboardCheck /> },
];

function General({ readOnly }: { readOnly: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const v = hrx.settings;
  const setV = (next: Partial<HrSettings>) => void saveSettings(db, hrx, next);
  const n = (k: "alertDays" | "probationDays" | "noticeDays" | "monthDays" | "passMark", label: string, hint?: string) => <Input label={label} hint={hint} dir="ltr" inputMode="numeric" disabled={readOnly} value={String(v[k])} onChange={(e) => setV({ [k]: Number(e.target.value) || 0 })} />;
  const setG = (i: number, k: "fromYears" | "months", x: string) => setV({ gratuity: v.gratuity.map((g, j) => (j === i ? { ...g, [k]: Number(x) || 0 } : g)) });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader icon={<Clock4 />} title="المدد والحسابات" subtitle="بتتطبق على كل الموظفين، وتقدر تغيرها لكل نوع عقد من «العقود والمستندات»." />
        <div className="grid gap-x-4 gap-y-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-5">
          {n("alertDays", "تنبيه قبل الانتهاء (يوم)", "للعقود والمستندات")}
          {n("probationDays", "فترة التجربة (يوم)")}
          {n("noticeDays", "فترة الإخطار (يوم)")}
          {n("monthDays", "أيام الشهر لليومية")}
          {n("passMark", "النجاح في التدريب %")}
        </div>
      </Card>
      <Card>
        <CardHeader icon={<SlidersHorizontal />} title="التشغيل التلقائي" />
        <div className="grid divide-y divide-line px-5 pb-3">
          <div className="py-1"><Switch disabled={readOnly} checked={v.jobSetsRole} onChange={(x) => setV({ jobSetsRole: x })} label="الوظيفة بتحدد الصلاحيات" description="الموظف بياخد دور وظيفته وصلاحياته تلقائيًا. الأدوار بتتعدل من المستخدمين ← الأدوار." /></div>
          <div className="py-1"><Switch disabled={readOnly} checked={v.pushDeductions} onChange={(x) => setV({ pushDeductions: x })} label="خصم الجزاءات ينزل على الراتب" description="الإنذار اللي فيه خصم بيتسجل في حركات الموظفين ويدخل كشف الشهر." /></div>
        </div>
      </Card>
      <Card>
        <CardHeader icon={<Users />} title="أقل عدد موظفين في اليوم" subtitle="تنبيه لو ورديات الفرع ناقصة ناس." />
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
          {hrx.branches.map((b) => <Input key={b.id} label={b.name.ar} dir="ltr" inputMode="numeric" disabled={readOnly} value={String(v.minStaff[b.id] ?? "")} onChange={(e) => setV({ minStaff: { ...v.minStaff, [b.id]: Number(e.target.value) || 0 } })} />)}
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader icon={<Gift />} title="مكافأة نهاية الخدمة" subtitle="شهور راتب عن كل سنة خدمة، حسب الشريحة." />
        <div className="grid px-5 pb-5">
          {v.gratuity.length ? <div className="hidden items-center gap-3 border-b border-line px-2 pb-2 text-[12px] font-semibold text-muted sm:flex"><span className="w-32">من سنة</span><span className="w-40">شهور عن كل سنة</span><span className="flex-1">يعني</span></div> : null}
          <ul className="grid">
            {v.gratuity.map((g, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 border-b border-line/70 px-2 py-1.5 last:border-b-0">
                <Input aria-label="من سنة" placeholder="من سنة" wrapClassName="w-32" dir="ltr" inputMode="numeric" disabled={readOnly} value={String(g.fromYears)} onChange={(e) => setG(i, "fromYears", e.target.value)} />
                <Input aria-label="شهور عن كل سنة" placeholder="شهور" wrapClassName="w-40" dir="ltr" inputMode="decimal" disabled={readOnly} value={String(g.months)} onChange={(e) => setG(i, "months", e.target.value)} />
                <span className="min-w-0 flex-1 text-[13px] text-muted">من السنة {g.fromYears}: {g.months} شهر عن كل سنة</span>
                {readOnly ? null : <IconButton label="حذف الشريحة" size="sm" onClick={() => setV({ gratuity: v.gratuity.filter((_, j) => j !== i) })}><Trash2 /></IconButton>}
              </li>
            ))}
          </ul>
          {v.gratuity.length ? null : <p className="rounded-xl border border-dashed border-line px-3 py-5 text-center text-[13.5px] text-muted">مفيش شرايح.</p>}
          {readOnly ? null : <div className="pt-3"><Button size="sm" variant="outline" icon={<Plus />} onClick={() => setV({ gratuity: [...v.gratuity, { fromYears: 10, months: 1 }] })}>إضافة شريحة</Button></div>}
        </div>
      </Card>
    </div>
  );
}

function RequestTypeEditor({ r, set, readOnly }: { r: RequestType; set: (r: RequestType) => void; readOnly: boolean }) {
  const hrx = useHrx();
  const choices: { value: string; label: string }[] = [
    { value: "direct", label: "المدير المباشر" }, { value: "dept", label: "رئيس القسم" }, { value: "hr", label: "الموارد البشرية (صلاحية الاعتماد)" },
    ...hrx.roles.map((x) => ({ value: `role:${x.id}`, label: `دور: ${x.name}` })),
    ...hrx.members.filter((m) => m.active).map((m) => ({ value: `member:${m.id}`, label: `موظف: ${m.name}` })),
  ];
  return (
    <div className="grid gap-2">
      <span className="text-[13px] font-semibold">خطوات الموافقة بالترتيب</span>
      {r.steps.map((st, i) => (
        <div key={i} className="flex items-end gap-2">
          <span className="pb-3 text-[13px] text-muted">{i + 1}.</span>
          <Sel label="مين يوافق" className="min-w-56" disabled={readOnly} value={st} onChange={(x) => set({ ...r, steps: r.steps.map((y, j) => (j === i ? (x as Approver) : y)) })} options={choices} />
          {readOnly ? null : <IconButton label="حذف" size="sm" onClick={() => set({ ...r, steps: r.steps.filter((_, j) => j !== i) })}><Trash2 /></IconButton>}
        </div>
      ))}
      {readOnly ? null : <div><Button size="sm" variant="outline" onClick={() => set({ ...r, steps: [...r.steps, "hr"] })}>إضافة خطوة</Button></div>}
      <p className="text-[12.5px] text-muted">{r.steps.length ? r.steps.map((x) => STEP_LABEL(x, hrx.roleName, hrx.name)).join(" ← ") : "من غير خطوات: الطلب بيتعتمد أول ما يتبعت."}</p>
      <Sel label="بيخصم من رصيد إجازة" disabled={readOnly} value={r.leaveTypeId ?? ""} onChange={(x) => set({ ...r, leaveTypeId: x || null })} options={[{ value: "", label: "لا" }, ...hrx.settings.leaveTypes.map((l) => ({ value: l.id, label: l.name }))]} />
      <Input label="ملاحظة بتظهر للموظف" disabled={readOnly} value={r.note ?? ""} onChange={(e) => set({ ...r, note: e.target.value })} />
    </div>
  );
}

function TasksEditor({ tasks, onChange, readOnly, save }: { tasks: TaskTpl[]; onChange: (t: TaskTpl[]) => void | Promise<void>; readOnly: boolean; save?: boolean }) {
  const [rows, setRows] = useState<TaskTpl[] | null>(null);
  const list = save ? rows ?? tasks : tasks;
  const drafts = useDrafts();
  const put = (t: TaskTpl[]) => (save && !drafts ? setRows(t) : onChange(t));
  return (
    <div className="grid">
      {list.length ? <div className="hidden items-center gap-2 border-b border-line px-1 pb-2 text-[12px] font-semibold text-muted sm:flex"><span className="min-w-0 flex-1">المهمة</span><span className="w-40">المسؤول</span><span className="w-24">بعد كام يوم</span>{readOnly ? null : <span className="w-8" />}</div> : null}
      <ul className="grid">
        {list.map((t, i) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 border-b border-line/70 px-1 py-1.5 last:border-b-0 sm:flex-nowrap">
            <Input aria-label="المهمة" placeholder="المهمة" wrapClassName="min-w-0 flex-1 basis-48" disabled={readOnly} value={t.text} onChange={(e) => put(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <Sel aria-label="المسؤول" className="w-40" disabled={readOnly} value={t.who} onChange={(w) => put(list.map((x, j) => (j === i ? { ...x, who: w } : x)))} options={WHO} />
            <Input aria-label="بعد كام يوم" placeholder="يوم" wrapClassName="w-24" dir="ltr" inputMode="numeric" disabled={readOnly} value={String(t.dueDay)} onChange={(e) => put(list.map((x, j) => (j === i ? { ...x, dueDay: Number(e.target.value) || 0 } : x)))} />
            {readOnly ? null : <IconButton label="حذف" size="sm" onClick={() => put(list.filter((_, j) => j !== i))}><Trash2 /></IconButton>}
          </li>
        ))}
      </ul>
      {list.length ? null : <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[13px] text-muted">مفيش مهام.</p>}
      {readOnly ? null : <div className="flex gap-2 pt-3"><Button size="sm" variant="outline" icon={<Plus />} onClick={() => put([...list, { id: newId(), text: "", who: "hr", dueDay: 0 }])}>إضافة مهمة</Button>{save && rows ? <Button size="sm" onClick={async () => { await onChange(rows); setRows(null); }}>حفظ</Button> : null}</div>}
    </div>
  );
}

function LadderEditor({ ladder, onChange, readOnly }: { ladder: Penalty[]; onChange: (l: Penalty[]) => void; readOnly: boolean }) {
  return (
    <div className="grid gap-2">
      {ladder.map((p, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <span className="pb-3 text-[13px] text-muted">المرة {i + 1}{i === ladder.length - 1 ? " وما بعدها" : ""}</span>
          <Sel label="الجزاء" className="w-44" disabled={readOnly} value={p.action} onChange={(a) => onChange(ladder.map((x, j) => (j === i ? { ...x, action: a as Penalty["action"] } : x)))} options={Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label }))} />
          {p.action === "deduct" || p.action === "suspend" || p.action === "final" ? <Input label="أيام خصم" wrapClassName="w-24" dir="ltr" disabled={readOnly} value={String(p.days)} onChange={(e) => onChange(ladder.map((x, j) => (j === i ? { ...x, days: Number(e.target.value) || 0 } : x)))} /> : null}
          {p.action === "deduct" ? <Input label="مبلغ ثابت (ج)" wrapClassName="w-28" dir="ltr" disabled={readOnly} value={String(p.fixed ?? 0)} onChange={(e) => onChange(ladder.map((x, j) => (j === i ? { ...x, fixed: Number(e.target.value) || 0 } : x)))} /> : null}
          {p.action === "deduct" ? <Switch checked={!!p.itemValue} disabled={readOnly} onChange={(v) => onChange(ladder.map((x, j) => (j === i ? { ...x, itemValue: v } : x)))} label="+ قيمة الصنف" /> : null}
          {readOnly ? null : <IconButton label="حذف" size="sm" onClick={() => onChange(ladder.filter((_, j) => j !== i))}><Trash2 /></IconButton>}
        </div>
      ))}
      {readOnly ? null : <div><Button size="sm" variant="outline" onClick={() => onChange([...ladder, { action: "deduct", days: 1 }])}>إضافة درجة</Button></div>}
    </div>
  );
}

/** «جدول جزاءات اللائحة» (لائحة صقر، المادة خامسًا): بيضيف الـ 20 مخالفة اللي مش موجودة بالاسم، من غير ما يلمس الموجود */
function BylawPenalties() {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const missing = BYLAW_PENALTIES.filter((b) => !hrx.settings.violations.some((v) => v.name.trim() === b.name));
  if (!missing.length) return null;
  const load = async () => {
    setBusy(true);
    try {
      await saveSettings(db, hrx, { violations: [...hrx.settings.violations, ...missing.map((b) => ({ id: newId(), name: b.name, active: true, resetMonths: 6, ladder: [b.penalty] }))] });
      toast({ tone: "success", title: `اتضافت ${missing.length} مخالفة من اللائحة`, description: "تقدر تعدل أي مخالفة أو تزود لها درجات." });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Card>
      <CardHeader title="جدول جزاءات لائحة العمل" subtitle={`${missing.length} مخالفة من اللائحة لسه مش موجودة هنا (خناقة 5 أيام، 100 / 50 / 30 جنيه، قيمة الصنف).`} />
      <div className="px-5 pb-5"><Button disabled={busy} onClick={load}>ضيفهم</Button></div>
    </Card>
  );
}
