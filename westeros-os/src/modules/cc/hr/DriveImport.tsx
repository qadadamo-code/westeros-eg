/**
 * مستندات الموظفين من فولدر الدرايف، مرة واحدة (Saqr 2026-12-15 18:43): الفولدر فيه فولدر لكل موظف باسمه. بتختار
 * الفولدر كله، وكل فولدر بيتربط بالموظف (الحالي أو السابق) اللي اسمه زيه، واللي مش واضح بتختار صاحبه. «احفظ» بيحط
 * كل صورة في مستندات صاحبها، وأول صورتين بيبقوا وش وضهر البطاقة لو الملف مفيهوش. بعدها الزرار بيختفي.
 */
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FolderOpen } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { StaffDocument } from "@/data/types";
import { Badge, Button, Dialog, Select, useToast } from "@/ui";
import { nameScore } from "./cardMatch";
import { cardDocKind } from "./IdCard";
import { shrinkImage } from "./idOcr";
import { newId } from "./model";
import { saveFile, saveSettings } from "./ops";
import { err } from "./ui";
import type { Hrx } from "./useHrx";

const NOTE = "من فولدر الدرايف";
type Group = { key: string; name: string; files: File[]; memberId: string; auto: boolean; status: "ready" | "saving" | "saved" | "error" };

/** the folder a file sits in, else its name without numbers */
const groupOf = (f: File) => {
  const parts = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || "").split("/").filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2];
  return f.name.replace(/\.[^.]+$/, "").replace(/[\d_()\-]+/g, " ").trim();
};

export function DriveImport({ hrx, onClose }: { hrx: Hrx; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);

  const people = useMemo(() => hrx.members.filter((m) => m.role !== "owner").map((m) => {
    const f = hrx.fileOfMember(m.id);
    const former = !m.active || f.empStatus === "ended" || !!hrx.profileBy.get(m.id)?.terminatedAt;
    return { id: m.id, label: former ? `${m.name} (سابق)` : m.name, former, names: [m.name, f.cardName ?? ""] };
  }).sort((a, b) => Number(a.former) - Number(b.former) || a.label.localeCompare(b.label, "ar")), [hrx]);
  const options = [{ value: "", label: "اختار الموظف" }, ...people.map((p) => ({ value: p.id, label: p.label }))];

  const match = (name: string) => {
    const s = people.map((p) => ({ id: p.id, s: Math.max(0, ...p.names.filter(Boolean).map((n) => nameScore(name, n))) })).sort((a, b) => b.s - a.s);
    return s[0] && s[0].s >= 0.66 && (!s[1] || s[1].s < s[0].s) ? s[0].id : "";
  };

  const pick = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    const by = new Map<string, File[]>();
    for (const f of files) { const g = groupOf(f); by.set(g, [...(by.get(g) ?? []), f]); }
    setGroups([...by].map(([name, fs]) => { const id = match(name); return { key: name, name, files: fs.sort((a, b) => a.name.localeCompare(b.name)), memberId: id, auto: !!id, status: "ready" as const }; }).sort((a, b) => Number(!!a.memberId) - Number(!!b.memberId) || a.name.localeCompare(b.name, "ar")));
  };
  const put = (key: string, p: Partial<Group>) => setGroups((gs) => gs.map((g) => (g.key === key ? { ...g, ...p } : g)));

  const ready = groups.filter((g) => g.memberId && g.status !== "saved");
  const save = async () => {
    setBusy(true);
    let ok = 0;
    const kind = cardDocKind(hrx.settings.docTypes, "national") as StaffDocument["kind"];
    for (const g of ready) {
      put(g.key, { status: "saving" });
      try {
        const imgs: string[] = [];
        for (const f of g.files) imgs.push(await shrinkImage(f, 1100));
        const p = hrx.profileBy.get(g.memberId);
        const docs: StaffDocument[] = imgs.map((u, i) => ({ id: newId(), kind, number: "", issuedAt: null, expiresAt: null, fileUrl: u, note: `${NOTE} ${i + 1}` }));
        const keep = (p?.documents ?? []).filter((d) => !(d.note ?? "").startsWith(NOTE));
        if (p) await db.update("staffProfiles", p.id, { documents: [...keep, ...docs] });
        else await db.insert("staffProfiles", { nationalId: null, birthDate: null, address: null, photoUrl: null, emergencyContact: null, deviceUserId: null, membershipId: g.memberId, hireDate: hrx.today, contractType: "permanent", position: { ar: hrx.jobOf(g.memberId)?.name ?? "", en: "" }, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: docs, weeklyOff: [5], terminatedAt: null, terminationReason: null, notes: "" } as never);
        const f = hrx.fileOfMember(g.memberId);
        if (!f.idFront && imgs[0]) await saveFile(db, hrx, g.memberId, { idKind: f.idKind ?? "national", idFront: imgs[0], idBack: f.idBack ?? imgs[1] ?? null });
        put(g.key, { status: "saved" });
        ok++;
        setDone((n) => n + 1);
      } catch (e) {
        put(g.key, { status: "error" });
        toast({ tone: "error", title: `تعذر حفظ مستندات ${g.name}`, description: err(e) });
      }
    }
    // كله اتحفظ ومفيش فولدر من غير صاحب: الزرار يختفي
    if (ok === ready.length && groups.every((g) => g.memberId)) await saveSettings(db, hrx, { driveImportDone: true }).catch(() => undefined);
    setBusy(false);
    if (ok) toast({ tone: "success", title: `اتحفظت مستندات ${ok} موظف` });
  };

  const waiting = groups.filter((g) => !g.memberId).length;
  return (
    <Dialog open onClose={onClose} size="xl" title="مستندات الموظفين من الدرايف (مرة واحدة)"
      footer={<div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-muted">{busy ? `بنحفظ ${done} من ${ready.length + done}…` : waiting ? `${waiting} فولدر مستني تختار صاحبه` : groups.length ? "كله متحدد" : ""}</span>
        <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>قفل</Button><Button loading={busy} disabled={busy || !ready.length} onClick={() => void save()}>احفظ {ready.length || ""} في الملفات</Button></div>
      </div>}>
      <div className="grid gap-3">
        <p className="text-[13px] text-muted">نزّل فولدر «المستندات» من الدرايف على اللابتوب وفكّه، وبعدين اختاره هنا. كل فولدر جواه باسم موظف بيتربط بيه لوحده، حتى لو موظف سابق، واللي مش واضح اختار صاحبه.</p>
        <input ref={input} type="file" accept="image/*" multiple className="hidden" {...({ webkitdirectory: "", directory: "" } as object)} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
        <Button variant="secondary" icon={<FolderOpen />} disabled={busy} onClick={() => input.current?.click()} className="justify-self-start">اختار الفولدر</Button>
        {groups.length ? (
          <ul className="grid gap-2">
            {groups.map((g) => (
              <li key={g.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-2">
                <div className="flex shrink-0 -space-x-3 rtl:space-x-reverse">
                  {g.files.slice(0, 3).map((f, i) => <Thumb key={i} file={f} />)}
                </div>
                <div className="grid min-w-0 flex-1 basis-40 gap-0.5">
                  <span className="truncate text-[14px] font-semibold">{g.name}</span>
                  <span className="text-[12px] text-muted">{g.files.length} صورة</span>
                </div>
                <div className="min-w-[12rem] flex-1 basis-48">
                  <Select aria-label="الموظف" value={g.memberId} disabled={g.status === "saved" || busy} onChange={(e) => put(g.key, { memberId: e.target.value, auto: false })} options={options} />
                </div>
                {g.status === "saved" ? <Badge tone="ok"><CheckCircle2 className="size-3.5" /> اتحفظت</Badge> : g.status === "error" ? <Badge tone="danger">ماتحفظتش</Badge> : g.status === "saving" ? <Badge tone="info">بيتحفظ</Badge> : g.auto ? <Badge tone="ok">بالاسم</Badge> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Dialog>
  );
}

function Thumb({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  return <img src={url} alt="" className="size-12 rounded-lg border-2 border-surface object-cover" />;
}
