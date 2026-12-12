/** شيفتاتي (صفحتي): جدولي، رصيد راحتي، آخد يوم راحة (لو الشيفت مغطّى أو زميل يغطيني)، أبدّل مع زميل في نفس الوظيفة
 *  مرة أو كل أسبوع، وطلبات زمايلي ليّا أوافق عليها أو أرفض. بعد موافقة الزميل التبديل بيتنفذ لوحده. */
import { useMemo, useState } from "react";
import { CalendarDays, Check, Palmtree, Repeat, X } from "lucide-react";
import type { RotaShift, ShiftSwap } from "@/data/types";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, Select, Switch, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { ruleOf } from "./model";
import type { Hrx } from "./useHrx";
import { SWAP_KIND, SWAP_STATUS, addDaysIso, canTakeOff, coverOptions, offOwner, offsUsed, parseStation, weeklyPairs, type JobShift } from "./rota";
import { rotaApi, rotaErr } from "./rotaOps";
import { jobShifts } from "./Shifts";

const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });

/** pickOnly: «تبديل وردية» من طلباتي بيفتح هنا على طول: يختار الشيفت، وبعدها نفس تبديل الزميل (Mohammed 2026-12-12) */
export function MyShifts({ hrx, pickOnly, onClose }: { hrx: Hrx; pickOnly?: boolean; onClose?: () => void }) {
  const me = hrx.staff!;
  const db = useDb();
  const repo = useRepo();
  const { toast } = useToast();
  const api = useMemo(() => rotaApi(repo, db), [repo, db]);
  const from = hrx.today, to = addDaysIso(hrx.today, 34);
  const all = useLive("rotaShifts", { where: { published: true }, gte: { date: hrx.today.slice(0, 7) + "-01" }, lte: { date: to } }).data;
  const incoming = useLive("shiftSwaps", { where: { toId: me.id, status: "pending" } }).data;
  const sent = useLive("shiftSwaps", { where: { fromId: me.id }, orderBy: [{ field: "createdAt", dir: "desc" }], limit: 15 }).data;
  const file = hrx.fileOfMember(me.id);
  const rule = ruleOf(hrx.settings, file.contractTypeId);
  const job = hrx.jobs.find((j) => j.id === file.jobId) ?? null;
  const shiftsOfJob = jobShifts(job);
  const shiftOf = (r: RotaShift): JobShift | null => { const p = parseStation(r.station); return jobShifts(hrx.jobs.find((j) => j.id === p?.jobId)).find((s) => s.id === p?.shiftId) ?? null; };
  const mates = hrx.visible.filter((m) => m.active && m.id !== me.id && hrx.isEmployee(m.id) && hrx.fileOfMember(m.id).jobId === file.jobId).map((m) => m.id);
  const mine = all.filter((r) => r.date >= from && (r.membershipId === me.id || offOwner(r) === me.id)).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const month = hrx.today.slice(0, 7);
  const used = offsUsed(all, me.id, month);
  const [off, setOff] = useState<RotaShift | null>(null);
  const [swap, setSwap] = useState<RotaShift | null>(null);
  const pendingOn = (id: string) => sent.find((s) => (s.shiftId === id || s.backShiftId === id) && (s.status === "pending" || s.status === "accepted"));
  const run = (p: Promise<unknown>, ok: string) => void p.then(() => toast({ tone: "success", title: ok }), (e) => toast({ tone: "error", title: "تعذر", description: rotaErr(e) }));

  const swapDialog = swap ? <SwapDialog hrx={hrx} row={swap} rows={all} mates={mates} shifts={shiftsOfJob} onClose={() => setSwap(null)}
    onSend={async (list) => { try { for (const x of list) await api.ask(x); toast({ tone: "success", title: list.length > 1 ? `اتبعت ${list.length} طلب لزميلك` : "اتبعت لزميلك، مستني موافقته" }); setSwap(null); onClose?.(); } catch (e) { toast({ tone: "error", title: "تعذر", description: rotaErr(e) }); } }} /> : null;
  if (pickOnly) {
    const can = mine.filter((r) => r.membershipId === me.id && r.date >= hrx.today && !pendingOn(r.id));
    const why = !job ? "الإدارة لسه ما حددتش وظيفتك في ملفك، فمفيش زمايل في نفس الوظيفة تبدّل معاهم." : !shiftsOfJob.length ? `الإدارة لسه ما حددتش شيفتات وظيفة ${job.name}.` : !can.length ? "مفيش شيفتات منشورة ليك جاية. أول ما الإدارة تنشر جدول الشهر هتقدر تبدّل من هنا." : !mates.length ? `مفيش زميل تاني في وظيفة ${job.name} تبدّل معاه.` : null;
    return (
      <>
        {swap ? null : (
          <Dialog open onClose={() => onClose?.()} title="تبديل وردية" description={why ? undefined : "اختار الشيفت اللي عايز تبدّله، وبعدها تختار زميلك. التبديل بيتنفذ لما زميلك يوافق."}>
            {why ? <p className="rounded-xl bg-surface-2 px-3 py-3 text-[14px]">{why}</p> : (
              <div className="grid gap-2">
                {can.map((r) => { const sh = shiftOf(r); return (
                  <button key={r.id} type="button" onClick={() => setSwap(r)} className="flex items-center gap-3 rounded-2xl border border-line px-3.5 py-3 text-start transition hover:border-brand/60 hover:bg-brand/5">
                    <Repeat className="size-4 shrink-0 text-brand" />
                    <span className="w-28 shrink-0 text-[14px] font-semibold">{dayName(r.date)}</span>
                    <b dir="ltr" className="tabular-nums text-[14px]">{r.start} - {r.end}</b>
                    {sh ? <span className="text-[12.5px] text-muted">{sh.name}</span> : null}
                  </button>
                ); })}
              </div>
            )}
          </Dialog>
        )}
        {swapDialog}
      </>
    );
  }

  return (
    <Card>
      <CardHeader icon={<CalendarDays />} title="شيفتاتي"
        subtitle={job ? `${job.name}${rule.offMode === "monthly" ? ` · راحتي الشهر ده: خدت ${used} من ${rule.offDays} يوم` : ""}` : "الإدارة لسه محددتش وظيفتك وشيفتك."} />
      <div className="grid gap-2 px-5 pb-5">
        {incoming.length ? (
          <div className="grid gap-2 rounded-2xl border border-brass bg-brass-soft/30 p-3">
            <p className="text-[13.5px] font-semibold">طلبات من زمايلك</p>
            {incoming.map((s) => <Incoming key={s.id} s={s} hrx={hrx} rows={all} shiftOf={shiftOf}
              onAnswer={(ok) => run(api.answer(s, ok, me.id).then((r) => { if (r === "accepted") toast({ tone: "default", title: "وافقت، مستني موافقة الإدارة" }); }), ok ? "اتنفذ، الشيفت بقى عليك" : "اترفض")} />)}
          </div>
        ) : null}
        {mine.length ? null : <p className="text-[13.5px] text-muted">مفيش شيفتات منشورة ليك لسه.</p>}
        {mine.map((r) => {
          const isOff = r.membershipId !== me.id;
          const sh = shiftOf(r);
          const p = pendingOn(r.id);
          return (
            <div key={r.id} className={cn("flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2.5", r.date === hrx.today ? "border-brass bg-brass-soft/40" : "border-line", isOff && "opacity-70")}>
              <span className="w-32 shrink-0 text-[13.5px] font-semibold">{dayName(r.date)}</span>
              <span className="min-w-0 flex-1 text-[14px]">
                {isOff ? <>راحة{r.membershipId ? ` · بيغطيك ${hrx.name(r.membershipId)}` : ""}</> : <><b dir="ltr" className="tabular-nums">{r.start} - {r.end}</b>{sh ? <span className="text-[12.5px] text-muted"> · {sh.name}</span> : null}</>}
              </span>
              {p ? <Badge size="sm" tone={SWAP_STATUS[p.status].tone}>{SWAP_STATUS[p.status].label}</Badge>
                : isOff ? (!r.membershipId && r.date > hrx.today ? <Button size="sm" variant="ghost" onClick={() => run(api.dayOff(r, me.id, false), "رجعت في الراحة، اليوم ده شغل")}>ارجع فيها</Button> : null)
                : r.date >= hrx.today ? <>
                    <Button size="sm" variant="ghost" icon={<Palmtree />} onClick={() => setOff(r)}>راحة</Button>
                    <Button size="sm" variant="ghost" icon={<Repeat />} onClick={() => setSwap(r)}>بدّل</Button>
                  </> : null}
            </div>
          );
        })}
        {sent.filter((s) => s.status === "pending" || s.status === "accepted").map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <span className="min-w-0 flex-1">طلبي لـ {hrx.name(s.toId)} · {SWAP_KIND[s.kind ?? "give"]}</span>
            <Badge size="sm" tone={SWAP_STATUS[s.status].tone}>{SWAP_STATUS[s.status].label}</Badge>
            <Button size="sm" variant="ghost" onClick={() => run(api.answer(s, false, me.id), "اتلغى الطلب")}>إلغاء</Button>
          </div>
        ))}
      </div>
      {off ? <OffDialog hrx={hrx} row={off} rows={all} mates={mates} need={shiftOf(off)?.need ?? 0} onClose={() => setOff(null)}
        onAlone={() => run(api.dayOff(off, me.id, true).then(() => setOff(null)), "اليوم ده بقى راحة")}
        onCover={(toId, double) => run(api.ask({ shift: off, fromId: me.id, toId, kind: "off", backShiftId: null, needsManager: double, reason: "" }).then(() => setOff(null)), `اتبعت لـ ${hrx.name(toId)}، مستني موافقته`)} /> : null}
      {swapDialog}
    </Card>
  );
}

function Incoming({ s, hrx, rows, shiftOf, onAnswer }: { s: ShiftSwap; hrx: Hrx; rows: RotaShift[]; shiftOf: (r: RotaShift) => JobShift | null; onAnswer: (ok: boolean) => void }) {
  const a = rows.find((r) => r.id === s.shiftId), b = s.backShiftId ? rows.find((r) => r.id === s.backShiftId) : null;
  const txt = (r?: RotaShift | null) => (r ? `${dayName(r.date)} ${shiftOf(r)?.name ?? `${r.start}-${r.end}`}` : "—");
  return (
    <div className="flex flex-wrap items-center gap-2 text-[14px]">
      <span className="min-w-0 flex-1">
        {s.kind === "off" ? `${hrx.name(s.fromId)} واخد راحة وعايزك تغطيه ${txt(a)}` : s.kind === "swap" && b ? `${hrx.name(s.fromId)} عايز يبدّل: تاخد ${txt(a)} وهو ياخد ${txt(b)}` : `${hrx.name(s.fromId)} عايزك تاخد شيفته ${txt(a)}`}
        {s.needsManager ? <Badge size="sm" tone="warn" className="ms-1">شيفتين ورا بعض</Badge> : null}
      </span>
      <Button size="sm" icon={<Check />} onClick={() => onAnswer(true)}>موافق</Button>
      <Button size="sm" variant="ghost" icon={<X />} onClick={() => onAnswer(false)}>مش موافق</Button>
    </div>
  );
}

function OffDialog({ hrx, row, rows, mates, need, onClose, onAlone, onCover }: { hrx: Hrx; row: RotaShift; rows: RotaShift[]; mates: string[]; need: number; onClose: () => void; onAlone: () => void; onCover: (toId: string, double: boolean) => void }) {
  const me = hrx.staff!.id;
  const rule = ruleOf(hrx.settings, hrx.fileOfMember(me).contractTypeId);
  const c = canTakeOff({ rows, row, memberId: me, need, offMode: rule.offMode, offDays: rule.offDays, today: hrx.today });
  const opts = coverOptions(rows, row.date, row.station ?? "", mates, me, true).filter((o) => o.free || ruleOf(hrx.settings, hrx.fileOfMember(o.memberId).contractTypeId).doubleShiftCover);
  const [to, setTo] = useState(opts[0]?.memberId ?? "");
  const pick = opts.find((o) => o.memberId === to);
  return (
    <Dialog open onClose={onClose} title={`راحة يوم ${dayName(row.date)}`} description={c.ok ? (c.alone ? "الشيفت هيفضل مغطّى من غيرك." : c.reason) : c.reason}
      footer={c.ok ? (c.alone ? <Button onClick={onAlone}>خد اليوم راحة</Button> : <Button disabled={!pick} onClick={() => pick && onCover(pick.memberId, pick.double)}>ابعت لزميلي</Button>) : <Button variant="ghost" onClick={onClose}>تمام</Button>}>
      {c.ok && !c.alone ? (opts.length ? (
        <div className="grid gap-2">
          <Select label="مين يغطيك؟" value={to} onChange={(e) => setTo(e.target.value)} options={opts.map((o) => ({ value: o.memberId, label: `${hrx.name(o.memberId)}${o.double ? " (شيفتين ورا بعض)" : " (فاضي اليوم ده)"}` }))} />
          {pick?.double ? <p className="text-[12.5px] text-warn">زميلك هيشتغل شيفتين ورا بعض: بعد موافقته لازم الإدارة توافق.</p> : null}
        </div>
      ) : <p className="text-[13.5px] text-muted">مفيش زميل متاح يغطيك اليوم ده. اختار يوم تاني أو كلّم الإدارة.</p>) : null}
    </Dialog>
  );
}

type Ask = Parameters<ReturnType<typeof rotaApi>["ask"]>[0];
function SwapDialog({ hrx, row, rows, mates, shifts, onClose, onSend }: { hrx: Hrx; row: RotaShift; rows: RotaShift[]; mates: string[]; shifts: JobShift[]; onClose: () => void; onSend: (l: Ask[]) => void }) {
  const me = hrx.staff!.id;
  const [to, setTo] = useState(mates[0] ?? "");
  const [mode, setMode] = useState<"swap" | "give">("swap");
  const theirs = rows.filter((r) => r.membershipId === to && r.date >= hrx.today).sort((a, b) => a.date.localeCompare(b.date));
  const [back, setBack] = useState("");
  const [weekly, setWeekly] = useState(false);
  const backRow = theirs.find((r) => r.id === back) ?? null;
  const name = (r: RotaShift) => `${dayName(r.date)} · ${shifts.find((s) => parseStation(r.station)?.shiftId === s.id)?.name ?? `${r.start}-${r.end}`}`;
  // شيفتين ورا بعض = الزميل عنده شيفت تاني نفس اليوم (أو أنا في التبديل)
  const doubleFor = (who: string, date: string, except: string | null) => rows.some((r) => r.membershipId === who && r.date === date && r.id !== except);
  const build = (): Ask[] => {
    const pairs = weekly ? weeklyPairs(rows, me, to, row, mode === "swap" ? backRow : null) : [{ mine: row, back: mode === "swap" ? backRow : null }];
    return pairs.map((p) => ({ shift: p.mine, fromId: me, toId: to, kind: mode, backShiftId: p.back?.id ?? null, reason: "",
      needsManager: doubleFor(to, p.mine.date, p.back?.id ?? null) || (!!p.back && doubleFor(me, p.back.date, p.mine.id)) }));
  };
  const list = to && (mode === "give" || backRow) ? build() : [];
  return (
    <Dialog open onClose={onClose} title={`تبديل شيفت ${dayName(row.date)}`} description="لازم زميلك يوافق، وبعدها التبديل بيتنفذ لوحده وحضور اليوم بيتحسب للي اشتغل."
      footer={<Button disabled={!list.length} onClick={() => onSend(list)}>{list.length > 1 ? `ابعت ${list.length} طلب` : "ابعت لزميلي"}</Button>}>
      <div className="grid gap-3">
        {mates.length ? <Select label="زميلك" value={to} onChange={(e) => { setTo(e.target.value); setBack(""); }} options={mates.map((m) => ({ value: m, label: hrx.name(m) }))} /> : <p className="text-[13.5px] text-muted">مفيش زمايل في نفس وظيفتك.</p>}
        <Select label="نوع التبديل" value={mode} onChange={(e) => setMode(e.target.value as "swap" | "give")} options={[{ value: "swap", label: "ياخد شيفتي وأنا آخد شيفت من شيفتاته" }, { value: "give", label: "ياخد شيفتي بس" }]} />
        {mode === "swap" ? <Select label="الشيفت اللي هتاخده منه" value={back} onChange={(e) => setBack(e.target.value)} options={[{ value: "", label: "— اختار —" }, ...theirs.map((r) => ({ value: r.id, label: name(r) }))]} /> : null}
        <Switch checked={weekly} onChange={setWeekly} label="كل أسبوع" description="نفس اليوم كل أسبوع لحد آخر الجدول المنشور، وزميلك بيوافق على كل أسبوع." />
        {list.some((x) => x.needsManager) ? <p className="text-[12.5px] text-warn">في يوم هيبقى فيه حد شيفتين ورا بعض: بعد موافقة زميلك لازم الإدارة توافق.</p> : null}
      </div>
    </Dialog>
  );
}
