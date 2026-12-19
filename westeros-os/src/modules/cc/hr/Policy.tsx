/**
 * لائحة العمل الداخلية (Mohammed 2026-12-12): المواد بتتعدل من الإدارة، ومادة «الحضور والرواتب» بتتكتب لوحدها من القواعد الحالية.
 * قواعد الصرف والسلف والإجازات هنا. أي تعديل = تنبيه بيظهر للموظفين (PolicyGate) ويتسجل في سجل التعديلات.
 */
import { useState, type ReactNode } from "react";
import { BellRing, BookOpen, Plus, Printer, Save, Scale, Search, Trash2, Wallet } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Input, Segmented, Textarea, useToast } from "@/ui";
import { useHr } from "@/modules/hr/useHr";
import { useArea } from "../useAccess";
import { payOf, type HrSettings, type PayRules, type PolicyArticle } from "./model";
import { advanceWhenText, changedLines, payLines, policyOf, rulesArticle } from "./policy";
import { saveWithNotice } from "./ops";
import { useHrx } from "./useHrx";
import { err } from "./ui";
import { brandHeader } from "../finance/ui";
import { cn } from "@/lib/cn";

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

/** سطر من نص المادة: بند (-)، بند مترقم (1.)، أو فقرة. الجزاءات «النص: القيمة» بتطلع القيمة في شارة. */
type Line = { kind: "bullet" | "num" | "text"; no?: string; text: string; tag?: string };
function linesOf(body: string, tagged: boolean): Line[] {
  return body.split("\n").map((l) => l.trim()).filter(Boolean).map((l): Line => {
    const num = /^(\d+)[.)]\s*(.*)$/.exec(l);
    const bullet = /^[-•·]\s*(.*)$/.exec(l);
    const kind: Line["kind"] = num ? "num" : bullet ? "bullet" : "text";
    let text = num ? num[2] : bullet ? bullet[1] : l;
    let tag: string | undefined;
    if (tagged && num) {
      const at = text.lastIndexOf(":");
      if (at > 0 && text.length - at < 40) { tag = text.slice(at + 1).trim(); text = text.slice(0, at).trim(); }
    }
    return { kind, no: num?.[1], text, tag };
  });
}
const hit = (t: string, q: string) => !q || t.toLowerCase().includes(q);
function Mark({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="rounded bg-brass/35 px-0.5 text-ink">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

/**
 * اللائحة للعرض (الموارد البشرية وصفحة الموظف). Mohammed 2026-12-15 «الشكل ركيك»: لوحة عنوان، فهرس جانبي ثابت،
 * كل مادة كارت مترقم بيتطوي، البنود بنقط ذهبية، والجزاءات بقيمتها في شارة، وبحث جوه النص.
 */
export function PolicyView({ s, graceMin, actions }: { s: HrSettings; graceMin: number; actions?: ReactNode }) {
  const p = policyOf(s);
  const list = policyArticles(s, graceMin);
  const [q, setQ] = useState("");
  const qq = q.trim().toLowerCase();
  const parsed = list.map((x) => ({ x, lines: linesOf(x.body, x.id === "penalties") }));
  const shown = parsed
    .map((a) => ({ ...a, lines: hit(a.x.title.toLowerCase(), qq) ? a.lines : a.lines.filter((l) => hit(l.text.toLowerCase() + " " + (l.tag ?? ""), qq)) }))
    .filter((a) => a.lines.length || hit(a.x.title.toLowerCase(), qq));
  const items = parsed.reduce((n, a) => n + a.lines.filter((l) => l.kind !== "text").length, 0);
  const last = p.notices.length ? p.notices[p.notices.length - 1].at : "";
  const go = (id: string) => document.getElementById(`art-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="grid gap-4">
      <section className="sf-hero relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <div className="relative flex flex-wrap items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(140deg,#f8bb18,#c8930a)] text-[#1a1406] shadow-sf [&_svg]:size-7"><Scale /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold tracking-wide text-primary">{s.employer?.name || "وستروس"}</p>
            <h2 className="text-[22px] leading-snug font-bold sm:text-[24px]">{p.title}</h2>
            <p className="mt-0.5 text-[13.5px] text-muted">طبقًا لـ{p.law}</p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[12px] font-semibold">
              <span className="rounded-full border border-line bg-surface-3 px-2.5 py-1">{list.length} مواد</span>
              <span className="rounded-full border border-line bg-surface-3 px-2.5 py-1">{items} بند</span>
              {last ? <span className="rounded-full border border-line bg-surface-3 px-2.5 py-1">آخر تعديل {new Date(last).toLocaleDateString("ar-EG", { dateStyle: "medium", timeZone: "Africa/Cairo" })}</span> : null}
            </div>
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="grid gap-3 lg:sticky lg:top-20">
          <Input icon={<Search />} placeholder="دوّر في اللائحة…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="دوّر في اللائحة" />
          <nav aria-label="فهرس اللائحة" className="sf-card hidden rounded-[22px] border border-line p-2 lg:grid">
            {list.map((x, i) => (
              <button key={x.id} type="button" onClick={() => go(x.id)} className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-[13px] leading-5 text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink">
                <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-surface-3 text-[11.5px] font-bold tabular-nums">{i + 1}</span>
                <span className="line-clamp-2 min-w-0 flex-1">{x.title.replace(/\s*\(.*?\)\s*$/, "").replace(/^[^:]*?:\s*/, "")}</span>
              </button>
            ))}
          </nav>
        </aside>

        <div className="grid gap-3">
          {shown.length ? shown.map(({ x, lines }) => {
            const i = list.findIndex((y) => y.id === x.id);
            const auto = x.id === "rules";
            return (
              <Card key={x.id} id={`art-${x.id}`} className="scroll-mt-20" data-focus={x.title}>
                <CardHeader
                  icon={<span className="text-[13px] font-bold tabular-nums">{i + 1}</span>}
                  title={<Mark text={x.title} q={qq} />}
                  subtitle={auto ? "بيتكتب لوحده من القواعد الحالية، فدايمًا محدّث" : lines.some((l) => l.kind !== "text") ? `${lines.filter((l) => l.kind !== "text").length} بند` : undefined}
                  action={auto ? <Badge size="sm" tone="info">بيتحدث لوحده</Badge> : null}
                />
                <ul className={cn("grid gap-0.5 px-5 pb-5", lines.some((l) => l.tag) && "2xl:grid-cols-2 2xl:gap-x-6")}>
                  {lines.map((l, j) => (
                    <li key={j} className="flex items-start gap-3 rounded-xl px-2 py-1 text-[14px] leading-7 transition-colors hover:bg-surface-3/60">
                      {l.kind === "num"
                        ? <span className="mt-1 grid size-5 shrink-0 place-items-center rounded-md bg-surface-3 text-[11px] font-bold tabular-nums text-muted">{l.no}</span>
                        : l.kind === "bullet" ? <span aria-hidden className="mt-[11px] size-1.5 shrink-0 rounded-full bg-brass" /> : null}
                      <span className={cn("min-w-0", !l.tag && "flex-1")}><Mark text={l.text} q={qq} /></span>
                      {l.tag ? <span aria-hidden className="mt-[18px] min-w-4 flex-1 border-b border-dotted border-line-strong" /> : null}
                      {l.tag ? <span className="mt-0.5 shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[12.5px] font-semibold whitespace-nowrap"><Mark text={l.tag} q={qq} /></span> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          }) : <Card><p className="px-5 py-8 text-center text-[13.5px] text-muted">مفيش حاجة في اللائحة فيها «{q}».</p></Card>}
        </div>
      </div>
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
          <div className="grid gap-2 p-5">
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
    <PolicyView s={hrx.settings} graceMin={hr.rules.graceMin} actions={<>
      {canEdit ? <Button icon={<BookOpen />} onClick={() => setEdit(pol.articles.map((a) => ({ ...a })))}>عدّل اللائحة</Button> : null}
      <Button variant="secondary" icon={<Printer />} onClick={() => printPolicy(hrx.settings, hr.rules.graceMin, hrx.settings.employer?.name ?? "")}>اطبع</Button>
    </>} />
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
  const f = (k: keyof Omit<PayRules, "advanceDays" | "advanceDates" | "drawPeriod">, label: string, hint?: string) => (
    <Input label={label} hint={hint} dir="ltr" inputMode="decimal" disabled={readOnly} value={String(p[k])} onChange={(e) => setP({ ...p, [k]: num(e.target.value) })} />
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader icon={<Wallet />} title="صرف المرتبات والسلف" />
        <div className="grid gap-3 px-5 pb-5">
          <div className="grid gap-3 sm:grid-cols-3">{f("payFrom", "الصرف من يوم")}{f("payTo", "لـ يوم")}{f("reviewHours", "المراجعة خلال (ساعة)")}</div>
          <div className="grid gap-2">
            <p className="text-[13.5px] font-semibold">حدود السلف والمشتريات</p>
            <div className="flex flex-wrap gap-1.5">
              {(["week", "month"] as const).map((k) => (
                <button key={k} type="button" disabled={readOnly} onClick={() => setP({ ...p, drawPeriod: k })} className={`rounded-lg border px-3 py-1.5 text-[13px] ${p.drawPeriod === k ? "border-primary bg-primary/15 font-semibold" : "border-line text-muted"}`}>{k === "week" ? "أسبوعي (السبت للجمعة)" : "شهري"}</button>
              ))}
            </div>
          </div>
          {f("advancePct", `أقصى مجموع سلف في ${p.drawPeriod === "week" ? "الأسبوع" : "الشهر"} (% من الراتب)`, "لو ملف الموظف فيه حد سلف بمبلغ، بيمشي عليه هو")}
          <div className="grid gap-3 sm:grid-cols-2">
            {f("drawPct", "حد المسحوبات الكلي (سلف + مشتريات) % من الراتب", "0 = مفيش")}
            {f("drawFixed", "أو مبلغ ثابت (جنيه)", "لو اتكتب بيغلب النسبة. 0 = مفيش")}
          </div>
          <p className="text-[12.5px] text-muted">الكاشير بيوقف السلفة أو الشراء على حساب الموظف عند أول حد يخلص (حد السلف، حد الشراء، الحد الكلي). حدود كل موظف لوحده من ملفه &gt; «السلف والمشتريات».</p>
          <div className="grid gap-2">
            <p className="text-[13.5px] font-semibold">أيام طلب السلفة</p>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => {
                const on = p.advanceDays.includes(i);
                return <button key={d} type="button" disabled={readOnly} onClick={() => setP({ ...p, advanceDays: on ? p.advanceDays.filter((x) => x !== i) : [...p.advanceDays, i] })} className={`rounded-lg border px-3 py-1.5 text-[13px] ${on ? "border-primary bg-primary/15 font-semibold" : "border-line text-muted"}`}>{d}</button>;
              })}
            </div>
            <p className="text-[13.5px] font-semibold">أو تواريخ محددة في الشهر</p>
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 31 }, (_, k) => k + 1).map((n) => {
                const on = (p.advanceDates ?? []).includes(n);
                return <button key={n} type="button" disabled={readOnly} onClick={() => setP({ ...p, advanceDates: on ? p.advanceDates.filter((x) => x !== n) : [...(p.advanceDates ?? []), n] })} className={`num size-9 rounded-lg border text-[13px] ${on ? "border-primary bg-primary/15 font-semibold" : "border-line text-muted"}`}>{n}</button>;
              })}
            </div>
            <p className="text-[12.5px] text-muted">دلوقتي: السلفة {advanceWhenText(p)}. مفيش يوم ولا تاريخ = أي يوم.</p>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader icon={<BookOpen />} title="الإجازات والاستقالة" />
        <div className="grid gap-3 px-5 pb-5">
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
          <div className="grid gap-2 px-5 pb-5">
            <Input label="العنوان" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
            <Textarea label="النص (كل نقطة في سطر)" rows={3} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} />
            <Button icon={<BellRing />} className="w-fit" onClick={send}>ابعت</Button>
          </div>
        </Card>
      ) : null}
      <Card>
        <CardHeader icon={<BookOpen />} title="سجل التعديلات" subtitle="كل تعديل في القواعد أو اللائحة، ومين قراه من الموظفين." />
        <div className="grid gap-2 px-5 pb-5">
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
