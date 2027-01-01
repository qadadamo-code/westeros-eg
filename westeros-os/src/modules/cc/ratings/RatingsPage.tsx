/**
 * التسويق ← تقييمات الزبائن (Saqr 2026-12-27 16:41-17:03).
 * السجل (ملون وعملي لخدمة العملاء) · تفاصيل التقييم (الزبون، الطلب ومواعيده، المشاكل، المسؤولين، التواصل)
 * · تحميل المسؤولية والكوبون بموافقة مدير الفرع · الأسئلة والأوزان · التقارير.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BarChart3, ClipboardList, MessageCircle, Phone, Plus, Settings2, Star, Ticket, Trash2, Trophy, Users } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { Customer, GuestFeedback, Membership, Order, OrderItem } from "@/data/types";
import { cn } from "@/lib/cn";
const loc = (x: { ar?: string; en?: string } | string | null | undefined) => (typeof x === "string" ? x : x?.ar || x?.en || "");
import { DraftScope, useDraftGuard } from "../Drafts";
import { offerGroupOf } from "@/lib/promo/types";
import { Badge, Button, Card, Dialog, EmptyState, Input, Segmented, Select, Spinner, StatTile, Switch, useToast } from "@/ui";
import { fmtAt, listsOf } from "../lib";
import { useArea, useMay } from "../useAccess";
import { onlineOf } from "../online/setup";
import {
  BLAME_LABEL, CARE_LABEL, MODE_LABEL, W, badWeekPeople, careState, catScore, modeOf, pointsFor, rateSetupOf, ratingBoard, scoresOf, worstItems,
  type BlameCat, type Care, type CarePerson, type CareState, type RateMode, type RateQ, type RateSetup,
} from "./model";
import { approveCoupon, careOf, creditGood, decideBlame, relatedPeople, saveCare } from "./ops";

const DAY = 86_400_000;
const starTone = (s: number) => (s >= 4 ? "bg-ok text-white" : s === 3 ? "bg-warn text-white" : "bg-danger text-white");
const notReady = "متابعة خدمة العملاء بتشتغل بعد تحديث النظام الليلة بعد الإقفال";

function useSetup() {
  const mfg = useLive("mfgSettings").data[0];
  const lists = mfg ? listsOf(mfg) : null;
  const o = onlineOf(lists);
  return { mfg, lists, setup: rateSetupOf(o.ratings), online: o };
}

type Tab = "log" | "coupons" | "reports" | "questions";

export default function RatingsPage() {
  return <DraftScope tables={["mfgSettings"]}><Ratings /></DraftScope>;
}

function Ratings() {
  const guard = useDraftGuard();
  const area = useArea();
  const may = useMay();
  const approver = may("marketing.ratingsApprove", "view");
  const [tab, setTab] = useState<Tab>("log");
  const [days, setDays] = useState("30");
  const from = useMemo(() => new Date(Date.now() - Number(days) * DAY).toISOString(), [days]);
  const rows = useLive("guestFeedback", { gte: { createdAt: from }, orderBy: [{ field: "createdAt", dir: "desc" }] }).data;
  const { setup, lists } = useSetup();
  const members = useLive("memberships").data;
  useAutoCredit(rows, setup, members, lists, area.edit || approver);

  const pending = rows.filter((f) => careOf(f).blame?.status === "pending" || careOf(f).coupon?.status === "pending");
  const bad = badWeekPeople(rows as never, setup, new Date());
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<Tab> label="أقسام التقييمات" value={tab} onChange={(t) => guard(() => setTab(t))} options={[
          { value: "log", label: <span className="flex items-center gap-1.5"><ClipboardList className="size-4" />السجل</span> },
          { value: "coupons", label: <span className="flex items-center gap-1.5"><Ticket className="size-4" />التعويضات</span> },
          { value: "reports", label: <span className="flex items-center gap-1.5"><BarChart3 className="size-4" />التقارير</span> },
          { value: "questions", label: <span className="flex items-center gap-1.5"><Settings2 className="size-4" />الأسئلة والأوزان</span> },
        ]} />
        {tab !== "questions" ? <Select aria-label="الفترة" value={days} onChange={(e) => setDays(e.target.value)} options={[{ value: "1", label: "النهارده" }, { value: "7", label: "آخر ٧ أيام" }, { value: "30", label: "آخر ٣٠ يوم" }, { value: "90", label: "آخر ٣ شهور" }]} /> : null}
      </div>
      {approver && pending.length ? (
        <button type="button" onClick={() => setTab("log")} className="flex items-center gap-2 rounded-2xl border border-warn/40 bg-warn-soft p-3 text-start font-bold text-warn">
          <AlertTriangle className="size-5 shrink-0" />{pending.length} طلب مستني موافقتك (تحميل مسؤولية أو كوبون تعويض)
        </button>
      ) : null}
      {bad.length ? (
        <div className="flex items-start gap-2 rounded-2xl border border-danger/40 bg-danger-soft p-3 font-bold text-danger">
          <AlertTriangle className="size-5 shrink-0" />
          <span>{setup.badWeek} تقييمات وحشة أو أكتر في أسبوع: {bad.map((b) => `${b.name} (${b.n})`).join("، ")}</span>
        </div>
      ) : null}
      {tab === "log" ? <Log rows={rows} setup={setup} members={members} lists={lists} approver={approver} canEdit={area.edit || area.add || approver || area.view} />
        : tab === "coupons" ? <Coupons rows={rows} setup={setup} members={members} lists={lists} approver={approver} />
        : tab === "reports" ? <Reports rows={rows} setup={setup} />
        : <Questions readOnly={!area.edit} />}
    </div>
  );
}

/** التقييم الحلو: النقاط للي ليهم علاقة بالطلب بتتسجل لوحدها أول ما حد عنده الصلاحية يفتح الشاشة */
function useAutoCredit(rows: GuestFeedback[], setup: RateSetup, members: Membership[], lists: ReturnType<typeof listsOf> | null, on: boolean) {
  const db = useDb();
  const busy = useRef(false);
  useEffect(() => {
    if (!on || busy.current || !members.length) return;
    // only once the update is in (the care column exists), and only the last 3 days
    const todo = rows.filter((f) => f.care !== undefined && f.orderId && f.stars >= setup.needCareBelow && !careOf(f).credit && Date.parse(f.createdAt) > Date.now() - 3 * DAY).slice(0, 10);
    if (!todo.length) return;
    busy.current = true;
    void (async () => {
      for (const f of todo) {
        try {
          const o = await db.get("orders", f.orderId!);
          if (o) await creditGood(db, f, setup, await relatedPeople(db, o, members, lists));
        } catch { /* next time */ }
      }
    })().finally(() => { busy.current = false; });
  }, [rows, setup, members, lists, on, db]);
}

/* ───────── السجل ───────── */

function Log({ rows, setup, members, lists, approver, canEdit }: { rows: GuestFeedback[]; setup: RateSetup; members: Membership[]; lists: ReturnType<typeof listsOf> | null; approver: boolean; canEdit: boolean }) {
  const { branches } = useSession();
  const [st, setSt] = useState<"all" | CareState>("all");
  const [mode, setMode] = useState<"all" | RateMode>("all");
  const [br, setBr] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = rows.filter((f) => (st === "all" || careState(f, setup) === st) && (mode === "all" || modeOf(f.tags) === mode) && (!br || f.branchId === br) && (!q.trim() || f.comment.includes(q.trim())));
  const avg = rows.length ? rows.reduce((a, f) => a + f.stars, 0) / rows.length : 0;
  const count = (s: CareState) => rows.filter((f) => careState(f, setup) === s).length;
  const avgOf = (cat: BlameCat) => { const xs = rows.map((f) => catScore(f, setup, cat)).filter((x): x is number => x != null); return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "—"; };
  const cur = rows.find((f) => f.id === open) ?? null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile index={0} tone="brass" icon={<Star />} label="متوسط التقييم" help="مجموع النجوم ÷ عدد التقييمات في الفترة." value={avg ? avg.toFixed(1) : "—"} sub={`${rows.length} تقييم`} />
        <StatTile index={1} tone="danger" label="🔴 محتاج تواصل" value={String(count("need"))} />
        <StatTile index={2} tone="warn" label="🟡 جاري / مستني موافقة" value={String(count("doing") + count("wait"))} />
        <StatTile index={3} tone="ok" label="🟢 اتقفل أو حلو" value={String(count("closed") + count("good"))} />
        <StatTile index={4} tone="info" label="🍔 أكل · 🤝 خدمة · 🛵 مندوب" help="متوسط نجوم كل جزء لوحده: الأكل، الخدمة، المندوب." value={<span className="num text-[22px]" dir="ltr">{avgOf("kitchen")} · {avgOf("service")} · {avgOf("driver")}</span>} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Segmented<"all" | CareState> size="sm" label="الحالة" value={st} onChange={setSt} options={[
          { value: "all", label: "الكل" }, { value: "need", label: "🔴 محتاج تواصل" }, { value: "doing", label: "🟡 جاري" }, { value: "wait", label: "🟠 موافقة" }, { value: "closed", label: "🟢 اتقفل" }, { value: "good", label: "⭐ حلو" },
        ]} />
        <Segmented<"all" | RateMode> size="sm" label="نوع الطلب" value={mode} onChange={setMode} options={[{ value: "all", label: "كل الأنواع" }, { value: "delivery", label: "توصيل" }, { value: "pickup", label: "استلام" }, { value: "dine", label: "في المطعم" }]} />
        {branches.length > 1 ? <Select aria-label="الفرع" value={br} onChange={(e) => setBr(e.target.value)} options={[{ value: "", label: "كل الفروع" }, ...branches.map((b) => ({ value: b.id, label: loc(b.name) }))]} /> : null}
        <Input wrapClassName="min-w-48 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر في التعليقات" aria-label="بحث" />
      </div>
      {!list.length ? <EmptyState icon={<Star />} title="مفيش تقييمات هنا" body="التقييمات بتيجي من لينك متابعة الطلب بعد التسليم" /> : (
        <div className="grid gap-2 md:grid-cols-2">
          {list.map((f) => {
            const s = careState(f, setup);
            return (
              <button key={f.id} type="button" onClick={() => setOpen(f.id)} className={cn("grid gap-2 rounded-2xl border bg-surface p-3 text-start shadow-sf-sm transition hover:border-brass", s === "need" ? "border-danger/50" : s === "wait" ? "border-warn/50" : "border-line")}>
                <span className="flex items-center gap-2">
                  <span className={cn("grid h-9 min-w-12 place-items-center rounded-xl px-2 text-[17px] font-black", starTone(f.stars))}>{f.stars}★</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-bold">{MODE_LABEL[modeOf(f.tags)]} · <span className="num text-muted">{fmtAt(f.createdAt)}</span></span>
                    <span className={cn("mt-0.5 inline-block rounded-md px-1.5 text-[11.5px] font-bold", CARE_LABEL[s].tone)}>{CARE_LABEL[s].dot} {CARE_LABEL[s].label}</span>
                  </span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {scoresOf(f).map((x) => <span key={x.k} className={cn("rounded-lg px-2 py-0.5 text-[12px] font-bold", x.s >= 4 ? "bg-ok-soft text-ok" : x.s === 3 ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger")}>{x.t} {x.s}★</span>)}
                </span>
                {f.comment ? <span className="line-clamp-2 text-[13.5px]">«{f.comment}»</span> : null}
              </button>
            );
          })}
        </div>
      )}
      {cur ? <Detail f={cur} setup={setup} members={members} lists={lists} approver={approver} canEdit={canEdit} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/* ───────── التفاصيل ───────── */

interface Ctx { order: Order | null; items: OrderItem[]; customer: Customer | null; people: Omit<CarePerson, "pts">[] }

function useCtx(f: GuestFeedback, members: Membership[], lists: ReturnType<typeof listsOf> | null) {
  const db = useDb();
  const [c, setC] = useState<Ctx | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const order = f.orderId ? await db.get("orders", f.orderId) : null;
      const [items, customer, people] = await Promise.all([
        order ? db.list("orderItems", { where: { orderId: order.id } }) : Promise.resolve([]),
        (f.customerId ?? order?.customerId) ? db.get("customers", (f.customerId ?? order?.customerId)!) : Promise.resolve(null),
        order ? relatedPeople(db, order, members, lists) : Promise.resolve([]),
      ]);
      if (live) setC({ order, items: items.filter((i) => i.status !== "void"), customer, people });
    })().catch(() => live && setC({ order: null, items: [], customer: null, people: [] }));
    return () => { live = false; };
  }, [db, f.orderId, f.customerId, members, lists]);
  return c;
}

const mins = (a?: string | null, b?: string | null) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60_000)) : null);
const wa = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^0/, "20")}`;

function Detail({ f, setup, members, lists, approver, canEdit, onClose }: { f: GuestFeedback; setup: RateSetup; members: Membership[]; lists: ReturnType<typeof listsOf> | null; approver: boolean; canEdit: boolean; onClose: () => void }) {
  const db = useDb();
  const { staff } = useSession();
  const { toast } = useToast();
  const c = useCtx(f, members, lists);
  const care = careOf(f);
  const by = staff?.name ?? "";
  const run = async (p: Promise<unknown>, ok: string) => {
    try { await p; toast({ tone: "success", title: ok }); } catch (e) { toast({ tone: "error", title: String((e as Error)?.message) === "not_ready" ? notReady : "حصلت مشكلة، جرّب تاني" }); }
  };
  const o = c?.order;
  const d = o?.dispatch;
  const prep = mins(d?.receivedAt ?? o?.openedAt, d?.readyAt);
  const wait = mins(d?.readyAt, d?.pickedUpAt);
  const road = mins(d?.pickedUpAt, d?.deliveredAt);
  const total = mins(d?.receivedAt ?? o?.openedAt, d?.deliveredAt ?? o?.closedAt);
  const late = d?.promisedAt && (d.deliveredAt ?? o?.closedAt) ? Date.parse((d.deliveredAt ?? o?.closedAt)!) - Date.parse(d.promisedAt) : 0;
  const low = f.stars < setup.needCareBelow;
  return (
    <Dialog open onClose={onClose} size="xl" title={<span className="flex items-center gap-2"><span className={cn("rounded-lg px-2 text-[15px] font-black", starTone(f.stars))}>{f.stars}★</span>تقييم {o ? `طلب #${o.number}` : ""}</span>} description={`${MODE_LABEL[modeOf(f.tags)]} · ${fmtAt(f.createdAt)}`}>
      {!c ? <div className="grid h-40 place-items-center"><Spinner /></div> : (
        <div className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Card className="grid gap-2 p-3">
              <h4 className="font-black">الزبون</h4>
              {c.customer ? (
                <>
                  <p className="font-bold">{c.customer.name || "—"} <span className="num text-muted" dir="ltr">{c.customer.phone}</span></p>
                  <p className="text-[12.5px] text-muted">زيارات {c.customer.visits} · نقاط {c.customer.loyaltyPoints}</p>
                  <div className="flex gap-2">
                    <a href={`tel:${c.customer.phone}`} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-info font-bold text-white"><Phone className="size-4" />اتصل</a>
                    <a href={wa(c.customer.phone)} target="_blank" rel="noreferrer" className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] font-bold text-white"><MessageCircle className="size-4" />واتساب</a>
                  </div>
                </>
              ) : <p className="text-[13px] text-muted">الزبون مش مسجل برقم في الطلب</p>}
            </Card>
            <Card className="grid gap-1.5 p-3">
              <h4 className="font-black">الإجابات</h4>
              {scoresOf(f).map((x) => (
                <p key={x.k} className="flex items-center justify-between gap-2 text-[14px]"><span>{x.t}</span><span className={cn("rounded-md px-2 font-black", starTone(x.s))}>{x.s}★</span></p>
              ))}
              {f.comment ? <p className="mt-1 rounded-xl bg-surface-2 p-2 text-[14px]">«{f.comment}»</p> : null}
            </Card>
          </div>

          {o ? (
            <Card className="grid gap-2 p-3">
              <h4 className="font-black">الطلب ومواعيده</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[["التجهيز", prep], ["مستني المندوب", wait], ["الطريق", road], ["من الطلب للتسليم", total]].map(([l, v]) => (
                  <div key={String(l)} className="grid justify-items-center rounded-xl bg-surface-2 py-2"><span className="num text-[20px] font-black">{v == null ? "—" : `${v} د`}</span><span className="text-[12px] text-muted">{l}</span></div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[12.5px] font-bold">
                <span className="rounded-md bg-surface-2 px-2 py-0.5 num">اتعمل {fmtAt(o.openedAt)}</span>
                {late > 60_000 ? <span className="rounded-md bg-danger-soft px-2 py-0.5 text-danger">اتأخر {Math.round(late / 60_000)} د عن الميعاد</span> : d?.promisedAt ? <span className="rounded-md bg-ok-soft px-2 py-0.5 text-ok">في الميعاد</span> : null}
                {d?.problem ? <span className="rounded-md bg-danger-soft px-2 py-0.5 text-danger">مشكلة من المندوب: {d.problem.kind === "no_answer" ? "الزبون مش بيرد" : d.problem.kind === "address" ? "العنوان" : "رفض الطلب"}</span> : null}
                {d?.failReason ? <span className="rounded-md bg-danger-soft px-2 py-0.5 text-danger">{d.failReason}</span> : null}
              </div>
              <p className="text-[13px]">{c.items.map((i) => `${i.qty}× ${loc(i.name)}`).join(" · ")}</p>
            </Card>
          ) : null}

          <CareBox f={f} care={care} by={by} canEdit={canEdit} run={run} db={db} />
          {low ? <BlameBox f={f} setup={setup} people={c.people} care={care} by={by} approver={approver} canEdit={canEdit} run={run} /> : (
            <Card className="grid gap-1 p-3">
              <h4 className="font-black">نقاط التقييم الحلو (تلقائي)</h4>
              {care.credit ? <p className="text-[13.5px]">{care.credit.people.length ? care.credit.people.map((p) => `${p.name} +${p.pts}`).join("، ") : "مفيش حد ليه علاقة"}</p> : <p className="text-[13px] text-muted">بتتسجل تلقائي لكل اللي كانوا في الشيفت وليهم علاقة بالطلب.</p>}
            </Card>
          )}
          {low ? <CouponBox f={f} care={care} by={by} approver={approver} canEdit={canEdit} run={run} customer={c.customer} /> : null}
        </div>
      )}
    </Dialog>
  );
}

type Run = (p: Promise<unknown>, ok: string) => Promise<void>;

function CareBox({ f, care, by, canEdit, run, db }: { f: GuestFeedback; care: Care; by: string; canEdit: boolean; run: Run; db: ReturnType<typeof useDb> }) {
  const [how, setHow] = useState<"call" | "whatsapp" | "note">("call");
  const [note, setNote] = useState("");
  const add = () => run(saveCare(db, f, { status: care.status === "closed" ? "closed" : "contacting", contacts: [...(care.contacts ?? []), { at: new Date().toISOString(), by, how, note: note.trim() }] }).then(() => setNote("")), "اتسجل التواصل");
  return (
    <Card className="grid gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-black">التواصل مع الزبون</h4>
        {canEdit && care.status !== "closed" ? <Button size="sm" variant="secondary" onClick={() => void run(saveCare(db, f, { status: "closed" }), "اتقفل التقييم")}>اقفل التقييم ✅</Button> : care.status === "closed" ? <Badge tone="ok">اتقفل</Badge> : null}
      </div>
      {(care.contacts ?? []).map((x, i) => <p key={i} className="text-[13px]"><span className="num text-muted">{fmtAt(x.at)}</span> · {x.by} · {x.how === "call" ? "📞 مكالمة" : x.how === "whatsapp" ? "💬 واتساب" : "📝 ملاحظة"}{x.note ? `: ${x.note}` : ""}</p>)}
      {!care.contacts?.length ? <p className="text-[13px] text-muted">لسه محدش اتواصل مع الزبون.</p> : null}
      {canEdit ? (
        <div className="flex flex-wrap items-end gap-2">
          <Segmented<"call" | "whatsapp" | "note"> size="sm" label="اتواصلت إزاي" value={how} onChange={setHow} options={[{ value: "call", label: "📞 مكالمة" }, { value: "whatsapp", label: "💬 واتساب" }, { value: "note", label: "📝 ملاحظة" }]} />
          <Input wrapClassName="min-w-40 flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="الزبون قال إيه / اتفقنا على إيه" aria-label="ملاحظة" />
          <Button size="sm" onClick={() => void add()}>سجّل إن اتواصلنا</Button>
        </div>
      ) : null}
    </Card>
  );
}

function BlameBox({ f, setup, people, care, by, approver, canEdit, run }: { f: GuestFeedback; setup: RateSetup; people: Omit<CarePerson, "pts">[]; care: Care; by: string; approver: boolean; canEdit: boolean; run: Run }) {
  const db = useDb();
  const b = care.blame;
  const suggest = (p: Omit<CarePerson, "pts">) => Math.min(0, pointsFor(f, setup, p.cat)) || W[0];
  const [pick, setPick] = useState<Record<string, number>>({});
  const [none, setNone] = useState(false);
  const [reason, setReason] = useState("");
  const [edit, setEdit] = useState<CarePerson[] | null>(null);
  const toggle = (p: Omit<CarePerson, "pts">) => { const n = { ...pick }; if (p.id in n) delete n[p.id]; else n[p.id] = suggest(p); setPick(n); setNone(false); };
  const chosen: CarePerson[] = people.filter((p) => p.id in pick).map((p) => ({ ...p, pts: pick[p.id] }));
  const send = () => {
    if (!none && !chosen.length) return;
    void run(saveCare(db, f, { status: "contacting", blame: { status: "pending", none, people: none ? [] : chosen, reason: reason.trim(), by, at: new Date().toISOString() } }), "اتبعت للمدير يوافق");
  };
  if (b && b.status !== "rejected") {
    const list = edit ?? b.people;
    return (
      <Card className="grid gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-black">مين يتحمّل</h4>
          <Badge tone={b.status === "approved" ? "ok" : "warn"}>{b.status === "approved" ? `المدير وافق (${b.decidedBy ?? ""})` : "مستني موافقة المدير"}</Badge>
        </div>
        <p className="text-[12.5px] text-muted">اختار {b.by} · {fmtAt(b.at)}{b.reason ? ` · السبب: ${b.reason}` : ""}</p>
        {b.none ? <p className="font-bold">محدش بيتحمّل الغلطة</p> : list.map((p, i) => (
          <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-1.5 text-[14px]">
            <span>{p.name} <span className="text-[12px] text-muted">{p.cat ? BLAME_LABEL[p.cat] : ""}</span></span>
            {approver && b.status === "pending" ? (
              <input type="number" dir="ltr" aria-label={`نقاط ${p.name}`} value={p.pts} onChange={(e) => setEdit(list.map((x, j) => (j === i ? { ...x, pts: Math.min(0, Math.round(Number(e.target.value) || 0)) } : x)))} className="num h-8 w-20 rounded-lg border border-line bg-surface px-2 text-center" />
            ) : <span className="num font-black text-danger">{p.pts}</span>}
          </div>
        ))}
        {approver && b.status === "pending" ? (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void run(decideBlame(db, f, true, by, list), "اتوافق واتسجلت النقاط")}>وافق</Button>
            <Button className="flex-1" variant="danger" onClick={() => void run(decideBlame(db, f, false, by), "اترفض")}>ارفض</Button>
          </div>
        ) : null}
        <p className="text-[12px] text-muted">المسؤولية تشاركية: كل واحد اتختار بياخد النقاط كاملة. نقاط الموظفين بتروح للموارد البشرية ← النقاط، والمندوب في ترتيب المندوبين.</p>
      </Card>
    );
  }
  if (!canEdit) return null;
  return (
    <Card className="grid gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-black">مين يتحمّل التقييم ده؟</h4>
        {b?.status === "rejected" ? <Badge tone="danger">المدير رفض الاختيار اللي فات</Badge> : null}
      </div>
      {!people.length ? <p className="text-[13px] text-muted">مش لاقيين حد في الشيفت وقت الطلب.</p> : (
        <>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => { setPick(Object.fromEntries(people.map((p) => [p.id, suggest(p)]))); setNone(false); }}>الكل</Button>
            {(["kitchen", "service", "driver"] as BlameCat[]).filter((k) => people.some((p) => p.cat === k)).map((k) => (
              <Button key={k} size="sm" variant="secondary" onClick={() => { setPick({ ...pick, ...Object.fromEntries(people.filter((p) => p.cat === k).map((p) => [p.id, suggest(p)])) }); setNone(false); }}>كل {BLAME_LABEL[k]}</Button>
            ))}
            <Button size="sm" variant={none ? "primary" : "secondary"} onClick={() => { setNone(!none); setPick({}); }}>محدش يتحمّل</Button>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {people.map((p) => {
              const on = p.id in pick;
              return (
                <label key={p.id} className={cn("flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[14px]", on ? "border-danger bg-danger-soft" : "border-line")}>
                  <span className="flex items-center gap-2"><input type="checkbox" checked={on} onChange={() => toggle(p)} className="size-4" />{p.name}<span className="text-[11.5px] text-muted">{p.cat ? BLAME_LABEL[p.cat] : ""}{p.kind === "driver" ? " (مندوب)" : ""}</span></span>
                  {on ? <input type="number" dir="ltr" aria-label={`نقاط ${p.name}`} value={pick[p.id]} onClick={(e) => e.preventDefault()} onChange={(e) => setPick({ ...pick, [p.id]: Math.min(0, Math.round(Number(e.target.value) || 0)) })} className="num h-8 w-16 rounded-lg border border-line bg-surface px-1 text-center" /> : null}
                </label>
              );
            })}
          </div>
        </>
      )}
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="السبب باختصار (مثلاً: الأكل وصل بارد)" aria-label="السبب" />
      <Button disabled={!none && !chosen.length} onClick={send}>ابعت للمدير يوافق</Button>
    </Card>
  );
}

function CouponBox({ f, care, by, approver, canEdit, run, customer }: { f: GuestFeedback; care: Care; by: string; approver: boolean; canEdit: boolean; run: Run; customer: Customer | null }) {
  const db = useDb();
  const { restaurant } = useSession();
  const c = care.coupon;
  // الكوبون من عروض «تعويضات» في العروض والخصومات (Saqr 2026-12-27)
  const offers = useLive("promotions").data.filter((p) => p.active && p.kind === "coupon" && offerGroupOf(p) === "care");
  const [v, setV] = useState({ kind: "pct" as "pct" | "amount" | "item", value: 15, days: 14, reason: "", offerId: "" });
  const what = (x: { kind: string; value: number; offerName?: string }) => x.offerName || (x.kind === "pct" ? `خصم ${x.value}%` : x.kind === "amount" ? `خصم ${x.value} جنيه` : "صنف هدية");
  if (c && c.status !== "rejected") {
    const msg = c.code ? `أهلاً ${customer?.name ?? ""} 💛 آسفين على تجربتك مع ${restaurant ? loc(restaurant.name) : "المطعم"}. ده كوبون ${what(c)} لطلبك الجاي، الكود: ${c.code} (صالح ${c.days} يوم).` : "";
    return (
      <Card className="grid gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-black">كوبون تعويض</h4>
          <Badge tone={c.status === "approved" ? "ok" : "warn"}>{c.status === "approved" ? "اتوافق" : "مستني موافقة مدير الفرع"}</Badge>
        </div>
        <p className="text-[14px]">{what(c)} · صالح {c.days} يوم{c.reason ? ` · ${c.reason}` : ""} <span className="text-[12px] text-muted">(طلبه {c.by})</span></p>
        {c.code ? <p className="num text-[18px] font-black tracking-wider" dir="ltr">{c.code}</p> : null}
        {approver && c.status === "pending" ? (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void run(approveCoupon(db, f, by, customer?.id ?? null), "اتعمل الكوبون")}>وافق واعمل الكوبون</Button>
            <Button className="flex-1" variant="danger" onClick={() => void run(saveCare(db, f, { coupon: { ...c, status: "rejected", decidedBy: by, decidedAt: new Date().toISOString() } }), "اترفض")}>ارفض</Button>
          </div>
        ) : null}
        {c.code && customer?.phone ? (
          <a href={`${wa(customer.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => void saveCare(db, f, { coupon: { ...c, sentAt: new Date().toISOString() } }).catch(() => undefined)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] font-bold text-white"><MessageCircle className="size-4" />{c.sentAt ? "ابعته تاني واتساب" : "ابعت الكوبون للزبون واتساب"}</a>
        ) : null}
      </Card>
    );
  }
  if (!canEdit) return null;
  return (
    <Card className="grid gap-2 p-3">
      <h4 className="font-black">كوبون تعويض للزبون (بموافقة مدير الفرع)</h4>
      {c?.status === "rejected" ? <Badge tone="danger">المدير رفض الطلب اللي فات</Badge> : null}
      {!offers.length ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">مفيش عروض بتصنيف «تعويضات». عرّفها من التسويق ← الكوبونات (التصنيف: تعويضات) وسيب الكود فاضي.</p> : null}
      <div className="flex flex-wrap items-end gap-2">
        <Select className="min-w-56" label="العرض" value={v.offerId} onChange={(e) => setV({ ...v, offerId: e.target.value })} options={[{ value: "", label: "اختار عرض تعويض" }, ...offers.map((p) => ({ value: p.id, label: loc(p.name) }))]} />
        <Input wrapClassName="w-24" type="number" label="صالح (يوم)" value={String(v.days)} onChange={(e) => setV({ ...v, days: Math.max(1, Number(e.target.value) || 1) })} />
      </div>
      <Input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} placeholder="السبب" aria-label="سبب الكوبون" />
      <Button variant="secondary" onClick={() => void run(saveCare(db, f, { status: "contacting", coupon: { ...v, offerName: loc(offers.find((p) => p.id === v.offerId)?.name), status: "pending", by, at: new Date().toISOString() } }), "اتبعت لمدير الفرع")} disabled={!v.offerId}>اطلب الكوبون</Button>
    </Card>
  );
}

/* ───────── التعويضات ───────── */

function Coupons({ rows, setup, members, lists, approver }: { rows: GuestFeedback[]; setup: RateSetup; members: Membership[]; lists: ReturnType<typeof listsOf> | null; approver: boolean }) {
  const list = rows.filter((f) => careOf(f).coupon);
  const [open, setOpen] = useState<string | null>(null);
  const used = useLive("promoRedemptions", { gte: { at: new Date(Date.now() - 120 * DAY).toISOString() } }).data;
  const usedCodes = new Set(used.filter((r) => r.status !== "voided" && r.code).map((r) => r.code!));
  const cur = rows.find((f) => f.id === open) ?? null;
  if (!list.length) return <EmptyState icon={<Ticket />} title="مفيش كوبونات تعويض في الفترة دي" body="بتتطلب من تفاصيل التقييم الضعيف، ومدير الفرع بيوافق" />;
  return (
    <>
      <div className="grid gap-2">
        {list.map((f) => {
          const c = careOf(f).coupon!;
          const back = c.code && usedCodes.has(c.code);
          return (
            <button key={f.id} type="button" onClick={() => setOpen(f.id)} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-start">
              <span className={cn("rounded-lg px-2 font-black", starTone(f.stars))}>{f.stars}★</span>
              <span className="flex-1 font-bold">{c.kind === "pct" ? `خصم ${c.value}%` : c.kind === "amount" ? `خصم ${c.value} جنيه` : "صنف هدية"}{c.reason ? ` · ${c.reason}` : ""}</span>
              {c.code ? <span className="num font-black" dir="ltr">{c.code}</span> : null}
              <Badge tone={c.status === "approved" ? "ok" : c.status === "pending" ? "warn" : "danger"}>{c.status === "approved" ? "اتوافق" : c.status === "pending" ? "مستني الموافقة" : "اترفض"}</Badge>
              {c.status === "approved" ? <Badge tone={back ? "ok" : "neutral"}>{back ? "الزبون رجع واستخدمه 🎉" : c.sentAt ? "اتبعت، لسه ماستخدمهوش" : "لسه مااتبعتش"}</Badge> : null}
            </button>
          );
        })}
      </div>
      {cur ? <Detail f={cur} setup={setup} members={members} lists={lists} approver={approver} canEdit onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/* ───────── التقارير ───────── */

function Reports({ rows, setup }: { rows: GuestFeedback[]; setup: RateSetup }) {
  const db = useDb();
  const board = ratingBoard(rows as never);
  const [worst, setWorst] = useState<{ itemId: string; name: string; n: number }[] | null>(null);
  const week = rows.filter((f) => Date.parse(f.createdAt) > Date.now() - 7 * DAY);
  useEffect(() => {
    let live = true;
    void (async () => {
      const lowOnes = week.filter((f) => f.orderId && (catScore(f, setup, "kitchen") ?? 5) < setup.needCareBelow).slice(0, 60);
      const r = await Promise.all(lowOnes.map(async (fb) => ({ fb: fb as never, items: (await db.list("orderItems", { where: { orderId: fb.orderId! } })).filter((i) => i.status !== "void").map((i) => ({ itemId: i.itemId, name: loc(i.name) })) })));
      if (live) setWorst(worstItems(r, setup).slice(0, 5));
    })().catch(() => live && setWorst([]));
    return () => { live = false; };
  }, [db, week.length, setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const qAvg = setup.questions.map((q) => {
    const xs = rows.flatMap((f) => (f.scores ?? []).filter((x) => x.k === q.k).map((x) => x.s));
    return { q, n: xs.length, avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0 };
  });
  const drivers = board.filter((b) => b.kind === "driver");
  const staff = board.filter((b) => b.kind === "member");
  const rankList = (xs: typeof board, empty: string) => !xs.length ? <p className="text-[13px] text-muted">{empty}</p> : xs.map((b, i) => (
    <div key={b.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
      <span className={cn("grid size-7 place-items-center rounded-full text-[13px] font-black", i === 0 ? "bg-brass text-brass-ink" : "bg-surface")}>{i + 1}</span>
      <span className="flex-1 font-bold">{b.name}</span>
      <span className="text-[12px] text-ok">👍 {b.good}</span><span className="text-[12px] text-danger">👎 {b.bad}</span>
      <span className={cn("num w-12 text-end font-black", b.pts >= 0 ? "text-ok" : "text-danger")}>{b.pts > 0 ? "+" : ""}{b.pts}</span>
    </div>
  ));
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="grid gap-2 p-4">
        <h3 className="flex items-center gap-2 font-black"><Star className="size-5 text-brass" />متوسط كل سؤال</h3>
        {qAvg.map(({ q, n, avg }) => (
          <div key={q.k} className="grid gap-1">
            <div className="flex justify-between text-[14px]"><span>{q.emoji} {q.text}</span><span className="num font-black">{n ? avg.toFixed(1) : "—"} <span className="text-[12px] font-normal text-muted">({n})</span></span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2"><div className={cn("h-full rounded-full", avg >= 4 ? "bg-ok" : avg >= 3 ? "bg-warn" : "bg-danger")} style={{ width: `${(avg / 5) * 100}%` }} /></div>
          </div>
        ))}
      </Card>
      <Card className="grid content-start gap-2 p-4">
        <h3 className="flex items-center gap-2 font-black"><AlertTriangle className="size-5 text-danger" />أكتر صنف اتقيّم وحش الأسبوع ده</h3>
        {worst == null ? <Spinner /> : !worst.length ? <p className="text-[13px] text-muted">مفيش تقييمات أكل ضعيفة الأسبوع ده 👌</p> : worst.map((w) => <p key={w.itemId} className="flex justify-between rounded-xl bg-danger-soft px-3 py-2 font-bold text-danger"><span>{w.name}</span><span className="num">{w.n} مرة</span></p>)}
        {drivers.length ? <p className="mt-2 text-[13.5px]">آخر مندوب في الترتيب: <b>{drivers[drivers.length - 1].name}</b> ({drivers[drivers.length - 1].pts})</p> : null}
      </Card>
      <Card className="grid content-start gap-2 p-4">
        <h3 className="flex items-center gap-2 font-black"><Trophy className="size-5 text-brass" />ترتيب الموظفين بالتقييمات</h3>
        {rankList(staff, "لسه مفيش نقاط تقييمات للموظفين في الفترة دي")}
      </Card>
      <Card className="grid content-start gap-2 p-4">
        <h3 className="flex items-center gap-2 font-black"><Users className="size-5 text-info" />ترتيب المندوبين بالتقييمات</h3>
        {rankList(drivers, "لسه مفيش نقاط تقييمات للمندوبين في الفترة دي")}
      </Card>
    </div>
  );
}

/* ───────── الأسئلة والأوزان ───────── */

function Questions({ readOnly }: { readOnly: boolean }) {
  // التعديل بيتمسك مسودة لحد «حفظ التعديلات»، وما بيتنقلش لتبويب تاني قبل الحفظ (Saqr 2026-12-27)
  const db = useDb();
  const { mfg, lists, setup: s, online } = useSetup();
  const put = (p: Partial<RateSetup>) => {
    if (!mfg || !lists) return;
    const next = { ...s, ...p };
    const keys = new Set<string>();
    const questions = next.questions.map((q) => { let k = q.k || "q"; while (keys.has(k)) k += "1"; keys.add(k); return { ...q, k }; });
    void db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...online, ratings: { ...next, questions } } } });
  };
  const putQ = (i: number, p: Partial<RateQ>) => put({ questions: s.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  return (
    <div className="grid gap-3">
      <p className="text-[13px] text-muted">كل سؤال بيظهر للزبون سطر نجوم. التقييم بيتسجل بنص السؤال وقتها، فلو غيّرت الأسئلة السجل القديم بيفضل زي ما هو. الوزن = نقاط كل نجمة للي بيتحمّل السؤال (المسؤولية تشاركية: كل واحد بياخدها كاملة).</p>
      {s.questions.map((q, i) => (
        <Card key={i} className={cn("grid gap-2 p-3", !q.on && "opacity-60")}>
          <div className="flex flex-wrap items-end gap-2">
            <Input wrapClassName="w-16" label="رمز" value={q.emoji ?? ""} disabled={readOnly} onChange={(e) => putQ(i, { emoji: e.target.value.slice(0, 4) })} />
            <Input wrapClassName="min-w-48 flex-1" label="السؤال" value={q.text} disabled={readOnly} onChange={(e) => putQ(i, { text: e.target.value.slice(0, 60) })} />
            <Switch checked={q.on} disabled={readOnly} onChange={(on) => putQ(i, { on })} label="شغال" />
            {!readOnly ? <Button size="sm" variant="ghost" aria-label="امسح السؤال" icon={<Trash2 className="size-4 text-danger" />} onClick={() => put({ questions: s.questions.filter((_, j) => j !== i) })} /> : null}
          </div>
          <div className="flex flex-wrap gap-3 text-[13.5px]">
            <span className="font-bold">بيتحمّله:</span>
            {(["kitchen", "service", "driver"] as BlameCat[]).map((c) => (
              <label key={c} className="flex items-center gap-1"><input type="checkbox" disabled={readOnly} checked={q.cats.includes(c)} onChange={() => putQ(i, { cats: q.cats.includes(c) ? q.cats.filter((x) => x !== c) : [...q.cats, c] })} />{BLAME_LABEL[c]}</label>
            ))}
            <span className="ms-3 font-bold">يظهر في:</span>
            {(["delivery", "pickup", "dine"] as RateMode[]).map((m) => (
              <label key={m} className="flex items-center gap-1"><input type="checkbox" disabled={readOnly} checked={q.modes.includes(m)} onChange={() => putQ(i, { modes: q.modes.includes(m) ? q.modes.filter((x) => x !== m) : [...q.modes, m] })} />{MODE_LABEL[m]}</label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="font-bold">النقاط:</span>
            {q.weights.map((w, n) => (
              <label key={n} className="flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1"><span className="num">{n + 1}★</span>
                <input type="number" dir="ltr" disabled={readOnly} aria-label={`نقاط ${n + 1} نجوم`} value={w} onChange={(e) => putQ(i, { weights: q.weights.map((x, j) => (j === n ? Math.round(Number(e.target.value) || 0) : x)) as RateQ["weights"] })} className={cn("num h-7 w-12 rounded border border-line bg-surface text-center", w > 0 ? "text-ok" : w < 0 ? "text-danger" : "")} />
              </label>
            ))}
          </div>
        </Card>
      ))}
      {!readOnly ? <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => put({ questions: [...s.questions, { k: `q${Date.now().toString(36)}`, text: "", emoji: "⭐", on: true, cats: [], modes: ["delivery", "pickup", "dine"], weights: W }] })}>ضيف سؤال</Button> : null}
      <Card className="grid gap-2 p-3 sm:grid-cols-3">
        <Input type="number" label="أقل من كام نجمة = محتاج تواصل" value={String(s.needCareBelow)} disabled={readOnly} onChange={(e) => put({ needCareBelow: Math.max(2, Math.min(5, Number(e.target.value) || 4)) })} />
        <Input type="number" label="تنبيه لو الموظف خد كام تقييم وحش في الأسبوع" value={String(s.badWeek)} disabled={readOnly} onChange={(e) => put({ badWeek: Math.max(1, Number(e.target.value) || 3) })} />
        <Input label="لينك تقييم جوجل (بيظهر للزبون لما يدّي 5 نجوم)" dir="ltr" value={s.googleUrl} disabled={readOnly} onChange={(e) => put({ googleUrl: e.target.value.trim() })} placeholder="https://g.page/r/..." />
      </Card>
    </div>
  );
}
