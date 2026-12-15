/**
 * صور البطايق والباسبورات بالجملة (Saqr 2026-12-15 18:08): بتختار كل الصور مرة واحدة (مثلًا اللي نزلتها من فولدر
 * درايف)، كل صورة بتتقرا على الجهاز نفسه ومن غير ما تطلع برا، وبتتربط بالموظف (الحالي أو السابق) بالرقم القومي أو
 * الاسم. اللي مش واضح صاحبه بيستنى تختار الموظف بإيدك، وبعدين «احفظ» بيحط كل صورة في ملف صاحبها.
 */
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ImagePlus, Loader2, ScanText } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Dialog, Select, useToast } from "@/ui";
import { applyCardRead } from "./cardApply";
import { matchCard, type MatchPerson } from "./cardMatch";
import { readCard, shrinkImage, type CardRead } from "./idOcr";
import { saveFile } from "./ops";
import { err } from "./ui";
import type { Hrx } from "./useHrx";

type Row = {
  key: string;
  file: string;
  image: string | null;
  read: CardRead | null;
  kind: "national" | "passport";
  side: "front" | "back";
  memberId: string;
  by: "number" | "name" | "hand" | null;
  status: "reading" | "ready" | "saved" | "error";
};

export function CardsImport({ hrx, onClose }: { hrx: Hrx; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  // الموظفين الحاليين والسابقين
  const people = useMemo(() => {
    const list = hrx.members.filter((m) => m.role !== "owner" && (hrx.isEmployee(m.id) || hrx.profileBy.has(m.id)));
    return list.map((m) => {
      const f = hrx.fileOfMember(m.id);
      const p = hrx.profileBy.get(m.id);
      const former = !m.active || f.empStatus === "ended" || !!p?.terminatedAt;
      return { id: m.id, label: former ? `${m.name} (سابق)` : m.name, former, names: [m.name, f.cardName ?? ""], numbers: [p?.nationalId ?? "", f.passportNo ?? ""] };
    }).sort((a, b) => Number(a.former) - Number(b.former) || a.label.localeCompare(b.label, "ar"));
  }, [hrx]);
  const options = [{ value: "", label: "اختار الموظف" }, ...people.map((p) => ({ value: p.id, label: p.label }))];

  const put = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const fresh: Row[] = list.map((f, i) => ({ key: `${Date.now()}-${i}`, file: f.name, image: null, read: null, kind: "national", side: "front", memberId: "", by: null, status: "reading" }));
    setRows((rs) => [...rs, ...fresh]);
    setBusy(true);
    const match: MatchPerson[] = people;
    // one at a time: reading is heavy on a phone
    for (let i = 0; i < list.length; i++) {
      const key = fresh[i].key;
      try {
        let r = await readCard(list[i], "national");
        let kind: Row["kind"] = "national";
        if (!r.id && !r.name.trim()) {
          const pp = await readCard(list[i], "passport").catch(() => null);
          if (pp?.number) (r = pp), (kind = "passport");
        }
        const side: Row["side"] = kind === "national" && !r.name.trim() && !!r.id ? "back" : "front";
        const m = matchCard({ number: r.id?.id ?? r.number, name: r.name }, match);
        put(key, { image: r.image, read: r, kind, side, memberId: m?.id ?? "", by: m?.by ?? null, status: "ready" });
      } catch {
        put(key, { image: await shrinkImage(list[i]).catch(() => null), status: "ready" });
      }
    }
    setBusy(false);
  };

  const ready = rows.filter((r) => r.status === "ready" && r.memberId && r.image);
  const save = async () => {
    setBusy(true);
    let ok = 0;
    const byMember = new Map<string, Row[]>();
    for (const r of ready) byMember.set(r.memberId, [...(byMember.get(r.memberId) ?? []), r]);
    for (const [memberId, list] of byMember) {
      const front = list.find((r) => r.side === "front");
      const back = list.find((r) => r.side === "back");
      try {
        const f = hrx.fileOfMember(memberId);
        if (front) {
          const rd = front.read;
          const hasPhoto = !!hrx.profileBy.get(memberId)?.photoUrl;
          await applyCardRead(db, hrx, memberId, {
            kind: front.kind, front: front.image, back: back?.image ?? f.idBack ?? null,
            name: rd?.name ?? "", address: rd?.address ?? "", number: rd?.id?.id ?? rd?.number ?? "", birthDate: rd?.birthDate ?? null, gender: rd?.gender ?? null,
            face: rd?.face ?? null, useName: false, useFace: !hasPhoto && !!rd?.face,
          });
        } else if (back) await saveFile(db, hrx, memberId, { idBack: back.image });
        for (const r of list) put(r.key, { status: "saved" });
        ok += list.length;
      } catch (e) {
        for (const r of list) put(r.key, { status: "error" });
        toast({ tone: "error", title: `تعذر حفظ صور ${hrx.memberById.get(memberId)?.name ?? ""}`, description: err(e) });
      }
    }
    setBusy(false);
    if (ok) toast({ tone: "success", title: `اتحفظت ${ok} صورة في ملفات الموظفين` });
  };

  const reading = rows.filter((r) => r.status === "reading").length;
  const waiting = rows.filter((r) => r.status === "ready" && !r.memberId).length;
  return (
    <Dialog open onClose={onClose} size="xl" title="صور البطايق والباسبورات"
      footer={<div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-muted">{reading ? `بنقرا ${rows.length - reading} من ${rows.length}…` : waiting ? `${waiting} صورة مستنية تختار صاحبها` : rows.length ? "جاهز" : ""}</span>
        <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>قفل</Button><Button loading={busy && !reading} disabled={busy || !ready.length} onClick={() => void save()}>احفظ {ready.length || ""} في الملفات</Button></div>
      </div>}>
      <div className="grid gap-3">
        <p className="text-[13px] text-muted">اختار كل الصور مرة واحدة (وش وضهر البطاقة، أو صفحة الباسبور). كل صورة بتتقرا على الجهاز ده بس، وبتتربط بالموظف بالرقم القومي أو الاسم، حتى لو موظف سابق. اللي مش واضح صاحبه اختاره من القايمة.</p>
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
        <Button variant="secondary" icon={<ImagePlus />} disabled={busy} onClick={() => input.current?.click()} className="justify-self-start">اختار الصور</Button>
        {rows.length ? (
          <ul className="grid gap-2">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-2">
                <div className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2">
                  {r.image ? <img src={r.image} alt="" className="size-full object-cover" /> : <Loader2 className="size-5 animate-spin text-muted" />}
                </div>
                <div className="grid min-w-0 flex-1 basis-40 gap-0.5">
                  <span className="truncate text-[13.5px] font-semibold">{r.status === "reading" ? "بنقرا…" : r.read?.name || (r.read?.id?.id ?? r.read?.number) || "ماعرفناش نقراها"}</span>
                  <span className="num truncate text-[12px] text-muted" dir="ltr">{r.read?.id?.id ?? r.read?.number ?? r.file}</span>
                </div>
                {r.status !== "reading" ? (
                  <>
                    {r.kind === "national" ? (
                      <Select aria-label="الوش ولا الضهر" value={r.side} disabled={r.status === "saved"} onChange={(e) => put(r.key, { side: e.target.value as Row["side"] })} options={[{ value: "front", label: "وش البطاقة" }, { value: "back", label: "ضهر البطاقة" }]} />
                    ) : <Badge>باسبور</Badge>}
                    <div className="min-w-[12rem] flex-1 basis-48">
                      <Select aria-label="الموظف" value={r.memberId} disabled={r.status === "saved"} onChange={(e) => put(r.key, { memberId: e.target.value, by: e.target.value ? "hand" : null })} options={options} />
                    </div>
                    {r.status === "saved" ? <Badge tone="ok"><CheckCircle2 className="size-3.5" /> اتحفظت</Badge> : r.status === "error" ? <Badge tone="danger">ماتحفظتش</Badge> : r.by === "number" ? <Badge tone="ok"><ScanText className="size-3.5" /> بالرقم</Badge> : r.by === "name" ? <Badge tone="warn">بالاسم، راجع</Badge> : null}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Dialog>
  );
}
