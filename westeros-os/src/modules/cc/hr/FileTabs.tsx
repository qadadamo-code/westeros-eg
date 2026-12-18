/** ملف الموظف على طريقة Planet CRM (Mohammed 2026-12-12): كل حاجة تخص الموظف في ملفه، الحضور والإجازات والسلف والرواتب والنقاط والعهدة. */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Archive as ArchiveIcon, AlarmClock, Award, CalendarDays, HandCoins, Inbox, PackageCheck } from "lucide-react";
import { ADVANCE, advanceOf } from "../advances/advance";
import { useLive } from "@/data/hooks";
import { Badge, Card, CardHeader, Input } from "@/ui";
import { PAYROLL, PAYROLL_STATUS, netOf, payrollOf, payrollState } from "../finance/payroll";
import { activeOpts, dataOf, K, leaveUsedOf, payOf, spanDays, type RequestData } from "./model";
import { DAY_KIND } from "./lateness";
import { useLateness } from "./useLateness";
import { usePoints } from "./usePoints";
import { LEVEL } from "./points";
import { REQ_STATUS } from "./Requests";
import type { CustodyData } from "./Custody";
import { ArchiveDialog, type ArchiveData } from "./Archive";
import type { HrDoc } from "@/data/hrDocTypes";
import type { Hrx } from "./useHrx";
import { dmy, money } from "./ui";

const mins = (n: number) => { const h = Math.floor(n / 60), x = n % 60; return h ? `${h}س${x ? ` ${x}د` : ""}` : `${x}د`; };

function Kpis({ items }: { items: [string, string | number, string?][] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map(([a, b, c]) => (
        <div key={a} className="rounded-xl border border-line bg-surface-2 p-3"><p className="text-[12px] text-muted">{a}</p><p className="text-[20px] font-bold tabular-nums">{b}</p>{c ? <p className="text-[11.5px] text-muted">{c}</p> : null}</div>
      ))}
    </div>
  );
}

function MonthPick({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return <Input aria-label="الشهر" type="month" dir="ltr" className="w-40" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />;
}

export function FileAttendance({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const [month, setMonth] = useState(hrx.today.slice(0, 7));
  const p = useLateness(hrx, month, memberId).rows[0];
  const s = p?.sum;
  const marked = (p?.lines ?? []).filter((l) => l.kind === "late" || l.kind === "early" || l.kind === "absent" || l.kind === "excused" || l.kind === "leave");
  return (
    <Card>
      <CardHeader icon={<AlarmClock />} title="الحضور والتأخير" subtitle="من الشيفتات والبصمة والإجازات والأذونات المعتمدة." action={<MonthPick value={month} onChange={setMonth} />} />
      <div className="grid gap-3 px-5 pb-5">
        {s ? <Kpis items={[["مرات التأخير", s.lateCount, s.lateMin ? mins(s.lateMin) : undefined], ["غياب", s.absent], ["معذور / إجازة", `${s.excused} / ${s.leave}`], ["أيام الخصم", s.totalDays, "من راتب الشهر"]]} /> : null}
        {marked.length ? (
          <div className="grid gap-1">
            {marked.map((l) => (
              <div key={l.date} className="flex flex-wrap items-center gap-2 rounded-lg px-1 py-0.5 text-[13.5px] hover:bg-surface-2">
                <span className="w-12 tabular-nums">{dmy(l.date).slice(0, 5)}</span>
                <Badge size="sm" tone={DAY_KIND[l.kind].tone}>{DAY_KIND[l.kind].label}{l.kind === "late" ? ` ${mins(l.lateMin)}` : l.kind === "early" ? ` ${mins(l.earlyMin)}` : ""}</Badge>
                {l.note ? <span className="text-muted">{l.note}</span> : null}
                <span className="flex-1" />
                {l.total ? <span className="font-semibold tabular-nums">خصم {l.total} يوم</span> : null}
              </div>
            ))}
          </div>
        ) : <p className="text-[13.5px] text-muted">مفيش تأخير ولا غياب في الشهر ده.</p>}
        <Link to="/hr/lateness" className="justify-self-start text-[13px] underline">كل التأخير والخصومات</Link>
      </div>
    </Card>
  );
}

export function FileLeaves({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const year = hrx.today.slice(0, 4);
  const used = leaveUsedOf(hrx, memberId, year);
  const types = activeOpts(hrx.settings.leaveTypes).filter((l) => l.days > 0);
  const rows = hrx.by(K.request).filter((d) => d.memberId === memberId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="grid gap-4">
      {types.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {types.map((l) => { const left = l.days - (used.get(l.id) ?? 0); return (
            <Card key={l.id} className="grid gap-0.5 p-3"><span className="text-[12.5px] text-muted">{l.name} {year}</span><span className={`text-[22px] font-bold tabular-nums ${left < 0 ? "text-danger" : ""}`}>{left}</span><span className="text-[12px] text-muted">باقي من {l.days} يوم · استخدم {used.get(l.id) ?? 0}</span></Card>
          ); })}
        </div>
      ) : null}
      <Card>
        <CardHeader icon={<Inbox />} title="الطلبات" subtitle="إجازات وأذونات وسلف وغيرها." action={<Link to="/hr/requests" className="text-[13px] underline">كل الطلبات</Link>} />
        <ul className="grid gap-2 px-5 pb-5">
          {rows.map((r) => { const d = dataOf<RequestData>(r); const s = REQ_STATUS[r.status] ?? REQ_STATUS.pending; return (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
              <span className="font-semibold">{hrx.settings.requestTypes.find((t) => t.id === d.typeId)?.name ?? r.name}</span>
              <span className="text-muted">{d.from ? `${dmy(d.from)}${d.to && d.to !== d.from ? ` ← ${dmy(d.to)} (${spanDays(d.from, d.to)} يوم)` : ""}` : dmy(r.date)}</span>
              {d.hours?.from ? <span dir="ltr" className="text-muted">{d.hours.from} – {d.hours.to}</span> : null}
              {d.amount ? <span>{money(hrx, d.amount)}</span> : null}
              <span className="flex-1" /><Badge size="sm" tone={s.tone}>{s.label}</Badge>
            </li>
          ); })}
          {rows.length ? null : <li className="text-[13.5px] text-muted">مفيش طلبات.</li>}
        </ul>
      </Card>
    </div>
  );
}

export function FilePoints({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const [month, setMonth] = useState(hrx.today.slice(0, 7));
  const { rows, eotm } = usePoints(hrx, month, memberId);
  const me = rows[0];
  const lv = me ? LEVEL[me.m.level] : null;
  return (
    <Card>
      <CardHeader icon={<Award />} title="النقاط" subtitle="بتبدأ من 100 كل شهر، وبتزيد وتقل حسب اللائحة." action={<MonthPick value={month} onChange={setMonth} />} />
      <div className="grid gap-3 px-5 pb-5">
        {me ? <Kpis items={[["رصيد الشهر", me.m.total], ["المستوى", lv?.label ?? "—"], ["الحافز", me.m.cash ? money(hrx, me.m.cash) : "—", me.eligible ? undefined : "فترة تجربة"], ["الجزاءات", me.m.penalties, eotm === memberId ? "موظف الشهر" : undefined]]} /> : null}
        <ul className="grid gap-1">
          {(me?.m.lines ?? []).map((l) => (
            <li key={l.key} className="flex items-center gap-2 text-[13.5px]">
              <span className="w-12 tabular-nums text-muted">{dmy(l.date).slice(0, 5)}</span>
              <span className="flex-1">{l.label}</span>
              <b className={`tabular-nums ${l.pts < 0 ? "text-danger" : "text-ok"}`} dir="ltr">{l.pts > 0 ? `+${l.pts}` : l.pts}</b>
            </li>
          ))}
          {me?.m.lines.length ? null : <li className="text-[13.5px] text-muted">مفيش حركات نقاط في الشهر ده.</li>}
        </ul>
        <Link to="/hr/points" className="justify-self-start text-[13px] underline">ترتيب النقاط</Link>
      </div>
    </Card>
  );
}

export function FileCustody({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const rows = hrx.by(K.custody).filter((d) => d.memberId === memberId).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const open = rows.filter((d) => d.status === "open");
  const value = open.reduce((a, d) => a + dataOf<CustodyData>(d).value * dataOf<CustodyData>(d).qty, 0);
  return (
    <Card>
      <CardHeader icon={<PackageCheck />} title="العهدة" subtitle={open.length ? `معاه ${open.length} صنف بقيمة ${money(hrx, value)}` : "مفيش عهدة معاه دلوقتي."} action={<Link to="/hr/custody" className="text-[13px] underline">تسليم واسترجاع</Link>} />
      <ul className="grid gap-2 px-5 pb-5">
        {rows.map((d) => { const x = dataOf<CustodyData>(d); return (
          <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
            <span className="font-semibold">{x.item}{x.qty > 1 ? ` × ${x.qty}` : ""}</span>
            <span className="text-muted">{dmy(d.date)} · سلّمها {x.givenBy || "—"}</span>
            <span className="flex-1" />
            <span className="tabular-nums">{money(hrx, x.value * x.qty)}</span>
            {d.status === "open" ? <Badge size="sm" tone="warn">معاه</Badge> : d.status === "charged" ? <Badge size="sm" tone="danger">اتحسبت عليه</Badge> : <Badge size="sm" tone="ok">رجعت {dmy(x.returnedAt)}</Badge>}
          </li>
        ); })}
        {rows.length ? null : <li className="text-[13.5px] text-muted">ما استلمش عهدة قبل كده.</li>}
      </ul>
    </Card>
  );
}

/** كشوف الرواتب اللي فيها الموظف وحالة صرفه وتوقيعه */
export function FilePayrolls({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const finId = hrx.fileOfMember(memberId).finEmployeeId;
  const runs = useLive("finDocs", { where: { kind: PAYROLL } }, { enabled: !!finId }).data;
  const slips = hrx.by(K.payslip).filter((d) => d.memberId === memberId);
  const signed = new Set(hrx.by(K.ack).filter((a) => a.memberId === memberId).map((a) => (a.data as { payslipId?: string }).payslipId).filter(Boolean));
  const rows = useMemo(() => runs.filter((r) => r.status !== "cancelled").flatMap((r) => { const d = payrollOf(r); const l = d.lines.find((x) => x.employeeId === finId); return l ? [{ r, d, l }] : []; }).sort((a, b) => b.d.month.localeCompare(a.d.month)), [runs, finId]);
  if (!finId) return null;
  return (
    <Card>
      <CardHeader icon={<CalendarDays />} title="كشوف الرواتب" subtitle="كل شهر: الصافي، حالة الصرف، وتوقيع الموظف على الاستلام." action={<Link to="/hr/payslips" className="text-[13px] underline">كشوف الرواتب</Link>} />
      <ul className="grid gap-2 px-5 pb-5">
        {rows.map(({ r, d, l }) => {
          const st = PAYROLL_STATUS[payrollState(r)] ?? PAYROLL_STATUS.draft;
          const pay = d.pays?.[l.employeeId];
          const slip = slips.find((s) => (s.data as { month?: string }).month === d.month);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
              <span className="w-16 font-semibold tabular-nums">{d.month.split("-").reverse().join("/")}</span>
              <b className="tabular-nums">{money(hrx, netOf(l))}</b>
              <span className="flex-1" />
              <Badge size="sm" tone={st.tone}>{st.text}</Badge>
              {pay ? <Badge size="sm" tone={pay.status === "paid" ? "ok" : "warn"}>{pay.status === "paid" ? `اتصرف ${dmy(pay.date)}` : `موقوف${pay.note ? `: ${pay.note}` : ""}`}</Badge> : null}
              {slip && signed.has(slip.id) ? <Badge size="sm" tone="ok">وقّع</Badge> : pay?.status === "paid" ? <Badge size="sm" tone="neutral">لسه ما وقّعش</Badge> : null}
            </li>
          );
        })}
        {rows.length ? null : <li className="text-[13.5px] text-muted">مفيش كشوف رواتب ليه لسه.</li>}
      </ul>
    </Card>
  );
}


const ADV_STATUS: Record<string, { text: string; tone: "ok" | "warn" | "danger" | "neutral" }> = { pending: { text: "مستنية موافقته", tone: "warn" }, approved: { text: "اتصرفت", tone: "ok" }, used: { text: "اتصرفت", tone: "ok" }, rejected: { text: "رفضها", tone: "danger" }, cancelled: { text: "اتلغت", tone: "neutral" } };

/** السلف من درج الكاشير وحدّها في الشهر حسب اللائحة */
export function FileAdvances({ hrx, memberId }: { hrx: Hrx; memberId: string }) {
  const rows = useLive("staffRequests", { where: { kind: ADVANCE, memberId } }).data.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const month = hrx.today.slice(0, 7);
  const taken = rows.filter((r) => (r.status === "approved" || r.status === "used") && r.createdAt.slice(0, 7) === month).reduce((a, r) => a + r.amount, 0);
  const pct = payOf(hrx.settings).advancePct;
  const salary = hrx.salaryOf(memberId);
  const limit = salary && pct ? Math.floor((salary * pct) / 100) : 0;
  return (
    <Card>
      <CardHeader icon={<HandCoins />} title="السلف" subtitle={limit ? `الشهر ده: اتصرف ${money(hrx, taken)} من حد ${money(hrx, limit)} (${pct}% من المرتب)` : `الشهر ده: اتصرف ${money(hrx, taken)}`} />
      <ul className="grid gap-2 px-5 pb-5">
        {rows.slice(0, 24).map((r) => { const d = advanceOf(r); const st = ADV_STATUS[r.status] ?? ADV_STATUS.pending; return (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
            <b className="tabular-nums">{money(hrx, r.amount)}</b>
            <span className="text-muted">{dmy(r.createdAt.slice(0, 10))} · الكاشير {d.cashier || "—"}{d.onBehalf ? ` · بموافقة ${d.onBehalf.name}` : ""}</span>
            <span className="flex-1" /><Badge size="sm" tone={st.tone}>{st.text}</Badge>
          </li>
        ); })}
        {rows.length ? null : <li className="text-[13.5px] text-muted">ما خدش سلف من الكاشير.</li>}
      </ul>
    </Card>
  );
}

/** سجله القديم من شيت «الموظفين 2026» (فترات الشغل، المسحوبات، البصمات، القسائم) */
export function FileOldRecord({ memberId }: { memberId: string }) {
  const rows = useLive("hrDocs", { where: { kind: K.archive, memberId } }).data.slice().sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const [open, setOpen] = useState<HrDoc | null>(null);
  if (!rows.length) return null;
  return (
    <Card className="lg:col-span-2">
      <CardHeader icon={<ArchiveIcon />} title="سجله القديم (قبل السيستم)" subtitle="للعرض بس: بياناته ومسحوباته وبصماته وقسائمه قبل السيستم." />
      <ul className="grid gap-2 px-5 pb-5">
        {rows.map((d) => { const a = dataOf<ArchiveData>(d); return (
          <li key={d.id}><button type="button" onClick={() => setOpen(d)} className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-start text-[14px] transition hover:border-brand/60 hover:bg-brand/5">
            <span className="font-semibold">{a.job || "فترة شغل"}</span>
            <span className="text-muted">{dmy(a.start)} ← {a.end ? dmy(a.end) : "لحد دلوقتي"}</span>
            <span className="flex-1" />
            <Badge size="sm" tone={a.current ? "ok" : "neutral"}>{a.current ? "حالي" : "سابق"}</Badge>
          </button></li>
        ); })}
      </ul>
      <ArchiveDialog doc={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
