/** العقود والمستندات: العقود وتجديدها وطباعتها، وتنبيهات العقود والمستندات وفترات التجربة اللي قربت تخلص أو خلصت. */
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, Building2, FileSignature, PenLine, Plus, Printer, RefreshCw, Send, Wand2 } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import { Badge, Button, Card, CardHeader, IconButton, Input, Table, useToast } from "@/ui";
import { useDb } from "@/data/hooks";
import { useSession } from "@/auth/session";
import { TOKENS, contractFrom, defaultTemplate } from "./contractDoc";
import { SignDialog, autoContract, contractInput, employeeSign, employerOf, printContract } from "./ContractSign";
import { useArea } from "../useAccess";
import { ExportButton } from "../ui";
import { Toolbar } from "../finance/ui";
import { K, addDays, dataOf, daysBetween, expiries, optName, ruleOf, type ContractData, type Employer } from "./model";
import { saveDoc, saveSettings } from "./ops";
import { useHrx, type Hrx } from "./useHrx";
import { DocDialog, dmy, err, money, RowActions, Sel, useRemove } from "./ui";

export function alertsOf(hrx: Hrx) {
  const items: { memberId: string; what: string; date: string | null }[] = [];
  for (const m of hrx.visible) {
    if (!m.active) continue;
    const f = hrx.fileOfMember(m.id);
    if (f.empStatus === "probation" && f.probationEnd) items.push({ memberId: m.id, what: "نهاية فترة التجربة", date: f.probationEnd });
    for (const d of hrx.profileBy.get(m.id)?.documents ?? []) if (d.expiresAt) items.push({ memberId: m.id, what: optName(hrx.settings.docTypes, d.kind, d.kind), date: d.expiresAt });
  }
  for (const c of hrx.by(K.contract)) if (c.status === "active" && c.memberId && hrx.memberById.get(c.memberId)?.active) items.push({ memberId: c.memberId, what: "انتهاء العقد", date: dataOf<ContractData>(c).end });
  return expiries(items, hrx.today, hrx.settings.alertDays);
}

export default function Contracts() {
  const hrx = useHrx();
  const rights = useArea();
  const rm = useRemove();
  const [status, setStatus] = useState("active");
  const [edit, setEdit] = useState<{ row: HrDoc | null; renew?: HrDoc } | null>(null);
  const rows = useMemo(() => hrx.by(K.contract).filter((c) => (!status || c.status === status) && hrx.visible.some((m) => m.id === c.memberId)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")), [hrx, status]);
  const alerts = alertsOf(hrx);
  const db = useDb();
  const { toast } = useToast();
  const rname = useSession().restaurant?.name.ar ?? "";
  const [signing, setSigning] = useState<HrDoc | null>(null);
  const print = (c: HrDoc) => printContract(hrx, c);
  const fail = (e: unknown) => toast({ tone: "error", title: "تعذر", description: err(e) });
  const missing = hrx.visible.filter((m) => m.active && hrx.isEmployee(m.id) && !["ended"].includes(hrx.fileOfMember(m.id).empStatus) && !hrx.by(K.contract).some((c) => c.memberId === m.id && c.status === "active"));
  const make = async (ids: string[]) => { try { for (const id of ids) await saveDoc(db, null, autoContract(hrx, rname, id)); toast({ tone: "success", title: ids.length > 1 ? `اتعمل ${ids.length} عقد` : "اتعمل العقد", description: "راجعه وعدّل فيه لو حابب، ووقّعه وابعته للموظف." }); } catch (e) { fail(e); } };
  const rewrite = (c: HrDoc) => { if (!window.confirm("هيتكتب نص العقد من جديد من البيانات الحالية، وأي تعديل يدوي في النص هيروح. أكمل؟")) return; const d = dataOf<ContractData>(c); void saveDoc(db, c, { kind: K.contract, data: { terms: contractFrom(contractInput(hrx, rname, c.memberId ?? "", d, c.date ?? hrx.today), hrx.settings.contractTemplate), signEmployer: null, textAt: new Date().toISOString() } as never }).then(() => toast({ tone: "success", title: "اتكتب العقد من جديد", description: "التوقيعات القديمة اتشالت لأن النص اتغير." }), fail); };
  const send = (c: HrDoc) => void saveDoc(db, c, { kind: K.contract, data: { sentAt: new Date().toISOString() } as never }).then(() => toast({ tone: "success", title: `اتبعت لـ ${c.name}`, description: "هيلاقيه في صفحتي ← عقدي، يقراه ويوقّعه." }), fail);
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader icon={<BellRing />} title="تنبيهات" subtitle={`العقود والمستندات وفترات التجربة اللي خلصت أو هتخلص خلال ${hrx.settings.alertDays} يوم`} />
        <ul className="grid gap-1.5 px-5 pb-5">
          {alerts.map((a, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
              <Link to={`/hr/e/${a.memberId}`} className="font-semibold underline">{hrx.name(a.memberId)}</Link><span>{a.what}</span><span className="text-muted">{dmy(a.date)}</span>
              <span className="flex-1" /><Badge size="sm" tone={a.left < 0 ? "danger" : "warn"}>{a.left < 0 ? `خلص من ${-a.left} يوم` : a.left === 0 ? "النهارده" : `باقي ${a.left} يوم`}</Badge>
            </li>
          ))}
          {alerts.length ? null : <li className="text-[13.5px] text-muted">مفيش تنبيهات.</li>}
        </ul>
      </Card>
      <EmployerCard hrx={hrx} edit={rights.edit} rname={rname} />
      <TemplateCard hrx={hrx} edit={rights.edit} />
      {missing.length ? (
        <Card>
          <CardHeader icon={<Wand2 />} title={`موظفين من غير عقد ساري (${missing.length})`} subtitle="العقد بيتكتب لوحده من ملف الموظف وبطاقته ووظيفته وراتبه وقواعد نوع التعاقد. تقدر تعدّله بعدها."
            action={rights.add && missing.length > 1 ? <Button size="sm" onClick={() => void make(missing.map((m) => m.id))}>اعمل عقود الكل</Button> : null} />
          <div className="flex flex-wrap gap-2 px-5 pb-5">
            {missing.map((m) => <Button key={m.id} size="sm" variant="ghost" icon={<Plus />} disabled={!rights.add} onClick={() => void make([m.id])}>{m.name}</Button>)}
          </div>
        </Card>
      ) : null}
      <Toolbar actions={<>
        <ExportButton file="العقود" head={["رقم", "الموظف", "النوع", "من", "إلى", "نهاية التجربة", "الراتب", "الحالة"]} rows={() => rows.map((c) => { const d = dataOf<ContractData>(c); return [c.code, c.name, optName(hrx.settings.contractTypes, d.typeId), d.start, d.end ?? "", d.probationEnd ?? "", money(hrx, d.salary), c.status]; })} />
        {rights.add ? <Button icon={<Plus />} onClick={() => setEdit({ row: null })}>عقد جديد</Button> : null}
      </>}>
        <Sel label="الحالة" value={status} onChange={setStatus} options={[{ value: "active", label: "سارية" }, { value: "renewed", label: "اتجددت" }, { value: "ended", label: "منتهية" }, { value: "", label: "الكل" }]} />
      </Toolbar>
      <Card>
        <CardHeader icon={<FileSignature />} title="العقود" />
        <Table rows={rows} rowKey={(c) => c.id} empty="مفيش عقود."
          columns={[
            { key: "n", header: "الموظف", cell: (c) => <Link to={`/hr/e/${c.memberId}`} className="font-semibold hover:underline">{c.name}</Link> },
            { key: "t", header: "النوع", cell: (c) => optName(hrx.settings.contractTypes, dataOf<ContractData>(c).typeId) },
            { key: "p", header: "المدة", cell: (c) => { const d = dataOf<ContractData>(c); return `${dmy(d.start)} ← ${d.end ? dmy(d.end) : "مفتوح"}`; } },
            { key: "l", header: "الباقي", hideOnMobile: true, cell: (c) => { const e = dataOf<ContractData>(c).end; if (!e || c.status !== "active") return "—"; const l = daysBetween(hrx.today, e); return <Badge size="sm" tone={l < 0 ? "danger" : l <= hrx.settings.alertDays ? "warn" : "ok"}>{l < 0 ? "خلص" : `${l} يوم`}</Badge>; } },
            { key: "s", header: "الراتب", align: "end", hideOnMobile: true, cell: (c) => money(hrx, dataOf<ContractData>(c).salary) },
            { key: "sg", header: "التوقيع", hideOnMobile: true, cell: (c) => { const d = dataOf<ContractData>(c); const e = employeeSign(hrx, c); return <span className="flex flex-wrap gap-1"><Badge size="sm" tone={d.signEmployer ? "ok" : "neutral"}>{d.signEmployer ? "الإدارة وقّعت" : "الإدارة لسه"}</Badge><Badge size="sm" tone={e ? "ok" : d.sentAt ? "warn" : "neutral"}>{e ? "الموظف وقّع" : d.sentAt ? "مستني الموظف" : "متبعتش"}</Badge></span>; } },
            { key: "st", header: "الحالة", cell: (c) => <Badge size="sm" tone={c.status === "active" ? "ok" : "neutral"}>{c.status === "active" ? "ساري" : c.status === "renewed" ? "اتجدد" : "منتهي"}</Badge> },
            { key: "a", header: "", align: "end", cell: (c) => <RowActions onEdit={() => setEdit({ row: c })} onDelete={() => rm.ask(c)}>
              <IconButton label="طباعة" size="sm" onClick={() => print(c)}><Printer /></IconButton>
              {rights.edit ? <IconButton label="وقّع كإدارة" size="sm" onClick={() => setSigning(c)}><PenLine /></IconButton> : null}
              {rights.edit ? <IconButton label="ابعت للموظف يوقّع" size="sm" onClick={() => send(c)}><Send /></IconButton> : null}
              {rights.edit ? <IconButton label="اكتب النص من البيانات" size="sm" onClick={() => rewrite(c)}><Wand2 /></IconButton> : null}
              {rights.add && c.status === "active" ? <IconButton label="تجديد" size="sm" onClick={() => setEdit({ row: null, renew: c })}><RefreshCw /></IconButton> : null}
            </RowActions> },
          ]} />
      </Card>
      {edit ? <ContractDialog hrx={hrx} row={edit.row} renew={edit.renew} onClose={() => setEdit(null)} /> : null}
      {signing ? <SignDialog title={`توقيع الإدارة على عقد ${signing.name}`} name={hrx.staff?.name ?? ""} onClose={() => setSigning(null)}
        onSign={async (sig) => { try { await saveDoc(db, signing, { kind: K.contract, data: { signEmployer: sig } as never }); toast({ tone: "success", title: "اتوقّع العقد" }); setSigning(null); } catch (e) { fail(e); } }} /> : null}
      {rm.node}
    </div>
  );
}

/** بيانات الطرف الأول اللي بتتكتب في كل العقود */
function EmployerCard({ hrx, edit, rname }: { hrx: Hrx; edit: boolean; rname: string }) {
  const db = useDb();
  const { toast } = useToast();
  const e = employerOf(hrx, rname);
  const set = (k: keyof Employer, v: string) => { if (v === e[k]) return; void saveSettings(db, hrx, { employer: { ...e, [k]: v } }).catch((x) => toast({ tone: "error", title: "تعذر الحفظ", description: err(x) })); };
  const F: [keyof Employer, string][] = [["name", "اسم المنشأة"], ["activity", "النشاط"], ["cr", "رقم السجل التجاري"], ["taxId", "رقم البطاقة الضريبية"], ["address", "العنوان"], ["rep", "يمثلها"], ["repTitle", "بصفته"], ["arbitrator", "المحكّم في النزاعات (فاضي = المحاكم)"]];
  return (
    <Card>
      <CardHeader icon={<Building2 />} title="الطرف الأول في العقود" subtitle="بيانات صاحب العمل اللي بتتكتب في كل عقد." />
      <div className="grid gap-2 px-5 pb-5 sm:grid-cols-2">
        {F.map(([k, l]) => <Input key={k} label={l} disabled={!edit} defaultValue={e[k] ?? ""} onBlur={(x) => set(k, x.target.value.trim())} />)}
      </div>
    </Card>
  );
}

/** نموذج العقد الأساسي («عقد العمل 2026»): الإدارة تعدّل النص، والخانات بين { } بتتملا من ملف كل موظف */
function TemplateCard({ hrx, edit }: { hrx: Hrx; edit: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const base = defaultTemplate(ruleOf(hrx.settings, hrx.settings.contractTypes[0]?.id));
  const saved = hrx.settings.contractTemplate?.trim() ? hrx.settings.contractTemplate : "";
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(saved || base);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const put = (k: string) => { const el = area.current; const t = `{${k}}`; if (!el) return setText((x) => x + t); const a = el.selectionStart, b = el.selectionEnd; setText(text.slice(0, a) + t + text.slice(b)); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + t.length, a + t.length); }); };
  const save = async (v: string) => { setBusy(true); try { await saveSettings(db, hrx, { contractTemplate: v }); toast({ tone: "success", title: v ? "اتحفظ نموذج العقد" : "رجع النموذج الأصلي", description: "العقود الجديدة هتتكتب بيه. العقود القديمة: اضغط «اكتب النص من البيانات» على العقد." }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); } };
  const preview = () => { const m = hrx.visible.find((x) => hrx.isEmployee(x.id)) ?? hrx.visible[0]; if (!m) return; const d = { typeId: hrx.settings.contractTypes[0]?.id ?? "", start: hrx.today, end: addDays(hrx.today, 364), probationEnd: addDays(hrx.today, 90), salary: hrx.salaryOf(m.id) }; printContract(hrx, { id: "preview", name: m.name, memberId: m.id, data: { ...d, terms: contractFrom(contractInput(hrx, "", m.id, d, hrx.today), text) } } as unknown as HrDoc); };
  return (
    <Card>
      <CardHeader icon={<FileSignature />} title="نموذج العقد الأساسي" subtitle={saved ? "النموذج اللي عدلته الإدارة، وبيتكتب بيه كل عقد جديد." : "«عقد العمل 2026». كل عقد جديد بيتكتب بيه، وبيتملا من ملف الموظف لوحده."}
        action={<div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" icon={<Printer />} onClick={preview}>معاينة A4</Button><Button size="sm" variant={open ? "soft" : "secondary"} icon={<PenLine />} onClick={() => setOpen((x) => !x)}>{open ? "اقفل" : "عدّل النموذج"}</Button></div>} />
      {open ? (
        <div className="grid gap-3 px-5 pb-5">
          <div className="grid gap-1.5">
            <p className="text-[12.5px] font-semibold text-muted">خانات بتتملا لوحدها (دوس عشان تحطها مكان المؤشر):</p>
            <div className="flex flex-wrap gap-1.5">{TOKENS.map((t) => <button key={t.key} type="button" disabled={!edit} onClick={() => put(t.key)} className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] font-semibold hover:border-brass/60 hover:bg-brass-soft disabled:opacity-50" title={`{${t.key}}`}>{t.label}</button>)}</div>
          </div>
          <textarea ref={area} dir="rtl" disabled={!edit} value={text} onChange={(e) => setText(e.target.value)} rows={22} className="w-full rounded-xl border border-line bg-surface p-3 text-[14px] leading-7 outline-none focus:border-brass" />
          <p className="text-[12.5px] text-muted">سطر فاضي بين كل بند والتاني. السطر اللي بيبدأ بـ «البند» بيتطبع عنوان في النص.</p>
          {edit ? <div className="flex flex-wrap justify-end gap-2">
            {saved ? <Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm("ترجع لنموذج «عقد العمل 2026» الأصلي؟")) { setText(base); void save(""); } }}>رجّع الأصلي</Button> : null}
            <Button loading={busy} onClick={() => void save(text.trim() === base.trim() ? "" : text)}>حفظ النموذج</Button>
          </div> : null}
        </div>
      ) : null}
    </Card>
  );
}

export function ContractDialog({ hrx, row, renew, memberId, onClose }: { hrx: Hrx; row: HrDoc | null; renew?: HrDoc; memberId?: string; onClose: () => void }) {
  const old = renew ? dataOf<ContractData>(renew) : null;
  const start = old?.end ? addDays(old.end, 1) : hrx.today;
  const span = old?.end ? daysBetween(old.start, old.end) : 365;
  return (
    <DocDialog hrx={hrx} kind={K.contract} row={row} title={renew ? `تجديد عقد ${renew.name}` : row ? "تعديل عقد" : "عقد جديد"} onClose={onClose} size="xl"
      defaults={{ memberId: renew?.memberId ?? memberId ?? null, date: start, status: "active", typeId: old?.typeId ?? hrx.settings.contractTypes[0]?.id ?? "", start, end: old?.end ? addDays(start, span) : null, probationEnd: renew ? null : addDays(hrx.today, hrx.settings.probationDays), salary: old?.salary ?? 0, hours: old?.hours ?? 8, terms: old?.terms ?? "", renewedFrom: renew?.id ?? null }}
      check={(v) => (v.end && v.start && String(v.end) < String(v.start) ? "نهاية العقد قبل بدايته" : "")}
      after={async (_saved, _v, db) => { if (renew) await saveDoc(db, renew, { kind: K.contract, status: "renewed", data: {} }); }}
      fields={[
        { key: "memberId", label: "الموظف", type: "member", required: true },
        { key: "typeId", label: "نوع العقد", type: "select", required: true, options: hrx.settings.contractTypes.filter((t) => t.active !== false).map((t) => ({ value: t.id, label: t.name })) },
        { key: "start", label: "بداية العقد", type: "date", required: true },
        { key: "end", label: "نهاية العقد", type: "date", hint: "سيبها فاضية للعقد المفتوح" },
        { key: "probationEnd", label: "نهاية فترة التجربة", type: "date" },
        { key: "date", label: "تاريخ التوقيع", type: "date" },
        ...(hrx.may("hr.salary") || hrx.staff?.role === "owner" ? [{ key: "salary", label: "الأجر الشهري", type: "money" as const }] : []),
        { key: "hours", label: "ساعات العمل اليومية", type: "number" },
        { key: "status", label: "الحالة", type: "select", options: [{ value: "active", label: "ساري" }, { value: "renewed", label: "اتجدد" }, { value: "ended", label: "منتهي" }] },
        { key: "terms", label: "بنود العقد", type: "textarea" },
      ]} />
  );
}
