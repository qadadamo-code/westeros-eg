/**
 * الموارد البشرية ← أجهزة البصمة (Saqr 2026-12-18): every known kind of fingerprint / face terminal the system can link
 * with; the user picks the one they have and types only what that kind needs to link. ZKTeco terminals with ADMS
 * («Cloud Server Setting») push each punch to /iclock/cdata the moment it happens; any other terminal works through the
 * attendance file of its own software (Excel/CSV). Brands whose own push is not built yet are listed as «قريباً».
 */
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, Copy, Monitor, FileSpreadsheet, Fingerprint, Globe, Power, RefreshCw, Router, Upload, Wifi } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { AttendanceDevice } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, Input, Select, useToast } from "@/ui";
import { useHr } from "@/modules/hr/useHr";
import { importPunches, registerDevice, rotateDeviceSecret, HrError } from "@/modules/hr/ops";
import { parseAttendanceCsv, type CsvPunch } from "@/modules/hr/lib/zkteco";
import { useArea } from "../useAccess";
import { StationSetup } from "../print/StationSetup";
import { FingerSendDialog } from "./FingerSend";
import { listStations, stationAlive, type StationRow } from "../print/station";

type Link = "push" | "lan" | "file" | "soon";
interface Kind { id: string; brand: string; title: string; link: Link; models: string[]; how: string }

/** the terminals people actually buy in Egypt and the Gulf, grouped by how they link */
export const DEVICE_KINDS: Kind[] = [
  { id: "zk-push", brand: "ZKTeco", title: "ZKTeco بخاصية Cloud Server (ADMS)", link: "push", how: "البصمة بتوصل للنظام أول بأول عن طريق الإنترنت",
    models: ["SpeedFace-V5L", "SpeedFace-V4L", "ProFace X", "MB160", "MB360", "MB460", "MB560-VL", "iFace 702", "iFace 880", "uFace 800", "uFace 302", "K40 Pro", "K50", "F18", "F22", "G4", "Horus E1", "xFace 600", "Inbio", "موديل تاني"] },
  { id: "zk-lan", brand: "ZKTeco", title: "ZKTeco على شبكة المطعم (من غير Cloud Server)", link: "lan", how: "برنامج محطة الطباعة على كمبيوتر أو تابلت المطعم بيسحب البصمات من الجهاز كل 3 دقايق ويرفعها لحاله",
    models: ["K14 Pro", "K14", "K20", "K40", "X628", "U160", "iClock 360", "TX628", "MB20", "MB160", "موديل تاني"] },
  { id: "zk-file", brand: "ZKTeco", title: "ZKTeco بالفلاشة أو ملف", link: "file", how: "تنزّل ملف الحضور من برنامج ZKTime / ZKBio Time أو فلاشة وترفعه هنا",
    models: ["K14", "K20", "X628", "U160", "iClock 360", "TX628", "MB20", "موديل تاني"] },
  { id: "zk-biotime", brand: "ZKTeco", title: "برنامج ZKBio Time / BioTime 8", link: "file", how: "صدّر تقرير البصمات Excel/CSV من البرنامج وارفعه هنا", models: ["BioTime 8", "ZKBio Time", "ZKTime 5"] },
  { id: "hik", brand: "Hikvision", title: "Hikvision (DS-K1T)", link: "soon", how: "الربط المباشر قريباً. لحد ما يجهز: ملف الحضور من برنامج iVMS-4200 أو Hik-Connect", models: ["DS-K1T341", "DS-K1T343", "DS-K1T671", "DS-K1T804", "موديل تاني"] },
  { id: "suprema", brand: "Suprema", title: "Suprema (BioStar 2)", link: "soon", how: "الربط المباشر قريباً. لحد ما يجهز: تقرير الحضور من BioStar 2", models: ["BioStation 2", "BioLite N2", "FaceStation F2", "BioEntry W2"] },
  { id: "anviz", brand: "Anviz", title: "Anviz (CrossChex)", link: "soon", how: "الربط المباشر قريباً. لحد ما يجهز: ملف الحضور من CrossChex", models: ["W1 Pro", "C2 Pro", "FaceDeep 3", "EP300", "موديل تاني"] },
  { id: "dahua", brand: "Dahua", title: "Dahua (ASA / ASI)", link: "soon", how: "الربط المباشر قريباً. لحد ما يجهز: ملف الحضور من SmartPSS", models: ["ASA1222", "ASI7213", "ASA3213", "موديل تاني"] },
  { id: "other", brand: "أي جهاز", title: "أي جهاز تاني", link: "file", how: "أي جهاز برنامجه بيطلع ملف Excel/CSV فيه رقم الموظف والتاريخ والوقت", models: ["غير محدد"] },
];
const LINK: Record<Link, { label: string; tone: "ok" | "info" | "neutral" }> = { push: { label: "مباشر", tone: "ok" }, lan: { label: "من الشبكة", tone: "ok" }, file: { label: "بالملف", tone: "info" }, soon: { label: "قريباً مباشر", tone: "neutral" } };
const kindOf = (model: string) => DEVICE_KINDS.find((k) => model.startsWith(`${k.id}:`)) ?? DEVICE_KINDS[0];
const modelName = (model: string) => (model.includes(":") ? model.split(":").slice(1).join(":") : model);
/** a network terminal keeps its address as "lan:<ip>:<port>[:<comm key>]" */
const lanOf = (d: AttendanceDevice) => d.allowedIps.find((a) => a.startsWith("lan:"))?.slice(4) ?? null;

export default function FingerDevices() {
  const rights = useArea();
  const devices = useLive("attendanceDevices").data;
  const [pick, setPick] = useState<Kind | null>(null);
  const [setup, setSetup] = useState<{ device: AttendanceDevice | null; serial: string; secret: string | null; lan?: boolean; branchId?: string | null } | null>(null);
  const [file, setFile] = useState(false);
  const server = typeof location !== "undefined" ? location.hostname : "";
  const ready = useServerReady();
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<Router />} title="أجهزة البصمة المربوطة" subtitle="البصمة اللي بتوصل من الجهاز بتظهر في الحضور والتأخير على طول" />
        <div className="grid gap-3 px-5 pb-5">
          {/* الأجهزة المربوطة «من الشبكة» (برنامج المحطة) ما بتحتاجش الاستقبال المباشر من الإنترنت، فالتنبيه بيظهر بس لجهاز مباشر (Saqr 2026-12-19) */}
          {ready === false && devices.some((d) => d.active && !lanOf(d)) ? (
            <p className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2.5 text-[13.5px] font-semibold text-warn">الاستقبال المباشر من الإنترنت لسه مش متفعل على السيرفر. اربط الجهاز «من الشبكة» عن طريق برنامج المحطة، أو ارفع ملف الحضور لحد ما يتفعل.</p>
          ) : null}
          {devices.length ? (
            <ul className="grid gap-2.5 md:grid-cols-2">
              {devices.map((d) => <DeviceRow key={d.id} d={d} readOnly={!rights.edit} onSetup={(secret) => setSetup({ device: d, serial: d.serial, secret, lan: !!lanOf(d), branchId: d.branchId })} />)}
            </ul>
          ) : (
            <EmptyState compact icon={<Fingerprint />} title="لسه مفيش جهاز مربوط" body="اختار نوع جهازك من تحت" />
          )}
        </div>
      </Card>
      {devices.some((d) => lanOf(d)) ? (
        <Card>
          <CardHeader icon={<Monitor />} title="محطة البصمة على كمبيوتر الفرع" subtitle="هي اللي بتسحب البصمات من أجهزة الفرع اللي على شبكة المطعم كل 3 دقايق (ونفس البرنامج بيطبع لو عندك طابعات)" />
          <div className="grid gap-3 px-5 pb-5">
            {[...new Set(devices.filter((d) => lanOf(d) && d.active).map((d) => d.branchId ?? ""))].map((b) => <BranchStation key={b} branchId={b || null} lan={devices.filter((d) => lanOf(d) && d.active && (d.branchId ?? "") === b)} />)}
          </div>
        </Card>
      ) : null}
      <Card>
        <CardHeader icon={<Fingerprint />} title="اختار نوع جهازك" subtitle="«مباشر» = البصمة بتوصل لحظتها · «من الشبكة» = كمبيوتر المطعم بيسحبها كل 3 دقايق · «بالملف» = بترفع ملف الحضور" />
        <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
          {DEVICE_KINDS.map((k) => (
            <li key={k.id}>
              <button type="button" disabled={!rights.edit} onClick={() => (k.link === "push" || k.link === "lan" ? setPick(k) : setFile(true))}
                className="grid h-full w-full content-start gap-2 rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-line-strong hover:bg-surface-2 disabled:opacity-60">
                <span className="flex items-center gap-2">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brass/15 text-brass-text">{k.link === "push" ? <Wifi className="size-5" /> : k.link === "lan" ? <Router className="size-5" /> : <FileSpreadsheet className="size-5" />}</span>
                  <span className="min-w-0 flex-1"><span className="block text-[12px] font-semibold text-muted">{k.brand}</span><span className="block text-[15px] font-bold leading-tight">{k.title}</span></span>
                  <Badge tone={LINK[k.link].tone} size="sm">{LINK[k.link].label}</Badge>
                </span>
                <span className="text-[13px] text-ink-2">{k.how}</span>
                <span className="num truncate text-[12px] text-muted" dir="ltr">{k.models.filter((m) => !/[\u0600-\u06FF]/.test(m)).slice(0, 6).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {pick ? <AddDevice kind={pick} onClose={() => setPick(null)} onDone={(s) => { setPick(null); setSetup({ device: null, ...s, lan: pick.link === "lan" }); }} /> : null}
      {setup ? (setup.lan ? <LanSetupDialog serial={setup.serial} branchId={setup.branchId ?? null} onClose={() => setSetup(null)} /> : <SetupDialog server={server} serial={setup.serial} secret={setup.secret} onClose={() => setSetup(null)} />) : null}
      {file ? <FileImport onClose={() => setFile(false)} /> : null}
    </div>
  );
}

/** does the server answer terminals? 503 = not configured, anything else (401 for an unknown SN) = ready */
function useServerReady(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (typeof location === "undefined" || /localhost|127\.0\.0\.1/.test(location.host)) return;
    fetch("/iclock/cdata?SN=CHECK0000", { cache: "no-store" }).then((r) => setOk(r.status !== 503 && r.status !== 404)).catch(() => setOk(null));
  }, []);
  return ok;
}

function DeviceRow({ d, readOnly, onSetup }: { d: AttendanceDevice; readOnly: boolean; onSetup: (secret: string | null) => void }) {
  const db = useDb();
  const hr = useHr();
  const branches = useLive("branches").data;
  const online = !!d.lastSeenAt && Date.now() - Date.parse(d.lastSeenAt) < 15 * 60_000;
  const k = kindOf(d.model);
  const lan = lanOf(d);
  const lanErr = lan && d.lastStamp?.startsWith("error: ") ? d.lastStamp.slice(7) : null;
  const [send, setSend] = useState(false);
  // موظفين الجهاز = موظفين فرعه + اللي شغالين في كل الفروع (Saqr 2026-12-18)
  const members = useLive("memberships").data;
  const profiles = useLive("staffProfiles").data;
  const staff = useMemo(() => {
    const on = members.filter((m) => m.active && m.role !== "owner" && (!m.branchIds.length || !d.branchId || m.branchIds.includes(d.branchId)));
    const finger = new Set(profiles.filter((p) => p.deviceUserId && !p.terminatedAt).map((p) => p.membershipId));
    return { all: on.length, finger: on.filter((m) => finger.has(m.id)).length, branch: on.filter((m) => m.branchIds.length).length };
  }, [members, profiles, d.branchId]);
  return (
    <li className={cn("grid gap-2 rounded-2xl border p-3", d.active ? "border-line" : "border-dashed border-line opacity-70")}>
      <div className="flex items-center gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", online ? "bg-ok-soft text-ok" : "bg-surface-3 text-muted")}><Fingerprint className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{d.name}</p>
          <p className="truncate text-[12.5px] text-muted">{k.brand} {modelName(d.model)} · {branches.find((b) => b.id === d.branchId)?.name.ar ?? "—"}</p>
          <p className="num truncate text-[12px] text-muted" dir="ltr">SN {d.serial}{lan ? ` · LAN ${lan.split(":").slice(0, 2).join(":")}` : d.allowedIps.length ? ` · IP ${d.allowedIps.join(", ")}` : ""}</p>
        </div>
        <Badge tone={!d.active ? "neutral" : online ? "ok" : "warn"} dot pulse={online}>{!d.active ? "موقوف" : online ? "متصل" : "مش متصل"}</Badge>
      </div>
      <p className="flex items-center gap-1.5 text-[12.5px] text-muted"><Clock3 className="size-3.5" />{d.lastSeenAt ? `آخر اتصال ${new Date(d.lastSeenAt).toLocaleString("ar-EG", { timeZone: hr.tz, dateStyle: "short", timeStyle: "short" })}` : lan ? "لسه ماتسحبش. اتأكد إن برنامج محطة الطباعة شغال على كمبيوتر المطعم" : "لسه ماتصلش. اتأكد من إعدادات الجهاز"}</p>
      <p className="text-[12.5px] text-muted">الموظفين: <b className="num text-ink-2">{staff.all}</b> ({staff.branch} من الفرع + {staff.all - staff.branch} شغالين في كل الفروع) · <b className="num text-ink-2">{staff.finger}</b> ليهم رقم بصمة</p>
      {lanErr ? <p className="rounded-lg bg-warn/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-warn">آخر محاولة سحب ماوصلتش للجهاز: <span dir="ltr">{lanErr}</span></p> : null}
      {readOnly ? null : (
        <div className="flex flex-wrap gap-2">
          {lan && d.active ? <Button size="sm" icon={<Upload />} onClick={() => setSend(true)}>حدّث الأسماء على الجهاز</Button> : null}
          <Button size="sm" variant="outline" icon={<Globe />} onClick={() => onSetup(null)}>خطوات الإعداد</Button>
          {lan ? null : <Button size="sm" variant="ghost" icon={<RefreshCw />} onClick={async () => onSetup(await rotateDeviceSecret(db, d.id))}>مفتاح جديد</Button>}
          <Button size="sm" variant="ghost" icon={<Power />} onClick={() => db.update("attendanceDevices", d.id, { active: !d.active })}>{d.active ? "وقّف" : "شغّل"}</Button>
        </div>
      )}
      {send ? <FingerSendDialog deviceId={d.id} onClose={() => setSend(false)} /> : null}
    </li>
  );
}

function AddDevice({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: (s: { serial: string; secret: string; branchId: string | null }) => void }) {
  const db = useDb();
  const hr = useHr();
  const { toast } = useToast();
  const branches = useLive("branches").data;
  const [f, setF] = useState({ name: "", serial: "", model: kind.models[0], branchId: hr.session.branchId ?? "", ips: "", lanIp: "", lanPort: "4370", commKey: "" });
  const lan = kind.link === "lan";
  const okLan = !lan || (/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(f.lanIp.trim()) && f.lanIp.trim().split(".").every((x) => Number(x) <= 255) && Number(f.lanPort) > 0 && Number(f.lanPort) < 65536);
  const [busy, setBusy] = useState(false);
  const branchId = f.branchId || branches[0]?.id || "";
  const okSerial = /^[A-Za-z0-9_-]{4,40}$/.test(f.serial.trim());
  const myIp = async () => {
    try { const r = await fetch("/api/my-ip", { cache: "no-store" }).then((x) => x.json() as Promise<{ ip: string }>); if (r.ip) setF((v) => ({ ...v, ips: r.ip })); else throw new Error(); }
    catch { toast({ tone: "error", title: "ماقدرناش نجيب الـ IP", description: "اكتبه بإيدك، أو سيبه فاضي واستخدم المفتاح" }); }
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await registerDevice(db, { branchId, name: f.name, serial: f.serial.trim(), model: `${kind.id}:${f.model}`, timezone: hr.tz, allowedIps: lan ? [`lan:${f.lanIp.trim()}:${Number(f.lanPort) || 4370}${f.commKey.trim() ? `:${f.commKey.trim().replace(/\D/g, "")}` : ""}`] : f.ips.split(/[\s,]+/).filter(Boolean) });
      onDone({ serial: f.serial.trim(), secret: r.secret, branchId: branchId || null });
    } catch (e) {
      toast({ tone: "error", title: e instanceof HrError && e.code === "serial_taken" ? "الرقم التسلسلي ده متسجل قبل كده" : "الرقم التسلسلي مش صح" });
    } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="md" title={`ربط ${kind.title}`} description="الرقم التسلسلي مكتوب على ضهر الجهاز، أو من القائمة ← معلومات النظام ← معلومات الجهاز (Serial Number)"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button icon={<CheckCircle2 />} loading={busy} disabled={!okSerial || !okLan || !branchId} onClick={save}>اربط الجهاز</Button></div>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="الموديل" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} options={kind.models.map((m) => ({ value: m, label: m }))} />
        <Select label="الفرع" value={branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} options={branches.map((b) => ({ value: b.id, label: b.name.ar }))} />
        <Input label="اسم الجهاز" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="بصمة باب العاملين" />
        <Input label="الرقم التسلسلي (SN)" dir="ltr" value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} placeholder="CQZ7231460021" />
        {lan ? (
          <>
            <Input label="IP الجهاز على شبكة المطعم" dir="ltr" inputMode="decimal" value={f.lanIp} onChange={(e) => setF({ ...f, lanIp: e.target.value })} placeholder="192.168.1.201"
              hint="من الجهاز: القائمة ← الاتصال ← Ethernet ← IP Address" />
            <div className="grid grid-cols-2 gap-3">
              <Input label="البورت" dir="ltr" inputMode="numeric" value={f.lanPort} onChange={(e) => setF({ ...f, lanPort: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="4370" />
              <Input label="Comm Key (لو موجود)" dir="ltr" inputMode="numeric" value={f.commKey} onChange={(e) => setF({ ...f, commKey: e.target.value.replace(/\D/g, "").slice(0, 9) })} placeholder="0" />
            </div>
            <div className="grid gap-2 rounded-2xl border border-line bg-surface-2 p-3 sm:col-span-2">
              <p className="text-[13.5px] font-bold">برنامج المحطة على كمبيوتر المطعم</p>
              <p className="text-[12.5px] text-muted">الجهاز ده مابيبعتش البصمات لوحده، فبرنامج المحطة على كمبيوتر الفرع (نفس شبكة الجهاز) هو اللي بيسحبها كل 3 دقايق.</p>
              <BranchStation branchId={branchId || null} bare />
            </div>
          </>
        ) : (
        <div className="grid gap-1.5 sm:col-span-2">
          <Input label="IP الإنترنت بتاع الفرع" dir="ltr" value={f.ips} onChange={(e) => setF({ ...f, ips: e.target.value })} placeholder="41.33.xx.xx"
            hint="الجهاز العادي مابيبعتش مفتاح، فالنظام بيقبل بصماته من إنترنت الفرع بس. لازم يكون IP ثابت من شركة الإنترنت" />
          <Button size="sm" variant="outline" className="w-fit" icon={<Wifi />} onClick={myIp}>أنا في الفرع دلوقتي: هات الـ IP</Button>
        </div>
        )}
      </div>
    </Dialog>
  );
}

function LanSetupDialog({ serial, branchId, onClose }: { serial: string; branchId: string | null; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} size="md" title="تشغيل سحب البصمات من الشبكة" description={`الجهاز SN ${serial}`} footer={<div className="flex justify-end"><Button onClick={onClose}>تمام</Button></div>}>
      <ol className="grid list-decimal gap-3 ps-5 text-[14.5px] leading-relaxed">
        <li>جهاز البصمة يكون موصل بكابل على راوتر المطعم (نفس شبكة كمبيوتر المطعم)، وعنوانه ثابت (القائمة ← الاتصال ← Ethernet ← DHCP: OFF)</li>
        <li>محطة البصمة على كمبيوتر الفرع<div className="mt-2"><BranchStation branchId={branchId} bare /></div></li>
        <li>خلي الكمبيوتر شغال: البرنامج بيسحب البصمات كل 3 دقايق، ولو الكمبيوتر اتقفل بيسحب كل اللي فاتها أول ما يشتغل</li>
        <li>في ملف كل موظف: «رقم البصمة» لازم يكون نفس رقمه على الجهاز (User ID)</li>
      </ol>
      <p className="mt-3 text-[13px] text-muted">بعد أول سحب الجهاز هيبان «متصل» هنا، والبصمات هتظهر في الحضور والتأخير.</p>
    </Dialog>
  );
}

function SetupDialog({ server, serial, secret, onClose }: { server: string; serial: string; secret: string | null; onClose: () => void }) {
  const copy = (t: string) => navigator.clipboard?.writeText(t);
  const Code = ({ v }: { v: string }) => (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-3 px-2 py-1"><code className="num text-[14px] font-bold" dir="ltr">{v}</code><button type="button" aria-label="انسخ" onClick={() => copy(v)} className="text-muted hover:text-ink"><Copy className="size-4" /></button></span>
  );
  return (
    <Dialog open onClose={onClose} size="md" title="إعداد الجهاز" description={`على جهاز البصمة نفسه (SN ${serial})`} footer={<div className="flex justify-end"><Button onClick={onClose}>تمام</Button></div>}>
      <ol className="grid list-decimal gap-3 ps-5 text-[14.5px] leading-relaxed">
        <li>القائمة (M/OK) ← <b>Comm.</b> (الاتصال) ← <b>Cloud Server Setting</b></li>
        <li><b>Enable Domain Name</b>: ON، و<b>Server Address</b>: <Code v={server} /></li>
        <li><b>Server Port</b>: <Code v="443" /> و<b>HTTPS</b>: ON (لو الجهاز مافيهوش HTTPS خليه 80)</li>
        <li><b>Enable Proxy Server</b>: OFF، وبعدين احفظ وأعد تشغيل الجهاز</li>
        <li>اتأكد إن الجهاز موصل بالإنترنت (كابل أو واي فاي)، وإن ساعته ومنطقته الزمنية مظبوطين</li>
        <li>في ملف كل موظف: «رقم البصمة» لازم يكون نفس رقمه على الجهاز (User ID)</li>
      </ol>
      <p className="mt-3 text-[13px] text-muted">بعد دقيقة أو اتنين الجهاز هيبان «متصل» هنا، وكل بصمة هتظهر في الحضور على طول.</p>
      {secret ? (
        <div className="mt-3 grid gap-1.5 rounded-xl bg-brass/10 p-3">
          <p className="text-[13px] font-semibold">مفتاح الجهاز (بيظهر مرة واحدة): للأجهزة أو البرامج الوسيطة اللي بتقبل رابط كامل</p>
          <Code v={`https://${server}/api/attendance-push?key=${secret}`} />
        </div>
      ) : null}
    </Dialog>
  );
}

function FileImport({ onClose }: { onClose: () => void }) {
  const db = useDb();
  const hr = useHr();
  const { toast } = useToast();
  const [rows, setRows] = useState<CsvPunch[] | null>(null);
  const [bad, setBad] = useState(0);
  const [busy, setBusy] = useState(false);
  const map = useMemo(() => Object.fromEntries(hr.profiles.filter((p) => p.deviceUserId).map((p) => [p.deviceUserId!, p.membershipId])), [hr.profiles]);
  const linked = rows?.filter((r) => map[r.userId]).length ?? 0;
  return (
    <Dialog open onClose={onClose} size="md" title="رفع ملف الحضور من برنامج الجهاز" description="ملف Excel محفوظ CSV أو TXT فيه: رقم الموظف على الجهاز + التاريخ والوقت (+ دخول/خروج لو موجود)"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button icon={<Upload />} loading={busy} disabled={!rows?.length} onClick={async () => {
          if (!rows) return;
          setBusy(true);
          try {
            const r = await importPunches(db, rows, { serial: "CSV", source: "csv", branchId: hr.session.branchId, tz: hr.tz, map });
            toast({ tone: "success", title: `اتضاف ${r.added} بصمة`, description: `متكرر ${r.duplicates} · مش متربط بموظف ${r.unmapped}` });
            onClose();
          } finally { setBusy(false); }
        }}>ارفع البصمات</Button></div>}>
      <div className="grid gap-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong p-6 text-[14.5px] font-semibold text-muted hover:bg-surface-2">
          <Upload className="size-5" />اختار الملف
          <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const r = parseAttendanceCsv(await f.text());
            setRows(r.punches); setBad(r.errors.length); e.target.value = "";
          }} />
        </label>
        {rows ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-[14px]">
            <b className="num">{rows.length}</b> بصمة · <b className="num">{linked}</b> متربطة بموظفين{bad ? ` · ${bad} سطر فيه مشكلة` : ""}
            {rows.length && linked < rows.length ? <span className="block text-[12.5px] text-muted">اللي مش متربط: رقمه على الجهاز مش مكتوب في «رقم البصمة» في ملف الموظف</span> : null}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * محطة البصمة of one branch (Saqr 2026-12-18): when the branch already has a working station (the print one) it just
 * shows it connected, no download. With none, or only a stopped one, it offers the program; linked from here it is
 * named «محطة البصمة - الفرع». The Windows program and the Android app (1.3+) read LAN terminals.
 */
function BranchStation({ branchId, bare = false, lan = [] }: { branchId: string | null; bare?: boolean; lan?: AttendanceDevice[] }) {
  const db = useDb();
  const branches = useLive("branches").data;
  const [rows, setRows] = useState<StationRow[] | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () => void listStations(db).then((r) => on && setRows(r));
    load();
    const t = setInterval(load, 15_000);
    return () => { on = false; clearInterval(t); };
  }, [db]);
  const name = branches.find((b) => b.id === branchId)?.name.ar ?? "";
  const mine = (rows ?? []).filter((r) => !branchId || !r.branchId || r.branchId === branchId);
  // برنامج أندرويد 1.3 بيسحب البصمة كمان (Saqr 2026-12-18)، فكل المحطات تنفع
  const win = mine;
  const live = win.filter(stationAlive);
  const android = live.some((r) => r.os === "android");
  // محطة شغالة بس ما سحبتش من الجهاز في آخر ربع ساعة = نسخة قديمة من البرنامج (قبل سحب البصمة) أو الجهاز مش على نفس الشبكة
  const unread = lan.filter((d) => !d.lastStamp?.startsWith("error: ") && (!d.lastSeenAt || Date.now() - Date.parse(d.lastSeenAt) > 15 * 60_000));
  const stale = live.length > 0 && unread.length > 0;
  const when = (r: StationRow) => (r.lastSeen ? new Date(r.lastSeen).toLocaleString("ar-EG", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }) : "ما اشتغلتش لسه");
  return (
    <div className={cn("grid gap-2", bare ? "" : "rounded-2xl border border-line p-3")}>
      {bare ? null : <p className="text-[14px] font-bold">{name ? `فرع ${name}` : "الفرع"}</p>}
      {rows === null ? <Badge>بيدور على محطة الفرع…</Badge>
        : live.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ok" dot pulse icon={<CheckCircle2 className="size-3.5" />}>المحطة متصلة وشغالة: {live.map((r) => r.name || "محطة").join("، ")}</Badge>
            {stale ? null : <span className="text-[12.5px] text-muted">مش محتاج تنزّل حاجة</span>}
          </div>
        ) : win.length ? (
          <p className="rounded-lg bg-warn/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-warn">محطة الفرع ({win.map((r) => r.name || "محطة").join("، ")}) مش شغالة دلوقتي، آخر ظهور {when(win[0])}. شغّل الكمبيوتر بتاعها، ولو ما رجعتش نزّل البرنامج تاني عليه.</p>
        ) : (
          <p className="text-[13px] text-ink-2">مفيش محطة في الفرع ده. نزّل البرنامج على كمبيوتر ويندوز أو تابلت أندرويد على نفس شبكة جهاز البصمة، وافتح شاشة المحطة من نفس الجهاز: هتتسجل باسم «محطة البصمة{name ? ` - ${name}` : ""}» (لو مفيش طابعات في الفرع ده).</p>
        )}
      {stale ? <p className="rounded-lg bg-warn/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-warn">المحطة شغالة بس لسه ما سحبتش من {unread.map((d) => d.name).join("، ")}. {android ? "غالباً تطبيق المحطة على التابلت نسخة قديمة قبل سحب البصمة: امسح تطبيق «محطة وستروس» القديم من التابلت، ونزّل الجديد من هنا (تبويب أندرويد) وثبّته، وبعدين افتح الكاشير على نفس التابلت عشان يتربط تاني." : "غالباً البرنامج اللي على الكمبيوتر نسخة قديمة قبل سحب البصمة: نزّله من هنا وشغّله مرة واحدة على نفس الكمبيوتر (بيحل مكان القديم وبيفضل مربوط ومش محتاج ربط تاني)."}</p> : null}
      {rows !== null && (!live.length || stale) ? <StationSetup finger /> : rows !== null ? (
        more ? <StationSetup finger /> : <button type="button" onClick={() => setMore(true)} className="w-fit text-[12.5px] text-muted underline">تنزيل البرنامج على كمبيوتر تاني</button>
      ) : null}
    </div>
  );
}
