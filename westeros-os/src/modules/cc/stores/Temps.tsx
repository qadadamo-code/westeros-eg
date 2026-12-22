/**
 * المخازن ← حرارة الثلاجات (Saqr 2026-12-12, suggestion 10): every fridge and freezer is read twice a day (morning and
 * evening, times set by the management). A big thermometer per warehouse, a red alarm when a reading is out of the
 * warehouse's range, and a popup for the management on any page (TempAlarm).
 */
import { useEffect, useMemo, useState } from "react";
import { AlarmClock, Camera, Check, Minus, Plus, Settings2, Snowflake, Thermometer, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo, useScope } from "@/data/hooks";
import type { StorageLocation } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, EmptyState, Input, useToast } from "@/ui";
import { listsOf } from "../lib";
import { isManagement } from "../perms";
import { useCc } from "../useCc";
import { uploadTaskPhoto } from "../tasks/photo";
import { coldKind, DEFAULT_RANGE, DEFAULT_TIMES, missingSlots, readingOf, TEMP_TASK, tempState, type Reading, type TempState } from "./temps";

const CAIRO = "Africa/Cairo";
export const hmCairo = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: CAIRO, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const dayCairo = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: CAIRO }).format(new Date(iso));
const SLOT = ["الصبح", "بالليل"] as const;
const STATE: Record<TempState, { label: string; color: string; tone: "ok" | "danger" | "info" }> = {
  ok: { label: "تمام", color: "var(--sf-ok)", tone: "ok" },
  high: { label: "سخنة زيادة", color: "var(--sf-danger)", tone: "danger" },
  low: { label: "باردة زيادة", color: "var(--sf-info)", tone: "info" },
};
const deg = (t: number) => `${t > 0 ? "+" : ""}${t}°`;

/** the cold warehouses, their ranges and today's readings (live) */
export function useTemps() {
  const cc = useCc();
  const lists = cc.lists;
  const times = lists.tempTimes ?? DEFAULT_TIMES;
  const since = useMemo(() => new Date(Date.now() - 8 * 86400_000).toISOString().slice(0, 10), []);
  const log = useLive("staffTaskLog", { gte: { doneAt: `${since}T00:00:00Z` } }).data;
  const cold = cc.viewWarehouses.map((l) => ({ l, kind: coldKind(l) })).filter((x): x is { l: StorageLocation; kind: "fridge" | "freezer" } => !!x.kind);
  const rangeOf = (l: StorageLocation, kind: "fridge" | "freezer") => lists.tempRanges?.[l.id] ?? DEFAULT_RANGE[kind];
  const readings = useMemo(() => log.map((r) => readingOf(r, times, hmCairo)).filter((r): r is Reading => !!r).sort((a, b) => b.at.localeCompare(a.at)), [log, times]);
  const today = dayCairo(new Date().toISOString());
  return { cc, times, cold, rangeOf, readings, today, todayOf: (id: string) => readings.filter((r) => r.locationId === id && dayCairo(r.at) === today) };
}

export default function Temps() {
  const t = useTemps();
  const { staff } = useSession();
  const boss = isManagement(staff);
  const [rec, setRec] = useState<{ l: StorageLocation; kind: "fridge" | "freezer" } | null>(null);
  const [setup, setSetup] = useState(false);
  const [now, setNow] = useState(() => hmCairo(new Date().toISOString()));
  useEffect(() => { const i = setInterval(() => setNow(hmCairo(new Date().toISOString())), 60_000); return () => clearInterval(i); }, []);
  if (!t.cold.length) {
    return <Card><div className="p-5"><EmptyState icon={<Snowflake />} title="مفيش ثلاجات أو فريزرات" body="من المخازن، خلّي نوع المخزن «مبرد» أو «مجمد» علشان يظهر هنا ويتسجل حرارته مرتين في اليوم." /></div></Card>;
  }
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-ink-3">قرايتين كل يوم: <b className="text-ink-2">{SLOT[0]} <span className="num">{t.times[0]}</span></b> و<b className="text-ink-2">{SLOT[1]} <span className="num">{t.times[1]}</span></b></p>
        {boss ? <Button variant="secondary" icon={<Settings2 />} onClick={() => setSetup(true)}>الحدود والمواعيد</Button> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {t.cold.map(({ l, kind }) => {
          const range = t.rangeOf(l, kind);
          const today = t.todayOf(l.id);
          const last = t.readings.find((r) => r.locationId === l.id) ?? null;
          const st = last ? tempState(last.temp, range) : null;
          const miss = missingSlots(today, now, t.times);
          const week = t.readings.filter((r) => r.locationId === l.id).slice(0, 14).reverse();
          return (
            <Card key={l.id} className={cn("grid gap-4 p-5", st && st !== "ok" && "ring-2 ring-[var(--sf-danger)]")}>
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0"><span className="block truncate text-[16px] font-bold text-ink">{l.name.ar}</span><span className="text-[12.5px] text-ink-3">{kind === "freezer" ? "فريزر" : "ثلاجة"} · المسموح <span className="num">{deg(range.min)} إلى {deg(range.max)}</span></span></span>
                {st ? <Badge tone={STATE[st].tone}>{STATE[st].label}</Badge> : <Badge tone="neutral">لسه</Badge>}
              </div>
              <div className="flex items-center gap-4">
                <Gauge temp={last?.temp ?? null} range={range} />
                <div className="grid flex-1 gap-2">
                  {[0, 1].map((s) => {
                    const r = today.find((x) => x.slot === s);
                    const late = miss.includes(s as 0 | 1);
                    return (
                      <div key={s} className={cn("flex items-center justify-between rounded-xl border px-3 py-2 text-[13px]", r ? "border-line" : late ? "border-[var(--sf-warn)] bg-[var(--sf-warn)]/10" : "border-dashed border-line")}>
                        <span className="text-ink-3">{SLOT[s]} <span className="num">{t.times[s]}</span></span>
                        {r ? <b className="num" style={{ color: STATE[tempState(r.temp, range)].color }}>{deg(r.temp)}</b> : late ? <span className="flex items-center gap-1 font-semibold text-warn"><AlarmClock className="size-3.5" />اتأخرت</span> : <span className="text-ink-3">لسه</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
              {week.length > 1 ? (
                <div className="flex h-10 items-end gap-1" aria-label="آخر القرايات">
                  {week.map((r, i) => {
                    const span = Math.max(1, range.max - range.min + 10);
                    const h = Math.min(100, Math.max(10, ((r.temp - (range.min - 5)) / span) * 100));
                    return <span key={i} title={`${deg(r.temp)} · ${dayCairo(r.at)} ${hmCairo(r.at)}`} className="flex-1 rounded-t" style={{ height: `${h}%`, background: STATE[tempState(r.temp, range)].color, opacity: 0.85 }} />;
                  })}
                </div>
              ) : null}
              <Button size="lg" icon={<Thermometer />} onClick={() => setRec({ l, kind })}>سجّل الحرارة</Button>
            </Card>
          );
        })}
      </div>
      {rec ? <RecordDialog l={rec.l} range={t.rangeOf(rec.l, rec.kind)} kind={rec.kind} onClose={() => setRec(null)} /> : null}
      {setup ? <SetupDialog cold={t.cold} rangeOf={t.rangeOf} times={t.times} onClose={() => setSetup(false)} /> : null}
    </div>
  );
}

/** a thermometer: the fill shows where the reading sits against the allowed range */
function Gauge({ temp, range }: { temp: number | null; range: { min: number; max: number } }) {
  const lo = range.min - 8, hi = range.max + 8;
  const f = temp == null ? 0 : Math.min(1, Math.max(0.06, (temp - lo) / (hi - lo)));
  const color = temp == null ? "var(--sf-line)" : STATE[tempState(temp, range)].color;
  const y = (v: number) => 92 - ((v - lo) / (hi - lo)) * 80;
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 40 120" className="h-28 w-9 shrink-0" style={{ maxWidth: "none" }} aria-hidden>
        <rect x="13" y="8" width="14" height="88" rx="7" fill="none" stroke="currentColor" className="text-line" strokeWidth="2" />
        <rect x="16" y={92 - f * 80} width="8" height={f * 80 + 6} rx="4" fill={color} />
        <rect x="9" y={y(range.max)} width="22" height={Math.max(2, y(range.min) - y(range.max))} fill={"var(--sf-ok)"} opacity="0.14" />
        <circle cx="20" cy="104" r="11" fill={color} />
      </svg>
      <span className="num text-[30px] font-extrabold leading-none" style={{ color: temp == null ? undefined : color }}>{temp == null ? "—" : deg(temp)}</span>
    </div>
  );
}

export function RecordDialog({ l, range, kind, onClose }: { l: StorageLocation; range: { min: number; max: number }; kind: "fridge" | "freezer"; onClose: () => void }) {
  const db = useDb();
  const repo = useRepo();
  const { restaurantId } = useScope();
  const { staff } = useSession();
  const { toast } = useToast();
  const [v, setV] = useState(String(kind === "freezer" ? -18 : 3));
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Number(v.replace(",", "."));
  const ok = v.trim() !== "" && Number.isFinite(n) && n > -60 && n < 60;
  const st = ok ? tempState(n, range) : null;
  const step = (d: number) => setV(String(Math.round(((ok ? n : 0) + d) * 10) / 10));
  const pick = async (f: File | undefined) => {
    if (!f || !restaurantId) return;
    const r = await uploadTaskPhoto(repo, restaurantId, f);
    if ("error" in r) toast({ tone: "error", title: r.error }); else setPhoto(r.photo);
  };
  const needPhoto = st !== null && st !== "ok" && !photo;
  const save = async () => {
    if (!ok || needPhoto) return;
    setBusy(true);
    try {
      await db.insert("staffTaskLog", { branchId: l.branchId, taskId: `${TEMP_TASK}${l.id}`, title: String(n), place: l.name.ar, dueAt: null, doneBy: staff?.id ?? null, doneAt: new Date().toISOString(), ...(photo ? { photo } : {}) } as never);
      if (st === "ok") toast({ tone: "success", title: `اتسجلت ${deg(n)} · ${l.name.ar}` });
      else toast({ tone: "error", title: `الحرارة ${deg(n)} برا المسموح!`, description: "الإدارة اتبلغت. شوف باب الثلاجة والكهربا وانقل الأكل الحساس لمكان تاني لحد ما تتظبط." });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "ما اتسجلتش", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={`حرارة ${l.name.ar}`} description={`المسموح من ${deg(range.min)} إلى ${deg(range.max)}`}
      footer={<div className="grid w-full grid-cols-[1fr_auto] gap-2"><Button size="lg" icon={<Check />} loading={busy} disabled={!ok || needPhoto} onClick={() => void save()}>سجّل</Button><Button variant="ghost" onClick={onClose}>إلغاء</Button></div>}>
      <div className="grid gap-4">
        <div className="flex items-center justify-center gap-3">
          <Button variant="secondary" size="lg" aria-label="أقل" icon={<Minus />} onClick={() => step(-0.5)} />
          <div className="w-32"><Input inputMode="decimal" dir="ltr" className="num text-center text-[28px] font-extrabold" value={v} onChange={(e) => setV(e.target.value)} aria-label="الحرارة" /></div>
          <Button variant="secondary" size="lg" aria-label="أكتر" icon={<Plus />} onClick={() => step(0.5)} />
        </div>
        {st ? <div className="rounded-xl px-4 py-3 text-center text-[15px] font-bold" style={{ background: `color-mix(in srgb, ${STATE[st].color} 14%, transparent)`, color: STATE[st].color }}>{st === "ok" ? "✓ الحرارة تمام" : `⚠️ ${STATE[st].label}، هتتبلغ الإدارة`}</div> : null}
        <label className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed py-3 text-[13.5px] hover:text-ink", needPhoto ? "border-danger text-danger" : "border-line text-ink-3")}>
          <Camera className="size-4" />{photo ? "اتاخدت صورة الترمومتر ✓" : st && st !== "ok" ? "صوّر الترمومتر (إجباري لأن الحرارة برا المسموح)" : "صورة الترمومتر (اختياري)"}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
      </div>
    </Dialog>
  );
}

function SetupDialog({ cold, rangeOf, times, onClose }: { cold: { l: StorageLocation; kind: "fridge" | "freezer" }[]; rangeOf: (l: StorageLocation, k: "fridge" | "freezer") => { min: number; max: number }; times: [string, string]; onClose: () => void }) {
  const cc = useCc();
  const db = useDb();
  const { toast } = useToast();
  const [r, setR] = useState(() => Object.fromEntries(cold.map(({ l, kind }) => [l.id, { min: String(rangeOf(l, kind).min), max: String(rangeOf(l, kind).max) }])));
  const [tm, setTm] = useState<[string, string]>(times);
  const save = async () => {
    if (!cc.prod.settings) return;
    const ranges = { ...(cc.lists.tempRanges ?? {}) };
    for (const [id, x] of Object.entries(r)) { const a = Number(x.min), b = Number(x.max); if (Number.isFinite(a) && Number.isFinite(b) && a < b) ranges[id] = { min: a, max: b }; }
    await db.update("mfgSettings", cc.prod.settings.id, { lists: { ...listsOf(cc.prod.settings), tempRanges: ranges, tempTimes: tm } });
    toast({ tone: "success", title: "اتحفظت الحدود والمواعيد" });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} size="md" title="الحدود والمواعيد" description="الثلاجة عادة من 0° لـ 5°، والفريزر من −25° لـ −15°."
      footer={<div className="flex w-full gap-2"><Button icon={<Check />} onClick={() => void save()}>احفظ</Button><Button variant="ghost" icon={<X />} onClick={onClose}>إلغاء</Button></div>}>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-[13px]"><span className="text-ink-3">قراية {SLOT[0]}</span><Input type="time" value={tm[0]} onChange={(e) => setTm([e.target.value, tm[1]])} /></label>
          <label className="grid gap-1 text-[13px]"><span className="text-ink-3">قراية {SLOT[1]}</span><Input type="time" value={tm[1]} onChange={(e) => setTm([tm[0], e.target.value])} /></label>
        </div>
        {cold.map(({ l, kind }) => (
          <div key={l.id} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2">
            <span className="truncate text-[14px] font-semibold">{kind === "freezer" ? "❄️" : "🧊"} {l.name.ar}</span>
            <Input dir="ltr" inputMode="decimal" aria-label="أقل حرارة" className="num text-center" value={r[l.id]?.min ?? ""} onChange={(e) => setR({ ...r, [l.id]: { ...r[l.id], min: e.target.value } })} />
            <Input dir="ltr" inputMode="decimal" aria-label="أعلى حرارة" className="num text-center" value={r[l.id]?.max ?? ""} onChange={(e) => setR({ ...r, [l.id]: { ...r[l.id], max: e.target.value } })} />
          </div>
        ))}
        <p className="text-[12px] text-ink-3">العمود الأول أقل حرارة مسموحة، والتاني أعلى حرارة.</p>
      </div>
    </Dialog>
  );
}

/** the management's popup on any page: a reading out of range in the last 12 hours, until «شفتها» on this device */
const ACK = "westeros.tempAck";
const acked = () => { try { return new Set((localStorage.getItem(ACK) ?? "").split(",")); } catch { return new Set<string>(); } };
export function TempAlarm() {
  const { staff } = useSession();
  return isManagement(staff) ? <Alarm /> : null;
}
function Alarm() {
  const t = useTemps();
  const [, bump] = useState(0);
  const seen = acked();
  const cutoff = new Date(Date.now() - 12 * 3600_000).toISOString();
  const bad = t.readings.filter((r) => r.at >= cutoff && !seen.has(`${r.locationId}@${r.at}`)).flatMap((r) => {
    const w = t.cold.find((x) => x.l.id === r.locationId);
    if (!w) return [];
    const st = tempState(r.temp, t.rangeOf(w.l, w.kind));
    return st === "ok" ? [] : [{ r, w, st }];
  });
  if (!bad.length) return null;
  const ack = () => { try { localStorage.setItem(ACK, [...seen, ...bad.map((b) => `${b.r.locationId}@${b.r.at}`)].slice(-200).join(",")); } catch { /* private mode */ } bump((n) => n + 1); };
  return (
    <Dialog open onClose={ack} size="sm" title="⚠️ حرارة برا المسموح" footer={<Button className="w-full" icon={<Check />} onClick={ack}>شفتها</Button>}>
      <ul className="grid gap-2">
        {bad.map(({ r, w, st }) => (
          <li key={r.at + r.locationId} className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
            <span><b>{w.l.name.ar}</b><span className="block text-[12px] text-ink-3">{hmCairo(r.at)} · {t.cc.memberById.get(r.by ?? "")?.name ?? ""}</span></span>
            <b className="num text-[20px]" style={{ color: STATE[st].color }}>{deg(r.temp)}</b>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
