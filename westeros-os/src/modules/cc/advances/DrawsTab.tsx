/**
 * ملف الموظف > السلف والمشتريات (Saqr 2026-12-19): كل مسحوبات الموظف في مكان واحد: المسحوب في الفترة (أسبوع أو شهر حسب
 * اللائحة) من كل حد، حد السلف وحد المسحوبات الكلي الخاصين بيه، وتحتهم إعدادات الشراء من المطعم وكل الحركات.
 */
import { useState } from "react";
import { HandCoins, ListOrdered, Save } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Input, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { employeeOf, saveEmployee } from "../finance/payroll";
import { fromText, toText } from "../finance/ui";
import { payOf, type FileData } from "../hr/model";
import { dmy, err, money } from "../hr/ui";
import type { Hrx } from "../hr/useHrx";
import { requestOf, rulesOf } from "../staffbuy/model";
import { ADVANCE, advanceOf } from "./advance";
import { cairoDay, drawStateOf, periodWord, type DrawPart } from "./draws";

function Meter({ hrx, label, p, hint }: { hrx: Hrx; label: string; p: DrawPart; hint: string }) {
  const pct = p.limit ? Math.min(100, Math.round((p.taken / p.limit) * 100)) : 0;
  return (
    <div className="grid gap-1.5 rounded-xl border border-line px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold">{label}</span>
        <span className="num text-[13px] text-muted">{p.limit != null ? `${money(hrx, p.taken)} / ${money(hrx, p.limit)}` : money(hrx, p.taken)}</span>
      </div>
      {p.limit != null ? <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-primary")} style={{ width: `${pct}%` }} /></div> : null}
      <span className="text-[12px] text-muted">{p.limit != null ? `فاضل ${money(hrx, p.left ?? 0)} · ${hint}` : hint}</span>
    </div>
  );
}

export function DrawsCard({ hrx, memberId, file, edit }: { hrx: Hrx; memberId: string; file: FileData; edit: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const pay = payOf(hrx.settings);
  const fin = file.finEmployeeId ? hrx.finById.get(file.finEmployeeId) ?? null : null;
  const e0 = fin ? employeeOf(fin) : null;
  const [v, setV] = useState({ adv: toText(e0?.advanceLimit ?? 0), all: toText(e0?.drawLimit ?? 0) });
  const [busy, setBusy] = useState(false);
  const advances = useLive("staffRequests", { where: { kind: ADVANCE, memberId } }).data;
  const buys = useLive("staffRequests", { where: { kind: "request", memberId, status: "used" } }).data;
  const s = drawStateOf({ today: hrx.today, pay, salary: hrx.salaryOf(memberId), advanceLimit: e0?.advanceLimit ?? 0, drawLimit: e0?.drawLimit ?? 0, buyLimit: rulesOf(file.buy).limit, advances, buys });
  const w = periodWord(s.period);
  const dirty = !!e0 && (fromText(v.adv) !== (e0.advanceLimit ?? 0) || fromText(v.all) !== (e0.drawLimit ?? 0));
  const save = async () => {
    if (!fin || !e0) return;
    setBusy(true);
    try {
      const { accountId: _a, ...rest } = e0; void _a;
      await saveEmployee(db, fin, { name: fin.name, branchId: fin.branchId ?? null, active: fin.status === "active", data: { ...rest, advanceLimit: fromText(v.adv), drawLimit: fromText(v.all) } });
      toast({ tone: "success", title: "اتحفظت الحدود" });
    } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); } finally { setBusy(false); }
  };
  const advHint = s.advFrom === "file" ? "من ملفه" : s.advFrom === "pct" ? `${pay.advancePct}% من الراتب (اللائحة)` : "من غير حد";
  const allHint = s.allFrom === "file" ? "من ملفه" : s.allFrom === "fixed" ? "مبلغ ثابت (اللائحة)" : s.allFrom === "pct" ? `${pay.drawPct}% من الراتب (اللائحة)` : "من غير حد";
  return (
    <Card>
      <CardHeader icon={<HandCoins />} title="السلف والمشتريات" subtitle={`المسحوب في ${w} ده (من ${dmy(s.from)})، والكاشير بيوقف عند أول حد يخلص. الفترة بتتغير من الإعدادات > الصرف والسلف.`} action={edit && dirty ? <Button size="sm" icon={<Save />} loading={busy} onClick={() => void save()}>حفظ الحدود</Button> : null} />
      <div className="grid gap-3 px-5 pb-5">
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Meter hrx={hrx} label="السلف" p={s.adv} hint={advHint} />
          <Meter hrx={hrx} label="المشتريات" p={s.buy} hint={s.buy.limit != null ? "حد الشراء من تحت" : "من غير حد"} />
          <Meter hrx={hrx} label="الكل (سلف + مشتريات)" p={s.all} hint={allHint} />
        </div>
        {fin ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={`حد السلف في ${w} (جنيه)`} dir="ltr" inputMode="decimal" disabled={!edit} value={v.adv} onChange={(e) => setV({ ...v, adv: e.target.value })} hint={`0 = حسب اللائحة (${pay.advancePct}% من الراتب)`} />
            <Input label={`حد المسحوبات الكلي في ${w} (جنيه)`} dir="ltr" inputMode="decimal" disabled={!edit} value={v.all} onChange={(e) => setV({ ...v, all: e.target.value })} hint="سلف + مشتريات. 0 = حسب اللائحة" />
          </div>
        ) : (
          <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] font-semibold text-warn">الموظف مش مربوط بموظف في الرواتب: اربطه من تبويب الراتب علشان تحط له حدود خاصة بيه.</p>
        )}
      </div>
    </Card>
  );
}

const ADV_STATUS: Record<string, { text: string; tone: "ok" | "warn" | "danger" | "neutral" }> = { pending: { text: "مستنية موافقته", tone: "warn" }, approved: { text: "اتصرفت", tone: "ok" }, used: { text: "اتصرفت", tone: "ok" }, declined: { text: "رفضها", tone: "danger" }, rejected: { text: "رفضها", tone: "danger" }, cancelled: { text: "اتلغت", tone: "neutral" } };

/** كل الحركات: السلف من درج الكاشير والمشتريات على حسابه، الأحدث الأول */
export function DrawsList({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const advances = useLive("staffRequests", { where: { kind: ADVANCE, memberId } }).data;
  const buys = useLive("staffRequests", { where: { kind: "request", memberId, status: "used" } }).data.filter((r) => r.amount > 0);
  const rows = [...advances.map((r) => ({ r, adv: true })), ...buys.map((r) => ({ r, adv: false }))].sort((a, b) => b.r.createdAt.localeCompare(a.r.createdAt)).slice(0, 40);
  return (
    <Card>
      <CardHeader icon={<ListOrdered />} title="الحركات" subtitle="السلف من درج الكاشير والمشتريات على حسابه" />
      <ul className="grid gap-2 px-5 pb-5">
        {rows.map(({ r, adv }) => {
          const st = adv ? ADV_STATUS[r.status] ?? ADV_STATUS.pending : { text: "اتسجلت على حسابه", tone: "ok" as const };
          const d = adv ? advanceOf(r) : null;
          const b = adv ? null : requestOf(r);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
              <Badge size="sm" tone={adv ? "warn" : "neutral"}>{adv ? "سلفة" : "شراء"}</Badge>
              <b className="num">{money(hrx, r.amount)}</b>
              <span className="text-muted">{dmy(cairoDay(r.createdAt))} · الكاشير {(d?.cashier ?? b?.cashier) || "—"}{d?.onBehalf ? ` · بموافقة ${d.onBehalf.name}` : ""}{b?.lines?.length ? ` · ${b.lines.map((l) => `${l.qty}× ${l.name}`).join("، ")}` : ""}</span>
              <span className="flex-1" /><Badge size="sm" tone={st.tone}>{st.text}</Badge>
            </li>
          );
        })}
        {rows.length ? null : <li className="text-[13.5px] text-muted">مفيش سلف ولا مشتريات على حسابه.</li>}
      </ul>
    </Card>
  );
}
