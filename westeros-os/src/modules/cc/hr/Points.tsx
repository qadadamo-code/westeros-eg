/**
 * النقاط والمكافآت (Mohammed وافق 2026-12-12): ترتيب الشهر والمستوى والمكافأة وموظف الشهر، حركات يدوية بسبب،
 * الاعتراضات، القواعد (كلها بتتعدل وأي تعديل بيوصل للموظفين)، وقفل الشهر اللي بينزّل المكافآت على الرواتب.
 */
import { useMemo, useState } from "react";
import { Award, Check, Lock, MessageSquareWarning, Plus, Save, Star, Undo2, X } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, Input, Segmented, Select, StatTile, Switch, Table, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { useActor } from "../finance/perms";
import { saveMove, cancelMove } from "../finance/staffMoves";
import { major } from "@/lib/money";
import { K, dataOf, type Penalty } from "./model";
import { ACTION_LABEL } from "./model";
import { LEVEL, MANUAL_PRESETS, pointsLines, pointsRulesOf, type PointLine, type PointsRules } from "./points";
import { saveDoc, saveWithNotice } from "./ops";
import { usePoints, type PersonPoints } from "./usePoints";
import { useHrx, type Hrx } from "./useHrx";
import { err, MemberSelect, Sel } from "./ui";

export default function Points() {
  const rights = useArea();
  const [tab, setTab] = useState<"month" | "objections" | "rules">("month");
  return (
    <div className="grid gap-4">
      <Segmented label="النقاط" value={tab} onChange={setTab} options={[{ value: "month", label: "نقاط الشهر" }, { value: "objections", label: "الاعتراضات" }, { value: "rules", label: "القواعد" }]} />
      {tab === "month" ? <MonthView canEdit={rights.edit} /> : tab === "objections" ? <Objections canEdit={rights.edit} /> : <Rules readOnly={!rights.edit} />}
    </div>
  );
}

interface CloseData { month: string; rows: { memberId: string; total: number; cash: number; moveId: string | null }[]; eotm: string | null; eotmMoveId: string | null; by: string }
export const closeOf = (hrx: Hrx, month: string) => hrx.by(K.pointsClose).find((d) => d.status !== "cancelled" && dataOf<CloseData>(d).month === month) ?? null;
const sign = (n: number) => (n > 0 ? `+${n}` : String(n));

function MonthView({ canEdit }: { canEdit: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const actor = useActor();
  const { toast } = useToast();
  const [month, setMonth] = useState(hrx.today.slice(0, 7));
  const { rows, eotm, rules } = usePoints(hrx, month);
  const [open, setOpen] = useState<PersonPoints | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const closed = closeOf(hrx, month);
  const gift = rules.reward === "gift";
  const cashTotal = rows.reduce((a, r) => a + r.m.cash, 0) + (eotm ? rules.eotmBonus : 0);
  const close = async () => {
    if (!window.confirm(gift ? `هتقفل نقاط ${month}: كل موظف هيتضاف لرصيده النقاط اللي فوق البداية، ويقدر يحوّلها لكارت هدية. أكمل؟` : `هتنزل مكافآت ${month} على الرواتب (${cashTotal} ج.م). أكمل؟`)) return;
    setBusy(true);
    try {
      const mm = month.split("-").reverse().join("/");
      const out: CloseData["rows"] = [];
      const unlinked: string[] = [];
      for (const r of rows) {
        const fin = hrx.fileOfMember(r.memberId).finEmployeeId;
        let moveId: string | null = null;
        // كروت الهدايا: النقاط اللي فوق البداية بتدخل رصيده (اللي تحت الاختبار حسب الإعداد)، ومفيش حاجة على المرتب
        if (gift) {
          const pts = r.eligible ? Math.max(0, r.m.total - rules.start) : 0;
          if (pts > 0) moveId = (await saveDoc(db, null, { kind: K.pointsBank, memberId: r.memberId, name: `نقاط ${mm}`, date: hrx.today, status: "active", data: { month, pts, total: r.m.total } })).id;
        } else if (r.m.cash > 0) {
          if (!fin) unlinked.push(hrx.name(r.memberId));
          else moveId = (await saveMove(db, { type: "bonus", employeeId: fin, date: hrx.today, amount: major(r.m.cash), month, memo: `مكافأة النقاط ${mm}: ${r.m.total} نقطة` }, actor)).id;
        }
        out.push({ memberId: r.memberId, total: r.m.total, cash: r.m.cash, moveId });
      }
      let eotmMoveId: string | null = null;
      const fin = eotm ? hrx.fileOfMember(eotm).finEmployeeId : null;
      if (eotm && rules.eotmBonus > 0 && fin) eotmMoveId = (await saveMove(db, { type: "bonus", employeeId: fin, date: hrx.today, amount: major(rules.eotmBonus), month, memo: `موظف الشهر ${mm}` }, actor)).id;
      await saveDoc(db, null, { kind: K.pointsClose, name: `قفل نقاط ${mm}`, date: hrx.today, status: "active", data: { month, rows: out, eotm, eotmMoveId, by: hrx.staff?.name ?? "" } satisfies CloseData as unknown as Record<string, unknown> });
      toast({ tone: unlinked.length ? "warn" : "success", title: gift ? "الشهر اتقفل والنقاط دخلت رصيد الموظفين" : "الشهر اتقفل والمكافآت نزلت على الرواتب", description: unlinked.length ? `مش مربوطين بالرواتب: ${unlinked.join("، ")}` : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const reopen = async () => {
    if (!closed) return;
    setBusy(true);
    try {
      const d = dataOf<CloseData>(closed);
      for (const r of d.rows) if (r.moveId) {
        const bank = hrx.by(K.pointsBank).find((b) => b.id === r.moveId);
        if (bank) await db.update("hrDocs", bank.id, { status: "cancelled" });
        else await cancelMove(db, r.moveId, actor, hrx.today);
      }
      if (d.eotmMoveId) await cancelMove(db, d.eotmMoveId, actor, hrx.today);
      await db.update("hrDocs", closed.id, { status: "cancelled" });
      toast({ tone: "success", title: "الشهر اتفتح تاني والمكافآت اتلغت" });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const counts = rows.reduce((a, r) => ({ ...a, [r.m.level]: (a[r.m.level] ?? 0) + 1 }), {} as Record<string, number>);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <Input label="الشهر" type="month" dir="ltr" wrapClassName="w-44" value={month} max={hrx.today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <span className="flex-1" />
        {canEdit ? <Button variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>حركة يدوية</Button> : null}
        {canEdit ? (closed ? <Button variant="ghost" icon={<Undo2 />} disabled={busy} onClick={reopen}>افتح الشهر تاني</Button> : <Button icon={<Lock />} disabled={busy || !rows.length} onClick={close}>اقفل الشهر ونزّل المكافآت</Button>) : null}
      </div>
      {closed ? <p className="text-[13px] text-muted">الشهر ده اتقفل والمكافآت نزلت. أي حركة جديدة مش هتدخل الراتب إلا لو فتحته وقفلته تاني.</p> : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile index={0} tone="brass" icon={<Star />} label="موظف الشهر" help="صاحب أعلى نقاط في الشهر من غير أي جزاء." value={eotm ? hrx.name(eotm) : "—"} sub={eotm ? `${rules.eotmBonus} ج.م` : "مفيش حد من غير جزاء"} />
        <StatTile index={1} tone="primary" icon={<Award />} label="ذهبي / فضي" value={`${counts.gold ?? 0} / ${counts.silver ?? 0}`} />
        <StatTile index={2} tone="danger" icon={<MessageSquareWarning />} label="محتاج متابعة" value={counts.watch ?? 0} />
        <StatTile index={3} tone="info" icon={<Award />} label="مكافآت الشهر" help="مجموع المكافآت النقدية لمستويات النقاط (ذهبي، فضي...) + مكافأة موظف الشهر." value={`${cashTotal} ج.م`} />
      </div>
      <Card>
        <CardHeader icon={<Award />} title="ترتيب الشهر" subtitle={`البداية ${rules.start} نقطة. كل نقطة فوقها = ${rules.pointValue} ج.م. اضغط على الموظف تشوف حركاته.`} />
        <Table rows={rows} rowKey={(r) => r.memberId} onRowClick={setOpen} empty="مفيش موظفين."
          columns={[
            { key: "i", header: "#", width: "3rem", cell: (r) => rows.indexOf(r) + 1 },
            { key: "n", header: "الموظف", cell: (r) => <span className="font-semibold">{hrx.name(r.memberId)}{r.memberId === eotm ? " ⭐" : ""}</span> },
            { key: "t", header: "النقاط", align: "center", cell: (r) => <b className="tabular-nums">{r.m.total}</b> },
            { key: "l", header: "المستوى", cell: (r) => <Badge size="sm" tone={LEVEL[r.m.level].tone}>{LEVEL[r.m.level].label}</Badge> },
            { key: "c", header: "المكافأة", cell: (r) => (r.eligible ? (r.m.cash ? `${r.m.cash} ج.م` : <span className="text-muted">—</span>) : <span className="text-[12.5px] text-muted">تحت الاختبار</span>) },
          ]} />
      </Card>
      {open ? <LinesDialog hrx={hrx} p={open} onClose={() => setOpen(null)} canEdit={canEdit} /> : null}
      {adding ? <ManualDialog hrx={hrx} rules={rules} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

export function PointLines({ lines, start, onObject }: { lines: PointLine[]; start: number; onObject?: (l: PointLine) => void }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-[13.5px]"><span>بداية الشهر</span><span className="flex-1" /><b className="tabular-nums">{start}</b></div>
      {lines.map((l) => (
        <div key={l.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[13.5px]">
          <span className="w-20 shrink-0 tabular-nums text-muted">{l.date.split("-").reverse().join("/").slice(0, 5)}</span>
          <span>{l.label}</span>
          {!l.auto ? <Badge size="sm" tone="neutral">يدوي</Badge> : null}
          <span className="flex-1" />
          {onObject && l.pts < 0 ? <Button size="sm" variant="ghost" onClick={() => onObject(l)}>اعتراض</Button> : null}
          <b className={`tabular-nums ${l.pts < 0 ? "text-danger" : "text-ok"}`} dir="ltr">{sign(l.pts)}</b>
        </div>
      ))}
    </div>
  );
}

function LinesDialog({ hrx, p, onClose, canEdit }: { hrx: Hrx; p: PersonPoints; onClose: () => void; canEdit: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const rules = pointsRulesOf(hrx.settings.points);
  const remove = async (l: PointLine) => { if (!l.ref) return; try { await db.update("hrDocs", l.ref, { status: "cancelled" }); toast({ tone: "success", title: "الحركة اتلغت" }); } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } };
  const manual = p.m.lines.filter((l) => !l.auto);
  return (
    <Dialog open onClose={onClose} size="lg" title={`${hrx.name(p.memberId)}: ${p.m.total} نقطة`} description={`${LEVEL[p.m.level].label}${p.eligible ? ` · مكافأة ${p.m.cash} ج.م` : " · تحت الاختبار: نقاط من غير فلوس"}`}>
      <PointLines lines={p.m.lines} start={rules.start} />
      {canEdit && manual.length ? (
        <div className="mt-3 grid gap-1">
          <p className="text-[13px] font-semibold">إلغاء حركة يدوية</p>
          {manual.map((l) => <div key={l.key} className="flex items-center gap-2 text-[13px]"><span>{l.label} ({sign(l.pts)})</span><Button size="sm" variant="ghost" icon={<X />} onClick={() => remove(l)}>إلغاء</Button></div>)}
        </div>
      ) : null}
    </Dialog>
  );
}

function ManualDialog({ hrx, rules, onClose }: { hrx: Hrx; rules: PointsRules; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const presets = MANUAL_PRESETS(rules);
  const [v, setV] = useState({ memberId: "", preset: presets[0].key, pts: String(presets[0].pts), reason: presets[0].label, date: hrx.today });
  const save = async () => {
    const pts = Math.round(Number(v.pts) || 0);
    if (!v.memberId || !pts || !v.reason.trim()) return toast({ tone: "error", title: "اختار الموظف واكتب النقاط والسبب" });
    try {
      await saveDoc(db, null, { kind: K.points, memberId: v.memberId, name: v.reason.trim(), date: v.date, status: "active", branchId: hrx.memberById.get(v.memberId)?.branchIds[0] ?? null, data: { pts, by: hrx.staff?.name ?? "" } });
      toast({ tone: "success", title: "اتسجلت" });
      onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  return (
    <Dialog open onClose={onClose} title="حركة نقاط يدوية" footer={<><Button variant="ghost" onClick={onClose}>رجوع</Button><Button onClick={save}>سجّل</Button></>}>
      <div className="grid gap-3">
        <MemberSelect hrx={hrx} value={v.memberId} onChange={(x) => setV({ ...v, memberId: x })} />
        <Sel label="السبب" value={v.preset} onChange={(k) => { const p = presets.find((x) => x.key === k)!; setV({ ...v, preset: k, pts: String(p.pts || ""), reason: k === "other" ? "" : p.label }); }} options={presets.map((p) => ({ value: p.key, label: p.pts ? `${p.label} (${sign(p.pts)})` : p.label }))} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="النقاط (بالسالب للخصم)" dir="ltr" inputMode="numeric" value={v.pts} onChange={(e) => setV({ ...v, pts: e.target.value })} />
          <Input label="التاريخ" type="date" dir="ltr" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </div>
        <Input label="الوصف" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
      </div>
    </Dialog>
  );
}

interface Objection { objection: { key: string; label: string; pts: number; month: string; date: string }; text: string; decision?: "accepted" | "rejected"; decidedBy?: string }

function Objections({ canEdit }: { canEdit: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const rows = useMemo(() => hrx.by(K.ack).filter((a) => (a.data as Partial<Objection>).objection).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")), [hrx]);
  const decide = async (a: HrDoc, ok: boolean) => {
    const d = a.data as unknown as Objection;
    try {
      if (ok) await saveDoc(db, null, { kind: K.points, memberId: a.memberId, name: `اعتراض مقبول: ${d.objection.label}`, date: d.objection.date, status: "active", branchId: a.branchId, data: { pts: -d.objection.pts, by: hrx.staff?.name ?? "" } });
      await db.update("hrDocs", a.id, { data: { ...a.data, decision: ok ? "accepted" : "rejected", decidedBy: hrx.staff?.name ?? "" } });
      toast({ tone: "success", title: ok ? "الاعتراض اتقبل والنقاط رجعت" : "الاعتراض اترفض" });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  return (
    <Card>
      <CardHeader icon={<MessageSquareWarning />} title="اعتراضات الموظفين على الخصم" />
      <Table rows={rows} rowKey={(r) => r.id} empty="مفيش اعتراضات."
        columns={[
          { key: "n", header: "الموظف", cell: (a) => hrx.name(a.memberId) },
          { key: "o", header: "على", cell: (a) => { const d = a.data as unknown as Objection; return <span className="grid"><span>{d.objection.label} ({sign(d.objection.pts)})</span><span className="text-[12.5px] text-muted">{d.text}</span></span>; } },
          { key: "s", header: "الحالة", align: "end", cell: (a) => { const d = a.data as unknown as Objection; return d.decision ? <Badge size="sm" tone={d.decision === "accepted" ? "ok" : "danger"}>{d.decision === "accepted" ? "اتقبل" : "اترفض"}</Badge> : canEdit ? <span className="flex gap-1"><Button size="sm" icon={<Check />} onClick={() => decide(a, true)}>قبول</Button><Button size="sm" variant="ghost" icon={<X />} onClick={() => decide(a, false)}>رفض</Button></span> : <Badge size="sm" tone="warn">مستني</Badge>; } },
        ]} />
    </Card>
  );
}

function Rules({ readOnly }: { readOnly: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const [r, setR] = useState<PointsRules>(() => pointsRulesOf(hrx.settings.points));
  const [busy, setBusy] = useState(false);
  const num = (v: string) => Number(v.replace(",", ".")) || 0;
  const save = async () => {
    setBusy(true);
    try {
      const lines = pointsLines(r).filter((l) => !pointsLines(pointsRulesOf(hrx.settings.points)).includes(l));
      await saveWithNotice(db, hrx, { points: r }, "تعديل في نظام النقاط والمكافآت", lines);
      toast({ tone: "success", title: "اتحفظ", description: lines.length ? "الموظفين هيوصلهم تنبيه، واللائحة اتحدثت." : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const f = (k: Exclude<keyof PointsRules, "violation" | "probationCash" | "reward">, label: string) => <Input key={k} label={label} dir="ltr" inputMode="decimal" disabled={readOnly} value={String(r[k])} onChange={(e) => setR({ ...r, [k]: num(e.target.value) })} />;
  return (
    <div className="grid gap-4">
      <div className="sf-masonry">
        <Card>
          <CardHeader title="بتزيد" />
          <div className="px-5 pb-5 grid gap-3 sm:grid-cols-2">{f("start", "بداية الشهر")}{f("cleanMonth", "شهر من غير تأخير ولا غياب")}{f("task", "كل مهمة خلصت")}{f("cover", "تغطية شيفت زميل")}{f("targetDay", "يوم حقق التارجت")}{f("kudos", "إشادة")}{f("evalPer10", "التقييم: كل 10%")}</div>
        </Card>
        <Card>
          <CardHeader title="بتقل (اكتبها بالسالب)" />
          <div className="px-5 pb-5 grid gap-3 sm:grid-cols-2">
            {f("late", "كل تأخير")}{f("absent", "غياب من غير إذن")}{f("missedTask", "مهمة اتسابت")}{f("complaint", "شكوى عميل")}{f("custody", "عهدة اتحسبت عليه")}
            {(Object.keys(r.violation) as Penalty["action"][]).map((a) => <Input key={a} label={`مخالفة: ${ACTION_LABEL[a]}`} dir="ltr" inputMode="decimal" disabled={readOnly} value={String(r.violation[a])} onChange={(e) => setR({ ...r, violation: { ...r.violation, [a]: num(e.target.value) } })} />)}
          </div>
        </Card>
        <Card>
          <CardHeader title="المستويات والمكافآت" />
          <div className="px-5 pb-5 grid gap-3 sm:grid-cols-2">
            {f("gold", "ذهبي من")}{f("silver", "فضي من")}{f("normal", "عادي من")}{f("pointValue", "جنيه لكل نقطة")}{r.reward === "gift" ? f("redeemMin", "أقل رصيد يتحوّل لكارت هدية") : null}{f("eotmBonus", "مكافأة موظف الشهر (ج)")}{f("objectionHours", "الاعتراض خلال (ساعة)")}
            <div className="sm:col-span-2"><Select label="المكافأة بتتصرف إزاي" value={r.reward} disabled={readOnly} onChange={(e) => setR({ ...r, reward: e.target.value as PointsRules["reward"] })} options={[{ value: "gift", label: "الموظف يحوّل نقاطه لكارت هدية من الكاشير" }, { value: "salary", label: "على المرتب آخر الشهر" }]} /></div>
            <div className="sm:col-span-2"><Switch checked={r.probationCash} disabled={readOnly} onChange={(v) => setR({ ...r, probationCash: v })} label="اللي تحت الاختبار ياخد فلوس النقاط" /></div>
          </div>
        </Card>
      </div>
      {!readOnly ? <Button icon={<Save />} className="w-fit" disabled={busy} onClick={save}>احفظ وبلّغ الموظفين</Button> : null}
    </div>
  );
}
