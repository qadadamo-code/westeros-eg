/** ملف الموظف: البيانات، الوظيفة والقسم والمدير، الراتب وربطه بالرواتب، المستندات، وكل سجله في الموارد البشرية. */
import { fmtCode } from "@/lib/codes";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlarmClock, Fingerprint, KeyRound, ArrowLeft, ArrowRight, Award, Building2, CalendarDays, FileText, HandCoins, History, Inbox, PackageCheck, Plus, Save, Shield, StickyNote, Trash2, UserRound, Wallet } from "lucide-react";
import { FileAttendance, FileCustody, FileLeaves, FilePayrolls, FilePoints } from "./FileTabs";
import { openCustody } from "./Custody";
import { HeroCard, HeroChip, HeroTile, TabBar } from "./look";
import { useDb } from "@/data/hooks";
import type { StaffDocument } from "@/data/types";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, IconButton, Input, Textarea, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { ImageField, Result } from "../ui";
import { decodeEgId } from "./egId";
import { fingerNo, NATIONS } from "./nations";
import { FingerSendDialog, shortAr } from "./FingerSend";
import { PhotoApprovals } from "./PhotoApprovals";
import { IdCardField, type CardApply } from "./IdCard";
import { applyCardRead, CARD_NOTE } from "./cardApply";
import { employeeOf, saveEmployee } from "../finance/payroll";
import { fromText, toText } from "../finance/ui";
import type { FinDoc } from "@/data/financeTypes";
import { ACTION_LABEL, EMP_STATUS, K, activeOpts, dataOf, leaveUsedOf, evalBand, serviceText, spanDays, type ContractData, type EvaluationData, type FileData, type GradeData, type ProgressData, type RequestData, type WarningData, newId } from "./model";
import { linkFinEmployee, makeEmployee, saveDoc, saveFile } from "./ops";
import { missingDocs } from "./Employees";
import { useHrx, type Hrx } from "./useHrx";
import { NAV_KEY, orderStaff, useStaffSort } from "./staffOrder";
import { cn } from "@/lib/cn";
import { CustomInputs, dmy, err, money, Sel, useRemove } from "./ui";
import { StaffBuyCard } from "../staffbuy/StaffBuyCard";
import { DrawsCard, DrawsList } from "../advances/DrawsTab";
import { saveProfile } from "../staffbuy/ops";
import { rulesOf } from "../staffbuy/model";

import { useSettled } from "@/pages/NotFound";
import { PageFallback } from "@/shell/AppShell";

type Tab = "info" | "time" | "leave" | "pay" | "draws" | "points" | "custody" | "docs" | "record";

export default function EmployeeFile() {
  const { memberId = "" } = useParams();
  const hrx = useHrx();
  const [tab, setTab] = useState<Tab>("info");
  const areaEdit = useArea().edit;
  const m = hrx.memberById.get(memberId);
  const settled = useSettled();
  if (!m && (hrx.loading || !settled)) return <PageFallback />;
  if (!m || !hrx.visible.some((x) => x.id === memberId)) return <Card><EmptyState title="الموظف مش موجود" action={<Link to="/hr/employees" className="underline">رجوع للموظفين</Link>} /></Card>;
  const f = hrx.fileOfMember(m.id);
  const p = hrx.profileBy.get(m.id);
  const st = EMP_STATUS[m.active ? f.empStatus : "ended"];
  const miss = missingDocs(hrx, m.id);
  const service = p?.hireDate ? serviceText(p.hireDate, hrx.today) : "";
  const dept = hrx.deptOf(m.id)?.name;
  const pending = hrx.by(K.request).filter((d) => d.memberId === m.id && d.status === "pending").length;
  const custody = openCustody(hrx, m.id).rows.length;
  const annual = activeOpts(hrx.settings.leaveTypes).find((l) => l.id === "annual" && l.days > 0);
  const annualLeft = annual ? annual.days - (leaveUsedOf(hrx, m.id, hrx.today.slice(0, 4)).get("annual") ?? 0) : null;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/hr/employees" className="inline-flex w-max flex-1 items-center gap-1 text-[13.5px] font-semibold text-muted hover:text-ink"><ArrowRight className="size-4" />كل الموظفين</Link>
        <EmpNav hrx={hrx} memberId={m.id} />
      </div>
      <HeroCard photo={p?.photoUrl} name={m.fullName ?? m.name} kicker={f.employeeNo ? `ملف الموظف · رقم ${fmtCode("staff", f.employeeNo)}` : "ملف الموظف"}
        line={[hrx.jobOf(m.id)?.name ?? p?.position.ar, hrx.workplace(m)].filter(Boolean).join(" · ")}
        chips={<>
          {dept ? <HeroChip icon={<Building2 />}>{dept}</HeroChip> : null}
          {hrx.ctx.roleOf(m.id) ? <HeroChip icon={<Shield />}>{hrx.roleName(hrx.ctx.roleOf(m.id))}</HeroChip> : null}
          <HeroChip tone={st.tone === "ok" ? "ok" : st.tone === "danger" ? "danger" : "warn"}>{st.label}</HeroChip>
          {f.managerId ? <HeroChip icon={<UserRound />}>المدير: {hrx.name(f.managerId)}</HeroChip> : null}
          <Link to="/users"><HeroChip icon={<KeyRound />} tone={m.hasPin || m.userId ? "ok" : "warn"}>{m.hasPin || m.userId ? "له حساب دخول" : "مالوش دخول: اعمله PIN"}</HeroChip></Link>
        </>}
        tiles={<>
          <HeroTile icon={<CalendarDays />} label="مدة الخدمة" value={service || "—"} sub={p?.hireDate ? `من ${dmy(p.hireDate)}` : "مفيش تاريخ تعيين"} />
          {annualLeft != null ? <HeroTile icon={<Inbox />} label="رصيد الإجازة" value={annualLeft} sub={`من ${annual!.days} يوم`} /> : null}
          <HeroTile icon={<FileText />} label="مستندات ناقصة" value={hrx.isEmployee(m.id) ? miss.length : "—"} sub={!hrx.isEmployee(m.id) ? "مش موظف" : miss.length ? miss.slice(0, 2).join("، ") : "كاملة"} />
        </>} />
      {areaEdit ? <PhotoApprovals hrx={hrx} memberId={m.id} /> : null}
      {areaEdit ? <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 text-[13px] text-muted shadow-sf-sm"><span className="flex-1">{hrx.isEmployee(m.id) ? "معتمد كموظف: المهام والشيفتات والحضور والرواتب بتتحسب عليه." : "مستخدم بس، لسه مش معتمد كموظف."}</span><EmployeeSwitch hrx={hrx} memberId={m.id} /></div> : null}
      <TabBar label="ملف الموظف" value={tab} onChange={setTab} items={[{ value: "info", label: "البيانات", icon: <UserRound /> }, { value: "time", label: "الحضور", icon: <AlarmClock /> }, { value: "leave", label: "الإجازات والطلبات", icon: <Inbox />, badge: pending || undefined }, { value: "pay", label: "الراتب", icon: <Wallet /> }, { value: "draws", label: "السلف والمشتريات", icon: <HandCoins /> }, { value: "points", label: "النقاط", icon: <Award /> }, { value: "custody", label: "العهدة", icon: <PackageCheck />, badge: custody || undefined }, { value: "docs", label: "المستندات", icon: <FileText />, badge: miss.length && hrx.isEmployee(m.id) ? <span className="rounded-full bg-warn-soft px-1.5 text-[11px] text-warn">{miss.length}</span> : undefined }, { value: "record", label: "السجل", icon: <History /> }]} />
      {tab === "info" ? <Info key={m.id + (hrx.fileRows.get(m.id)?.updatedAt ?? "") + (m.name ?? "")} hrx={hrx} memberId={m.id} /> : tab === "time" ? <FileAttendance hrx={hrx} memberId={m.id} /> : tab === "leave" ? <FileLeaves hrx={hrx} memberId={m.id} /> : tab === "points" ? <FilePoints hrx={hrx} memberId={m.id} /> : tab === "custody" ? <FileCustody hrx={hrx} memberId={m.id} /> : tab === "pay" ? <><Pay hrx={hrx} memberId={m.id} /><FilePayrolls hrx={hrx} memberId={m.id} /></> : tab === "draws" ? <><DrawsCard key={`d${m.id}${f.finEmployeeId ? hrx.finById.get(f.finEmployeeId)?.updatedAt ?? "" : ""}`} hrx={hrx} memberId={m.id} file={f} edit={areaEdit} /><StaffBuyCard key={`b${m.id}${hrx.fileRows.get(m.id)?.updatedAt ?? ""}`} hrx={hrx} member={m} file={f} edit={areaEdit} /><DrawsList hrx={hrx} memberId={m.id} /></> : tab === "docs" ? <><CardImages key={`c${m.id}${hrx.fileRows.get(m.id)?.updatedAt ?? ""}`} hrx={hrx} memberId={m.id} /><Docs hrx={hrx} memberId={m.id} /></> : <Record hrx={hrx} memberId={m.id} />}
    </div>
  );
}


function Info({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const edit = useArea().edit;
  const canJob = hrx.may("hr.jobs") || hrx.staff?.role === "owner";
  const p = hrx.profileBy.get(memberId);
  const [f, setF] = useState<FileData>(() => { const x = hrx.fileOfMember(memberId); return { ...x, phone: x.phone || hrx.memberById.get(memberId)?.phone || "" }; });
  const [card, setCard] = useState({ nationalId: p?.nationalId || hrx.fileOfMember(memberId).passportNo || "", birthDate: p?.birthDate ?? "", hireDate: p?.hireDate ?? "", address: p?.address ?? "", deviceUserId: fingerNo(p?.deviceUserId), nationality: p?.nationality ?? "EG", emName: p?.emergencyContact?.name ?? "", emPhone: p?.emergencyContact?.phone ?? "", emRelation: p?.emergencyContact?.relation ?? "", photoUrl: p?.photoUrl ?? null as string | null });
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState(hrx.memberById.get(memberId)?.fullName ?? hrx.memberById.get(memberId)?.name ?? "");
  const [fingerSend, setFingerSend] = useState(false);
  const set = (x: Partial<FileData>) => setF({ ...f, ...x });
  const job = hrx.jobs.find((j) => j.id === f.jobId);
  const f0 = f, card0 = card, rename0 = rename;
  const save = async (o: { f?: FileData; card?: typeof card; rename?: string; doc?: StaffDocument } = {}) => {
    const f = o.f ?? f0, card = o.card ?? card0, rename = o.rename ?? rename0;
    const job = hrx.jobs.find((j) => j.id === f.jobId);
    setBusy(true);
    try {
      const r = await saveFile(db, hrx, memberId, o.doc ? { ...f, employee: true } : f);
      // the cashier knows the employee by his phones: keep the purchase profile in step
      const mem = hrx.memberById.get(memberId);
      if (mem && f.buy?.on) await saveProfile(db, memberId, { name: mem.name, phones: [mem.phone ?? "", f.phone].filter((x) => x.trim()), finEmployeeId: f.finEmployeeId, branchId: mem.branchIds[0] ?? null }, rulesOf(f.buy));
      const c = { nationalId: card.nationalId.trim() || null, birthDate: card.birthDate || null, address: card.address.trim() || null, deviceUserId: fingerNo(card.deviceUserId) || null, nationality: card.nationality || "EG", photoUrl: card.photoUrl, emergencyContact: card.emName.trim() || card.emPhone.trim() ? { name: card.emName.trim(), phone: card.emPhone.trim(), relation: card.emRelation.trim() } : null, ...(job ? { position: { ar: job.name, en: p?.position.en ?? "" } } : {}) };
      // صورة البطاقة بتتسجل في مستندات الموظف (Saqr 2026-12-14 20:19)
      const docs = o.doc ? [...(p?.documents ?? []).filter((d) => !(d.kind === o.doc!.kind && (d.number === o.doc!.number || d.note === CARD_NOTE))), o.doc] : null;
      if (p) await db.update("staffProfiles", p.id, { ...c, ...(card.hireDate ? { hireDate: card.hireDate } : {}), ...(docs ? { documents: docs } : {}) });
      else await db.insert("staffProfiles", { ...c, membershipId: memberId, hireDate: card.hireDate || hrx.today, contractType: "permanent", position: { ar: job?.name ?? "", en: "" }, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: docs ?? [], weeklyOff: [5], terminatedAt: null, terminationReason: null, notes: "" } as never);
      if (rename.trim() && mem && rename.trim() !== (mem.fullName ?? mem.name)) await db.update("memberships", memberId, { name: rename.trim() });
      toast({ tone: "success", title: "تم الحفظ", description: r.roleChanged ? `الموظف خد صلاحيات دور "${hrx.roleName(job ? hrx.jobData(job).roleId : null)}"` : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  const c = (k: keyof typeof card, label: string, type?: string) => <Input label={label} disabled={!edit} type={type} dir={type === "date" || k.endsWith("Phone") || k === "nationalId" || k === "deviceUserId" ? "ltr" : undefined} value={String(card[k] ?? "")} onChange={(e) => setCard({ ...card, [k]: e.target.value })} />;
  const code = hrx.fileOfMember(memberId).employeeNo;
  const nid = decodeEgId(card.nationalId);
  // the national id decides birth date, governorate and gender (Mohammed 2026-12-12)
  const setNid = (v: string) => { const d = decodeEgId(v); setCard({ ...card, nationalId: v, ...(d ? { birthDate: d.birthDate } : {}) }); set(d ? { gender: d.gender, birthGov: d.governorate, idKind: "national" } : /[A-Za-z]/.test(v) ? { idKind: "passport", passportNo: v.trim() } : {}); };
  return (
    <Card>
      <CardHeader icon={<UserRound />} title="بيانات الموظف" subtitle="كل اللي يخص الموظف في مكان واحد، اضغط حفظ بعد أي تعديل." action={edit ? <Button size="sm" icon={<Save />} loading={busy} onClick={() => void save()}>حفظ</Button> : null} />
      <div className="grid gap-x-4 gap-y-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
        <p className="mt-1 flex items-center gap-2 text-[14px] font-bold text-ink before:h-4 before:w-1 before:rounded-full before:bg-brass sm:col-span-2 lg:col-span-3">الوظيفة والتعيين</p>
        <Sel label="القسم" disabled={!edit} value={f.departmentId ?? ""} onChange={(x) => set({ departmentId: x || null })} options={[{ value: "", label: "—" }, ...hrx.departments.map((d) => ({ value: d.id, label: d.name }))]} />
        <Sel label="الوظيفة" disabled={!edit || !canJob} hint={!canJob ? "تغيير الوظيفة محتاج صلاحية" : job && hrx.settings.jobSetsRole && hrx.jobData(job).roleId ? `الصلاحيات: ${hrx.roleName(hrx.jobData(job).roleId)}` : undefined} value={f.jobId ?? ""} onChange={(x) => { const j = hrx.jobs.find((y) => y.id === x); set({ jobId: x || null, ...(j && !f.departmentId ? { departmentId: hrx.jobData(j).departmentId } : {}), ...(j && hrx.jobData(j).gradeId ? { gradeId: hrx.jobData(j).gradeId } : {}) }); }} options={[{ value: "", label: "—" }, ...hrx.jobs.map((j) => ({ value: j.id, label: j.name }))]} />
        <Sel label="المدير المباشر" disabled={!edit} value={f.managerId ?? ""} onChange={(x) => set({ managerId: x || null })} options={[{ value: "", label: "—" }, ...hrx.members.filter((x) => x.active && x.id !== memberId).map((x) => ({ value: x.id, label: x.name }))]} />
        <Sel label="حالة الموظف" disabled={!edit} value={f.empStatus} onChange={(x) => set({ empStatus: x as FileData["empStatus"] })} options={Object.entries(EMP_STATUS).filter(([k]) => k !== "ended").map(([value, s]) => ({ value, label: s.label }))} />
        <Result label="رقم الموظف">{fmtCode("staff", code) || <span className="text-[13px] font-normal text-muted">من كود المستخدم: اديله دور من المستخدمين</span>}</Result>
        {c("hireDate", "تاريخ التعيين", "date")}
        <Input label="نهاية فترة التجربة" type="date" dir="ltr" disabled={!edit} value={f.probationEnd ?? ""} onChange={(e) => set({ probationEnd: e.target.value || null })} />
        <div className="grid gap-1.5">
          <Input label="رقم البصمة على الجهاز" disabled={!edit} dir="ltr" inputMode="numeric" value={card.deviceUserId} onChange={(e) => setCard({ ...card, deviceUserId: fingerNo(e.target.value) })} />
          {/* نقل بيانات الموظف لجهاز البصمة بضغطة زر (Saqr 2026-12-20) */}
          {edit && card.deviceUserId ? <Button size="sm" variant="outline" icon={<Fingerprint />} className="justify-self-start" onClick={() => setFingerSend(true)}>ابعت لجهاز البصمة</Button> : null}
        </div>
        <p className="mt-3 flex items-center gap-2 border-t border-line pt-5 text-[14px] font-bold text-ink before:h-4 before:w-1 before:rounded-full before:bg-brass sm:col-span-2 lg:col-span-3">التواصل والبيانات الشخصية</p>
        <Input label="اسم الموظف" disabled={!edit} value={rename} onChange={(e) => setRename(e.target.value)} hint={edit && f.cardName && f.cardName !== rename ? `الاسم في البطاقة: ${f.cardName}` : undefined} />
        {/* الاسم ثنائي بالعربي وبالإنجليزي، اللي بيظهر على جهاز البصمة (Saqr 2026-12-20) */}
        <Input label="الاسم ثنائي بالعربي" disabled={!edit} value={f.shortAr ?? ""} placeholder={shortAr("", rename)} onChange={(e) => set({ shortAr: e.target.value })} hint="اللي بيظهر على جهاز البصمة" />
        <Input label="الاسم ثنائي بالإنجليزي" disabled={!edit} dir="ltr" value={f.shortEn ?? ""} placeholder="Mohamed Ali" onChange={(e) => set({ shortEn: e.target.value.replace(/[^A-Za-z .'-]/g, "") })} hint="حروف إنجليزي بس" />
        <Sel label="مكان العمل (الفرع)" disabled={!edit} value={hrx.memberById.get(memberId)?.branchIds[0] ?? ""} onChange={(x) => void db.update("memberships", memberId, { branchIds: x ? [x] : [] }).then(() => toast({ tone: "success", title: "اتغير مكان العمل" }), (e) => toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }))} options={[{ value: "", label: "كل الفروع" }, ...hrx.branches.map((b) => ({ value: b.id, label: b.name.ar }))]} />
        <Input label="رقم الموبايل" disabled={!edit} dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
        {c("address", "العنوان")}
        <Sel label="الجنس" disabled={!edit} value={f.gender ?? ""} onChange={(x) => set({ gender: x as FileData["gender"] })} options={[{ value: "", label: "—" }, { value: "male", label: "ذكر" }, { value: "female", label: "أنثى" }]} />
        <Sel label="الجنسية" disabled={!edit} value={card.nationality} onChange={(x) => setCard({ ...card, nationality: x })} options={[...NATIONS.map((n) => ({ value: n.code, label: n.name })), ...(NATIONS.some((n) => n.code === card.nationality) ? [] : [{ value: card.nationality, label: card.nationality }])]} />
        {/* الرقم القومي = رقم البطاقة أو رقم جواز السفر (Saqr 2026-12-17) */}
        <Input label="الرقم القومي (البطاقة أو جواز السفر)" disabled={!edit} dir="ltr" value={card.nationalId} onChange={(e) => setNid(e.target.value)} hint={nid ? `بطاقة مصرية · ${nid.governorate}` : card.nationalId.trim() ? (/^\d{10,}$/.test(card.nationalId.trim()) ? "رقم بطاقة مش مكتمل (14 رقم)" : "رقم جواز سفر") : undefined} />
        {nid ? <Input label="تاريخ الميلاد (من الرقم القومي)" disabled dir="ltr" value={`${dmy(nid.birthDate)} · ${nid.age} سنة`} /> : c("birthDate", "تاريخ الميلاد", "date")}
        <p className="text-[12.5px] text-muted sm:col-span-2 lg:col-span-3">صورة البطاقة أو الباسبور وقراءتها في تبويب «المستندات».</p>
        {hrx.settings.customFields.file?.length ? <p className="mt-3 flex items-center gap-2 border-t border-line pt-5 text-[14px] font-bold text-ink before:h-4 before:w-1 before:rounded-full before:bg-brass sm:col-span-2 lg:col-span-3">بيانات إضافية</p> : null}
        <CustomInputs fields={hrx.settings.customFields.file} values={f.custom ?? {}} onChange={(x) => set({ custom: x })} />
        {edit ? <p key="ph" className="mt-3 flex items-center gap-2 border-t border-line pt-5 text-[14px] font-bold text-ink before:h-4 before:w-1 before:rounded-full before:bg-brass sm:col-span-2 lg:col-span-3">صورة الموظف</p> : null}
        {edit ? <div className="sm:col-span-2 lg:col-span-3"><ImageField value={card.photoUrl} onChange={(x) => setCard({ ...card, photoUrl: x })} /></div> : null}
      </div>
      {fingerSend ? <FingerSendDialog memberIds={[memberId]} onClose={() => setFingerSend(false)} /> : null}
    </Card>
  );
}

/** صورة البطاقة أو الباسبور وقراءتها (Saqr 2026-12-15 16:23: مكانها في المستندات); كل تغيير بيتحفظ على طول */
function CardImages({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const edit = useArea().edit;
  const f = hrx.fileOfMember(memberId);
  const kind = f.idKind ?? "national";
  const put = async (patch: Partial<FileData>, msg = "تم الحفظ") => {
    try { await saveFile(db, hrx, memberId, patch); toast({ tone: "success", title: msg }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
  };
  const read = async (r: CardApply) => {
    try {
      await applyCardRead(db, hrx, memberId, r);
      toast({ tone: "success", title: "اتقرت البطاقة واتحفظت في الملف" });
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
  };
  return (
    <Card>
      <CardHeader icon={<FileText />} title="صورة البطاقة أو الباسبور" subtitle="صوّرها أو ارفعها، والقراءة بتملا بيانات الموظف وبتحفظ الصورة في المستندات على طول." />
      <div className="px-5 pb-5">
        <IdCardField kind={kind} front={f.idFront ?? null} back={f.idBack ?? null} edit={edit}
          onKind={(k) => void put({ idKind: k })}
          onImages={(front, back) => void put({ idFront: front, idBack: back }, "اتحفظت الصورة")}
          onRead={(r) => void read(r)} />
      </div>
    </Card>
  );
}

function Pay({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const edit = useArea().edit;
  const may = hrx.may("hr.salary") || hrx.staff?.role === "owner";
  // المرتب مش ظاهر لحد ما تدوس «اعرض المرتب» (Saqr 2026-12-17)
  const [show, setShow] = useState(false);
  const seeSalary = may && show;
  const f = hrx.fileOfMember(memberId);
  const fin = f.finEmployeeId ? hrx.finById.get(f.finEmployeeId) : null;
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const salary = hrx.salaryOf(memberId);
  const grade = hrx.grades.find((g) => g.id === f.gradeId);
  const gd = grade ? dataOf<GradeData>(grade) : null;
  const outOfGrade = gd && salary && ((gd.min && salary < gd.min) || (gd.max && salary > gd.max));
  const linked = new Set([...hrx.fileRows.values()].map((r) => (r.data as { finEmployeeId?: string }).finEmployeeId).filter(Boolean) as string[]);
  const free = hrx.finDocs.filter((d) => !linked.has(d.id));
  const link = async (id: string) => { setBusy(true); try { await linkFinEmployee(db, hrx, memberId, id as "new"); toast({ tone: "success", title: "تم الربط" }); } catch (e) { toast({ tone: "error", title: "تعذر الربط", description: err(e) }); } finally { setBusy(false); } };
  const slips = hrx.by(K.payslip).filter((d) => d.memberId === memberId).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<Wallet />} title="الراتب" action={may ? <Button size="sm" variant="outline" onClick={() => setShow(!show)}>{show ? "اخفي المرتب" : "اعرض المرتب"}</Button> : null} subtitle="الراتب والسلف والعهد والخصومات بتتسجل في الحسابات ← الموظفين. الموظف هنا بيتربط بموظف الرواتب عشان الجزاءات ومستحقات نهاية الخدمة تنزل على راتبه." />
        <div className="grid gap-3 px-5 pb-5">
          {fin ? (
            <div className="grid gap-1 rounded-xl border border-line p-3">
              <p className="font-semibold">مربوط بموظف الرواتب: {fin.name} <Badge size="sm" tone={fin.status === "active" ? "ok" : "neutral"}>{fin.status === "active" ? "في الكشوف" : "موقوف"}</Badge></p>
              {seeSalary && edit ? <SalaryEdit key={fin.updatedAt} fin={fin} /> : seeSalary ? <p className="text-[14px]">الأساسي {money(hrx, employeeOf(fin).salary)} · البدلات {money(hrx, employeeOf(fin).allowances)} · التأمينات {money(hrx, employeeOf(fin).insEmployee)} · الضريبة {money(hrx, employeeOf(fin).tax)}</p> : <p className="text-[13px] text-muted">{may ? "الأرقام مخفية: دوس «اعرض المرتب»." : "الأرقام مخفية: محتاج صلاحية رؤية الرواتب."}</p>}
              <div className="flex flex-wrap gap-2 pt-1"><Link to="/finance/payroll" className="text-[13.5px] underline">كشوف الرواتب في الحسابات</Link>{edit ? <button className="text-[13.5px] text-muted underline" onClick={() => link("")}>فك الربط</button> : null}</div>
            </div>
          ) : edit ? (
            <div className="flex flex-wrap items-end gap-2">
              <Sel label="ربط بموظف في الرواتب" className="min-w-60" value={pick} onChange={setPick} options={[{ value: "", label: "اختر" }, ...free.map((d) => ({ value: d.id, label: d.name })), { value: "new", label: "+ موظف رواتب جديد بنفس البيانات" }]} />
              <Button loading={busy} disabled={!pick} onClick={() => link(pick)}>ربط</Button>
            </div>
          ) : <p className="text-[14px] text-muted">مش مربوط بموظف في الرواتب.</p>}
          {seeSalary && salary ? <p className="text-[14px]">الراتب الشهري: <b>{money(hrx, salary)}</b>{grade ? ` · الدرجة ${grade.name} (${money(hrx, gd!.min)} إلى ${money(hrx, gd!.max)})` : ""}</p> : null}
          {outOfGrade && seeSalary ? <Badge tone="warn">الراتب برة حدود الدرجة</Badge> : null}
        </div>
      </Card>
      <Card>
        <CardHeader title="قسائم الراتب المنشورة" subtitle="الموظف بيشوفها على صفحته. بتتنشر لما الإدارة توافق على كشف الرواتب." />
        <ul className="grid gap-2 px-5 pb-5">
          {slips.map((s) => <li key={s.id} className="flex justify-between rounded-xl border border-line px-3 py-2 text-[14px]"><span>شهر {(s.data as { month?: string }).month}</span><b>{money(hrx, Number((s.data as { net?: number }).net ?? 0))}</b></li>)}
          {slips.length ? null : <li className="text-[13.5px] text-muted">مفيش قسائم.</li>}
        </ul>
      </Card>
    </div>
  );
}

function Docs({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const r = useArea();
  const p = hrx.profileBy.get(memberId);
  const [edit, setEdit] = useState<StaffDocument | null>(null);
  const docs = p?.documents ?? [];
  const typeName = (k: string) => hrx.settings.docTypes.find((t) => t.id === k)?.name ?? k;
  const put = async (list: StaffDocument[]) => {
    try { if (p) await db.update("staffProfiles", p.id, { documents: list }); else throw new Error("احفظ بيانات الموظف الأول"); toast({ tone: "success", title: "تم الحفظ" }); setEdit(null); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
  };
  return (
    <Card>
      <CardHeader icon={<FileText />} title="المستندات" subtitle={`تنبيه قبل الانتهاء بـ ${hrx.settings.alertDays} يوم`} action={r.edit ? <Button size="sm" icon={<Plus />} onClick={() => setEdit({ id: newId(), kind: (hrx.settings.docTypes[0]?.id ?? "other") as StaffDocument["kind"], number: "", issuedAt: null, expiresAt: null, fileUrl: null, note: "" })}>مستند</Button> : null} />
      <ul className="grid gap-2 px-5 pb-5">
        {docs.map((d) => {
          const left = d.expiresAt ? Math.round((Date.parse(d.expiresAt) - Date.parse(hrx.today)) / 86400000) : null;
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
              {d.fileUrl ? <a href={d.fileUrl} target="_blank" rel="noreferrer"><img src={d.fileUrl} alt="" className="size-12 rounded-lg object-cover" /></a> : <FileText className="size-6 text-muted" />}
              <div className="grid flex-1"><span className="font-semibold">{typeName(d.kind)}</span><span className="text-[13px] text-muted">{[d.number, d.expiresAt ? `ينتهي ${dmy(d.expiresAt)}` : "", d.note].filter(Boolean).join(" · ")}</span></div>
              {left != null ? <Badge size="sm" tone={left < 0 ? "danger" : left <= hrx.settings.alertDays ? "warn" : "ok"}>{left < 0 ? "منتهي" : `باقي ${left} يوم`}</Badge> : null}
              {r.edit ? <Button size="sm" variant="ghost" onClick={() => setEdit(d)}>تعديل</Button> : null}
              {r.delete ? <IconButton label="حذف" size="sm" onClick={() => put(docs.filter((x) => x.id !== d.id))}><Trash2 /></IconButton> : null}
            </li>
          );
        })}
        {docs.length ? null : <li className="text-[13.5px] text-muted">مفيش مستندات متسجلة.</li>}
      </ul>
      {edit ? (
        <Dialog open onClose={() => setEdit(null)} title="مستند" footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>إلغاء</Button><Button onClick={() => put(docs.some((x) => x.id === edit.id) ? docs.map((x) => (x.id === edit.id ? edit : x)) : [...docs, edit])}>حفظ</Button></div>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Sel label="نوع المستند" value={edit.kind} onChange={(x) => setEdit({ ...edit, kind: x as StaffDocument["kind"] })} options={hrx.settings.docTypes.map((t) => ({ value: t.id, label: t.name }))} />
            <Input label="الرقم" dir="ltr" value={edit.number} onChange={(e) => setEdit({ ...edit, number: e.target.value })} />
            <Input label="تاريخ الإصدار" type="date" dir="ltr" value={edit.issuedAt ?? ""} onChange={(e) => setEdit({ ...edit, issuedAt: e.target.value || null })} />
            <Input label="تاريخ الانتهاء" type="date" dir="ltr" value={edit.expiresAt ?? ""} onChange={(e) => setEdit({ ...edit, expiresAt: e.target.value || null })} />
            <div className="sm:col-span-2"><Input label="ملاحظات" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></div>
            <div className="sm:col-span-2"><ImageField value={edit.fileUrl} onChange={(x) => setEdit({ ...edit, fileUrl: x })} /></div>
          </div>
        </Dialog>
      ) : null}
    </Card>
  );
}

function Record({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const r = useArea();
  const rm = useRemove();
  const [note, setNote] = useState("");
  const mine = useMemo(() => hrx.docs.filter((d) => d.memberId === memberId), [hrx.docs, memberId]);
  const of = (k: string) => mine.filter((d) => d.kind === k).sort((a, b) => (b.date ?? b.createdAt).localeCompare(a.date ?? a.createdAt));
  const block = (title: string, to: string, rows: { id: string; text: string; sub?: string; tone?: "ok" | "warn" | "danger" | "info" | "neutral"; badge?: string }[]) => (
    <Card>
      <CardHeader title={title} action={<Link to={to} className="text-[13px] underline">فتح</Link>} />
      <ul className="grid gap-1.5 px-5 pb-4">
        {rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 text-[14px]"><span className="flex-1">{x.text}{x.sub ? <span className="text-muted"> · {x.sub}</span> : null}</span>{x.badge ? <Badge size="sm" tone={x.tone ?? "neutral"}>{x.badge}</Badge> : null}</li>)}
        {rows.length ? null : <li className="text-[13px] text-muted">لا شيء.</li>}
      </ul>
    </Card>
  );
  const leaveTypes = hrx.settings.requestTypes;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {block("العقود", "/hr/contracts", of(K.contract).map((d) => { const c = dataOf<ContractData>(d); return { id: d.id, text: hrx.settings.contractTypes.find((t) => t.id === c.typeId)?.name ?? "عقد", sub: `${dmy(c.start)} إلى ${c.end ? dmy(c.end) : "مفتوح"}`, badge: d.status === "active" ? "ساري" : d.status === "renewed" ? "اتجدد" : "منتهي", tone: d.status === "active" ? "ok" : "neutral" }; }))}
      {block("الطلبات", "/hr/requests", of(K.request).map((d) => { const x = dataOf<RequestData>(d); return { id: d.id, text: leaveTypes.find((t) => t.id === x.typeId)?.name ?? d.name, sub: x.from ? `${dmy(x.from)}${x.to && x.to !== x.from ? ` إلى ${dmy(x.to)} (${spanDays(x.from, x.to)} يوم)` : ""}` : dmy(d.date), badge: d.status === "approved" ? "معتمد" : d.status === "rejected" ? "مرفوض" : d.status === "cancelled" ? "ملغي" : "مستني", tone: d.status === "approved" ? "ok" : d.status === "rejected" ? "danger" : "warn" }; }))}
      {block("التقييمات", "/hr/evaluations", of(K.evaluation).map((d) => { const x = dataOf<EvaluationData>(d); const b = evalBand(x.total); return { id: d.id, text: `تقييم ${x.period}`, sub: x.by, badge: `${x.total}% ${b.label}`, tone: b.tone === "brass" ? "info" : b.tone }; }))}
      {block("الإنذارات والجزاءات", "/hr/discipline", of(K.warning).map((d) => { const x = dataOf<WarningData>(d); return { id: d.id, text: hrx.settings.violations.find((v) => v.id === x.violationId)?.name ?? d.name, sub: `${dmy(d.date)} · المرة ${x.level}`, badge: d.status === "cancelled" ? "ملغي" : ACTION_LABEL[x.action], tone: d.status === "cancelled" ? "neutral" : "danger" }; }))}
      {block("التدريب", "/hr/training", of(K.progress).map((d) => { const x = dataOf<ProgressData>(d); return { id: d.id, text: hrx.by(K.course).find((c) => c.id === x.courseId)?.name ?? "دورة", sub: x.completedAt ? `خلص ${dmy(x.completedAt)}` : `${x.done.length} درس`, badge: x.passed ? `نجح ${x.score ?? ""}%` : "جاري", tone: x.passed ? "ok" : "info" }; }))}
      {block("الاستلام ونهاية الخدمة", "/hr/onboarding", [...of(K.onboarding).map((d) => ({ id: d.id, text: "استلام موظف جديد", sub: dmy(d.date), badge: d.status === "done" ? "خلص" : "جاري", tone: (d.status === "done" ? "ok" : "info") as "ok" | "info" })), ...of(K.exit).map((d) => ({ id: d.id, text: "نهاية الخدمة", sub: dmy(d.date), badge: d.status === "done" ? "انتهت" : "جاري", tone: "warn" as const }))])}
      <Card className="lg:col-span-2">
        <CardHeader icon={<StickyNote />} title="ملاحظات الإدارة" subtitle="ملاحظات داخلية على الموظف، ما بتظهرش له." />
        <div className="grid gap-2 px-5 pb-5">
          {of(K.note).map((d) => <div key={d.id} className="flex items-start gap-2 rounded-xl border border-line p-2.5 text-[14px]"><span className="flex-1 whitespace-pre-wrap">{String((d.data as { text?: string }).text ?? "")}<span className="block text-[12px] text-muted">{dmy(d.date)} · {String((d.data as { by?: string }).by ?? "")}</span></span>{r.delete ? <IconButton label="حذف" size="sm" onClick={() => rm.ask(d)}><Trash2 /></IconButton> : null}</div>)}
          {r.edit ? <div className="flex gap-2"><Textarea aria-label="ملاحظة" rows={2} placeholder="اكتب ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} /><Button disabled={!note.trim()} onClick={async () => { try { await saveDoc(db, null, { kind: K.note, memberId, name: hrx.name(memberId), date: hrx.today, data: { text: note.trim(), by: hrx.staff?.name ?? "" } }); setNote(""); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } }}>إضافة</Button></div> : null}
        </div>
      </Card>
      {rm.node}
    </div>
  );
}

/** اعتماد المستخدم كموظف أو إلغاؤه (Mohammed 2026-12-12) */
function EmployeeSwitch({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const db = useDb();
  const { toast } = useToast();
  const on = hrx.isEmployee(memberId);
  return on
    ? <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("إلغاء اعتماده كموظف؟ هيفضل مستخدم بصلاحياته، والمهام والشيفتات والحضور مش هتتحسب عليه.")) void makeEmployee(db, hrx, memberId, false).then(() => toast({ tone: "success", title: "بقى مستخدم بس" })); }}>إلغاء اعتماده كموظف</Button>
    : <Button size="sm" onClick={() => void makeEmployee(db, hrx, memberId, true).then(() => toast({ tone: "success", title: "اتعتمد كموظف" }))}>اعتماد كموظف</Button>;
}

/** تعديل الراتب من ملف الموظف (Saqr 2026-12-15 16:23): بيتحفظ على موظف الرواتب نفسه، ويبقى أساس الكشف الجاي */
function SalaryEdit({ fin }: { fin: FinDoc }) {
  const db = useDb();
  const { toast } = useToast();
  const e0 = employeeOf(fin);
  const [v, setV] = useState({ salary: toText(e0.salary), allowances: toText(e0.allowances), insEmployee: toText(e0.insEmployee), insEmployer: toText(e0.insEmployer), tax: toText(e0.tax) });
  const [busy, setBusy] = useState(false);
  const dirty = (Object.keys(v) as (keyof typeof v)[]).some((k) => fromText(v[k]) !== (e0[k] ?? 0));
  const box = (k: keyof typeof v, label: string) => <Input label={label} dir="ltr" inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />;
  const save = async () => {
    setBusy(true);
    try {
      const { accountId: _a, ...rest } = e0; void _a;
      await saveEmployee(db, fin, { name: fin.name, branchId: fin.branchId ?? null, active: fin.status === "active", data: { ...rest, salary: fromText(v.salary), allowances: fromText(v.allowances), insEmployee: fromText(v.insEmployee), insEmployer: fromText(v.insEmployer), tax: fromText(v.tax) } });
      toast({ tone: "success", title: "اتحفظ الراتب", description: "هيبقى أساس كشف الرواتب الجاي" });
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-3 pt-1">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {box("salary", "الراتب الأساسي")}{box("allowances", "البدلات")}{box("insEmployee", "تأمينات على الموظف")}{box("insEmployer", "تأمينات على الشركة")}{box("tax", "الضريبة")}
      </div>
      {dirty ? <div><Button size="sm" icon={<Save />} loading={busy} onClick={() => void save()}>حفظ الراتب</Button></div> : null}
    </div>
  );
}

/** التنقل بين ملفات الموظفين على نفس الشاشة (Saqr 2026-12-19): السابق والتالي واسم الموظف تحت كل واحد. الترتيب هو
 *  ترتيب قايمة الموظفين اللي اتفتح منها الملف (بفلترها)، وإلا الموظفين الحاليين بالترتيب المختار */
function EmpNav({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const nav = useNavigate();
  const [sort] = useStaffSort();
  const ids = useMemo(() => {
    const seen = new Set(hrx.visible.map((x) => x.id));
    try {
      const saved = (JSON.parse(sessionStorage.getItem(NAV_KEY) ?? "[]") as string[]).filter((id) => seen.has(id));
      if (saved.includes(memberId)) return saved;
    } catch { /* no saved list */ }
    const cur = hrx.visible.filter((x) => hrx.isEmployee(x.id) && x.active && hrx.fileOfMember(x.id).empStatus !== "ended");
    const list = cur.some((x) => x.id === memberId) ? cur : hrx.visible.filter((x) => hrx.isEmployee(x.id));
    return orderStaff(list, sort, { hireOf: (id) => hrx.profileBy.get(id)?.hireDate, codeOf: (id) => hrx.fileOfMember(id).employeeNo, manual: hrx.settings.staffOrder ?? [] }).map((x) => x.id);
  }, [hrx, memberId, sort]);
  const i = ids.indexOf(memberId);
  if (i < 0 || ids.length < 2) return null;
  const prev = i > 0 ? ids[i - 1] : null;
  const next = i < ids.length - 1 ? ids[i + 1] : null;
  const Btn = ({ id, label, icon, end }: { id: string | null; label: string; icon: ReactNode; end?: boolean }) => (
    <button type="button" disabled={!id} onClick={() => { if (!id) return; nav(`/hr/e/${id}`); window.scrollTo({ top: 0 }); }}
      className={cn("grid min-w-[112px] max-w-[46vw] gap-0.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-center shadow-sf-sm transition-colors hover:border-primary disabled:opacity-40 disabled:hover:border-line sm:max-w-[200px]")}>
      <span className={cn("inline-flex items-center justify-center gap-1 text-[13px] font-semibold", end && "flex-row-reverse")}>{icon}{label}</span>
      <span className="truncate text-[12px] text-muted">{id ? hrx.name(id) : "—"}</span>
    </button>
  );
  return (
    <div className="flex items-center gap-2">
      <Btn id={prev} label="السابق" icon={<ArrowRight className="size-4" />} />
      <span className="num text-[12px] text-muted">{i + 1}/{ids.length}</span>
      <Btn id={next} label="التالي" icon={<ArrowLeft className="size-4" />} end />
    </div>
  );
}
