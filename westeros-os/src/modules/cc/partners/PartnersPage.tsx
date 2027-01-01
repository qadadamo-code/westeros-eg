/**
 * اعدادات التشغيل ← التوصيل ← شركات التوصيل والتطبيقات (Saqr 2026-12-11): two tabs (تطبيقات الطلبات / شركات توصيل
 * خارجية), the known companies of the restaurant's country, «شركة تانية» (asks the type first), and a wizard that
 * activates the company (./activate). The old Talabat / Speed Delivery set-up is moved in on first open (migrateLegacy).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bike, Building2, Check, Plus, Power, Settings2, Smartphone, Store } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { major, type Units } from "@/lib/money";
import { uuid } from "@/lib/id";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, Dialog, Input, Segmented, Select, Skeleton, Switch, useToast } from "@/ui";
import { MoneyInput } from "@/modules/marketing/ui";
import { Head } from "../Help";
import { useMore } from "../ui";
import { AccountSelect, Confirm, fmt } from "../finance/ui";
import { useFinance } from "../finance/useFinance";
import { FEE_BASIS_LABEL, methodsOf } from "../finance/delivery";
import { EMPLOYEE } from "../finance/payroll";
import { MethodDialog } from "../delivery/DeliveryList";
import { activatePartner, migrateLegacy, savePartner, stopPartner } from "./activate";
import { APP_MODE_LABEL, CYCLE_LABEL, KIND_LABEL, collectViaOf, fleetCost, partsOf, partsText, type FeeParts, KNOWN, PRICE_LABEL, knownFor, newPartner, partnerProblem, partnersOf, type Cycle, type Partner, type PartnerKind, type PriceMode } from "./model";
import { usePartnerDebts } from "./usePartnerDebts";

const colorOf = (p: Pick<Partner, "known">) => KNOWN.find((k) => k.key === p.known)?.color ?? "#C9A227";

export default function PartnersPage({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const { restaurant } = useSession();
  const finLive = useLive("finSettings");
  const finRow = finLive.data[0];
  const all = useMemo(() => partnersOf(finRow?.data as { partners?: Partner[] }), [finRow]);
  const [tab, setTab] = useState<PartnerKind>("app");
  const [edit, setEdit] = useState<Partner | null>(null);
  const [pick, setPick] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const debts = usePartnerDebts(all);

  // نقل طلبات وسبيد ديليفري من الإعدادات القديمة (مرة واحدة)
  const needsMove = !!finRow && !(finRow.data as { partners?: unknown }).partners;
  useEffect(() => {
    if (!needsMove || readOnly || migrating) return;
    setMigrating(true);
    void migrateLegacy(db).finally(() => setMigrating(false));
  }, [needsMove, readOnly, migrating, db]);

  if (!finRow && finLive.loading) return <Skeleton className="h-40" />;
  const mine = all.filter((p) => p.kind === tab);
  const used = new Set(all.map((p) => p.known).filter(Boolean));
  const catalog = knownFor(restaurant?.country, tab).filter((k) => !used.has(k.key));
  const start = (kind: PartnerKind, name = "", known: string | null = null) => setEdit(newPartner(uuid(), kind, name, known));

  return (
    <div className="grid gap-4">
      <Segmented label="النوع" value={tab} onChange={setTab} options={[{ value: "app", label: "تطبيقات الطلبات", icon: <Smartphone /> }, { value: "fleet", label: "شركات توصيل خارجية", icon: <Bike /> }]} />
      <Card className="grid gap-3 p-4">
        <Head
          icon={tab === "app" ? <Smartphone /> : <Bike />}
          title={tab === "app" ? "تطبيقات الطلبات" : "شركات التوصيل الخارجية"}
          help={tab === "app"
            ? "الطلبات بتيجي من التطبيق. تفعيل التطبيق بيعمل لوحده: قناة بيع باسمه، طرق دفع «X أونلاين» و«X كاش»، حساب مستحقات عليه وحساب عمولة وخصومات، وأسعار المنيو عليه. الإيقاف بيخفي القناة وطرق الدفع، والحسابات بتفضل زي ما هي."
            : "شركة مناديبها بيوصلوا طلباتنا (مش موظفين عندنا). التفعيل بيعمل لوحده: طريقة توصيل خارجية باسمها، حساب مستحقات عليها (الكاش اللي مع مناديبها لحد التوريد)، وحساب مصروف التوصيل."}
          action={readOnly ? null : <Button size="sm" variant="soft" icon={<Plus />} onClick={() => setPick(true)}>شركة تانية</Button>}
        />
        {migrating ? <p className="text-[12.5px] text-muted">بننقل الإعدادات القديمة…</p> : null}
        {mine.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {mine.map((p) => <PartnerCard key={p.id} p={p} debt={debts.get(p.id)} readOnly={readOnly} onEdit={() => setEdit(p)} />)}
          </div>
        ) : <p className="text-[13px] text-muted">مفيش {tab === "app" ? "تطبيقات" : "شركات"} لسه. اختار من الشركات المعروفة تحت أو «شركة تانية».</p>}
      </Card>
      {catalog.length && !readOnly ? (
        <Card className="grid gap-3 p-4">
          <Head title="شركات معروفة في بلدك" help="اضغط على الشركة وكمّل بيانات العقد بتاعك معاها." />
          <div className="flex flex-wrap gap-2">
            {catalog.map((k) => (
              <button key={k.key} type="button" onClick={() => start(tab, k.name, k.key)} className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[13.5px] font-semibold hover:bg-surface-2">
                <span className="size-3 rounded-full" style={{ background: k.color }} />{k.name}
              </button>
            ))}
          </div>
        </Card>
      ) : null}
      <Dialog open={pick} onClose={() => setPick(false)} title="شركة تانية" description="الشركة دي نوعها إيه؟" size="sm">
        <div className="grid gap-2">
          {(["app", "fleet"] as PartnerKind[]).map((k) => (
            <button key={k} type="button" onClick={() => { setPick(false); setTab(k); start(k); }} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3 text-start hover:bg-surface-2">
              <span className="mt-0.5 text-primary [&_svg]:size-5">{k === "app" ? <Smartphone /> : <Bike />}</span>
              <span className="grid gap-0.5"><b className="text-[14px]">{KIND_LABEL[k]}</b><span className="text-[12.5px] text-muted">{k === "app" ? "الطلبات بتيجي منها (زي طلبات وهنقرستيشن)" : "مناديبها بيوصلوا طلباتنا (زي سبيد ديليفري وبوسطة)"}</span></span>
            </button>
          ))}
        </div>
      </Dialog>
      {edit ? <Wizard key={edit.id} initial={edit} all={all} readOnly={readOnly} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function PartnerCard({ p, debt, readOnly, onEdit }: { p: Partner; debt?: { debt: number; level: "ok" | "near" | "over" }; readOnly: boolean; onEdit: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const { branches } = useSession();
  const turnOn = async () => {
    setBusy(true);
    try {
      const r = await activatePartner(db, p, { branches: branches.map((b) => b.id) });
      toast({ tone: r.problems.length ? "warn" : "success", title: r.problems.length ? `اتفعّلت، بس: ${r.problems.join("، ")}` : `${p.name} اتفعّلت` });
    } catch (e) { toast({ tone: "error", title: e instanceof Error ? e.message : "حصلت مشكلة" }); }
    setBusy(false);
  };
  return (
    <div className={cn("grid gap-2 rounded-2xl border border-line bg-surface p-3", !p.active && "opacity-70")}>
      <div className="flex items-center gap-2">
        <span className="size-3.5 shrink-0 rounded-full" style={{ background: colorOf(p) }} />
        <b className="min-w-0 flex-1 truncate text-[15px]">{p.name}</b>
        <Badge tone={p.active ? "ok" : "neutral"} size="sm">{p.active ? "شغالة" : "متوقفة"}</Badge>
      </div>
      <p className="text-[12.5px] text-muted">
        {p.kind === "app" ? APP_MODE_LABEL[p.appMode ?? "full"] : `${p.driversInApp ? "مناديبهم على برنامجنا (تتبع)" : "تسليم من غير برنامجنا"} · ${partsText(p, (u) => fmt(u as Units))}`}
        {" · "}التحاسب {CYCLE_LABEL[p.cycle ?? "weekly"]}
        {p.kind === "app" && p.commissionPct ? ` · عمولة ${p.commissionPct}٪` : ""}
      </p>
      {debt && debt.debt > 0 ? (
        <div className={cn("rounded-xl px-2.5 py-1.5 text-[12.5px] font-semibold", debt.level === "over" ? "bg-danger-soft text-danger" : debt.level === "near" ? "bg-warn-soft text-warn" : "bg-surface-2 text-ink-2")}>
          عليهم <span className="num">{fmt(debt.debt as Units)}</span>{p.maxDebt ? <> من حد <span className="num">{fmt(p.maxDebt)}</span></> : null}
        </div>
      ) : null}
      {p.migrated && !p.commissionPct && p.kind === "app" ? <p className="text-[12px] text-warn">اتنقلت من الإعدادات القديمة: كمّل العمولة ونظام التحاسب من «تعديل».</p> : null}
      {readOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={<Settings2 />} onClick={onEdit}>تعديل</Button>
          {p.active
            ? <Button size="sm" variant="ghost" icon={<Power />} onClick={() => setAsk(true)}>إيقاف</Button>
            : <Button size="sm" variant="soft" icon={<Power />} loading={busy} onClick={turnOn}>تفعيل</Button>}
        </div>
      )}
      <Confirm open={ask} onClose={() => setAsk(false)} title={`إيقاف ${p.name}`} description="القناة وطرق الدفع وطريقة التوصيل هيختفوا من الكاشير. الحسابات والرصيد بيفضلوا زي ما هما، وتقدر تفعّلها تاني في أي وقت." confirmLabel="إيقاف" danger
        onConfirm={() => { setAsk(false); void stopPartner(db, p.id).then(() => toast({ tone: "success", title: `${p.name} اتوقفت` })); }} />
    </div>
  );
}

const STEPS = ["الشركة والتشغيل", "الأسعار", "التحاسب", "المراجعة"];

function Wizard({ initial, all, readOnly, onClose }: { initial: Partner; all: Partner[]; readOnly: boolean; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const fin = useFinance();
  const { branches } = useSession();
  const items = useLive("menuItems").data;
  const [p, setP] = useState<Partner>(initial);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [fees, setFees] = useState(false);
  const methods = methodsOf(fin.settings);
  const method = methods.find((m) => m.id === p.deliveryMethodId);
  const employees = useLive("finDocs").data.filter((d) => d.kind === "employee" || d.kind === EMPLOYEE);
  const put = (x: Partial<Partner>) => setP((o) => ({ ...o, ...x }));
  const app = p.kind === "app";
  const problem = partnerProblem(p, all);
  const tills = branches.filter((b) => !b.isCentral);
  const fleets = all.filter((x) => x.kind === "fleet" && x.active);
  const off = new Set(p.offItems ?? []);
  const more = useMore(200);
  const matched = items.filter((i) => i.active !== false && (!q.trim() || i.name.ar.includes(q.trim())));
  const shown = matched.slice(0, more.shown);
  const num = (s: string) => Math.max(0, Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))) || 0);

  const finish = async () => {
    if (problem) { toast({ tone: "warn", title: problem }); return; }
    setBusy(true);
    try {
      const r = await activatePartner(db, p, { branches: branches.map((b) => b.id) });
      toast({ tone: r.problems.length ? "warn" : "success", title: r.problems.length ? `اتحفظت، بس: ${r.problems.join("، ")}` : initial.active ? "التعديل اتحفظ" : `${p.name} اتفعّلت وكل حاجة اتعملت لها` });
      onClose();
    } catch (e) { toast({ tone: "error", title: e instanceof Error ? e.message : "حصلت مشكلة" }); }
    setBusy(false);
  };
  const draft = async () => { await savePartner(db, { ...p, active: initial.active }); toast({ tone: "success", title: "اتحفظت مسودة" }); onClose(); };

  const body = [
    // 1. الشركة والتشغيل
    <div key="0" className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="اسم الشركة" value={p.name} onChange={(e) => put({ name: e.target.value })} disabled={readOnly} />
        <Input label="رقم التواصل (واتساب)" dir="ltr" inputMode="tel" value={p.phone ?? ""} onChange={(e) => put({ phone: e.target.value })} disabled={readOnly} />
      </div>
      {tills.length > 1 ? (
        <div className="grid gap-1.5">
          <span className="text-[13px] font-semibold">الفروع اللي شغالة معاها</span>
          <div className="flex flex-wrap gap-2">
            {tills.map((b) => {
              const on = !p.branchIds.length || p.branchIds.includes(b.id);
              return <button key={b.id} type="button" disabled={readOnly} onClick={() => { const cur = p.branchIds.length ? p.branchIds : tills.map((x) => x.id); const next = on ? cur.filter((x) => x !== b.id) : [...cur, b.id]; put({ branchIds: next.length === tills.length ? [] : next }); }}
                className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold", on ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted")}>{on ? <Check className="size-3.5" /> : null}{b.name.ar}</button>;
            })}
          </div>
        </div>
      ) : null}
      {app ? (
        <>
          <Segmented label="نوع العقد" value={p.appMode ?? "full"} onChange={(appMode) => put({ appMode })} options={[{ value: "full", label: "طلبات + توصيل" }, { value: "orders", label: "توريد طلبات بس" }]} />
          <p className="text-[12.5px] text-muted">{p.appMode === "orders" ? "التطبيق بيبعت الطلب بس، والتوصيل علينا (مناديبنا أو شركة توصيل): الطلب بيتفتح طلب توصيل عادي بعنوان الزبون." : "مندوب التطبيق بيستلم الطلب من المحل: مش طلب توصيل عندنا ومش بيروح لشاشة المندوبين."}</p>
          {p.appMode === "orders" ? <Select label="مين بيوصّل" value={p.deliveredBy ?? "own"} disabled={readOnly} onChange={(e) => put({ deliveredBy: e.target.value })} options={[{ value: "own", label: "مناديبنا" }, ...fleets.map((f) => ({ value: f.id, label: f.name }))]} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Switch label="كود طلب التطبيق إجباري في الكاشير" checked={p.codeRequired !== false} disabled={readOnly} onChange={(codeRequired) => put({ codeRequired })} />
            <Input label="وقت التجهيز المتوقع (دقيقة)" inputMode="numeric" dir="ltr" value={String(p.prepMin ?? "")} disabled={readOnly} onChange={(e) => put({ prepMin: num(e.target.value) || null })} />
            <Switch label="الدفع أونلاين على التطبيق" checked={!!p.payOnline} disabled={readOnly} onChange={(payOnline) => put({ payOnline })} />
            <Switch label={p.appMode === "orders" ? "الدفع كاش (مع مندوبنا)" : "الدفع كاش (مع مندوبهم)"} checked={!!p.payCash} disabled={readOnly} onChange={(payCash) => put({ payCash })} />
          </div>
        </>
      ) : (
        <>
          <Segmented label="إدارة مناديبهم" value={p.driversInApp ? "in" : "out"} onChange={(v) => put({ driversInApp: v === "in" })} options={[{ value: "in", label: "من برنامجنا (تتبع)" }, { value: "out", label: "من غير برنامجنا" }]} />
          <p className="text-[12.5px] text-muted">{p.driversInApp
            ? "مناديبهم ومشرفهم بيشتغلوا من شاشة المندوبين بصلاحيات محدودة، والزبون بيشوف التتبع. عرّفهم من التوصيل ← المندوبين واختار «تابع لشركة خارجية» والشركة دي."
            : "الطلب بيتسلّم لمندوبهم من غير تتبع، والكاشير بيقفل الفاتورة وقت الدفع (على حساب الشركة)."}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="مين بيحصّل الكاش من الزبون" value={p.cashBy ?? "company"} disabled={readOnly} onChange={(e) => put({ cashBy: e.target.value as Partner["cashBy"] })} options={[{ value: "company", label: "مندوب الشركة (وبيورّده)" }, { value: "restaurant", label: "إحنا (مدفوع قبل التسليم)" }]} />
          </div>
        </>
      )}
    </div>,
    // 2. الأسعار
    app ? (
      <div key="1" className="grid gap-3">
        <Select label="أسعار المنيو على التطبيق" value={p.pricing?.mode ?? "same"} disabled={readOnly} onChange={(e) => put({ pricing: { mode: e.target.value as PriceMode, pct: p.pricing?.pct } })} options={(Object.keys(PRICE_LABEL) as PriceMode[]).map((k) => ({ value: k, label: PRICE_LABEL[k] }))} />
        {p.pricing?.mode === "markup" ? <Input label="نسبة الزيادة ٪ (بتتقرّب لأقرب جنيه لفوق)" inputMode="decimal" dir="ltr" value={String(p.pricing.pct ?? "")} disabled={readOnly} onChange={(e) => put({ pricing: { mode: "markup", pct: num(e.target.value) } })} /> : null}
        <div className="grid gap-2">
          <div className="flex items-center gap-2"><span className="flex-1 text-[13px] font-semibold">أصناف مش متاحة على التطبيق <span className="num text-muted">({off.size})</span></span><Input aria-label="بحث" placeholder="بحث" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-40" /></div>
          <div className="grid max-h-64 gap-1 overflow-auto rounded-2xl border border-line p-2 sm:grid-cols-2">
            {shown.map((i) => (
              <label key={i.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] hover:bg-surface-2">
                <input type="checkbox" disabled={readOnly} checked={off.has(i.id)} onChange={() => { const s = new Set(off); if (s.has(i.id)) s.delete(i.id); else s.add(i.id); put({ offItems: [...s] }); }} />
                <span className="truncate">{i.name.ar}</span>
              </label>
            ))}
          </div>
          {more.button(matched.length)}
        </div>
      </div>
    ) : (
      <div key="1" className="grid gap-3">
        <FleetParts p={p} put={put} readOnly={readOnly} num={num} />
        {p.deliveryMethodId && method ? <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setFees(true)}>رسوم التوصيل على الزبون: {FEE_BASIS_LABEL[method.feeBasis ?? "area"]}</Button> : <p className="text-[12.5px] text-muted">رسوم التوصيل على الزبون (منطقة / مسافة / ثابت) بتتظبط بعد التفعيل من «تعديل».</p>}
        <Switch label="رسومهم بتتخصم من اللي بيورّدوه" checked={p.deductFees !== false} disabled={readOnly} onChange={(deductFees) => put({ deductFees })} />
      </div>
    ),
    // 3. التحاسب
    <div key="2" className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={app ? "التطبيق بيحوّل كل" : "الشركة بتورّد كل"} value={p.cycle ?? "weekly"} disabled={readOnly} onChange={(e) => put({ cycle: e.target.value as Cycle })} options={(Object.keys(CYCLE_LABEL) as Cycle[]).map((k) => ({ value: k, label: CYCLE_LABEL[k] }))} />
        {!app && (p.cycle ?? "weekly") === "daily"
          ? <p className="self-end text-[12.5px] text-muted">التوريد اليومي من المناديب بيدخل درج الكاشير اللي الطلب اتعمل منه تلقائي، فمش محتاج تحدد حساب.</p>
          : <AccountSelect fin={fin} label={app ? "الحساب اللي الفلوس بتدخله" : "الحساب اللي الفلوس بتدخله (اختياري)"} value={p.bankAccountId ?? ""} onChange={(id) => put({ bankAccountId: id || null })} filter={(a) => a.kind === "bank" || a.kind === "cash" || a.kind === "wallet"} noOpen />}
      </div>
      {app ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="العمولة ٪" inputMode="decimal" dir="ltr" value={String(p.commissionPct ?? "")} disabled={readOnly} onChange={(e) => put({ commissionPct: num(e.target.value) })} />
          <MoneyInput label="رسوم ثابتة على كل طلب" value={(p.fixedFee ?? 0) as Units} onChange={(fixedFee) => put({ fixedFee })} />
          <Input label="ضريبة على العمولة ٪" inputMode="decimal" dir="ltr" value={String(p.commissionVatPct ?? "")} disabled={readOnly} onChange={(e) => put({ commissionVatPct: num(e.target.value) })} />
          <Select label="خصومات التطبيق على مين" value={p.discountBearer ?? "us"} disabled={readOnly} onChange={(e) => put({ discountBearer: e.target.value as Partner["discountBearer"] })} options={[{ value: "us", label: "علينا" }, { value: "them", label: "على التطبيق" }, { value: "half", label: "بالنص" }]} />
        </div>
      ) : (p.cycle ?? "weekly") === "daily" ? (
        <p className="text-[12.5px] text-muted">التوريد يومي: الفلوس مع المناديب لحد ما يورّدوها في نفس اليوم، فمفيش مديونية على الشركة ولا حد تنبيه.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput label="أقصى مديونية على الشركة (0 = من غير حد)" value={(p.maxDebt ?? 0) as Units} onChange={(maxDebt) => put({ maxDebt })} />
          <Input label="التنبيه الأصفر عند ٪ من الحد" inputMode="numeric" dir="ltr" value={String(p.alertPct ?? 80)} disabled={readOnly} onChange={(e) => put({ alertPct: Math.min(100, num(e.target.value)) })} />
          <Switch label="فوق الحد: رقم سري لمدير قبل تسليم طلب جديد" checked={!!p.pinOverLimit} disabled={readOnly} onChange={(pinOverLimit) => put({ pinOverLimit })} />
        </div>
      )}
      {initial.active && app ? <p className="text-[12.5px] text-muted">تعديل العمولة بيسري من النهارده، والطلبات القديمة بتتحسب بالنسبة القديمة.</p> : null}
      {!app && (p.cycle ?? "weekly") !== "daily" && p.cashBy !== "restaurant" ? <p className="text-[12.5px] text-muted">الكاش اللي مع مناديبهم بيتسجل «على حساب {p.name || "الشركة"}» مش في الدرج (ومش عجز وردية)، ولحد التوريد بيظهر تنبيه في تقفيل اليوم بعدد الفواتير ومجموعها.</p> : null}
    </div>,
    // 4. المراجعة
    <div key="3" className="grid gap-2 text-[13.5px]">
      <Head icon={<Building2 />} title={p.name || "—"} />
      <p>النوع: <b>{KIND_LABEL[p.kind]}</b>{app ? <> · {APP_MODE_LABEL[p.appMode ?? "full"]}</> : null}</p>
      <p>اللي هيتعمل لوحده:</p>
      <ul className="grid list-disc gap-1 ps-5 text-ink-2">
        {app ? <>
          <li>قناة بيع «{p.name}» {p.pricing?.mode === "markup" ? `بزيادة ${p.pricing.pct ?? 0}٪` : `(${PRICE_LABEL[p.pricing?.mode ?? "same"]})`}{off.size ? ` و${off.size} صنف مش متاح عليها` : ""}</li>
          {p.payOnline ? <li>طريقة دفع «{p.name} أونلاين»</li> : null}
          {p.payCash ? <li>طريقة دفع «{p.name} كاش»</li> : null}
          <li>حسابات: مستحقات {p.name}، عمولة {p.name}{p.discountBearer !== "them" ? `، خصومات ${p.name}` : ""}</li>
        </> : <>
          <li>طريقة توصيل خارجية «{p.name}»</li>
          {(p.cycle ?? "weekly") !== "daily" && p.cashBy !== "restaurant" ? <li>طريقة دفع «على حساب {p.name}» (بتظهر بس لطلبات الشركة دي)</li> : null}
          <li>حسابات: مستحقات {p.name}، مصروف توصيل {p.name}</li>
        </>}
      </ul>
      {problem ? <p className="font-semibold text-danger">{problem}</p> : null}
    </div>,
  ];

  return (
    <Dialog open onClose={onClose} size="lg" title={initial.active ? `تعديل ${initial.name}` : `تفعيل ${p.name || KIND_LABEL[p.kind]}`} description={STEPS.map((s, i) => `${i + 1}. ${s}`).join("  ·  ")}
      footer={readOnly ? undefined : (
        <div className="flex w-full flex-wrap items-center gap-2">
          {step > 0 ? <Button variant="outline" onClick={() => setStep(step - 1)}>رجوع</Button> : null}
          {!initial.active ? <Button variant="ghost" onClick={draft}>حفظ مسودة</Button> : null}
          <span className="flex-1" />
          {step < 3 ? <Button onClick={() => setStep(step + 1)}>التالي</Button> : <Button icon={<Store />} loading={busy} disabled={!!problem} onClick={finish}>{initial.active ? "حفظ التعديل" : "تفعيل"}</Button>}
        </div>
      )}>
      <div className="mb-3 flex gap-1">{STEPS.map((s, i) => <button key={s} type="button" onClick={() => setStep(i)} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-line")} aria-label={s} />)}</div>
      <h3 className="mb-3 text-[14px] font-bold">{STEPS[step]}</h3>
      {body[step]}
      {fees && method ? <MethodDialog start={method} all={methods} employees={employees} feeOnly onClose={() => setFees(false)} /> : null}
    </Dialog>
  );
}

/**
 * طرق التحصيل مع شركة التوصيل (Saqr 2026-12-12): أكتر من طريقة مع بعض، كل واحدة بقيمتها، وطريقة تحصيل نصيبها من
 * رسوم التوصيل (مع المندوب / على الحساب)، ومثال حي تحتها.
 */
function FleetParts({ p, put, readOnly, num }: { p: Partner; put: (x: Partial<Partner>) => void; readOnly: boolean; num: (s: string) => number }) {
  const x = partsOf(p);
  const set = (y: Partial<FeeParts>) => put({ parts: { ...x, ...y } });
  const via = collectViaOf(p);
  const [ex, setEx] = useState({ total: 300, fee: 40 });
  const c = fleetCost(p, { total: major(ex.total + ex.fee), deliveryFee: major(ex.fee) });
  const f = (u: number) => fmt(u as Units);
  const row = (on: boolean, label: string, toggle: (v: boolean) => void, input: ReactNode) => (
    <div className={cn("grid items-center gap-2 rounded-2xl border p-2.5 sm:grid-cols-[1fr_200px]", on ? "border-primary/50 bg-primary/5" : "border-line")}>
      <Switch label={label} checked={on} disabled={readOnly} onChange={toggle} />
      {on ? input : <span />}
    </div>
  );
  return (
    <div className="grid gap-2">
      <p className="text-[13px] font-semibold">طرق التحصيل مع الشركة (اختار أكتر من واحدة)</p>
      {row(x.monthly != null, "اشتراك شهري ثابت", (v) => set({ monthly: v ? (p.monthlyFee ?? 0) as Units : null }),
        <MoneyInput label="الاشتراك في الشهر" value={(x.monthly ?? 0) as Units} onChange={(monthly) => set({ monthly })} />)}
      {row(x.feeShare != null, "من رسوم التوصيل اللي على الفاتورة", (v) => set({ feeShare: v ? 100 : null }),
        <Input label="نسبتهم ٪ (100 = الرسوم كلها)" inputMode="decimal" dir="ltr" value={String(x.feeShare ?? "")} disabled={readOnly} onChange={(e) => set({ feeShare: Math.min(100, num(e.target.value)) })} />)}
      {row(x.orderPct != null, "نسبة من قيمة الطلب", (v) => set({ orderPct: v ? 0 : null }),
        <Input label="النسبة ٪ من الطلب (من غير التوصيل)" inputMode="decimal" dir="ltr" value={String(x.orderPct ?? "")} disabled={readOnly} onChange={(e) => set({ orderPct: Math.min(100, num(e.target.value)) })} />)}
      {row(x.perOrder != null, "مبلغ ثابت على كل طلب", (v) => set({ perOrder: v ? (p.feeValue ?? 0) as Units : null }),
        <MoneyInput label="المبلغ للطلب" value={(x.perOrder ?? 0) as Units} onChange={(perOrder) => set({ perOrder })} />)}
      {x.feeShare != null && x.feeShare > 0 ? (
        <div className="grid gap-1.5 rounded-2xl border border-line p-2.5">
          <span className="text-[13px] font-semibold">نصيبهم من رسوم التوصيل بيتحصّل</span>
          <Segmented size="sm" label="طريقة التحصيل" value={via} onChange={(collectVia) => put({ collectVia })} options={[{ value: "driver", label: "مع المندوب" }, { value: "account", label: "على الحساب" }]} />
          <p className="text-[12.5px] text-muted">{via === "driver"
            ? "المندوب بياخد الرسوم من الزبون: الكاشير بيستلم الفاتورة من غير الرسوم، ولو الزبون دفع تحويل أو فيزا الكاشير بيدفع للمندوب رسومه من الدرج."
            : "الكاشير بيستلم الفاتورة كاملة من المندوب، ونصيب الشركة بيتجمع على حسابها ويتخصم في التسوية."}</p>
        </div>
      ) : null}
      <div className="grid gap-1.5 rounded-2xl bg-surface-2 p-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          <b>مثال:</b> طلب
          <input aria-label="قيمة الطلب" inputMode="decimal" dir="ltr" className="num h-8 w-20 rounded-lg border border-line bg-surface px-2" value={ex.total} onChange={(e) => setEx({ ...ex, total: num(e.target.value) })} />
          ج ورسوم توصيل
          <input aria-label="رسوم التوصيل" inputMode="decimal" dir="ltr" className="num h-8 w-16 rounded-lg border border-line bg-surface px-2" value={ex.fee} onChange={(e) => setEx({ ...ex, fee: num(e.target.value) })} />
          ج
        </div>
        <span>الشركة تاخد على الطلب: <b className="num">{f(c.total)}</b>{c.total ? ` (${[c.share ? `رسوم ${f(c.share)}` : "", c.pct ? `نسبة ${f(c.pct)}` : "", c.fixed ? `ثابت ${f(c.fixed)}` : ""].filter(Boolean).join(" + ")})` : ""}</span>
        {c.total ? <span className="text-ink-2">منها مع المندوب <b className="num">{f(c.viaDriver)}</b> وعلى الحساب <b className="num">{f(c.onAccount)}</b></span> : null}
        <span>المطعم ياخد: <b className="num">{f(major(ex.total + ex.fee) - c.total)}</b></span>
        {x.monthly ? <span className="text-ink-2">+ الاشتراك الشهري <b className="num">{f(x.monthly)}</b> مرة في الشهر</span> : null}
        <span className="text-[12.5px] text-muted">الكاشير هيشوف: {c.viaDriver ? `«خد من المندوب ${f(major(ex.total + ex.fee) - c.viaDriver)}» لو كاش، أو «ادفع للمندوب ${f(c.viaDriver)} من الدرج» لو تحويل` : "«مفيش حاجة للمندوب» والمندوب بيسلّم الفاتورة كاملة"}</span>
      </div>
    </div>
  );
}
