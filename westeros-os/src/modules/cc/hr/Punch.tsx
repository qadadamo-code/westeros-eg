/**
 * البصمة ومصادرها (Mohammed 2026-12-12): البصمة الإلكترونية من الموبايل مربوطة بموقع الفرع (دايرة حوالين المطعم)،
 * ومصدر البصمة اللي بيتحسب منه الحضور والتأخير والإضافي لكل وظيفة (جهاز البصمة / السيستم / الاتنين، كل البصمات أو أول وآخر بصمة).
 */
import { useState } from "react";
import { Fingerprint, LocateFixed, MapPin, Save } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Button, Card, CardHeader, Input, Switch, Table, useToast } from "@/ui";
import { useHr } from "@/modules/hr/useHr";
import { hrSettings, type HrSettings as AttRules } from "@/modules/hr/lib/settings";
import { useArea } from "../useAccess";
import { saveWithNotice } from "./ops";
import { PUNCH_DEFAULT, PUNCH_FROM, PUNCH_MODE, type PunchFrom, type PunchMode, type PunchRule } from "./punchRules";
import { useHrx } from "./useHrx";
import { err, Sel } from "./ui";

type Fence = AttRules["geofences"][string];

export default function Punch() {
  const rights = useArea();
  return (
    <div className="grid gap-4">
      <FenceCard readOnly={!rights.edit} />
      <SourceCard readOnly={!rights.edit} />
    </div>
  );
}

function FenceCard({ readOnly }: { readOnly: boolean }) {
  const hrx = useHrx();
  const hr = useHr();
  const db = useDb();
  const { toast } = useToast();
  const [mobile, setMobile] = useState(hr.rules.mobileCheckIn);
  const [fences, setFences] = useState<Record<string, Fence>>(() => ({ ...hr.rules.geofences }));
  const [busy, setBusy] = useState<string | null>(null);
  const fenceOf = (id: string): Fence => fences[id] ?? { lat: 0, lng: 0, radiusM: 100 };
  const set = (id: string, f: Fence) => setFences({ ...fences, [id]: f });
  const here = (id: string) => {
    if (!navigator.geolocation) return toast({ tone: "error", title: "الجهاز ده مش بيدي الموقع" });
    setBusy(id);
    navigator.geolocation.getCurrentPosition(
      (p) => { set(id, { ...fenceOf(id), lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }); setBusy(null); toast({ tone: "success", title: `اتاخد موقعك (دقة ${Math.round(p.coords.accuracy)} متر)`, description: "اعمل كده وإنت جوه المطعم، وبعدين احفظ." }); },
      () => { setBusy(null); toast({ tone: "error", title: "ما قدرناش ناخد الموقع", description: "اسمح للبرنامج بالموقع وجرب تاني." }); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };
  const save = async () => {
    if (!hr.settings) return;
    setBusy("save");
    try {
      const clean = Object.fromEntries(Object.entries(fences).filter(([, f]) => f.lat && f.lng));
      await db.update("settings", hr.settings.id, { hr: { ...hrSettings(hr.settings), mobileCheckIn: mobile, geofences: clean } });
      toast({ tone: "success", title: "اتحفظ" });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(null); }
  };
  return (
    <Card>
      <CardHeader icon={<MapPin />} title="البصمة من الموبايل بالموقع" subtitle="الموظف يبصم من موبايله من «صفحتي» بس لو هو جوه دايرة الفرع. الفرع من غير موقع = البصمة من الموبايل مسموحة من أي مكان." />
      <div className="px-5 pb-5 grid gap-4">
        <Switch checked={mobile} disabled={readOnly} onChange={setMobile} label="مسموح البصمة من الموبايل" />
        {mobile ? hrx.branches.map((b) => {
          const f = fenceOf(b.id);
          return (
            <div key={b.id} className="grid gap-2 rounded-xl border border-line p-3">
              <p className="font-semibold">{b.name.ar}{f.lat ? "" : <span className="ms-2 text-[12.5px] font-normal text-warn">مفيش موقع: البصمة من أي مكان</span>}</p>
              <div className="flex flex-wrap items-end gap-2">
                <Input label="خط العرض" wrapClassName="w-36" dir="ltr" inputMode="decimal" disabled={readOnly} value={f.lat ? String(f.lat) : ""} onChange={(e) => set(b.id, { ...f, lat: Number(e.target.value) || 0 })} />
                <Input label="خط الطول" wrapClassName="w-36" dir="ltr" inputMode="decimal" disabled={readOnly} value={f.lng ? String(f.lng) : ""} onChange={(e) => set(b.id, { ...f, lng: Number(e.target.value) || 0 })} />
                <Input label="نص القطر (متر)" wrapClassName="w-32" dir="ltr" inputMode="numeric" disabled={readOnly} value={String(f.radiusM)} onChange={(e) => set(b.id, { ...f, radiusM: Math.max(30, Math.round(Number(e.target.value) || 0)) })} />
                {!readOnly ? <Button variant="secondary" icon={<LocateFixed />} disabled={busy === b.id} onClick={() => here(b.id)}>موقعي دلوقتي</Button> : null}
                {f.lat ? <a className="inline-flex h-10 items-center text-[13px] font-semibold text-primary" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${f.lat},${f.lng}`}>شوف على الخريطة ↗</a> : null}
              </div>
            </div>
          );
        }) : null}
        {!readOnly ? <Button icon={<Save />} className="w-fit" disabled={busy === "save"} onClick={save}>احفظ</Button> : null}
      </div>
    </Card>
  );
}

function SourceCard({ readOnly }: { readOnly: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const [def, setDef] = useState<PunchRule>(hrx.settings.punchDefault ?? PUNCH_DEFAULT);
  const [rules, setRules] = useState<Record<string, PunchRule>>(() => ({ ...(hrx.settings.punchRules ?? {}) }));
  const [busy, setBusy] = useState(false);
  const ruleOf = (id: string) => rules[id] ?? def;
  const line = (name: string, r: PunchRule) => `- ${name}: الحضور من ${PUNCH_FROM[r.from]}، ${PUNCH_MODE[r.mode]}.`;
  const save = async () => {
    setBusy(true);
    try {
      const before = [line("الافتراضي", hrx.settings.punchDefault ?? PUNCH_DEFAULT), ...hrx.jobs.map((j) => line(j.name, hrx.settings.punchRules?.[j.id] ?? hrx.settings.punchDefault ?? PUNCH_DEFAULT))];
      const after = [line("الافتراضي", def), ...hrx.jobs.map((j) => line(j.name, ruleOf(j.id)))];
      const changed = after.filter((l) => !before.includes(l));
      await saveWithNotice(db, hrx, { punchDefault: def, punchRules: rules }, "تعديل في مصدر البصمة", changed);
      toast({ tone: "success", title: "اتحفظ", description: "الحضور والتأخير والإضافي اتحسبوا من جديد." });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const pick = (r: PunchRule, onChange: (r: PunchRule) => void) => (
    <div className="flex flex-wrap gap-2">
      <Sel aria-label="المصدر" className="w-56" disabled={readOnly} value={r.from} onChange={(v) => onChange({ ...r, from: v as PunchFrom })} options={Object.entries(PUNCH_FROM).map(([value, label]) => ({ value, label }))} />
      <Sel aria-label="البصمات" className="w-64" disabled={readOnly} value={r.mode} onChange={(v) => onChange({ ...r, mode: v as PunchMode })} options={Object.entries(PUNCH_MODE).map(([value, label]) => ({ value, label }))} />
    </div>
  );
  return (
    <Card>
      <CardHeader icon={<Fingerprint />} title="مصدر البصمة لكل وظيفة" subtitle="الحضور والتأخير والإضافي بيتحسبوا من البصمات دي بس. التعديل اليدوي من الإدارة بيتحسب دايمًا." />
      <div className="px-5 pb-5 grid gap-3">
        <div className="grid gap-1"><p className="text-[13.5px] font-semibold">الافتراضي (لأي وظيفة مش متحددة)</p>{pick(def, setDef)}</div>
        <Table rows={hrx.jobs} rowKey={(j) => j.id} empty="مفيش وظائف. ضيفها من «الوظائف وصلاحياتها»."
          columns={[
            { key: "n", header: "الوظيفة", cell: (j) => <span className="font-semibold">{j.name}</span> },
            { key: "r", header: "البصمة", cell: (j) => pick(ruleOf(j.id), (r) => setRules({ ...rules, [j.id]: r })) },
          ]} />
        {!readOnly ? <Button icon={<Save />} className="w-fit" disabled={busy} onClick={save}>احفظ</Button> : null}
      </div>
    </Card>
  );
}
