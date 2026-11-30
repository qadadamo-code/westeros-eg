/**
 * اعدادات التشغيل > الصالة (Saqr 2026-11-29): نظام الصالة (خدمة ذاتية، شبه ذاتية، خدمة كاملة)، أجهزة الاستدعاء (بيجر)،
 * شاشة الاستدعاء (كيو)، الاستدعاء من غير بيجر (QR على الفاتورة: شاشة الزبون والاستطلاع والمكافأة)، وشكل الصالة (اتنقل من الحسابات).
 */
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, ClipboardCheck, ExternalLink, LayoutGrid, MonitorPlay, Plus, QrCode, Sparkles, Trash2, Utensils } from "lucide-react";
import { useSession } from "@/auth/session";
import type { HallSetup, HallSystem, PrintSetup, StaffTask } from "@/data/types";
import { Button, Card, CardHeader, Input, Segmented, Select, Skeleton, Switch, Textarea } from "@/ui";
import { DEFAULT_HALL, HALL_LABEL } from "./setup";

const FloorPage = lazy(() => import("@/modules/floor/FloorPage"));

const ABOUT: Record<HallSystem, string> = {
  self: "مفيش ويتر ولا ترابيزات بأرقام. الزبون بيطلب ويدفع عند الكاشير وبيستلم بنفسه، بالبيجر أو شاشة الاستدعاء أو الـ QR على موبايله.",
  semi: "الزبون بيطلب ويدفع عند الكاشير من غير ترابيزة. الويتر بيحدد مكان الزبون على شكل الصالة من شاشته، وبيتبلغ من الباس لما الطلب يجهز علشان ينزله.",
  full: "هوست وكابتن أوردر وويتر ومساعد ويتر وخدمات. الطلب بيتسجل على ترابيزة، والويتر بيدخل طلبات الصالة من شاشته، والطباعة من الكاشير بس.",
};

type Props = { hall: HallSetup; save: (p: Partial<PrintSetup>) => Promise<unknown>; readOnly: boolean };

export default function HallSettings({ hall, save, readOnly }: Props) {
  const { can } = useSession();
  const set = (p: Partial<HallSetup>) => !readOnly && void save({ hall: { ...hall, ...p } });
  return (
    <div className="grid gap-5">
      <Card className="grid gap-3 p-4">
        <CardHeader icon={<Utensils />} title="نظام الصالة" subtitle="الشاشات اللي في قائمة التشغيل بتتغير حسب النظام" />
        <Segmented label="نظام الصالة" value={hall.system} onChange={(system) => set({ system })} options={(["self", "semi", "full"] as HallSystem[]).map((v) => ({ value: v, label: HALL_LABEL[v] }))} />
        <p className="text-[13px] text-muted">{ABOUT[hall.system]}</p>
      </Card>

      {hall.system === "self" ? (
        <>
          <Pagers hall={hall} set={set} readOnly={readOnly} />
          <Queue hall={hall} set={set} readOnly={readOnly} />
          <QrCall hall={hall} set={set} readOnly={readOnly} />
        </>
      ) : (
        <Card className="grid gap-2 p-4">
          <CardHeader icon={<Utensils />} title="شاشات الصالة" subtitle="بتظهر في قائمة التشغيل للأدوار اللي ليها صلاحيتها (المستخدمين > الأدوار)" />
          <ul className="grid gap-1 text-[13px] text-muted">
            <li>• <b className="text-text">شاشة الويتر</b>: {hall.system === "semi" ? "يحدد مكان الزبون على شكل الصالة، ويوصله نداء الباس لما الطلب يجهز." : "طلبات الترابيزات وشيك كل ترابيزة ووقت التجهيز، ونداء الباس لما الطلب يجهز."}</li>
            {hall.system === "full" ? <li>• <b className="text-text">شاشة الهوست</b>: الترابيزات وحالتها والحجوزات والنداءات.</li> : null}
            <li>• <b className="text-text">شاشة الخدمات</b>: نداءات الترابيزات والمرافق، والمهام الدورية.</li>
            {hall.system === "full" ? <li>• الطباعة من الكاشير بس، لمين معاه صلاحية «طباعة الشيك والفاتورة».</li> : null}
          </ul>
        </Card>
      )}

      <Facilities hall={hall} set={set} readOnly={readOnly} />
      <Tasks hall={hall} set={set} readOnly={readOnly} />

      <Card className="grid gap-3 p-4">
        <CardHeader icon={<LayoutGrid />} title="شكل الصالة" subtitle="الترابيزات وأماكنها وأرقامها (اتنقل هنا من الحسابات)" />
        {can("floor.edit") ? (
          <Suspense fallback={<Skeleton className="h-64" />}><FloorPage embedded initialMode="design" /></Suspense>
        ) : (
          <p className="text-[13px] text-muted">الدور بتاعك مالوش صلاحية تعديل شكل الصالة.</p>
        )}
      </Card>
    </div>
  );
}

type PartProps = { hall: HallSetup; set: (p: Partial<HallSetup>) => false | void; readOnly: boolean };

/** أرقام أجهزة الاستدعاء: "1-20" أو أرقام بفواصل */
export function parsePagers(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[\s,،]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      for (let n = Math.min(a, b); n <= Math.max(a, b) && out.length < 300; n++) out.push(String(n));
    } else out.push(part.slice(0, 12));
  }
  return [...new Set(out)];
}

function Pagers({ hall, set, readOnly }: PartProps) {
  const [text, setText] = useState(hall.pagers.numbers.join("، "));
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader icon={<BellRing />} title="أجهزة الاستدعاء (بيجر)" subtitle="الكاشير بيختار رقم الجهاز لطلب الصالة، والرقم بيظهر على طلبية المطبخ وشاشة الباس" />
      <Switch label="شغالة" checked={hall.pagers.on} disabled={readOnly} onChange={(on) => set({ pagers: { ...hall.pagers, on } })} />
      {hall.pagers.on ? (
        <>
          <Input label="أرقام الأجهزة" value={text} disabled={readOnly} onChange={(e) => setText(e.target.value)} onBlur={() => set({ pagers: { ...hall.pagers, numbers: parsePagers(text) } })}
            hint="اكتب الأرقام بفواصل، أو مدى زي 1-20" />
          <p className="text-[12.5px] text-muted">{hall.pagers.numbers.length ? `${hall.pagers.numbers.length} جهاز: ${hall.pagers.numbers.slice(0, 20).join("، ")}${hall.pagers.numbers.length > 20 ? "…" : ""}` : "لسه مفيش أرقام."} الجهاز بيفضل محجوز لحد ما الطلب يتسلم.</p>
        </>
      ) : null}
    </Card>
  );
}

function Queue({ hall, set, readOnly }: PartProps) {
  const q = hall.queue;
  const put = (p: Partial<HallSetup["queue"]>) => set({ queue: { ...q, ...p } });
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader icon={<MonitorPlay />} title="شاشة الاستدعاء (كيو)" subtitle="شاشة سمارت بتعرض أرقام الطلبات اللي بتتحضر واللي جاهزة للاستلام، بصوت" action={q.on ? <Link to="/queue" target="_blank"><Button size="sm" variant="outline" icon={<ExternalLink />}>افتح الشاشة</Button></Link> : null} />
      <Switch label="شغالة" checked={q.on} disabled={readOnly} onChange={(on) => put({ on })} />
      {q.on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="عنوان الشاشة" defaultValue={q.title} disabled={readOnly} onBlur={(e) => e.target.value !== q.title && put({ title: e.target.value })} />
            <Select label="الصوت" value={q.sound} disabled={readOnly} onChange={(e) => put({ sound: e.target.value as HallSetup["queue"]["sound"] })} options={[{ value: "bell", label: "جرس" }, { value: "chime", label: "نغمة" }, { value: "none", label: "من غير صوت" }]} />
            <Select label="الشكل" value={q.theme} disabled={readOnly} onChange={(e) => put({ theme: e.target.value as HallSetup["queue"]["theme"] })} options={[{ value: "dark", label: "غامق" }, { value: "light", label: "فاتح" }]} />
          </div>
          <Textarea label="معلومات المطعم (تحت الشاشة)" defaultValue={q.info} disabled={readOnly} rows={2} onBlur={(e) => e.target.value !== q.info && put({ info: e.target.value })} />
          <Textarea label="صور الوجبات (لينك صورة في كل سطر)" defaultValue={q.images.join("\n")} disabled={readOnly} rows={3} dir="ltr"
            onBlur={(e) => put({ images: e.target.value.split(/\n+/).map((x) => x.trim()).filter((x) => /^https?:\/\//.test(x)).slice(0, 20) })} />
        </>
      ) : null}
    </Card>
  );
}

function QrCall({ hall, set, readOnly }: PartProps) {
  const q = hall.qr;
  const put = (p: Partial<HallSetup["qr"]>) => set({ qr: { ...q, ...p } });
  const questions = [0, 1, 2].map((i) => q.survey.questions[i] ?? DEFAULT_HALL.qr.survey.questions[i]);
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader icon={<QrCode />} title="الاستدعاء من غير بيجر (QR)" subtitle="QR على فاتورة طلب الصالة. الزبون بيفتحه، فتظهر على موبايله شاشة فيها طلبه ومراحله، وبتستدعيه لما يجهز" />
      <Switch label="شغال" checked={q.on} disabled={readOnly} onChange={(on) => put({ on })} />
      {q.on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="عنوان الشاشة" defaultValue={q.title} disabled={readOnly} onBlur={(e) => e.target.value !== q.title && put({ title: e.target.value })} />
            <Input label="رسالة الترحيب" defaultValue={q.welcome} disabled={readOnly} onBlur={(e) => e.target.value !== q.welcome && put({ welcome: e.target.value })} />
          </div>
          <div className="grid gap-2 rounded-xl border border-line p-3">
            <Switch label="استطلاع رأي بعد الاستلام (اختياري للزبون)" checked={q.survey.on} disabled={readOnly} onChange={(on) => put({ survey: { ...q.survey, on } })} />
            {q.survey.on ? questions.map((v, i) => (
              <Input key={i} label={`السؤال ${i + 1}`} defaultValue={v} disabled={readOnly} hint={i === 0 ? "كل سؤال إجابته من 1 لـ 5 نجوم" : undefined}
                onBlur={(e) => { const next = [...questions]; next[i] = e.target.value.trim() || v; put({ survey: { ...q.survey, questions: next } }); }} />
            )) : null}
          </div>
          <Input label="لينك تقييم جوجل" dir="ltr" placeholder="https://g.page/r/..." defaultValue={q.googleUrl} disabled={readOnly} onBlur={(e) => e.target.value.trim() !== q.googleUrl && put({ googleUrl: e.target.value.trim() })}
            hint="زر التقييم بيظهر بعد الاستطلاع، ومن غير مكافأة (جوجل بتمنع المكافأة على التقييم)" />
          <div className="grid gap-2 rounded-xl border border-line p-3">
            <Switch label="مكافأة على الاستطلاع" description="كود خصم للطلب الجاي، بيتستخدم مرة واحدة من الكاشير" checked={q.reward.on} disabled={readOnly} onChange={(on) => put({ reward: { ...q.reward, on } })} />
            {q.reward.on ? (
              <div className="grid gap-3 sm:grid-cols-4">
                <Select label="النوع" value={q.reward.kind} disabled={readOnly} onChange={(e) => put({ reward: { ...q.reward, kind: e.target.value as "pct" | "amount" } })} options={[{ value: "pct", label: "نسبة %" }, { value: "amount", label: "مبلغ" }]} />
                <Input label={q.reward.kind === "pct" ? "النسبة %" : "المبلغ"} inputMode="decimal" defaultValue={String(q.reward.value)} disabled={readOnly} onBlur={(e) => { const v = Math.max(0, Number(e.target.value) || 0); if (v !== q.reward.value) put({ reward: { ...q.reward, value: q.reward.kind === "pct" ? Math.min(100, v) : v } }); }} />
                <Input label="صلاحية (يوم)" inputMode="numeric" defaultValue={String(q.reward.days)} disabled={readOnly} onBlur={(e) => { const v = Math.max(1, Math.round(Number(e.target.value) || 30)); if (v !== q.reward.days) put({ reward: { ...q.reward, days: v } }); }} />
                <Input label="وصف للزبون" defaultValue={q.reward.note} disabled={readOnly} onBlur={(e) => e.target.value !== q.reward.note && put({ reward: { ...q.reward, note: e.target.value } })} />
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </Card>
  );
}

function Facilities({ hall, set, readOnly }: PartProps) {
  const [text, setText] = useState(hall.facilities.join("، "));
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader icon={<Sparkles />} title="المرافق" subtitle="أماكن غير الترابيزات الويتر يقدر ينادي الخدمات ليها" />
      <Input label="المرافق" value={text} disabled={readOnly} onChange={(e) => setText(e.target.value)} hint="اكتبها بفواصل، زي: الحمامات، منطقة الأطفال، المدخل"
        onBlur={() => set({ facilities: [...new Set(text.split(/[,،\n]+/).map((x) => x.trim()).filter(Boolean))].slice(0, 30) })} />
    </Card>
  );
}

const newTask = (): StaffTask => ({ id: Math.random().toString(36).slice(2, 10), title: "", place: "", everyMin: 60, from: "", to: "" });

function Tasks({ hall, set, readOnly }: PartProps) {
  const tasks = hall.tasks;
  const put = (next: StaffTask[]) => set({ tasks: next });
  const edit = (id: string, p: Partial<StaffTask>) => put(tasks.map((t) => (t.id === id ? { ...t, ...p } : t)));
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader icon={<ClipboardCheck />} title="مهام الموظفين" subtitle="مهام دورية بتظهر في شاشة الخدمات، والموظف بيدوس «تم» فيتسجل وقت التنفيذ، وفيه تقرير يومي بنسبة الإنجاز"
        action={readOnly ? null : <Button size="sm" variant="outline" icon={<Plus />} onClick={() => put([...tasks, { ...newTask(), title: "مهمة جديدة" }])}>مهمة</Button>} />
      {tasks.length ? (
        <div className="grid gap-2">
          {tasks.map((t) => (
            <div key={t.id} className="grid items-end gap-2 rounded-xl border border-line p-3 sm:grid-cols-[2fr_1.4fr_0.8fr_0.8fr_0.8fr_auto]">
              <Input label="المهمة" defaultValue={t.title} disabled={readOnly} onBlur={(e) => e.target.value.trim() !== t.title && edit(t.id, { title: e.target.value.trim() || t.title })} />
              <Input label="المكان" defaultValue={t.place} disabled={readOnly} placeholder="الحمامات" onBlur={(e) => e.target.value.trim() !== t.place && edit(t.id, { place: e.target.value.trim() })} />
              <Input label="كل (دقيقة)" inputMode="numeric" defaultValue={String(t.everyMin)} disabled={readOnly} onBlur={(e) => { const v = Math.max(5, Math.round(Number(e.target.value) || 60)); if (v !== t.everyMin) edit(t.id, { everyMin: v }); }} />
              <Input label="من" type="time" defaultValue={t.from ?? ""} disabled={readOnly} onBlur={(e) => e.target.value !== (t.from ?? "") && edit(t.id, { from: e.target.value })} />
              <Input label="لحد" type="time" defaultValue={t.to ?? ""} disabled={readOnly} onBlur={(e) => e.target.value !== (t.to ?? "") && edit(t.id, { to: e.target.value })} />
              {readOnly ? null : <Button variant="ghost" size="sm" aria-label="امسح المهمة" icon={<Trash2 />} onClick={() => put(tasks.filter((x) => x.id !== t.id))} />}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[13px] text-muted">لسه مفيش مهام. مثال: تنظيف الحمامات كل 60 دقيقة.</p>
      )}
    </Card>
  );
}
