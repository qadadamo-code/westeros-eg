/** ملخص الموارد البشرية: الأرقام المهمة، التنبيهات، الطلبات المستنية، إجازات النهارده، الورديات الناقصة، وأعياد الميلاد. */
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Award, BellRing, Building2, CalendarClock, Cake, ClipboardCheck, Hourglass, Inbox, Palmtree, UserPlus, UserSearch, Users } from "lucide-react";
import { useLive } from "@/data/hooks";
import { Badge } from "@/ui";
import { K, addDays, dataOf, type CandidateData, type EvaluationData, type ExitData, type OnboardingData, type RequestData } from "./model";
import { alertsOf } from "./Contracts";
import { missingDocs } from "./Employees";
import { pendingFor } from "./usePending";
import { useHrx } from "./useHrx";
import { dmy } from "./ui";
import { dotOf, Empty, HeroCard, HeroChip, HeroTile, KpiCard, PersonRow, SectionHead } from "./look";

export default function Dashboard() {
  const hrx = useHrx();
  const nav = useNavigate();
  const shifts = useLive("rotaShifts").data;
  const month = hrx.today.slice(0, 7);
  const active = hrx.visible.filter((m) => m.active);
  const probation = active.filter((m) => hrx.fileOfMember(m.id).empStatus === "probation");
  const hires = active.filter((m) => (hrx.profileBy.get(m.id)?.hireDate ?? "").startsWith(month));
  const leavers = hrx.by(K.exit).filter((d) => dataOf<ExitData>(d).lastDay.startsWith(month));
  const pending = pendingFor(hrx);
  const allPending = hrx.by(K.request).filter((r) => r.status === "pending");
  const alerts = alertsOf(hrx);
  const cands = hrx.by(K.candidate).filter((c) => c.status === "active" && dataOf<CandidateData>(c).stage !== "rejected");
  const evals = hrx.by(K.evaluation).filter((d) => dataOf<EvaluationData>(d).period === month);
  const avgEval = evals.length ? Math.round(evals.reduce((s, d) => s + dataOf<EvaluationData>(d).total, 0) / evals.length) : null;
  const onLeave = hrx.by(K.request).filter((r) => { if (r.status !== "approved") return false; const d = dataOf<RequestData>(r); const t = hrx.settings.requestTypes.find((x) => x.id === d.typeId); return !!t?.leaveTypeId && !!d.from && d.from <= hrx.today && (d.to || d.from) >= hrx.today; });
  const missing = active.filter((m) => missingDocs(hrx, m.id).length);
  const lateTasks = hrx.by(K.onboarding).filter((d) => d.status !== "done").flatMap((d) => { const x = dataOf<OnboardingData>(d); return x.tasks.filter((t) => !t.done && addDays(x.start, t.dueDay) < hrx.today).map((t) => ({ d, t })); });
  const days = Array.from({ length: 7 }, (_, i) => addDays(hrx.today, i));
  const short = hrx.branches.flatMap((b) => { const need = hrx.settings.minStaff[b.id] || 0; if (!need) return []; return days.map((day) => ({ b, day, n: new Set(shifts.filter((s) => s.branchId === b.id && s.date === day && s.membershipId).map((s) => s.membershipId)).size, need })).filter((x) => x.n < x.need); });
  const birthdays = active.filter((m) => (hrx.profileBy.get(m.id)?.birthDate ?? "").slice(5, 7) === month.slice(5, 7)).sort((a, b) => (hrx.profileBy.get(a.id)?.birthDate ?? "").slice(8).localeCompare((hrx.profileBy.get(b.id)?.birthDate ?? "").slice(8)));
  const me = hrx.staff;
  const meProfile = me ? hrx.profileBy.get(me.id) : undefined;
  const byDept = [...active.reduce((m, x) => { const d = hrx.deptOf(x.id)?.name ?? "من غير قسم"; return m.set(d, (m.get(d) ?? 0) + 1); }, new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const recent = [...active].sort((a, b) => (hrx.profileBy.get(b.id)?.hireDate ?? "").localeCompare(hrx.profileBy.get(a.id)?.hireDate ?? "")).slice(0, 5);
  const box = "grid content-start gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sf-sm sm:p-5";
  const more = (to: string, label: string) => <Link to={to} className="inline-flex h-8 items-center rounded-full border border-line px-3 text-[12.5px] font-semibold text-ink-2 transition-colors hover:border-line-strong hover:text-ink">{label}</Link>;
  return (
    <div className="grid gap-4 sm:gap-5">
      <HeroCard photo={meProfile?.photoUrl} name={me?.name ?? "الموارد البشرية"} kicker="الموارد البشرية"
        line={`${hrx.roleName(me ? hrx.ctx.roleOf(me.id) : null)} · ${dmy(hrx.today)}`}
        chips={<><HeroChip icon={<Users />}>{active.length} موظف شغال</HeroChip>{byDept.length ? <HeroChip icon={<Building2 />}>{byDept.length} قسم</HeroChip> : null}<HeroChip tone={pending.length ? "warn" : "ok"}>{pending.length ? `${pending.length} طلب مستني قرارك` : "مفيش طلبات مستنياك"}</HeroChip></>}
        tiles={<>
          <HeroTile icon={<Inbox />} label="مستني قرارك" value={pending.length} sub="طلبات" to="/hr/requests" />
          <HeroTile icon={<BellRing />} label="تنبيهات" value={alerts.length + missing.length} sub="عقود ومستندات" to="/hr/contracts" />
          <HeroTile icon={<Palmtree />} label="في إجازة" value={onLeave.length} sub="النهارده" />
        </>} />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <KpiCard icon={Users} tone="brass" label="الموظفين" value={active.length} sub="الشغالين دلوقتي" to="/hr/employees" />
        <KpiCard icon={Hourglass} tone="info" label="فترة تجربة" value={probation.length} sub="لسه في التجربة" />
        <KpiCard icon={UserPlus} tone="ok" label="تعيينات الشهر" value={hires.length} sub={`تركوا ${leavers.length}`} />
        <KpiCard icon={Inbox} tone={pending.length ? "warn" : "neutral"} label="طلبات مستنية" value={allPending.length} sub={pending.length ? `${pending.length} مستنية قرارك` : "كله اتقرر"} to="/hr/requests" />
        <KpiCard icon={UserSearch} tone="neutral" label="متقدمين للشغل" value={cands.length} to="/hr/recruit" />
        <KpiCard icon={BellRing} tone={alerts.some((x) => x.left < 0) ? "danger" : alerts.length ? "warn" : "neutral"} label="تنبيهات العقود" value={alerts.length} sub={missing.length ? `${missing.length} ناقصهم مستندات` : undefined} to="/hr/contracts" />
        <KpiCard icon={Award} tone="neutral" label="متوسط تقييم الشهر" value={avgEval != null ? `${avgEval}%` : "—"} sub={evals.length ? `${evals.length} تقييم` : "لسه مفيش تقييمات"} to="/hr/evaluations" />
        <KpiCard icon={CalendarClock} tone={short.length ? "danger" : "neutral"} label="ورديات ناقصة" value={short.length} sub="الأسبوع الجاي" to="/hr/schedule" />
      </div>
      <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-3">
        <section className={box + " xl:col-span-2"}>
          <SectionHead icon={<Inbox />} title="طلبات مستنية قرارك" sub="إجازات وسلف وأذونات وصلت لدورك في الموافقة." action={more("/hr/requests", "كل الطلبات")} />
          {pending.length ? <div className="-mx-4 border-t border-line sm:-mx-5">{pending.slice(0, 6).map((r) => { const d = dataOf<RequestData>(r); const t = hrx.settings.requestTypes.find((x) => x.id === d.typeId); return <PersonRow key={r.id} name={hrx.name(r.memberId)} photo={hrx.profileBy.get(r.memberId ?? "")?.photoUrl} line={`${t?.name ?? r.name} · ${d.from ? dmy(d.from) : dmy(r.date)}${d.to && d.to !== d.from ? ` لـ ${dmy(d.to)}` : ""}`} onClick={() => nav("/hr/requests")} />; })}</div> : <Empty icon={<Inbox />}>مفيش طلبات مستنياك.</Empty>}
        </section>
        <section className={box}>
          <SectionHead icon={<Building2 />} title="الفريق حسب القسم" sub="عدد الموظفين الشغالين في كل قسم." action={more("/hr/org", "الهيكل")} />
          {byDept.length ? <div className="flex flex-wrap gap-1.5">{byDept.map(([d, n]) => <span key={d} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12.5px] font-semibold"><span className="size-2 rounded-full" style={{ background: dotOf(d) }} />{d}<span className="rounded-full bg-surface-3 px-1.5 text-[11.5px] font-bold tabular-nums text-ink-2">{n}</span></span>)}</div> : <Empty icon={<Building2 />}>لسه مفيش موظفين.</Empty>}
          {recent.length ? <div className="grid gap-1"><p className="text-[12.5px] font-semibold text-muted">آخر المتعينين</p><div className="-mx-4 border-t border-line sm:-mx-5">{recent.map((m) => <PersonRow key={m.id} name={m.name} photo={hrx.profileBy.get(m.id)?.photoUrl} line={[hrx.jobOf(m.id)?.name, hrx.profileBy.get(m.id)?.hireDate ? dmy(hrx.profileBy.get(m.id)?.hireDate) : null].filter(Boolean).join(" · ") || undefined} onClick={() => nav(`/hr/e/${m.id}`)} />)}</div></div> : null}
        </section>
      </div>
      <div className="grid items-start gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
        <section className={box}>
          <SectionHead icon={<BellRing />} title="العقود والمستندات والتجربة" sub="اللي خلص أو قرب يخلص." action={more("/hr/contracts", "العقود")} />
          <ul className="grid gap-2">
            {alerts.slice(0, 6).map((a, i) => <li key={i} className="flex items-center gap-2 text-[13.5px]"><Link to={`/hr/e/${a.memberId}`} className="truncate font-semibold hover:underline">{hrx.name(a.memberId)}</Link><span className="truncate text-muted">{a.what}</span><span className="flex-1" /><Badge size="sm" tone={a.left < 0 ? "danger" : "warn"}>{a.left < 0 ? "خلص" : `باقي ${a.left} يوم`}</Badge></li>)}
            {missing.length ? <li><Link to="/hr/employees" className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] font-semibold text-warn"><AlertTriangle className="size-4" />{missing.length} موظف ناقصهم مستندات مطلوبة</Link></li> : null}
          </ul>
          {alerts.length || missing.length ? null : <Empty icon={<BellRing />}>كله تمام.</Empty>}
        </section>
        <section className={box}>
          <SectionHead icon={<CalendarClock />} title="الورديات الناقصة" sub={Object.values(hrx.settings.minStaff).some(Boolean) ? "الأسبوع الجاي، حسب أقل عدد لكل فرع." : "حدد أقل عدد موظفين لكل فرع من الإعدادات عشان التنبيه يشتغل."} action={more("/hr/schedule", "الورديات")} />
          {short.length ? <ul className="grid gap-2">{short.slice(0, 7).map((x) => <li key={x.b.id + x.day} className="flex items-center gap-2 text-[13.5px]"><span className="tabular-nums">{dmy(x.day)}</span><span className="truncate text-muted">{x.b.name.ar}</span><span className="flex-1" /><Badge size="sm" tone="danger">{x.n} من {x.need}</Badge></li>)}</ul> : <Empty icon={<CalendarClock />}>كل الأيام مكتملة.</Empty>}
        </section>
        <section className={box}>
          <SectionHead icon={<Palmtree />} title="في إجازة النهارده" />
          {onLeave.length ? <div className="-mx-4 border-t border-line sm:-mx-5">{onLeave.map((r) => { const d = dataOf<RequestData>(r); return <PersonRow key={r.id} name={hrx.name(r.memberId)} photo={hrx.profileBy.get(r.memberId ?? "")?.photoUrl} line={`لحد ${dmy(d.to || d.from)}`} />; })}</div> : <Empty icon={<Palmtree />}>محدش في إجازة.</Empty>}
        </section>
        <section className={box}>
          <SectionHead icon={<ClipboardCheck />} title="مهام استلام متأخرة" action={more("/hr/onboarding", "الاستلام")} />
          {lateTasks.length ? <ul className="grid gap-2">{lateTasks.slice(0, 6).map(({ d, t }) => <li key={d.id + t.id} className="text-[13.5px]"><b>{hrx.name(d.memberId)}</b>: <span className="text-muted">{t.text}</span></li>)}</ul> : <Empty icon={<ClipboardCheck />}>مفيش.</Empty>}
        </section>
        <section className={box}>
          <SectionHead icon={<Cake />} title="أعياد ميلاد الشهر" />
          {birthdays.length ? <div className="-mx-4 border-t border-line sm:-mx-5">{birthdays.map((m) => <PersonRow key={m.id} name={m.name} photo={hrx.profileBy.get(m.id)?.photoUrl} line={dmy(hrx.profileBy.get(m.id)?.birthDate).slice(0, 5)} />)}</div> : <Empty icon={<Cake />}>مفيش أعياد ميلاد الشهر ده.</Empty>}
        </section>
      </div>
    </div>
  );
}
