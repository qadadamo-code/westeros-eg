/**
 * كشوف الرواتب (Mohammed 2026-12-12 18:53): الموارد البشرية بتجهز الكشف بحوافزه وخصوماته وتعديلاته (إضافة وتعديل وحذف)،
 * تبعته للإدارة، الإدارة توافق أو ترجّعه بملاحظة، وبعد الموافقة بيظهر في الحسابات «جاهز للصرف»، والمحاسب يحدد حالة صرف كل موظف،
 * والموظف يوقّع على الاستلام من قسيمته في صفحته.
 */
import { useMemo, useState } from "react";
import { Check, FilePlus2, Pencil, Send, Trash2, Undo2, Wallet } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, Table, Textarea, useToast } from "@/ui";
import { listsOf } from "../lib";
import { memberCan } from "../perms";
import { useArea } from "../useAccess";
import { PayrollEditor } from "../finance/Payroll";
import { advanceBalances, approvePayroll, cancelPayroll, EMPLOYEE, netOf, PAYROLL, PAYROLL_STATUS, payrollOf, payrollState, returnPayroll, submitPayroll } from "../finance/payroll";
import { useActor } from "../finance/perms";
import { useFinance } from "../finance/useFinance";
import { K, dataOf, type PayslipData } from "./model";
import { publishPayslips } from "./ops";
import { useHrx } from "./useHrx";
import { err, money } from "./ui";

/** مين يوافق على الكشف: المالك والأدمن، والمدير اللي معاه صلاحية موافقات الموارد البشرية */
export function useCanApprovePayroll() {
  const { staff } = useSession();
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  return !!staff && (staff.role === "owner" || staff.role === "admin" || (staff.role === "manager" && memberCan(staff, lists, "hr.approve")));
}

export default function Payslips() {
  const hrx = useHrx();
  const fin = useFinance();
  const db = useDb();
  const actor = useActor();
  const { toast } = useToast();
  const rights = useArea();
  const approver = useCanApprovePayroll();
  const docs = useLive("finDocs").data;
  const runs = useMemo(() => docs.filter((d) => d.kind === PAYROLL && d.status !== "cancelled").sort((a, b) => payrollOf(b).month.localeCompare(payrollOf(a).month) || Number(b.code) - Number(a.code)), [docs]);
  const staff = useMemo(() => docs.filter((d) => d.kind === EMPLOYEE).sort((a, b) => a.name.localeCompare(b.name, "ar")), [docs]);
  const advances = useMemo(() => advanceBalances(staff, fin.entries), [staff, fin.entries]);
  const slips = hrx.by(K.payslip);
  const acks = hrx.by(K.ack);
  const [edit, setEdit] = useState<FinDoc | "new" | null>(null);
  const [back, setBack] = useState<FinDoc | null>(null);
  const [del, setDel] = useState<FinDoc | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const linked = new Set([...hrx.fileRows.values()].map((r) => (r.data as { finEmployeeId?: string }).finEmployeeId).filter(Boolean));
  const act = async (id: string, f: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try { await f(); toast({ tone: "success", title: ok }); } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e), duration: 9000 }); } finally { setBusy(null); }
  };
  const signed = (d: FinDoc) => { const mine = slips.filter((s) => dataOf<PayslipData>(s).payrollId === d.id); return mine.filter((s) => acks.some((a) => (a.data as { payslipId?: string }).payslipId === s.id)).length; };
  // اللي في الكشف بيكون موظف رواتب: النشطين، والموجودين في الكشف وهو بيتعدل
  const staffFor = (row: FinDoc | null) => { const inRow = new Set(row ? payrollOf(row).lines.map((l) => l.employeeId) : []); return staff.filter((d) => d.status === "active" || inRow.has(d.id)); };
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader icon={<Wallet />} title="كشوف الرواتب"
          subtitle="جهّز كشف الشهر بالحوافز والخصومات والتعديلات، وابعته للإدارة. بعد الموافقة بيظهر في الحسابات «جاهز للصرف»، والمحاسب يحدد صرف كل موظف، والموظف يوقّع على الاستلام من صفحته."
          action={rights.add ? <Button icon={<FilePlus2 />} disabled={!staff.length} onClick={() => setEdit("new")}>كشف جديد</Button> : null} />
        <Table rows={runs} rowKey={(d) => d.id} empty={<EmptyState compact icon={<Wallet />} title={staff.length ? "مفيش كشوف رواتب لسه" : "مفيش موظفين رواتب لسه"} body={staff.length ? "ابدأ بـ «كشف جديد»." : "اربط كل موظف بموظف الرواتب من ملفه، أو ضيفه من الحسابات ← الرواتب."} />}
          columns={[
            { key: "m", header: "الشهر", cell: (d) => <span className="font-semibold">{payrollOf(d).month.split("-").reverse().join("/")}</span> },
            { key: "n", header: "الموظفين", cell: (d) => { const l = payrollOf(d).lines; return `${l.length} (${l.filter((x) => linked.has(x.employeeId)).length} مربوط)`; } },
            { key: "net", header: "الصافي", align: "end", cell: (d) => money(hrx, payrollOf(d).lines.reduce((a, l) => a + netOf(l), 0)) },
            { key: "s", header: "الحالة", cell: (d) => { const st = PAYROLL_STATUS[payrollState(d)] ?? PAYROLL_STATUS.posted; const r = payrollOf(d).returned; return <div className="grid gap-0.5"><Badge size="sm" tone={st.tone}>{st.text}</Badge>{d.status === "draft" && r ? <span className="text-[12px] text-warn">رجّعته الإدارة: {r.note || "من غير ملاحظة"}</span> : null}</div>; } },
            { key: "sig", header: "وقّعوا", cell: (d) => (["posted", "paid"].includes(d.status) ? `${signed(d)} من ${payrollOf(d).lines.filter((x) => linked.has(x.employeeId)).length}` : "—") },
            { key: "a", header: "", align: "end", cell: (d) => (
              <div className="flex flex-wrap justify-end gap-1.5">
                {d.status === "draft" && rights.edit ? <Button size="sm" variant="outline" icon={<Pencil />} onClick={() => setEdit(d)}>تعديل</Button> : null}
                {d.status === "draft" && rights.edit ? <Button size="sm" icon={<Send />} loading={busy === d.id} onClick={() => act(d.id, () => submitPayroll(db, d.id, actor), "اتبعت للإدارة")}>ابعت للإدارة</Button> : null}
                {d.status === "review" && approver ? <Button size="sm" icon={<Check />} loading={busy === d.id} onClick={() => act(d.id, async () => { const ok = await approvePayroll(db, d.id, actor); await publishPayslips(db, hrx, ok); }, "اتوافق: الكشف بقى جاهز للصرف في الحسابات")}>موافقة</Button> : null}
                {d.status === "review" && approver ? <Button size="sm" variant="outline" icon={<Undo2 />} onClick={() => setBack(d)}>رجّعه</Button> : null}
                {d.status === "review" && !approver ? <span className="text-[12.5px] text-muted">مستني الإدارة</span> : null}
                {(d.status === "draft" || d.status === "review") && rights.delete ? <Button size="sm" variant="ghost" className="text-danger" icon={<Trash2 />} aria-label="حذف" onClick={() => setDel(d)} /> : null}
              </div>
            ) },
          ]} />
      </Card>
      {edit ? <PayrollEditor staff={staffFor(edit === "new" ? null : edit)} runs={runs} advances={advances} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} /> : null}
      {back ? <ReturnDialog doc={back} onClose={() => setBack(null)} /> : null}
      {del ? (
        <Dialog open onClose={() => setDel(null)} size="sm" title={`حذف ${del.name}؟`} description="الكشف لسه ما اتوافقش عليه، فمفيش قيود هتتأثر."
          footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDel(null)}>إلغاء</Button><Button variant="danger" loading={busy === del.id} onClick={() => act(del.id, async () => { await cancelPayroll(db, del.id, actor, hrx.today); setDel(null); }, "اتحذف الكشف")}>حذف</Button></div>}>
          {null}
        </Dialog>
      ) : null}
    </div>
  );
}

function ReturnDialog({ doc, onClose }: { doc: FinDoc; onClose: () => void }) {
  const db = useDb();
  const actor = useActor();
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onClose} size="sm" title={`رجّع ${doc.name} للموارد البشرية`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={async () => { setBusy(true); try { await returnPayroll(db, doc.id, note, actor); toast({ tone: "success", title: "اترجع للموارد البشرية" }); onClose(); } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); } }}>رجّعه</Button></div>}>
      <Textarea label="المطلوب تعديله" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: خصم التأخير بتاع أحمد مش مظبوط" />
    </Dialog>
  );
}
