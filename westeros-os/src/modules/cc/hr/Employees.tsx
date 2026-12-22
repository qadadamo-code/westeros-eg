/** الموظفين: everyone with their department, job, manager, status and missing papers; each one opens their file. */
import { codeHit, fmtCode } from "@/lib/codes";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, IdCard, Loader2, Merge, Plus, Users } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Dialog, Input, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { Chip, dotOf, PersonRow } from "./look";
import { useArea } from "../useAccess";
import { ExportButton } from "../ui";
import { EMP_STATUS, K, addDays, fileOf, newId, serviceYears, type EmpStatus } from "./model";
import { makeEmployee, saveDoc, saveSettings, setRole } from "./ops";
import { unifyAll, type UnifyResult } from "./merge";
import { cardDocKind, IdCardField, type CardApply } from "./IdCard";
import { decodeEgId } from "./egId";
import { useHrx, type Hrx } from "./useHrx";
import { EmployeesTable } from "./EmployeesTable";
import { PhotoApprovals } from "./PhotoApprovals";
import { cleanEndedStaffAccounts } from "../finance/endedStaff";
import { dupGroups, lookAlikes } from "./dups";
import { NAV_KEY, orderStaff, ReorderDialog, SORTS, useStaffSort, type StaffSort } from "./staffOrder";
import { Confirm } from "../finance/ui";
import type { Membership } from "@/data/types";
import { dmy, err, SearchBox, Sel } from "./ui";

export function missingDocs(hrx: Hrx, memberId: string): string[] {
  const p = hrx.profileBy.get(memberId);
  const have = new Set((p?.documents ?? []).map((d) => d.kind as string));
  // the ID card / passport picture in the employee's data counts as the national-id document (Mohammed 2026-12-12)
  if (hrx.fileOfMember(memberId).idFront) have.add("nid");
  return hrx.settings.docTypes.filter((t) => t.active !== false && t.required && !have.has(t.id)).map((t) => t.name);
}

export default function Employees() {
  const hrx = useHrx();
  const nav = useNavigate();
  const db = useDb();
  const { toast } = useToast();
  const rights = useArea();
  // جدول بالأعمدة والتعديل المباشر، أو بطاقات (Saqr 2026-12-17)
  const [view, setView] = useState<"table" | "cards">(() => { try { return localStorage.getItem("westeros.empView") === "cards" ? "cards" : "table"; } catch { return "table"; } });
  const pickView = (v: "table" | "cards") => { setView(v); try { localStorage.setItem("westeros.empView", v); } catch { /* private mode */ } };
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [job, setJob] = useState("");
  const [status, setStatus] = useState("current");
  const [branch, setBranch] = useState("");
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useStaffSort();
  const [reorder, setReorder] = useState(false);
  const rows = useMemo(() => orderStaff(hrx.visible.filter((m) => {
    const f = hrx.fileOfMember(m.id);
    const st: EmpStatus = !m.active ? "ended" : f.empStatus;
    if (status === "users") return !hrx.isEmployee(m.id) && m.role !== "owner";
    if (!hrx.isEmployee(m.id)) return false;
    if (status === "current" ? st === "ended" : status && st !== status) return false;
    if (dept && f.departmentId !== dept) return false;
    if (job && f.jobId !== job) return false;
    if (branch && !(m.branchIds.includes(branch) || !m.branchIds.length)) return false;
    const s = q.trim();
    return !s || m.name.includes(s) || (m.phone ?? "").includes(s) || codeHit(s, "staff", f.employeeNo) || (hrx.profileBy.get(m.id)?.nationalId ?? "").includes(s);
  }), sort, { hireOf: (id) => hrx.profileBy.get(id)?.hireDate, codeOf: (id) => hrx.fileOfMember(id).employeeNo, manual: hrx.settings.staffOrder ?? [] }), [hrx, q, dept, job, status, branch, sort]);
  // التالي/السابق في ملف الموظف (Saqr 2026-12-19) بيمشي على نفس ترتيب وفلتر القايمة اللي فتح منها
  useEffect(() => { try { sessionStorage.setItem(NAV_KEY, JSON.stringify(rows.map((m) => m.id))); } catch { /* private mode */ } }, [rows]);
  const exportRows = () => rows.map((m) => { const f = hrx.fileOfMember(m.id); const p = hrx.profileBy.get(m.id); return [fmtCode("staff", f.employeeNo), m.name, hrx.deptOf(m.id)?.name ?? "", hrx.jobOf(m.id)?.name ?? p?.position.ar ?? "", hrx.name(f.managerId), hrx.workplace(m), m.phone ?? f.phone, p?.nationalId ?? "", p?.hireDate ?? "", EMP_STATUS[m.active ? f.empStatus : "ended"].label]; });
  const counts = useMemo(() => {
    const emp = hrx.visible.filter((m) => hrx.isEmployee(m.id));
    return { current: emp.filter((m) => m.active && hrx.fileOfMember(m.id).empStatus !== "ended").length, all: emp.length, users: hrx.visible.filter((m) => !hrx.isEmployee(m.id) && m.role !== "owner").length };
  }, [hrx]);
  const tabs: { value: string; label: string; n?: number }[] = [
    { value: "current", label: "الحاليين", n: counts.current },
    { value: "", label: "الكل", n: counts.all },
    { value: "users", label: "مستخدمين مش موظفين", n: counts.users },
  ];
  const filters = [dept, job, branch].filter(Boolean).length;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 rounded-2xl border border-line bg-surface p-3 shadow-sf-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-64"><SearchBox value={q} onChange={setQ} placeholder="اسم، تليفون، رقم الموظف، الرقم القومي" /></div>
          <ExportButton file="الموظفين" head={["رقم الموظف", "الاسم", "القسم", "الوظيفة", "المدير المباشر", "مكان العمل", "التليفون", "الرقم القومي", "تاريخ التعيين", "الحالة"]} rows={exportRows} />
          {rights.add ? <Button icon={<Plus />} onClick={() => setAdding(true)}>موظف جديد</Button> : null}
        </div>
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div role="tablist" aria-label="حالة الموظف" className="flex w-max gap-1.5">
            {tabs.map((t) => <button key={t.value || "all"} role="tab" aria-selected={status === t.value || (t.value === "" && status in EMP_STATUS)} onClick={() => setStatus(t.value)}
              className={cn("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition-colors", status === t.value || (t.value === "" && status in EMP_STATUS) ? "border-brass/60 bg-brass-soft text-brass-text" : "border-line text-ink-2 hover:border-line-strong hover:text-ink")}>
              {t.label}{t.n != null ? <span className="rounded-full bg-surface-3 px-1.5 text-[11.5px] tabular-nums text-ink-2">{t.n}</span> : null}
            </button>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {status !== "users" && status !== "current" ? <Sel aria-label="الحالة" className="sm:w-44" value={status} onChange={setStatus} options={[{ value: "", label: "كل الحالات" }, ...Object.entries(EMP_STATUS).map(([value, x]) => ({ value, label: x.label }))]} /> : null}
          <Sel aria-label="القسم" className="sm:w-48" value={dept} onChange={setDept} options={[{ value: "", label: "كل الأقسام" }, ...hrx.departments.map((d) => ({ value: d.id, label: d.name }))]} />
          <Sel aria-label="الوظيفة" className="sm:w-48" value={job} onChange={setJob} options={[{ value: "", label: "كل الوظائف" }, ...hrx.jobs.map((d) => ({ value: d.id, label: d.name }))]} />
          {hrx.branches.length > 1 ? <Sel aria-label="الفرع" className="sm:w-44" value={branch} onChange={setBranch} options={[{ value: "", label: "كل الفروع" }, ...hrx.branches.map((b) => ({ value: b.id, label: b.name.ar }))]} /> : null}
          <Sel aria-label="الترتيب" className="sm:w-40" value={sort} onChange={(v) => setSort(v as StaffSort)} options={SORTS} />
          {sort === "manual" && rights.edit ? <Button variant="outline" onClick={() => setReorder(true)}>رتّب بإيدك</Button> : null}
          {filters ? <button className="text-[13px] font-semibold text-muted underline hover:text-ink" onClick={() => { setDept(""); setJob(""); setBranch(""); }}>امسح التصفية</button> : null}
        </div>
      </div>
      {reorder ? <ReorderDialog hrx={hrx} people={rows.map((m) => ({ id: m.id, name: m.name, line: hrx.jobOf(m.id)?.name ?? hrx.profileBy.get(m.id)?.position.ar }))} onClose={() => setReorder(false)} /> : null}
      {rights.edit ? <Unify hrx={hrx} /> : null}
      {rights.edit ? <PhotoApprovals hrx={hrx} /> : null}
      {rights.edit ? <EndedAccounts hrx={hrx} /> : null}
      {status !== "users" ? <Dups hrx={hrx} canEdit={!!rights.edit} /> : null}
      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sf-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h3 className="flex-1 text-[15px] font-bold">{status === "users" ? "مستخدمين لسه مش موظفين" : "الموظفين"} <span className="text-[13px] font-normal text-muted">({rows.length})</span></h3>
          {status !== "users" ? (
            <div role="tablist" aria-label="طريقة العرض" className="flex rounded-xl border border-line p-0.5">
              {(["table", "cards"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => pickView(v)} className={cn("h-8 rounded-lg px-3 text-[12.5px] font-semibold", view === v ? "bg-brass-soft text-brass-text" : "text-muted hover:text-ink")}>{v === "table" ? "جدول" : "بطاقات"}</button>)}
            </div>
          ) : null}
        </div>
        {status !== "users" && view === "table" && rows.length ? <EmployeesTable hrx={hrx} rows={rows} canEdit={!!rights.edit} /> : rows.map((m) => {
          const f = hrx.fileOfMember(m.id);
          const st = EMP_STATUS[m.active ? f.empStatus : "ended"];
          const miss = missingDocs(hrx, m.id);
          const p = hrx.profileBy.get(m.id);
          const d = hrx.deptOf(m.id)?.name;
          const years = p?.hireDate ? serviceYears(p.hireDate, hrx.today) : null;
          return <PersonRow key={m.id} name={m.name} photo={p?.photoUrl} onClick={() => nav(`/hr/e/${m.id}`)}
            line={[hrx.jobOf(m.id)?.name ?? p?.position.ar, f.employeeNo ? `رقم ${fmtCode("staff", f.employeeNo)}` : m.phone, years != null ? `${years.toFixed(1)} سنة` : null].filter(Boolean).join(" · ") || undefined}
            chip={d ? <Chip dot={dotOf(d)}>{d}</Chip> : undefined}
            end={status === "users" ? (rights.edit ? <Button size="sm" onClick={(e) => { e.stopPropagation(); void makeEmployee(db, hrx, m.id, true).then(() => toast({ tone: "success", title: `${m.name} اتعتمد كموظف` })); }}>اعتماد كموظف</Button> : null)
              : <><Badge size="sm" tone={st.tone}>{st.label}</Badge>{miss.length && m.active ? <Badge size="sm" tone="warn" icon={<AlertTriangle />}><span className="hidden sm:inline">{miss.length} مستند ناقص</span><span className="sm:hidden">{miss.length}</span></Badge> : null}</>} />;
        })}
        {rows.length ? null : hrx.loading ? <div role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-[13.5px] text-muted"><Loader2 className="size-4 animate-spin" />بنحمّل الموظفين…</div> : (
          <div className="grid justify-items-center gap-3 px-4 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-surface-3 text-muted"><Users className="size-6" /></span>
            <p className="text-[14.5px] font-semibold">{q || filters ? "مفيش موظفين بالبحث ده." : status === "users" ? "كل المستخدمين معتمدين كموظفين." : "لسه مفيش موظفين هنا."}</p>
            {!q && !filters && status !== "users" ? <>
              <p className="max-w-md text-[13px] text-muted">ضيف الموظف من «موظف جديد»، أو اعتمد المستخدمين الموجودين كموظفين.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {counts.users ? <button onClick={() => setStatus("users")} className="inline-flex h-10 items-center rounded-xl border border-line px-4 text-[13.5px] font-semibold hover:border-line-strong">اعتماد المستخدمين ({counts.users})</button> : null}
              </div>
            </> : null}
          </div>
        )}
      </section>
      <p className="text-[12.5px] leading-relaxed text-muted"><IdCard className="me-1 inline size-4 align-[-3px]" />الموظفين هم نفس المستخدمين: الدخول والرقم السري من <Link to="/users" className="underline">المستخدمين</Link>، وكل الملف من هنا. سجلهم القديم (قبل السيستم) جوه ملف كل موظف ← السجل.</p>
      {adding ? <NewEmployee hrx={hrx} onClose={() => setAdding(false)} onDone={(id) => nav(`/hr/e/${id}`)} /> : null}
    </div>
  );
}

function NewEmployee({ hrx, onClose, onDone }: { hrx: Hrx; onClose: () => void; onDone: (id: string) => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [v, setV] = useState({ name: "", phone: "", jobId: "", roleId: hrx.roles[0]?.id ?? "", departmentId: "", branchId: "", hireDate: hrx.today, managerId: "" });
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const alike = useMemo(() => lookAlikes(hrx.members, v.name, v.phone), [hrx.members, v.name, v.phone]);
  const job = hrx.jobs.find((j) => j.id === v.jobId);
  const roleFromJob = job ? hrx.jobData(job).roleId : null;
  const form = v;
  const [cardImgs, setCardImgs] = useState<{ kind: "national" | "passport"; front: string | null; back: string | null }>({ kind: "national", front: null, back: null });
  // قراءة البطاقة بتعمل الموظف وملفه على طول، وصورتها بتتسجل في مستنداته (Saqr 2026-12-14 20:19)
  const lastCard = useRef<CardApply | null>(null);
  const save = async (got?: CardApply) => {
    const card = got ?? lastCard.current ?? undefined;
    const v0 = card?.name ? { ...form, name: card.name } : form;
    if (!v0.name.trim()) return toast({ tone: "error", title: card ? "مقدرناش نقرا الاسم من البطاقة، اكتبه ودوس إضافة" : "اكتب الاسم" });
    const alike = lookAlikes(hrx.members, v0.name, v0.phone);
    if (alike.length && !sure) { setV(v0); return setSure(true); }
    const v = v0;
    const roleId = roleFromJob ?? v.roleId;
    const role = hrx.roles.find((r) => r.id === roleId);
    if (!role) return toast({ tone: "error", title: "اختر الدور أو وظيفة مربوطة بدور" });
    setBusy(true);
    try {
      const m = await db.insert("memberships", { name: v.name.trim(), phone: v.phone.trim() || null, email: null, branchIds: v.branchId ? [v.branchId] : [], userId: null, role: role.role, color: "#F8BB18", hasPin: false, active: true, lastSeenAt: null } as never);
      const d = card?.kind === "national" ? decodeEgId(card.number) : null;
      const doc = card?.front ? [{ id: newId(), kind: cardDocKind(hrx.settings.docTypes, card.kind), number: card.number.trim(), issuedAt: null, expiresAt: null, fileUrl: card.front, note: "من قراءة البطاقة" }] : [];
      await db.insert("staffProfiles", { membershipId: m.id, nationalId: d?.id ?? null, birthDate: d?.birthDate ?? card?.birthDate ?? null, address: card?.address || null, documents: doc, ...(card?.useFace && card.face ? { photoUrl: card.face } : {}), hireDate: v.hireDate, contractType: "probation", position: { ar: job?.name ?? "", en: "" }, deviceUserId: null, emergencyContact: null, notes: "", photoUrl: null, nationality: "EG", contractEnd: null, station: null, foodHandler: true, weeklyOff: [5], terminatedAt: null, terminationReason: null } as never);
      await setRole(db, hrx, m as never, role.id);
      await saveDoc(db, null, { kind: K.file, memberId: m.id, name: v.name.trim(), branchId: v.branchId || null, status: "probation", data: { ...fileOf(null), jobId: v.jobId || null, departmentId: v.departmentId || (job ? hrx.jobData(job).departmentId : null), managerId: v.managerId || null, phone: v.phone.trim(), probationEnd: addDays(v.hireDate, hrx.settings.probationDays), empStatus: "probation", employee: true, ...(card ? { idKind: card.kind, idFront: card.front, idBack: card.back, cardName: card.name, ...(card.gender ? { gender: card.gender } : {}), ...(d ? { birthGov: d.governorate } : {}), ...(card.kind === "passport" && card.number ? { passportNo: card.number } : {}) } : {}) } as unknown as Record<string, unknown> });
      toast({ tone: "success", title: "تم إضافة الموظف", description: "الرقم السري للدخول بيتحدد من المستخدمين." });
      onDone(m.id);
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title="موظف جديد" footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={() => void save()}>{alike.length && sure ? "أضيف برضه" : "إضافة"}</Button></div>}>
      {alike.length ? (
        <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-[13px] font-semibold text-warn">
          متسجل قبل كده بنفس الاسم أو الموبايل: {alike.map((m) => `${m.name}${hrx.fileOfMember(m.id).employeeNo ? ` (كود ${hrx.fileOfMember(m.id).employeeNo})` : ""}${m.active ? "" : " · موقوف"}`).join("، ")}. افتح ملفه بدل ما تضيفه تاني{sure ? "، أو دوس «أضيف برضه» لو ده شخص تاني." : "."}
        </p>
      ) : null}
      <div className="mb-3"><IdCardField kind={cardImgs.kind} front={cardImgs.front} back={cardImgs.back} edit onKind={(k) => setCardImgs({ ...cardImgs, kind: k })} onImages={(front, back) => setCardImgs({ ...cardImgs, front, back })} onRead={(r) => { lastCard.current = { ...r, useName: true }; void save(lastCard.current); }} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="الاسم *" autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <Input label="التليفون" dir="ltr" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
        <Sel label="الوظيفة" value={v.jobId} onChange={(x) => setV({ ...v, jobId: x })} options={[{ value: "", label: "—" }, ...hrx.jobs.map((j) => ({ value: j.id, label: j.name }))]} />
        {roleFromJob ? <Input label="الدور" disabled value={hrx.roleName(roleFromJob)} hint="من الوظيفة" /> : <Sel label="الدور (الصلاحيات) *" value={v.roleId} onChange={(x) => setV({ ...v, roleId: x })} options={hrx.roles.map((r) => ({ value: r.id, label: r.name }))} />}
        <Sel label="القسم" value={v.departmentId} onChange={(x) => setV({ ...v, departmentId: x })} options={[{ value: "", label: job ? "قسم الوظيفة" : "—" }, ...hrx.departments.map((d) => ({ value: d.id, label: d.name }))]} />
        <Sel label="مكان العمل" value={v.branchId} onChange={(x) => setV({ ...v, branchId: x })} options={[{ value: "", label: "كل الفروع" }, ...hrx.branches.map((b) => ({ value: b.id, label: b.name.ar }))]} />
        <Input label="تاريخ التعيين" type="date" dir="ltr" value={v.hireDate} onChange={(e) => setV({ ...v, hireDate: e.target.value })} hint={`نهاية التجربة ${dmy(addDays(v.hireDate || hrx.today, hrx.settings.probationDays))}`} />
        <Sel label="المدير المباشر" value={v.managerId} onChange={(x) => setV({ ...v, managerId: x })} options={[{ value: "", label: "—" }, ...hrx.members.filter((m) => m.active).map((m) => ({ value: m.id, label: m.name }))]} />
      </div>
    </Dialog>
  );
}

/**
 * توحيد الموظفين المكررين (Saqr 2026-12-14؛ من غير الشيت من 12-18): runs from the «وحّد الكل» button. Old note: someone who
 * may edit employees opens this page, then stays as a button. Nothing is deleted: the extra users are stopped and their
 * records move to the kept one (السجل والاسترجاع can undo it).
 */
export const UNIFY_EVENT = "westeros:hr-unify";
function Unify({ hrx }: { hrx: Hrx }) {
  const db = useDb();
  const { toast } = useToast();
  const [step, setStep] = useState<[number, number] | null>(null);
  const [res, setRes] = useState<UnifyResult | null>(null);
  const started = useRef(false);
  const go = async () => {
    if (started.current) return;
    started.current = true;
    setStep([0, 1]);
    try {
      await saveSettings(db, hrx, { unifiedAt: new Date().toISOString() } as never);
      const r = await unifyAll(db, hrx, (a, b) => setStep([a, b]));
      setRes(r);
      if (r.problems.length) toast({ tone: "warn", title: "اتوحدوا، وفي ملاحظات", description: r.problems.slice(0, 3).join(" · ") });
    } catch (e) { toast({ tone: "error", title: "تعذر التوحيد", description: err(e) }); } finally { setStep(null); started.current = false; }
  };
  useEffect(() => { const f = () => void go(); window.addEventListener(UNIFY_EVENT, f); return () => window.removeEventListener(UNIFY_EVENT, f); });
  if (step) return (
    <section role="status" className="flex items-center gap-3 rounded-2xl border border-brass/40 bg-brass-soft/40 p-3 sm:p-4">
      <Loader2 className="size-5 shrink-0 animate-spin text-brass-text" />
      <div className="grid min-w-0 flex-1 gap-1">
        <b className="text-[14px]">بنوحّد الموظفين المكررين…</b>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-brass transition-[width]" style={{ width: `${Math.round((step[0] / Math.max(1, step[1])) * 100)}%` }} /></div>
      </div>
      <span className="text-[12.5px] tabular-nums text-muted">{step[0]}/{step[1]}</span>
    </section>
  );
  if (!res) return null;
  return (
    <section className="flex flex-wrap items-start gap-3 rounded-2xl border border-ok/40 bg-ok-soft/40 p-3 sm:p-4">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" />
      <div className="grid min-w-0 flex-1 gap-1">
        <b className="text-[14px]">{res.merged ? `اتوحّد ${res.merged} موظف (اتوقف ${res.stopped} مستخدم زيادة)` : "مفيش موظفين مكررين"}</b>
        <span className="text-[12.5px] text-muted">{[res.codes ? `كود ${res.codes} اتظبط حسب دوره` : "", "مفيش حاجة اتمسحت، وتقدر ترجع أي خطوة من السجل والاسترجاع"].filter(Boolean).join(" · ")}</span>
        {res.problems.length ? <ul className="mt-1 list-disc ps-5 text-[12.5px] text-warn">{res.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      </div>
      <Button size="sm" variant="ghost" onClick={() => setRes(null)}>تمام</Button>
    </section>
  );
}

/** نفس الشخص متسجل أكتر من مرة (Saqr 2026-12-14 20:05): the groups, and stopping the extra user (nothing is deleted) */
function Dups({ hrx, canEdit }: { hrx: Hrx; canEdit: boolean }) {
  const db = useDb();
  const nav = useNavigate();
  const { toast } = useToast();
  const [stop, setStop] = useState<Membership | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => dupGroups(hrx.visible.filter((m) => m.active && m.role !== "owner").map((m) => ({ ...m, nationalId: hrx.profileBy.get(m.id)?.nationalId ?? null }))), [hrx]);
  if (!groups.length) return null;
  const seen = (t: string | null | undefined) => (t ? dmy(t.slice(0, 10)) : "ما دخلش");
  return (
    <section className="grid gap-3 rounded-2xl border border-warn/40 bg-warn-soft/40 p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" />
        <div className="grid gap-0.5">
          <h3 className="text-[15px] font-bold">في {groups.length} {groups.length === 1 ? "شخص متسجل" : "أشخاص متسجلين"} أكتر من مرة</h3>
          <p className="text-[12.5px] text-muted">نفس الاسم أو الموبايل أو الرقم القومي، بكودين مختلفين (غالباً اتضاف مرتين). «وحّد الكل» بيسيب اللي بيستعمله في الدخول وينقل له ملف وبيانات وسجل التاني، ويوقف الزيادة من غير ما يمسح حاجة.</p>
        </div>
        {canEdit ? <Button size="sm" className="ms-auto shrink-0" icon={<Merge />} onClick={() => window.dispatchEvent(new Event(UNIFY_EVENT))}>وحّد الكل</Button> : null}
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        {groups.map((g) => (
          <div key={g[0].id} className="grid gap-1.5 rounded-xl border border-line bg-surface p-2">
            {g.map((m) => {
              const f = hrx.fileOfMember(m.id);
              return (
                <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                  <button className="min-w-0 flex-1 text-start" onClick={() => nav(`/hr/e/${m.id}`)}>
                    <b className="block truncate text-[14px]">{m.name}</b>
                    <span className="block text-[12px] text-muted">{[f.employeeNo ? `كود ${fmtCode("staff", f.employeeNo)}` : "بدون كود", hrx.roleName(hrx.ctx.roleOf(m.id)), m.phone, m.hasPin ? "عنده رقم سري" : "بدون رقم سري", hrx.isEmployee(m.id) ? "ملف موظف" : "مستخدم بس", `آخر دخول ${seen(m.lastSeenAt)}`].filter(Boolean).join(" · ")}</span>
                  </button>
                  {canEdit ? <Button size="sm" variant="outline" onClick={() => setStop(m)}>وقّف ده</Button> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <Confirm open={!!stop} onClose={() => setStop(null)} loading={busy} danger confirmLabel="إيقاف"
        title={stop ? `إيقاف «${stop.name}»؟` : ""} description="المستخدم ده هيتوقف (ما يقدرش يدخل ومش هيظهر في الموظفين الحاليين). مفيش حاجة بتتمسح، وترجعه من المستخدمين في أي وقت."
        onConfirm={() => void (async () => {
          if (!stop) return;
          setBusy(true);
          try {
            await db.update("memberships", stop.id, { active: false });
            toast({ tone: "success", title: `اتوقف «${stop.name}»` });
            setStop(null);
          } catch (e) { toast({ tone: "error", title: "تعذر الإيقاف", description: err(e) }); } finally { setBusy(false); }
        })()} />
    </section>
  );
}

/**
 * حسابات المنتهية خدمتهم في الشجرة (Saqr 2026-12-18): مرة في اليوم على الجهاز، اللي ما عليه حركات بيتحذف، واللي رصيده صفر بيتوقف،
 * واللي عليه رصيد بيفضل لحد ما يتسوى. الموظف نفسه بيفضل سجل موظف سابق ببياناته ومستنداته.
 */
function EndedAccounts({ hrx }: { hrx: Hrx }) {
  const db = useDb();
  const { toast } = useToast();
  const ran = useRef(false);
  useEffect(() => {
    if (hrx.loading || ran.current || !hrx.members.length) return;
    const key = "westeros.endedAccounts", day = hrx.today;
    try { if (localStorage.getItem(key) === day) return; } catch { /* private mode */ }
    ran.current = true;
    const endedMember = (id: string) => hrx.fileOfMember(id).empStatus === "ended" || !!hrx.profileBy.get(id)?.terminatedAt;
    const memberOfFin = new Map(hrx.members.map((m) => [hrx.fileOfMember(m.id).finEmployeeId ?? "", m.id] as [string, string]).filter(([f]) => f));
    const ended = (linkId: string) => {
      if (linkId.startsWith("member:")) return endedMember(linkId.slice(7));
      const fin = hrx.finById.get(linkId);
      if (!fin) return false;
      const m = memberOfFin.get(linkId);
      return m ? endedMember(m) : fin.status === "stopped";
    };
    void cleanEndedStaffAccounts(db, ended).then((p) => {
      try { localStorage.setItem(key, day); } catch { /* private mode */ }
      if (p.remove.length || p.stop.length) toast({ tone: "success", title: "حسابات المنتهية خدمتهم", description: [p.remove.length ? `اتحذف ${p.remove.length} حساب ما عليهوش حركات` : "", p.stop.length ? `اتوقف ${p.stop.length} حساب رصيده صفر` : "", p.open.length ? `${p.open.length} حساب عليه رصيد لسه، هيتوقف لما يتسوى` : ""].filter(Boolean).join(" · ") });
    }).catch((e) => console.warn("ended accounts", e));
  }, [hrx.loading, hrx.members.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
