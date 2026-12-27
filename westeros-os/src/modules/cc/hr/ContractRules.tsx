/**
 * قواعد أنواع التعاقد (Mohammed 2026-12-12): لكل نوع (دائم، محدد المدة، يومية…) الساعات والراحة والإجازات والإضافي والتعويضات
 * وبنود زيادة. القيمة المخالفة لقانون العمل بتتحفظ عادي وبيظهر جنبها تنبيه أحمر.
 */
import { useDrafts } from "../Drafts";
import { useState } from "react";
import { AlertTriangle, Plus, Scale, Trash2 } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, IconButton, Input, Segmented, Switch, Textarea, useToast } from "@/ui";
import { activeOpts, lawIssues, newId, ruleOf, type ContractRule } from "./model";
import { saveSettings } from "./ops";
import type { Hrx } from "./useHrx";
import { err } from "./ui";

const NUMS: { key: keyof ContractRule; label: string; unit: string }[] = [
  { key: "hoursPerDay", label: "ساعات الشغل في اليوم", unit: "ساعة" },
  { key: "workDaysPerWeek", label: "أيام الشغل في الأسبوع", unit: "يوم" },
  { key: "offDays", label: "أيام الراحة", unit: "يوم" },
  { key: "annualFirst", label: "الإجازة السنوية أول سنة", unit: "يوم" },
  { key: "annualAfter", label: "الإجازة السنوية من السنة التانية", unit: "يوم" },
  { key: "annualSenior", label: "بعد 10 سنين أو سن 50", unit: "يوم" },
  { key: "casualDays", label: "الإجازة العارضة", unit: "يوم" },
  { key: "overtimeDay", label: "الإضافي النهاري", unit: "%" },
  { key: "overtimeNight", label: "الإضافي الليلي", unit: "%" },
  { key: "holidayPay", label: "أجر الأجازة الرسمية لو اشتغل", unit: "×" },
  { key: "probationDays", label: "فترة التجربة", unit: "يوم" },
  { key: "noticeDays", label: "مهلة الإخطار قبل الترك", unit: "يوم" },
];

export function ContractRules({ hrx, readOnly }: { hrx: Hrx; readOnly: boolean }) {
  const types = activeOpts(hrx.settings.contractTypes);
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const t = types.find((x) => x.id === typeId) ?? types[0];
  return (
    <Card>
      <CardHeader title="قواعد كل نوع تعاقد" subtitle="الساعات والراحة والإجازات والإضافي والتعويضات وبنود العقد. المخالف للقانون بيتحفظ وبيظهر جنبه تنبيه." icon={<Scale />} />
      <div className="grid gap-3 p-4 pt-0">
        {types.length ? <Segmented label="نوع التعاقد" value={t?.id ?? ""} onChange={setTypeId} options={types.map((x) => ({ value: x.id, label: x.name }))} /> : <p className="text-muted">ضيف أنواع العقود الأول.</p>}
        {t ? <RuleForm key={t.id + (hrx.settingsRow?.updatedAt ?? "")} hrx={hrx} typeId={t.id} readOnly={readOnly} /> : null}
      </div>
    </Card>
  );
}

function RuleForm({ hrx, typeId, readOnly }: { hrx: Hrx; typeId: string; readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const drafts = useDrafts();
  const [local, setR] = useState<ContractRule>(() => ruleOf(hrx.settings, typeId));
  // جوه الإعدادات التعديل بيروح المسودة على طول (Saqr 2026-12-27)
  const r = drafts ? ruleOf(hrx.settings, typeId) : local;
  const [busy, setBusy] = useState(false);
  const issues = lawIssues(r);
  const issueOf = (k: keyof ContractRule) => issues.find((i) => i.key === k)?.text;
  const set = (p: Partial<ContractRule>) => (drafts ? void saveSettings(db, hrx, { contractRules: { ...(hrx.settings.contractRules ?? {}), [typeId]: { ...r, ...p } } }) : setR((x) => ({ ...x, ...p })));
  const save = async () => {
    setBusy(true);
    try {
      await saveSettings(db, hrx, { contractRules: { ...(hrx.settings.contractRules ?? {}), [typeId]: r } });
      toast({ tone: issues.length ? "warn" : "success", title: "اتحفظت القواعد", description: issues.length ? `فيه ${issues.length} بند مخالف للقانون` : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3">
        <Segmented label="الأجر" value={r.pay} onChange={(v) => !readOnly && set({ pay: v })} options={[{ value: "monthly", label: "شهري" }, { value: "daily", label: "باليومية" }, { value: "hourly", label: "بالساعة" }]} />
        <Segmented label="الراحة" value={r.offMode} onChange={(v) => !readOnly && set({ offMode: v })} options={[{ value: "monthly", label: "رصيد في الشهر يوزعه الموظف" }, { value: "weekly", label: "أيام ثابتة كل أسبوع" }]} />
      </div>
      {issues.length ? <Badge tone="danger" icon={<AlertTriangle />}>{issues.length} بند مخالف لقانون العمل 14 لسنة 2025</Badge> : <Badge tone="ok">متوافق مع قانون العمل</Badge>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NUMS.map((n) => {
          const bad = issueOf(n.key);
          const label = n.key === "offDays" ? (r.offMode === "monthly" ? "أيام الراحة في الشهر" : "أيام الراحة في الأسبوع") : n.label;
          return (
            <div key={n.key} className="grid gap-1">
              <Input label={`${label} (${n.unit})`} inputMode="decimal" dir="ltr" className="num" disabled={readOnly} value={String(r[n.key] as number)} onChange={(e) => set({ [n.key]: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 } as Partial<ContractRule>)} />
              {bad ? <span className="text-[12px] text-danger"><AlertTriangle className="inline size-3.5" /> {bad}</span> : null}
            </div>
          );
        })}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1">
          <Switch checked={r.insurance} disabled={readOnly} onChange={(v) => set({ insurance: v })} label="تأمينات اجتماعية" />
          {issueOf("insurance") ? <span className="text-[12px] text-danger"><AlertTriangle className="inline size-3.5" /> {issueOf("insurance")}</span> : null}
        </div>
        <Switch checked={r.doubleShiftCover} disabled={readOnly} onChange={(v) => set({ doubleShiftCover: v })} label="يقدر يغطي شيفتين ورا بعض لو زميله في إجازة معتمدة" />
      </div>
      <div className="grid gap-2">
        <div className="flex items-center justify-between"><b className="text-[14px]">بنود زيادة في العقد</b>{readOnly ? null : <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => set({ clauses: [...r.clauses, { id: newId(), title: "", text: "" }] })}>بند</Button>}</div>
        {r.clauses.map((c, i) => (
          <div key={c.id} className="grid gap-2 rounded-xl border border-line p-3">
            <div className="flex gap-2"><Input label="عنوان البند" disabled={readOnly} value={c.title} onChange={(e) => set({ clauses: r.clauses.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />{readOnly ? null : <IconButton label="شيل" onClick={() => set({ clauses: r.clauses.filter((_, j) => j !== i) })}><Trash2 /></IconButton>}</div>
            <Textarea label="نص البند" disabled={readOnly} value={c.text} onChange={(e) => set({ clauses: r.clauses.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
          </div>
        ))}
      </div>
      {readOnly || drafts ? null : <div className="flex justify-end"><Button loading={busy} onClick={() => void save()}>حفظ قواعد النوع ده</Button></div>}
    </div>
  );
}
