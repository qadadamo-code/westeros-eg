/**
 * صورة البطاقة أو جواز السفر في ملف الموظف (Mohammed 2026-12-12): ترفع الصورة، والبرنامج يقراها على الجهاز
 * (مجاني) ويطلع الاسم والعنوان والرقم القومي والصورة الشخصية، ومن الرقم القومي: تاريخ الميلاد والمحافظة والجنس.
 * كل اللي اتقرا بيظهر للمراجعة والتعديل قبل ما يتحط في الملف.
 */
import { useState } from "react";
import { IdCard, ScanText } from "lucide-react";
import { Badge, Button, Dialog, Input, Segmented, useToast } from "@/ui";
import { decodeEgId, GENDER_LABEL, type Gender } from "./egId";
import { readCard, shrinkImage, type CardRead } from "./idOcr";
import { Sel } from "./ui";
import { CardScanner } from "./CardScanner";

export interface CardApply {
  kind: "national" | "passport";
  front: string | null; back: string | null;
  name: string; address: string; number: string; birthDate: string | null; gender: Gender | null;
  face: string | null; useName: boolean; useFace: boolean;
}

export function IdCardField({ kind, front, back, edit, onKind, onImages, onRead }: {
  kind: "national" | "passport"; front: string | null; back: string | null; edit: boolean;
  onKind: (k: "national" | "passport") => void;
  onImages: (front: string | null, back: string | null) => void;
  onRead: (r: CardApply) => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<{ step: string; pct: number } | null>(null);
  const [scan, setScan] = useState<"front" | "back" | null>(null);
  const [review, setReview] = useState<(CardRead & { useName: boolean; useFace: boolean }) | null>(null);
  const pickFront = async (f: Blob) => {
    setBusy({ step: "بنجهز الصورة", pct: 0 });
    try {
      const r = await readCard(f, kind, setBusy);
      // ضهر البطاقة اتصور مكان الوش (Saqr 2026-12-23): يتحط في خانة الضهر، والرقم القومي بيتقرا منه
      if (r.side === "back") { onImages(front, r.image); toast({ title: "دي ضهر البطاقة", description: "اتحطت في خانة الضهر وقرينا منها الرقم القومي. صوّر الوش علشان الاسم والعنوان." }); }
      else onImages(r.image, back);
      setReview({ ...r, useName: false, useFace: !!r.face });
    } catch (e) {
      // reading failed (no internet the first time, old phone…): keep the picture anyway
      onImages(await shrinkImage(f).catch(() => null), back);
      toast({ tone: "warn", title: "الصورة اتحفظت، بس ماعرفناش نقراها", description: "اكتب البيانات بإيدك. " + (e instanceof Error ? e.message : "") });
    } finally { setBusy(null); }
  };
  const label = kind === "national" ? "البطاقة الشخصية" : "جواز السفر";
  const shot = (src: string | null, title: string) => (
    <a href={src ?? undefined} target="_blank" rel="noreferrer" className="grid h-24 w-36 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface-2 text-[12px] text-muted">
      {src ? <img src={src} alt={title} className="size-full object-cover" /> : <span className="grid place-items-center gap-1"><IdCard className="size-5" />{title}</span>}
    </a>
  );
  const info = review ? (review.number && kind === "national" ? decodeEgId(review.number) : null) : null;
  return (
    <div className="grid gap-3 rounded-2xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">صورة {label}</span>
        {edit ? <Segmented label="نوع المستند" value={kind} onChange={onKind} options={[{ value: "national", label: "بطاقة مصرية" }, { value: "passport", label: "جواز سفر" }]} /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {shot(front, kind === "national" ? "وش البطاقة" : "صفحة الصورة")}
        {kind === "national" ? shot(back, "ضهر البطاقة") : null}
        {edit ? (
          <div className="grid gap-2">
            <Button type="button" size="sm" icon={<ScanText />} loading={!!busy} onClick={() => setScan("front")}>{kind === "national" ? "صورة وش البطاقة واقراها" : "صورة الجواز واقراها"}</Button>
            {kind === "national" ? <Button type="button" size="sm" variant="secondary" onClick={() => setScan("back")}>صورة ضهر البطاقة</Button> : null}
            {front || back ? <Button type="button" size="sm" variant="ghost" onClick={() => onImages(null, null)}>حذف الصور</Button> : null}
          </div>
        ) : null}
      </div>
      {scan ? (
        <CardScanner kind={kind} title={scan === "back" ? "صوّر ضهر البطاقة" : kind === "national" ? "صوّر وش البطاقة" : "صوّر صفحة الصورة في الجواز"} onClose={() => setScan(null)}
          onShot={(b) => { const side = scan; setScan(null); if (side === "back") void shrinkImage(b).then((x) => onImages(front, x)); else void pickFront(b); }} />
      ) : null}
      {busy ? <p className="text-[13px] text-muted">{busy.step}… {busy.pct ? `${busy.pct}%` : ""}</p> : edit ? <p className="text-[12.5px] text-muted">الكاميرا بتفتح هنا: حط الكارت جوه الإطار وثبّته، والصورة بتتلقط وتتقرا لوحدها. نور كويس ومن غير لمعة. القراءة بتتم على الجهاز نفسه ومجانية؛ أول مرة بتحمّل برنامج القراءة (حوالي 3 ميجا).</p> : null}
      {review ? (
        <Dialog open onClose={() => setReview(null)} title={`اللي اتقرا من ${label}`} footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setReview(null)}>إلغاء</Button><Button onClick={() => { onRead({ kind, front: review.image, back, name: review.name.trim(), address: review.address.trim(), number: review.number.trim(), birthDate: info?.birthDate ?? review.birthDate, gender: info?.gender ?? review.gender, face: review.face, useName: review.useName && !!review.name.trim(), useFace: review.useFace }); setReview(null); }}>احفظها في الملف</Button></div>}>
          <div className="grid gap-3">
            <p className="text-[13px] text-muted">راجع وصحّح أي حاجة اتقرت غلط قبل ما تحطها.</p>
            <div className="flex items-start gap-3">
              {review.face ? <img src={review.face} alt="الصورة الشخصية" className="h-28 w-24 rounded-xl border border-line object-cover" /> : null}
              <div className="grid flex-1 gap-2">
                <Input label="الاسم" value={review.name} onChange={(e) => setReview({ ...review, name: e.target.value })} />
                <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={review.useName} onChange={(e) => setReview({ ...review, useName: e.target.checked })} />غيّر اسم الموظف للاسم ده</label>
                {review.face ? <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={review.useFace} onChange={(e) => setReview({ ...review, useFace: e.target.checked })} />استخدم الصورة دي صورة للموظف</label> : null}
              </div>
            </div>
            {kind === "national" ? <Input label="العنوان" value={review.address} onChange={(e) => setReview({ ...review, address: e.target.value })} /> : null}
            <Input label={kind === "national" ? "الرقم القومي (14 رقم)" : "رقم الجواز"} dir="ltr" value={review.number} onChange={(e) => setReview({ ...review, number: e.target.value })} hint={kind === "national" && review.number && !info ? "الرقم ده مش رقم قومي صحيح: راجعه من البطاقة" : undefined} />
            {kind === "national" ? (
              info ? <div className="flex flex-wrap gap-2"><Badge tone="ok">ميلاد {info.birthDate}</Badge><Badge>{info.governorate}</Badge><Badge>{GENDER_LABEL[info.gender]}</Badge><Badge>{info.age} سنة</Badge></div> : null
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input label="تاريخ الميلاد" type="date" dir="ltr" value={review.birthDate ?? ""} onChange={(e) => setReview({ ...review, birthDate: e.target.value || null })} />
                <Sel label="الجنس" value={review.gender ?? ""} onChange={(x) => setReview({ ...review, gender: (x || null) as Gender | null })} options={[{ value: "", label: "—" }, { value: "male", label: "ذكر" }, { value: "female", label: "أنثى" }]} />
              </div>
            )}
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** the employee document type the card image is saved under (HR settings ids: «nid» = بطاقة الرقم القومي) */
export function cardDocKind(types: { id: string; name: string }[], kind: "national" | "passport"): string {
  const re = kind === "national" ? /بطاق|قومي/ : /جواز|باسبور/;
  return types.find((t) => t.id === (kind === "national" ? "nid" : "passport"))?.id ?? types.find((t) => re.test(t.name))?.id ?? (kind === "national" ? "nid" : "passport");
}
