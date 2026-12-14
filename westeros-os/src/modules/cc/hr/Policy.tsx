/**
 * لائحة العمل الداخلية (Mohammed 2026-12-12): المواد بتتعدل من الإدارة، ومادة «الحضور والرواتب» بتتكتب لوحدها من القواعد الحالية.
 * قواعد الصرف والسلف والإجازات هنا. أي تعديل = تنبيه بيظهر للموظفين (PolicyGate) ويتسجل في سجل التعديلات.
 */
import { useState } from "react";
import { BellRing, BookOpen, Plus, Printer, Save, Trash2, Wallet } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Input, Segmented, Textarea, useToast } from "@/ui";
import { useHr } from "@/modules/hr/useHr";
import { useArea } from "../useAccess";
import { payOf, type HrSettings, type PayRules, type PolicyArticle } from "./model";
import { changedLines, daysText, payLines, policyOf, rulesArticle } from "./policy";
import { saveWithNotice } from "./ops";
import { useHrx } from "./useHrx";
import { err } from "./ui";
import { brandHeader } from "../finance/ui";

export default function PolicyPage() {
  const rights = useArea();
  const [tab, setTab] = useState<"doc" | "pay" | "log">("doc");
  return (
    <div className="grid gap-4">
      <Segmented label="اللائحة" value={tab} onChange={setTab} options={[{ value: "doc", label: "لائحة العمل" }, { value: "pay", label: "الصرف والسلف والإجازات" }, { value: "log", label: "سجل التعديلات" }]} />
      {tab === "doc" ? <Articles canEdit={rights.edit} /> : tab === "pay" ? <PayCard readOnly={!rights.edit} /> : <Log />}
    </div>
  );
}

/** المواد كلها للعرض (الموارد البشرية وصفحة الموظف) */
export function policyArticles(s: HrSettings, graceMin: number): PolicyArticle[] {
  const p = policyOf(s);
  const list = [...p.articles];
  const at = Math.max(1, list.findIndex((x) => x.id === "duties"));
  list.splice(at, 0, rulesArticle(s, graceMin));
  return list;
}

export function PolicyView({ s, graceMin }: { s: HrSettings; graceMin: number }) {
  const p = policyOf(s);
  return (
    <div className="grid gap-3">
      <p className="text-[13px] text-muted">{p.title}، طبقًا لـ{p.law}.</p>
      {policyArticles(s, graceMin).map((x) => (
        <Card key={x.id}>
          <h3 className="mb-2 text-[15px] font-bold">{x.title}{x.id === "rules" ? <Badge size="sm" tone="info" className="ms-2">بيتحدث لوحده</Badge> : null}</h3>
          <p className="whitespace-pre-line text-[14px] leading-7">{x.body}</p>
        </Card>
      ))}
    </div>
  );
}

const BRAND_CSS_PRINT = ".pbrand{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px;line-height:1.4}.pbrand img{max-height:54px;max-width:150px;object-fit:contain}.pbrand small{color:#555;font-size:11px}";
const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);
export function printPolicy(s: HrSettings, graceMin: number, employer = "") {
  const p = policyOf(s);
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(p.title)}</title><style>body{font-family:system-ui,Tahoma,sans-serif;max-width:800px;margin:24px auto;padding:0 16px;line-height:1.9;font-size:14px}h1{text-align:center;font-size:20px}h2{font-size:16px;margin-top:22px}p{white-space:pre-line;margin:0}.sig{display:flex;justify-content:space-between;margin-top:48px}${BRAND_CSS_PRINT}</style></head><body>${brandHeader()}<h1>${esc(p.title)}${employer ? `<br><small>${esc(employer)}</small>` : ""}</h1><p>طبقًا لـ${esc(p.law)}</p>${policyArticles(s, graceMin).map((x) => `<h2>${esc(x.title)}</h2><p>${esc(x.body)}</p>`).join("")}<div class="sig"><div>الطرف الأول (صاحب العمل)<br>التوقيع:</div><div>الطرف الثاني (الموظف)<br>الاسم:<br>التوقيع:</div></div></body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

function Articles({ canEdit }: { canEdit: boolean }) {
  const hrx = useHrx();
  const hr = useHr();
  const db = useDb();
  const { toast } = useToast();
  const pol = policyOf(hrx.settings);
  const [edit, setEdit] = useState<PolicyArticle[] | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const clean = edit.map((a) => ({ ...a, title: a.title.trim(), body: a.body.trim() })).filter((a) => a.title || a.body);
      const before = new Map(pol.articles.map((a) => [a.id, a]));
      const lines: string[] = [];
      for (const a of clean) {
        const old = before.get(a.id);
        if (!old) lines.push(`مادة جديدة: ${a.title}`);
        else if (old.title !== a.title || old.body !== a.body) lines.push(`اتعدلت: ${a.title}`, ...changedLines(old.body.split("\n"), a.body.split("\n")));
      }
      for (const old of pol.articles) if (!clean.some((a) => a.id === old.id)) lines.push(`اتلغت: ${old.title}`);
      await saveWithNotice(db, hrx, { policy: { ...pol, articles: clean } }, "تعديل في لائحة العمل", lines);
      toast({ tone: "success", title: "اللائحة اتحفظت", description: lines.length ? "الموظفين هيوصلهم تنبيه بالتعديل." : undefined });
      setEdit(null);
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  if (edit) return (
    <div className="grid gap-3">
      <p className="text-[13px] text-muted">مادة «الحضور والرواتب» مش هنا، لأنها بتتكتب لوحدها من القواعد (التأخير والخصومات، والصرف والسلف والإجازات).</p>
      {edit.map((a, i) => (
        <Card key={a.id}>
          <div className="grid gap-2">
            <div className="flex items-end gap-2">
              <Input label="عنوان المادة" wrapClassName="flex-1" value={a.title} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              <button type="button" aria-label="امسح المادة" className="grid size-10 place-items-center rounded-lg text-muted hover:bg-surface-3" onClick={() => setEdit(edit.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
            </div>
            <Textarea label="النص (كل بند في سطر)" rows={Math.min(14, Math.max(3, a.body.split("\n").length + 1))} value={a.body} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
          </div>
        </Card>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" icon={<Plus />} onClick={() => setEdit([...edit, { id: `a${Date.now().toString(36)}`, title: "", body: "" }])}>مادة جديدة</Button>
        <span className="flex-1" />
        <Button variant="ghost" onClick={() => setEdit(null)}>رجوع</Button>
        <Button icon={<Save />} disabled={busy} onClick={save}>احفظ وبلّغ الموظفين</Button>
      </div>
    </div>
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {canEdit ? <Button icon={<BookOpen />} onClick={() => setEdit(pol.articles.map((a) => ({ ...a })))}>عدّل اللائحة</Button> : null}
        <Button variant="secondary" icon={<Printer />} onClick={() => printPolicy(hrx.settings, hr.rules.graceMin, hrx.settings.employer?.name ?? "")}>اطبع</Button>
      </div>
      <PolicyView s={hrx.settings} graceMin={hr.rules.graceMin} />
    </div>
  );
}

const DAYS = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];

function PayCard({ readOnly }: { readOnly: boolean }) {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const [p, setP] = useState<PayRules>(() => payOf(hrx.settings));
  const [busy, setBusy] = useState(false);
  const num = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
  const save = async () => {
    if (p.payFrom < 1 || p.payTo < p.payFrom || p.payTo > 31) return toast({ tone: "error", title: "فترة الصرف مش مظبوطة" });
    setBusy(true);
    try {
      const lines = changedLines(payLines(payOf(hrx.settings)), payLines(p));
      await saveWithNotice(db, hrx, { pay: p, noticeDays: p.resignNoticeDays }, "تعديل في قواعد الصرف والسلف والإجازات", lines);
      toast({ tone: "success", title: "اتحفظ", description: lines.length ? "الموظفين هيوصلهم تنبيه، واللائحة اتحدثت." : undefined });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  const f = (k: keyof Omit<PayRules, "advanceDays">, label: string, hint?: string) => (
    <Input label={label} hint={hint} dir="ltr" inputMode="decimal" disabled={readOnly} value={String(p[k])} onChange={(e) => setP({ ...p, [k]: num(e.target.value) })} />
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader icon={<Wallet />} title="صرف المرتبات والسلف" />
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-3">{f("payFrom", "الصرف من يوم")}{f("payTo", "لـ يوم")}{f("reviewHours", "المراجعة خلال (ساعة)")}</div>
          {f("advancePct", "أقصى مجموع سلف في الشهر (% من الراتب)", "الموظف ما يقدرش يطلب أكتر من كده من صفحته")}
          <div className="grid gap-2">
            <p className="text-[13.5px] font-semibold">أيام طلب السلفة</p>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => {
                const on = p.advanceDays.includes(i);
                return <button key={d} type="button" disabled={readOnly} onClick={() => setP({ ...p, advanceDays: on ? p.advanceDays.filter((x) => x !== i) : [...p.advanceDays, i] })} className={`rounded-lg border px-3 py-1.5 text-[13px] ${on ? "border-primary bg-primary/15 font-semibold" : "border-line text-muted"}`}>{d}</button>;
              })}
            </div>
            <p className="text-[12.5px] text-muted">دلوقتي: {daysText(p.advanceDays)}. مفيش يوم = أي يوم.</p>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader icon={<BookOpen />} title="الإجازات والاستقالة" />
        <div className="grid gap-3">
          {f("leaveNoticeDays", "طلب الإجازة قبلها بكام يوم", "الموظف مش هيقدر يطلب إجازة (غير المرضية) أقرب من كده. الإدارة تقدر تسجل في أي وقت")}
          {f("unapprovedLeaveDays", "الإجازة من غير موافقة = خصم كام يوم من الرصيد")}
          {f("resignNoticeDays", "الاستقالة قبل آخر يوم بكام يوم")}
        </div>
      </Card>
      {!readOnly ? <Button icon={<Save />} className="w-fit" disabled={busy} onClick={save}>احفظ وبلّغ الموظفين</Button> : null}
    </div>
  );
}

function Log() {
  const hrx = useHrx();
  const db = useDb();
  const rights = useArea();
  const { toast } = useToast();
  const pol = policyOf(hrx.settings);
  const [t, setT] = useState({ title: "", text: "" });
  const acks = hrx.by("ack");
  const readers = (id: string) => acks.filter((a) => ((a.data as { policyNotices?: string[] }).policyNotices ?? []).includes(id)).length;
  const send = async () => {
    const lines = t.text.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!t.title.trim() || !lines.length) return toast({ tone: "error", title: "اكتب العنوان والنص" });
    try { await saveWithNotice(db, hrx, {}, t.title.trim(), lines); setT({ title: "", text: "" }); toast({ tone: "success", title: "التنبيه اتبعت للموظفين" }); } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  return (
    <div className="grid gap-4">
      {rights.edit ? (
        <Card>
          <CardHeader icon={<BellRing />} title="ابعت قرار أو تنبيه للموظفين" subtitle="بيظهر لكل موظف في نافذة لحد ما يضغط «قريت»." />
          <div className="grid gap-2">
            <Input label="العنوان" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
            <Textarea label="النص (كل نقطة في سطر)" rows={3} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} />
            <Button icon={<BellRing />} className="w-fit" onClick={send}>ابعت</Button>
          </div>
        </Card>
      ) : null}
      <Card>
        <CardHeader icon={<BookOpen />} title="سجل التعديلات" subtitle="كل تعديل في القواعد أو اللائحة، ومين قراه من الموظفين." />
        <div className="grid gap-2">
          {pol.notices.length ? [...pol.notices].reverse().map((n) => (
            <div key={n.id} className="rounded-xl border border-line p-3 text-[13.5px]">
              <div className="flex flex-wrap items-center gap-2">
                <b>{n.title}</b>
                <span className="text-[12px] text-muted">{new Date(n.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" })}{n.by ? ` · ${n.by}` : ""}</span>
                <span className="flex-1" />
                <Badge size="sm" tone="info">قراه {readers(n.id)}</Badge>
              </div>
              <p className="mt-1 whitespace-pre-line text-muted">{n.lines.join("\n")}</p>
            </div>
          )) : <p className="text-muted">لسه مفيش تعديلات.</p>}
        </div>
      </Card>
    </div>
  );
}
