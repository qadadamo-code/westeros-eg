/**
 * التارجت والـ upsell للكاشير (Mohammed 2026-12-12): خطط موسمية، لكل خطة كاشيرية وطريقة (يدوي/تلقائي/مقترح)،
 * أصناف بكميات، حافز يوم التارجت و% upsell، والنتيجة بتتحسب من فواتير الكاشير لايف، وقفل الشهر بينزّل الحوافز على الرواتب
 * ونقاط «يوم تارجت» على النقاط.
 */
import { useMemo, useState } from "react";
import { Check, Lock, Pencil, Plus, Target, Trash2, Undo2 } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import { useDb, useLive } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, IconButton, Input, Segmented, Select, Switch, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { useActor } from "../finance/perms";
import { cancelMove, saveMove } from "../finance/staffMoves";
import { fmt, fromText, toText } from "../finance/ui";
import { K, dataOf } from "./model";
import { pointsRulesOf } from "./points";
import { saveDoc } from "./ops";
import { useHrx, type Hrx } from "./useHrx";
import { dmy, err } from "./ui";
import { addMonths, dailyStats, MODE_LABEL, monthTarget, newPlan, planProblem, type PersonTarget, type TargetMode, type TargetPlan } from "./targets";

export const TARGET = "target";
export const TARGET_CLOSE = "targetclose";
interface CloseData { month: string; planId: string; rows: { memberId: string; bonus: number; upsell: number; hits: number; moveId: string | null; pointIds: string[] }[]; by: string }

const minus28 = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 28 * 86_400_000).toISOString().slice(0, 10);
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);

export default function Targets() {
  const hrx = useHrx();
  const rights = useArea();
  const plans = hrx.by(TARGET).filter((d) => d.status !== "cancelled").sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const [pick, setPick] = useState("");
  const [edit, setEdit] = useState<HrDoc | "new" | null>(null);
  const doc = plans.find((p) => p.id === pick) ?? plans.find((p) => dataOf<TargetPlan>(p).active && dataOf<TargetPlan>(p).from <= hrx.today && dataOf<TargetPlan>(p).to >= hrx.today) ?? plans[0] ?? null;
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<Target />} title="خطط التارجت" subtitle="التارجت بيتغير حسب الموسم: اعمل خطة لكل فترة، واختار الكاشيرية وطريقة التارجت والأصناف والحافز."
          action={rights.add ? <Button size="sm" icon={<Plus />} onClick={() => setEdit("new")}>خطة جديدة</Button> : null} />
        {plans.length ? (
          <div className="flex flex-wrap gap-2 px-5 pb-5">
            {plans.map((p) => { const x = dataOf<TargetPlan>(p); const on = doc?.id === p.id; return (
              <button key={p.id} type="button" onClick={() => setPick(p.id)} className={cn("grid min-w-48 gap-0.5 rounded-2xl border px-4 py-2.5 text-start transition", on ? "border-brand bg-brand/10" : "border-line bg-surface hover:border-brand/60")}>
                <span className="flex items-center gap-2 font-bold">{x.name}{!x.active ? <Badge size="sm" tone="neutral">موقوفة</Badge> : x.to < hrx.today ? <Badge size="sm" tone="neutral">خلصت</Badge> : x.from > hrx.today ? <Badge size="sm" tone="info">لسه</Badge> : <Badge size="sm" tone="ok">شغالة</Badge>}</span>
                <span className="text-[12.5px] text-muted">{dmy(x.from)} ← {dmy(x.to)} · {MODE_LABEL[x.mode]} · {x.memberIds.length} كاشير</span>
              </button>
            ); })}
          </div>
        ) : <EmptyState compact icon={<Target />} title="لسه مفيش خطط" body="ابدأ بخطة للموسم ده: الكاشيرية، التارجت اليومي أو المقترح من مبيعاتهم، والحافز." />}
      </Card>
      {doc ? <PlanView key={doc.id} hrx={hrx} doc={doc} canEdit={rights.edit} onEdit={() => setEdit(doc)} /> : null}
      {edit ? <PlanDialog hrx={hrx} doc={edit === "new" ? null : edit} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function PlanView({ hrx, doc, canEdit, onEdit }: { hrx: Hrx; doc: HrDoc; canEdit: boolean; onEdit: () => void }) {
  const db = useDb();
  const actor = useActor();
  const { toast } = useToast();
  const p = dataOf<TargetPlan>(doc);
  const [month, setMonth] = useState((hrx.today < p.to ? hrx.today : p.to).slice(0, 7));
  const from = minus28(p.from < `${month}-01` ? p.from : `${month}-01`);
  const to = nextDay(`${month}-31` > p.to ? p.to : `${month}-31`);
  const receipts = useLive("receipts", { gte: { issuedAt: from }, lte: { issuedAt: to } }).data;
  const stats = useMemo(() => dailyStats(receipts), [receipts]);
  const rows = useMemo(() => p.memberIds.map((id) => monthTarget(p, id, stats, month, hrx.profileBy.get(id)?.hireDate ?? null)), [p, stats, month, hrx]);
  const [open, setOpen] = useState<PersonTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const closed = hrx.by(TARGET_CLOSE).find((d) => d.status !== "cancelled" && dataOf<CloseData>(d).planId === doc.id && dataOf<CloseData>(d).month === month) ?? null;
  const total = rows.reduce((a, r) => a + r.bonus + r.upsell, 0);
  const approve = async (memberId: string, v: number) => {
    try { await saveDoc(db, doc, { kind: TARGET, data: { ...p, approved: { ...(p.approved ?? {}), [memberId]: v } } as unknown as Record<string, unknown> }); toast({ tone: "success", title: "اتعتمد التارجت" }); }
    catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  const close = async () => {
    if (!window.confirm(`هتقفل تارجت ${month}: الحوافز (${fmt(total)} ج.م) هتنزل على الرواتب، وكل يوم تارجت هياخد نقاطه. أكمل؟`)) return;
    setBusy(true);
    try {
      const mm = month.split("-").reverse().join("/");
      const pts = pointsRulesOf(hrx.settings.points).targetDay;
      const out: CloseData["rows"] = [];
      const unlinked: string[] = [];
      for (const r of rows) {
        const fin = hrx.fileOfMember(r.memberId).finEmployeeId;
        let moveId: string | null = null;
        const amount = r.bonus + r.upsell;
        if (amount > 0) { if (!fin) unlinked.push(hrx.name(r.memberId)); else moveId = (await saveMove(db, { type: "bonus", employeeId: fin, date: hrx.today, amount, month, memo: `حافز التارجت ${mm} (${p.name}): ${r.hits} يوم${r.upsell ? ` + upsell ${fmt(r.upsell)}` : ""}` }, actor)).id; }
        const pointIds: string[] = [];
        if (pts) for (const d of r.days.filter((x) => x.hit)) pointIds.push((await saveDoc(db, null, { kind: K.points, memberId: r.memberId, name: `يوم تارجت ${dmy(d.date)}`, date: d.date, status: "active", branchId: hrx.memberById.get(r.memberId)?.branchIds[0] ?? null, data: { pts, by: hrx.staff?.name ?? "", targetPlan: doc.id } })).id);
        out.push({ memberId: r.memberId, bonus: r.bonus, upsell: r.upsell, hits: r.hits, moveId, pointIds });
      }
      await saveDoc(db, null, { kind: TARGET_CLOSE, name: `قفل تارجت ${p.name} ${mm}`, date: hrx.today, status: "active", data: { month, planId: doc.id, rows: out, by: hrx.staff?.name ?? "" } satisfies CloseData as unknown as Record<string, unknown> });
      toast({ tone: unlinked.length ? "warn" : "success", title: "الشهر اتقفل والحوافز نزلت على الرواتب", description: unlinked.length ? `مش مربوطين بالرواتب: ${unlinked.join("، ")}` : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const reopen = async () => {
    if (!closed) return;
    setBusy(true);
    try {
      const d = dataOf<CloseData>(closed);
      for (const r of d.rows) {
        if (r.moveId) await cancelMove(db, r.moveId, actor, hrx.today);
        for (const id of r.pointIds) await db.update("hrDocs", id, { status: "cancelled" });
      }
      await db.update("hrDocs", closed.id, { status: "cancelled" });
      toast({ tone: "success", title: "الشهر اتفتح تاني والحوافز اتلغت" });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const months = monthsBetween(p.from, p.to);
  return (
    <Card>
      <CardHeader icon={<Target />} title={p.name} subtitle={[`${MODE_LABEL[p.mode]}${p.mode === "auto" || p.mode === "suggested" ? ` (متوسط آخر 4 أسابيع + ${p.upliftPct}%)` : p.daily ? ` · ${fmt(p.daily)} ج.م في اليوم` : ""}`, p.items.length ? `أصناف: ${p.items.map((i) => `${i.name} ${i.qty}`).join("، ")}` : "", `الحافز: ${p.bonusKind === "fixed" ? `${fmt(p.bonus)} ج.م لكل يوم تارجت` : `${p.bonus / 100}% من اللي فوق التارجت`}`, p.upsellBp ? `upsell ${p.upsellBp / 100}% على ${p.upsellItems.map((i) => i.name).join("، ") || "—"}` : "", `بعد ${p.minMonths} شهور من التعيين`].filter(Boolean).join(" · ")}
        action={canEdit ? <Button size="sm" variant="ghost" icon={<Pencil />} onClick={onEdit}>تعديل</Button> : null} />
      <div className="grid gap-3 px-5 pb-5">
        <div className="flex flex-wrap items-end gap-2">
          <Select label="الشهر" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} options={months.map((m) => ({ value: m, label: m.split("-").reverse().join("/") }))} />
          <span className="flex-1" />
          <span className="text-[13.5px] text-muted">الحوافز: <b className="num text-ink" dir="ltr">{fmt(total)}</b></span>
          {canEdit ? (closed ? <Button variant="ghost" icon={<Undo2 />} disabled={busy} onClick={reopen}>افتح الشهر تاني</Button> : <Button icon={<Lock />} disabled={busy || !rows.some((r) => r.worked) || month > hrx.today.slice(0, 7)} onClick={close}>اقفل الشهر ونزّل الحوافز</Button>) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[14px]">
            <thead><tr className="text-[12.5px] text-muted">{["الكاشير", "التارجت اليومي", "أيام شغل", "أيام تارجت", "المبيعات", "حافز التارجت", "upsell", "الإجمالي"].map((h, i) => <th key={h} className={cn("border-b border-line px-3 py-2.5 font-semibold", i >= 1 ? "text-end" : "text-start")}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.memberId} className="cursor-pointer border-t border-line/60 hover:bg-surface-2" onClick={() => setOpen(r)}>
                <td className="px-3 py-2 font-semibold">{hrx.name(r.memberId)}{!r.eligible ? <Badge size="sm" tone="neutral" className="ms-2">قبل {p.minMonths} شهور</Badge> : null}</td>
                <td className="num px-3 py-2 text-end" dir="ltr" onClick={(e) => e.stopPropagation()}>
                  {p.mode === "suggested" && !r.approved ? (canEdit ? <Button size="sm" variant="secondary" icon={<Check />} disabled={!r.suggested} onClick={() => approve(r.memberId, r.suggested)}>اعتمد {fmt(r.suggested)}</Button> : <span className="text-muted">مستني الاعتماد</span>)
                    : <span>{r.goal ? fmt(r.goal) : "أصناف بس"}{p.mode === "suggested" && canEdit ? <button type="button" className="ms-2 text-[12px] text-muted underline" onClick={() => { const v = window.prompt("التارجت اليومي (ج.م)", toText(r.goal)); if (v != null) void approve(r.memberId, fromText(v)); }}>غيّر</button> : null}</span>}
                </td>
                <td className="num px-3 py-2 text-end">{r.worked}</td>
                <td className="num px-3 py-2 text-end font-bold">{r.hits}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(r.sales)}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(r.bonus, "—")}</td>
                <td className="num px-3 py-2 text-end" dir="ltr">{fmt(r.upsell, "—")}</td>
                <td className="num px-3 py-2 text-end font-bold" dir="ltr">{fmt(r.bonus + r.upsell, "—")}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {closed ? <p className="text-[13px] text-muted">الشهر ده اتقفل والحوافز نزلت على الرواتب ({dataOf<CloseData>(closed).by}).</p> : null}
      </div>
      {open ? (
        <Dialog open onClose={() => setOpen(null)} title={hrx.name(open.memberId)} description={`${month.split("-").reverse().join("/")} · تارجت ${open.goal ? fmt(open.goal) : "أصناف بس"}`}>
          <ul className="grid gap-1.5 text-[14px]">
            {open.days.map((d) => (
              <li key={d.date} className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-1.5">
                <span className="num w-12">{dmy(d.date).slice(0, 5)}</span>
                <span className="num" dir="ltr">{fmt(d.sales)}</span>
                {d.missing.length ? <span className="text-[12.5px] text-muted">ناقص: {d.missing.join("، ")}</span> : null}
                <span className="flex-1" />
                {d.upsell ? <span className="text-[12.5px] text-muted">upsell {fmt(d.upsell)}</span> : null}
                <Badge size="sm" tone={d.hit ? "ok" : "neutral"}>{d.hit ? `تارجت${d.bonus ? ` +${fmt(d.bonus)}` : ""}` : "ما اتحققش"}</Badge>
              </li>
            ))}
            {open.days.length ? null : <li className="text-muted">ما اشتغلش على الكاشير في الشهر ده.</li>}
          </ul>
        </Dialog>
      ) : null}
    </Card>
  );
}

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && out.length < 36; m = addMonths(`${m}-01`, 1).slice(0, 7)) out.push(m);
  return out.reverse();
}

function PlanDialog({ hrx, doc, onClose }: { hrx: Hrx; doc: HrDoc | null; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [p, setP] = useState<TargetPlan>(() => (doc ? { ...newPlan(hrx.today), ...dataOf<TargetPlan>(doc) } : newPlan(hrx.today)));
  const [daily, setDaily] = useState(toText(p.daily));
  const [bonus, setBonus] = useState(p.bonusKind === "fixed" ? toText(p.bonus) : String(p.bonus / 100));
  const [busy, setBusy] = useState(false);
  const menu = useLive("menuItems").data;
  const items = useMemo(() => menu.map((m) => ({ id: m.id, name: m.name.ar || m.name.en })).sort((a, b) => a.name.localeCompare(b.name, "ar")), [menu]);
  const [addItem, setAddItem] = useState("");
  const [addUp, setAddUp] = useState("");
  const cashierFirst = useMemo(() => {
    const isCashier = (m: { id: string; name: string }) => Number(/كاشير|cashier/i.test(`${hrx.jobOf(m.id)?.name ?? ""} ${m.name}`));
    return hrx.visible.filter((m) => m.active).sort((a, b) => isCashier(b) - isCashier(a));
  }, [hrx]);
  const final = (): TargetPlan => ({ ...p, daily: fromText(daily), bonus: p.bonusKind === "fixed" ? fromText(bonus) : Math.round((Number(bonus) || 0) * 100) });
  const problem = planProblem(final());
  const save = async () => {
    setBusy(true);
    try { await saveDoc(db, doc, { kind: TARGET, name: p.name.trim(), date: p.from, status: "active", data: final() as unknown as Record<string, unknown> }); toast({ tone: "success", title: "اتحفظت الخطة" }); onClose(); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!doc || !window.confirm("تمسح الخطة؟ الشهور اللي اتقفلت قبل كده حوافزها بتفضل.")) return;
    try { await db.update("hrDocs", doc.id, { status: "cancelled" }); onClose(); } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  const toggle = (id: string) => setP({ ...p, memberIds: p.memberIds.includes(id) ? p.memberIds.filter((x) => x !== id) : [...p.memberIds, id] });
  return (
    <Dialog open onClose={onClose} size="xl" title={doc ? `تعديل ${dataOf<TargetPlan>(doc).name}` : "خطة تارجت جديدة"}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{doc ? <IconButton label="مسح الخطة" onClick={remove}><Trash2 /></IconButton> : null}<span className={cn("me-auto text-[13px]", problem ? "font-semibold text-danger" : "text-muted")}>{problem || "كل التعديلات بتتحسب على الشهور اللي لسه ما اتقفلتش."}</span><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!!problem} onClick={save}>حفظ</Button></div>}>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="اسم الخطة" autoFocus value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="مثلاً: موسم الشتا" />
          <Input label="من" type="date" dir="ltr" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} />
          <Input label="لحد" type="date" dir="ltr" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} />
        </div>
        <div className="grid gap-2">
          <p className="text-[13px] font-semibold">الكاشيرية ({p.memberIds.length})</p>
          <div className="flex flex-wrap gap-1.5">{cashierFirst.map((m) => <button key={m.id} type="button" onClick={() => toggle(m.id)} className={cn("rounded-full border px-3 py-1 text-[13px] transition", p.memberIds.includes(m.id) ? "border-brand bg-brand/10 font-semibold" : "border-line hover:border-brand/60")}>{m.name}</button>)}</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5"><p className="text-[13px] font-semibold">طريقة التارجت</p><Segmented size="sm" label="طريقة التارجت" value={p.mode} onChange={(v) => setP({ ...p, mode: v as TargetMode })} options={(Object.keys(MODE_LABEL) as TargetMode[]).map((k) => ({ value: k, label: MODE_LABEL[k] }))} /></div>
          {p.mode === "manual" ? <Input label="التارجت اليومي للمبيعات (ج.م)" dir="ltr" inputMode="decimal" value={daily} onChange={(e) => setDaily(e.target.value)} hint="اتركه فاضي لو التارجت أصناف بس" />
            : <Input label="زيادة على متوسط مبيعاته %" dir="ltr" inputMode="decimal" value={String(p.upliftPct)} onChange={(e) => setP({ ...p, upliftPct: Number(e.target.value) || 0 })} hint={p.mode === "auto" ? "السيستم بيحسبه لوحده من آخر 4 أسابيع قبل الخطة" : "السيستم بيقترح، وانت بتعتمد أو تغيّر لكل كاشير"} />}
        </div>
        <div className="grid gap-2 rounded-2xl border border-line p-3">
          <p className="text-[13px] font-semibold">أصناف لازم تتباع في اليوم (اختياري)</p>
          {p.items.map((it, i) => (
            <div key={it.itemId} className="flex items-end gap-2">
              <span className="flex-1 pb-2.5 text-[14px]">{it.name}</span>
              <Input label="الكمية في اليوم" dir="ltr" inputMode="numeric" className="w-28" value={String(it.qty)} onChange={(e) => setP({ ...p, items: p.items.map((x, k) => (k === i ? { ...x, qty: Number(e.target.value) || 0 } : x)) })} />
              <IconButton label="شيل" onClick={() => setP({ ...p, items: p.items.filter((_, k) => k !== i) })}><Trash2 /></IconButton>
            </div>
          ))}
          <div className="flex items-end gap-2"><Select label="ضيف صنف" className="flex-1" value={addItem} onChange={(e) => setAddItem(e.target.value)} options={[{ value: "", label: "اختر" }, ...items.filter((x) => !p.items.some((i) => i.itemId === x.id)).map((x) => ({ value: x.id, label: x.name }))]} /><Button variant="secondary" disabled={!addItem} onClick={() => { const it = items.find((x) => x.id === addItem); if (it) setP({ ...p, items: [...p.items, { itemId: it.id, name: it.name, qty: 1 }] }); setAddItem(""); }}>ضيف</Button></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5"><p className="text-[13px] font-semibold">حافز يوم التارجت</p><Segmented size="sm" label="نوع الحافز" value={p.bonusKind} onChange={(v) => { setP({ ...p, bonusKind: v as TargetPlan["bonusKind"] }); setBonus(""); }} options={[{ value: "fixed", label: "مبلغ ثابت" }, { value: "pct", label: "% من الزيادة" }]} /></div>
          <Input label={p.bonusKind === "fixed" ? "المبلغ لكل يوم (ج.م)" : "% من اللي فوق التارجت"} dir="ltr" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} />
          <Input label="الحافز بعد كام شهر من التعيين" dir="ltr" inputMode="numeric" value={String(p.minMonths)} onChange={(e) => setP({ ...p, minMonths: Math.max(0, Number(e.target.value) || 0) })} />
        </div>
        <div className="grid gap-2 rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-end gap-2"><p className="flex-1 text-[13px] font-semibold">Upsell: نسبة من مبيعات أصناف بعينها</p><Input label="النسبة %" dir="ltr" inputMode="decimal" className="w-28" value={String(p.upsellBp / 100)} onChange={(e) => setP({ ...p, upsellBp: Math.round((Number(e.target.value) || 0) * 100) })} /></div>
          <div className="flex flex-wrap gap-1.5">{p.upsellItems.map((it) => <Badge key={it.itemId} tone="info">{it.name} <button type="button" aria-label="شيل" className="ms-1" onClick={() => setP({ ...p, upsellItems: p.upsellItems.filter((x) => x.itemId !== it.itemId) })}>×</button></Badge>)}</div>
          <div className="flex items-end gap-2"><Select label="ضيف صنف upsell" className="flex-1" value={addUp} onChange={(e) => setAddUp(e.target.value)} options={[{ value: "", label: "اختر" }, ...items.filter((x) => !p.upsellItems.some((i) => i.itemId === x.id)).map((x) => ({ value: x.id, label: x.name }))]} /><Button variant="secondary" disabled={!addUp} onClick={() => { const it = items.find((x) => x.id === addUp); if (it) setP({ ...p, upsellItems: [...p.upsellItems, { itemId: it.id, name: it.name }] }); setAddUp(""); }}>ضيف</Button></div>
        </div>
        <Switch label="الخطة شغالة" checked={p.active} onChange={(v) => setP({ ...p, active: v })} />
      </div>
    </Dialog>
  );
}
