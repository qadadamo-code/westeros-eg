/**
 * أسماء الموظفين على جهاز البصمة (Saqr 2026-12-20): من ملف الموظف «ابعت لجهاز البصمة»، ومن أجهزة البصمة «حدّث الأسماء
 * على الجهاز» لموظفين الفرع كلهم. قبل الإرسال سؤال: الاسم بالعربي ولا بالإنجليزي (الاسم الثنائي من ملف الموظف).
 * الطلب بيتسجل (hr_docs kind fingerCmd) وبرنامج المحطة على شبكة المطعم بيكتبه على الجهاز: الرقم الجديد بيتضاف، والموجود
 * بيتعدل اسمه بس (البصمات والكارت وصلاحية مدير الجهاز زي ما هي)، ومحدش بيتمسح. الصور بتتبعت مع التحديث، والجهاز اللي ما
 * بيستقبلهاش من الشبكة بيقول كده، وساعتها «صور الموظفين للفلاشة».
 */
import { useMemo, useState } from "react";
import { CheckCircle2, Download, Fingerprint, Image as ImageIcon, Languages, Loader2, TriangleAlert } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { AttendanceDevice } from "@/data/types";
import type { HrDoc } from "@/data/hrDocTypes";
import { Button, Dialog, Select, useToast } from "@/ui";
import { zip } from "../xlsx";
import { fingerNo } from "./nations";
import { useHrx } from "./useHrx";

const KIND = "fingerCmd";
const ENC_KEY = "westeros.fingerEnc";
const lanOf = (d: AttendanceDevice) => d.allowedIps.find((a) => a.startsWith("lan:")) ?? null;

/** the two-part name: the one typed in the file, else the first two words of the full name */
export const shortAr = (typed: string | undefined, full: string) => (typed?.trim() || full.trim().split(/\s+/).slice(0, 2).join(" "));

interface Target { memberId: string; u: string; ar: string; en: string; photo: string | null }

/** who goes to a terminal: given members (one file), else every active employee of its branch + all-branches ones */
function useTargets(device: AttendanceDevice | null, only: string[] | null): { list: Target[]; noFinger: string[] } {
  const hrx = useHrx();
  return useMemo(() => {
    const list: Target[] = [];
    const noFinger: string[] = [];
    const ms = hrx.members.filter((m) => (only ? only.includes(m.id) : m.active && m.role !== "owner" && (!m.branchIds.length || !device?.branchId || m.branchIds.includes(device.branchId))));
    for (const m of ms) {
      const p = hrx.profileBy.get(m.id);
      if (!only && p?.terminatedAt) continue;
      const u = fingerNo(p?.deviceUserId);
      if (!u) { noFinger.push(m.name); continue; }
      const f = hrx.fileOfMember(m.id);
      list.push({ memberId: m.id, u, ar: shortAr(f.shortAr, m.name), en: f.shortEn?.trim() ?? "", photo: p?.photoUrl ?? null });
    }
    return { list, noFinger };
  }, [hrx, device, only]);
}

export function FingerSendDialog({ onClose, memberIds = null, deviceId = null }: { onClose: () => void; memberIds?: string[] | null; deviceId?: string | null }) {
  const db = useDb();
  const { toast } = useToast();
  const devices = useLive("attendanceDevices").data.filter((d) => d.active && lanOf(d) && (!deviceId || d.id === deviceId));
  const [pick, setPick] = useState<string>(deviceId ?? "");
  const device = devices.find((d) => d.id === pick) ?? devices[0] ?? null;
  const { list, noFinger } = useTargets(device, memberIds);
  const [enc, setEnc] = useState(() => { try { return localStorage.getItem(ENC_KEY) || "utf8"; } catch { return "utf8"; } });
  const [busy, setBusy] = useState(false);
  const cmds = useLive("hrDocs", { where: { kind: KIND } }).data;
  const [sentId, setSentId] = useState<string | null>(null);
  const sent = sentId ? cmds.find((c) => c.id === sentId) ?? null : null;
  const noEn = list.filter((t) => !t.en);
  const send = async (lang: "ar" | "en") => {
    if (!device) return;
    const users = list.filter((t) => (lang === "ar" ? t.ar : t.en)).map((t) => ({ u: t.u, name: lang === "ar" ? t.ar : t.en }));
    if (!users.length) return toast({ tone: "warn", title: lang === "en" ? "مفيش أسماء بالإنجليزي في ملفات الموظفين" : "مفيش حد ليه رقم بصمة" });
    setBusy(true);
    try {
      try { localStorage.setItem(ENC_KEY, enc); } catch { /* private mode */ }
      const row = await db.insert("hrDocs", { kind: KIND, code: "", name: device.serial, memberId: memberIds?.length === 1 ? memberIds[0] : null, branchId: device.branchId ?? null, status: "queued", date: null, data: { users, lang, enc: lang === "ar" ? enc : "utf8", photos: list.some((t) => !!t.photo) } });
      setSentId(row.id);
    } catch (e) {
      toast({ tone: "error", title: "تعذر الإرسال", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const title = memberIds?.length === 1 ? "ابعت لجهاز البصمة" : "حدّث الأسماء على جهاز البصمة";
  return (
    <Dialog open onClose={onClose} title={title} size="md">
      <div className="grid gap-4">
        {!devices.length ? (
          <p className="rounded-xl bg-warn/10 px-3 py-2.5 text-[13.5px] font-semibold text-warn">مفيش جهاز بصمة مربوط «من الشبكة». الأسماء بتتبعت عن طريق محطة الفرع للأجهزة المربوطة من الشبكة بس.</p>
        ) : (
          <>
            {devices.length > 1 ? <Select label="الجهاز" value={device?.id ?? ""} onChange={(e) => setPick(e.target.value)} options={devices.map((d) => ({ value: d.id, label: d.name }))} /> : <p className="flex items-center gap-2 text-[14px] font-semibold"><Fingerprint className="size-4 text-brass-text" /> {device?.name}</p>}
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-[13.5px]">
              <p><b className="num">{list.length}</b> موظف هيتبعتوا (رقم البصمة + الاسم{list.some((t) => t.photo) ? " + الصورة" : ""}).</p>
              {list.length === 1 ? <p className="mt-1 text-ink-2">عربي: <b>{list[0].ar}</b> · إنجليزي: <b dir="ltr">{list[0].en || "—"}</b> · رقم البصمة <b className="num">{list[0].u}</b></p> : null}
              {noFinger.length ? <p className="mt-1 text-warn">{noFinger.length === 1 && memberIds ? "الموظف ده" : `${noFinger.length} موظف`} مالوش رقم بصمة في الملف، فمش هيتبعت{noFinger.length > 1 ? `: ${noFinger.slice(0, 6).join("، ")}${noFinger.length > 6 ? "…" : ""}` : ""}.</p> : null}
              <p className="mt-1 text-muted">الرقم الجديد بيتضاف على الجهاز، والموجود بيتعدل اسمه بس: البصمات والكارت وصلاحية مدير الجهاز زي ما هي، ومحدش بيتمسح.</p>
            </div>
            {sent ? <SendState doc={sent} /> : (
              <>
                <p className="text-[14px] font-bold">الاسم يتبعت إزاي؟</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button size="lg" icon={<Languages />} loading={busy} disabled={!list.length} onClick={() => void send("ar")}>ارسل الاسم بالعربي</Button>
                  <Button size="lg" variant="secondary" icon={<Languages />} loading={busy} disabled={!list.length || noEn.length === list.length} onClick={() => void send("en")}>Send name in English</Button>
                </div>
                {noEn.length && noEn.length < list.length ? <p className="text-[12.5px] text-muted">{noEn.length} موظف مالهمش اسم بالإنجليزي في الملف: مش هيتبعتوا بالإنجليزي.</p> : null}
                <Select label="ترميز العربي على الجهاز" hint="لو الأسماء العربي طلعت رموز على شاشة الجهاز، غيّر الترميز وابعت تاني" value={enc} onChange={(e) => setEnc(e.target.value)} options={[{ value: "utf8", label: "UTF-8 (الأجهزة الجديدة)" }, { value: "cp1256", label: "Windows-1256 (الأجهزة القديمة)" }]} />
              </>
            )}
            <PhotosZip list={list} />
          </>
        )}
      </div>
    </Dialog>
  );
}

/** what the station did with the names (live) */
function SendState({ doc }: { doc: HrDoc }) {
  const d = doc.data as { result?: { added?: number; updated?: number; same?: number; failed?: number; photos?: string }; error?: string | null };
  if (doc.status === "queued")
    return <p className="flex items-center gap-2 rounded-xl bg-info/10 px-3 py-2.5 text-[13.5px] font-semibold text-info"><Loader2 className="size-4 animate-spin" /> اتبعت للمحطة، مستني الجهاز (أقل من دقيقة لو التابلت شغال)…</p>;
  if (doc.status === "failed")
    return <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2.5 text-[13.5px] font-semibold text-danger"><TriangleAlert className="mt-0.5 size-4 shrink-0" /> ماوصلش للجهاز: <span dir="auto">{d.error ?? "خطأ"}</span></p>;
  const r = d.result ?? {};
  return (
    <div className="grid gap-1.5 rounded-xl bg-ok-soft px-3 py-2.5 text-[13.5px] font-semibold text-ok">
      <p className="flex items-center gap-2"><CheckCircle2 className="size-4" /> اتكتب على الجهاز: {r.added ?? 0} جديد · {r.updated ?? 0} اتعدل اسمه · {r.same ?? 0} زي ما هو{r.failed ? ` · ${r.failed} ماتكتبش` : ""}</p>
      {r.photos === "unsupported" ? <p className="text-warn">الجهاز ده ما بيستقبلش الصور من الشبكة: نزّلها على فلاشة من الزرار اللي تحت.</p> : null}
    </div>
  );
}

/** صور الموظفين للفلاشة: photo/<رقم البصمة>.jpg، وبتترفع من قائمة الجهاز (USB) */
function PhotosZip({ list }: { list: Target[] }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const withPhoto = list.filter((t) => t.photo);
  if (!withPhoto.length) return null;
  const go = async () => {
    setBusy(true);
    try {
      const files: [string, Uint8Array][] = [];
      for (const t of withPhoto) {
        try {
          const b = new Uint8Array(await (await fetch(t.photo!)).arrayBuffer());
          if (b.length) files.push([`photo/${t.u}.jpg`, b]);
        } catch { /* a photo that can't be read is skipped */ }
      }
      if (!files.length) throw new Error("ماقدرناش نقرا الصور");
      const blob = new Blob([zip(files) as BlobPart], { type: "application/zip" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "صور-البصمة.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      toast({ tone: "error", title: "تعذر تنزيل الصور", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[12.5px] text-muted">
      <ImageIcon className="size-4" />
      <span className="flex-1">للأجهزة اللي بتاخد الصور بالفلاشة: فك الملف على الفلاشة (فولدر photo) وارفعه من قائمة الجهاز.</span>
      <Button size="sm" variant="outline" icon={<Download />} loading={busy} onClick={() => void go()}>صور الموظفين للفلاشة ({withPhoto.length})</Button>
    </div>
  );
}
