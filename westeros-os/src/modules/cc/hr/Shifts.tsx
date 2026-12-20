/** شيفتات الوظائف والراحات (Mohammed 2026-12-12): الإدارة تحدد شيفتات كل وظيفة (المواعيد والعدد المطلوب) وتسكّن كل موظف على شيفت،
 *  تنشر جدول الشهر بضغطة، وتشوف التغطية يوم بيوم (الأحمر = ناقص)، وتوافق على الشيفتين ورا بعض. الموظف بياخد راحته ويبدّل من صفحتي. */
import { useMemo, useState } from "react";
import { CalendarDays, Check, Plus, Repeat, Trash2, Users, X } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import type { RotaShift } from "@/data/types";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { useSession } from "@/auth/session";
import { Badge, Button, Card, CardHeader, IconButton, Input, Select, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { useArea } from "../useAccess";
import { ruleOf, type JobData } from "./model";
import { saveDoc } from "./ops";
import { useHrx, type Hrx } from "./useHrx";
import { DEFAULT_SHIFTS, SWAP_KIND, SWAP_STATUS, monthDays, offOwner, parseStation, planMonth, staffed, stationOf, type JobShift, type PlanPerson } from "./rota";
import { rotaApi, rotaErr } from "./rotaOps";
import { dmy, err } from "./ui";

export const jobShifts = (j: HrDoc | null | undefined): JobShift[] => ((j?.data as { shifts?: JobShift[] } | undefined)?.shifts ?? []);
const uid = () => Math.random().toString(36).slice(2, 8);
const working = (hrx: Hrx, id: string) => { const s = hrx.fileOfMember(id).empStatus; return s !== "ended" && s !== "unpaid" && s !== "suspended"; };

export default function Shifts() {
  const hrx = useHrx();
  const edit = useArea().edit;
  const [month, setMonth] = useState(hrx.today.slice(0, 7));
  return (
    <div className="grid gap-4">
      <JobShiftsCard hrx={hrx} edit={edit} />
      <MonthCard hrx={hrx} edit={edit} month={month} setMonth={setMonth} />
      <SwapsCard hrx={hrx} edit={edit} />
    </div>
  );
}

function JobShiftsCard({ hrx, edit }: { hrx: Hrx; edit: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const holders = (j: HrDoc) => hrx.visible.filter((m) => m.active && hrx.isEmployee(m.id) && hrx.fileOfMember(m.id).jobId === j.id);
  const jobs = hrx.jobs.filter((j) => holders(j).length || jobShifts(j).length);
  const save = (j: HrDoc, shifts: JobShift[]) => void saveDoc(db, j, { kind: j.kind, data: { ...(j.data as unknown as JobData), shifts } as never }).catch((e) => toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }));
  const assign = (memberId: string, shiftId: string) => {
    const row = hrx.fileRows.get(memberId);
    if (row) void saveDoc(db, row, { kind: row.kind, data: { shiftId: shiftId || null } as never }).catch((e) => toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }));
  };
  return (
    <Card>
      <CardHeader icon={<Users />} title="شيفتات كل وظيفة" subtitle="مواعيد كل شيفت والعدد اللي لازم يكون موجود فيه، وكل موظف متسكّن على أنهي شيفت. الموظف مش هيقدر ياخد راحة تسيب الشيفت أقل من العدد ده إلا لو زميل غطّاه." />
      <div className="grid gap-3 px-5 pb-5">
        {jobs.length ? null : <p className="text-[13.5px] text-muted">مفيش موظفين على وظايف لسه. حدد وظيفة كل موظف من ملفه.</p>}
        {jobs.map((j) => {
          const sh = jobShifts(j);
          const set = (i: number, p: Partial<JobShift>) => save(j, sh.map((s, k) => (k === i ? { ...s, ...p } : s)));
          return (
            <div key={j.id} className="rounded-2xl border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <b className="text-[15px]">{j.name}</b><Badge size="sm">{holders(j).length} موظف</Badge><span className="flex-1" />
                {edit ? <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => save(j, sh.length ? [...sh, { id: uid(), name: `شيفت ${sh.length + 1}`, start: "09:00", end: "17:00", need: 1 }] : DEFAULT_SHIFTS.map((s) => ({ ...s, id: uid() })))}>{sh.length ? "شيفت كمان" : "حط شيفتين"}</Button> : null}
              </div>
              <div className="grid gap-2">
                {sh.map((s, i) => (
                  <div key={s.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.4fr_1fr_1fr_0.8fr_auto]">
                    <Input label="اسم الشيفت" disabled={!edit} defaultValue={s.name} onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && set(i, { name: e.target.value.trim() })} />
                    <Input label="من" type="time" dir="ltr" disabled={!edit} defaultValue={s.start} onBlur={(e) => e.target.value && e.target.value !== s.start && set(i, { start: e.target.value })} />
                    <Input label="لحد" type="time" dir="ltr" disabled={!edit} defaultValue={s.end} onBlur={(e) => e.target.value && e.target.value !== s.end && set(i, { end: e.target.value })} />
                    <Input label="العدد المطلوب" inputMode="numeric" dir="ltr" disabled={!edit} defaultValue={String(s.need)} onBlur={(e) => { const n = Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0); if (n !== s.need) set(i, { need: n }); }} />
                    {edit ? <IconButton label="شيل الشيفت" onClick={() => save(j, sh.filter((_, k) => k !== i))}><Trash2 /></IconButton> : <span />}
                  </div>
                ))}
              </div>
              {sh.length ? (
                <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                  {holders(j).map((m) => (
                    <Select key={m.id} label={m.name} disabled={!edit} value={hrx.fileOfMember(m.id).shiftId ?? ""} onChange={(e) => assign(m.id, e.target.value)}
                      options={[{ value: "", label: "— مش متسكّن —" }, ...sh.map((s) => ({ value: s.id, label: `${s.name} (${s.start} - ${s.end})` }))]} />
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function MonthCard({ hrx, edit, month, setMonth }: { hrx: Hrx; edit: boolean; month: string; setMonth: (m: string) => void }) {
  const db = useDb();
  const repo = useRepo();
  const rid = useSession().restaurant?.id ?? null;
  const { toast } = useToast();
  const days = monthDays(month);
  const rows = useLive("rotaShifts", { gte: { date: days[0] }, lte: { date: days[days.length - 1] } }).data;
  const [busy, setBusy] = useState(false);
  const shiftMap = useMemo(() => new Map(hrx.jobs.map((j) => [j.id, jobShifts(j)])), [hrx.jobs]);
  const lines = hrx.jobs.flatMap((j) => jobShifts(j).map((s) => ({ job: j, s, station: stationOf(j.id, s.id) })));
  const defBranch = hrx.branches[0]?.id ?? "";
  const people: PlanPerson[] = hrx.visible.flatMap((m) => {
    const f = hrx.fileOfMember(m.id);
    if (!m.active || !hrx.isEmployee(m.id) || !working(hrx, m.id) || !f.jobId || !f.shiftId) return [];
    const branchId = m.branchIds[0] ?? defBranch;
    return branchId ? [{ memberId: m.id, jobId: f.jobId, shiftId: f.shiftId, branchId, weeklyOff: hrx.profileBy.get(m.id)?.weeklyOff ?? [], offMode: ruleOf(hrx.settings, f.contractTypeId).offMode }] : [];
  });
  const publish = async () => {
    const add = planMonth(month, people, shiftMap, rows, hrx.today);
    if (!add.length) { toast({ tone: "default", title: "الجدول منشور خلاص", description: "كل موظف متسكّن ليه سطوره في الشهر ده." }); return; }
    setBusy(true);
    try { if (!rid) throw new Error("no restaurant"); for (let i = 0; i < add.length; i += 200) await repo.insertMany("rotaShifts", add.slice(i, i + 200).map((r) => ({ ...r, restaurantId: rid }))); await db.audit("rota.month.publish", "rotaShifts", month, { count: add.length }); toast({ tone: "success", title: `اتنشر ${add.length} شيفت`, description: "كل موظف شايف جدوله في صفحتي، ويقدر ياخد راحته أو يبدّل مع زميله." }); }
    catch (e) { toast({ tone: "error", title: "تعذر النشر", description: err(e) }); }
    finally { setBusy(false); }
  };
  const gaps = lines.reduce((n, l) => n + days.filter((d) => d >= hrx.today && staffed(rows, d, l.station) < l.s.need).length, 0);
  return (
    <Card>
      <CardHeader icon={<CalendarDays />} title="جدول الشهر والتغطية" subtitle={`${people.length} موظف متسكّن على شيفتات. كل خانة = الموجودين / المطلوب. الأحمر شيفت ناقص.`}
        action={<div className="flex items-end gap-2"><Input aria-label="الشهر" type="month" dir="ltr" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />{edit ? <Button size="sm" loading={busy} onClick={() => void publish()}>انشر جدول الشهر</Button> : null}</div>} />
      <div className="px-5 pb-5">
        {gaps ? <p className="mb-2 text-[13.5px] font-semibold text-danger">في {gaps} شيفت ناقص من النهارده لآخر الشهر.</p> : null}
        {lines.length ? (
          <div className="overflow-x-auto">
            <table className="text-[12px] tabular-nums">
              <thead><tr><th className="sticky start-0 bg-surface px-2 text-start">الشيفت</th>{days.map((d) => <th key={d} className="min-w-7 px-0.5 text-center font-normal text-muted">{Number(d.slice(8))}</th>)}</tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.station}>
                    <td className="sticky start-0 whitespace-nowrap bg-surface px-2 py-1">{l.job.name} · {l.s.name}</td>
                    {days.map((d) => {
                      const n = staffed(rows, d, l.station);
                      const who = rows.filter((r) => r.date === d && r.station === l.station).map((r) => (r.membershipId ? hrx.name(r.membershipId) : `${hrx.name(offOwner(r))} (راحة)`)).join("، ");
                      return <td key={d} title={who} className={cn("px-0.5 py-1 text-center", n < l.s.need ? "bg-danger-soft font-bold text-danger" : "text-muted")}>{n}/{l.s.need}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-[13.5px] text-muted">حط شيفتات الوظايف الأول من فوق.</p>}
      </div>
    </Card>
  );
}

function SwapsCard({ hrx, edit }: { hrx: Hrx; edit: boolean }) {
  const db = useDb();
  const repo = useRepo();
  const { toast } = useToast();
  const api = useMemo(() => rotaApi(repo, db), [repo, db]);
  const swaps = useLive("shiftSwaps", { orderBy: [{ field: "createdAt", dir: "desc" }], limit: 60 }).data;
  const shifts = useLive("rotaShifts", { gte: { date: hrx.today.slice(0, 7) + "-01" } }).data;
  const byId = new Map<string, RotaShift>(shifts.map((s) => [s.id, s]));
  const waiting = swaps.filter((s) => s.status === "accepted");
  const recent = swaps.filter((s) => s.status !== "accepted").slice(0, 20);
  const answer = (id: string, ok: boolean) => { const s = swaps.find((x) => x.id === id)!; void api.answer(s, ok, hrx.staff?.id ?? null, true).then(() => toast({ tone: "success", title: ok ? "اتنفذ" : "اترفض" }), (e) => toast({ tone: "error", title: "تعذر", description: rotaErr(e) })); };
  const line = (id: string) => {
    const s = swaps.find((x) => x.id === id)!; const sh = byId.get(s.shiftId); const job = parseStation(sh?.station);
    const jn = hrx.jobs.find((j) => j.id === job?.jobId); const sn = jobShifts(jn).find((x) => x.id === job?.shiftId)?.name;
    return `${hrx.name(s.fromId)} ← ${hrx.name(s.toId)} · ${SWAP_KIND[s.kind ?? "give"]} · ${sh ? dmy(sh.date) : ""}${sn ? ` ${sn}` : ""}`;
  };
  return (
    <Card>
      <CardHeader icon={<Repeat />} title="التبديل والراحات" subtitle="الزميل بيوافق والتبديل بيتنفذ لوحده والبصمة بتتحسب للي اشتغل. لو الزميل هيشتغل شيفتين ورا بعض، بعد موافقته لازم الإدارة توافق هنا." />
      <div className="grid gap-2 px-5 pb-5">
        {waiting.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-brass bg-brass-soft/30 px-3 py-2 text-[14px]">
            <span className="min-w-0 flex-1">{line(s.id)} <Badge size="sm" tone="warn">شيفتين ورا بعض</Badge></span>
            {edit ? <><Button size="sm" icon={<Check />} onClick={() => answer(s.id, true)}>وافق</Button><Button size="sm" variant="ghost" icon={<X />} onClick={() => answer(s.id, false)}>ارفض</Button></> : null}
          </div>
        ))}
        {waiting.length ? null : <p className="text-[13.5px] text-muted">مفيش حاجة مستنية موافقتك.</p>}
        {recent.length ? <p className="mt-2 text-[12.5px] font-semibold text-muted">آخر الطلبات</p> : null}
        {recent.map((s) => <div key={s.id} className="flex flex-wrap items-center gap-2 text-[13px]"><span className="min-w-0 flex-1">{line(s.id)}</span><Badge size="sm" tone={SWAP_STATUS[s.status].tone}>{SWAP_STATUS[s.status].label}</Badge></div>)}
      </div>
    </Card>
  );
}
