/**
 * التشغيل > اعدادات التشغيل (Saqr 2026-11-25; moved out of ثوابت النظام the same day, one setup per branch):
 *   الكاشير       طابعات النظام (الاسم، الـ IP، الورق)، الجهاز ده متوصل بأنهي طابعة، طابعة فواتير الكاشير،
 *                 طابعات كل فئة في المنيو (أكتر من طابعة للفئة)، وشكل فاتورة الكاشير
 *   شاشة المطبخ  تفعيل طابعة المطبخ (أو الشغل على شاشة المطبخ الداخلية بس)، وشكل طلبية المطبخ
 */
import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Bike, Globe, ChefHat, Factory, Headset, MonitorSmartphone, Plus, Printer, Receipt, Trash2, Utensils, Warehouse } from "lucide-react";
import { hallOf } from "../hall/setup";
import { driverRulesOf } from "../dispatch/rules";
const HallSettings = lazy(() => import("../hall/HallSettings"));
const TasksSettings = lazy(() => import("../tasks/TasksSettings"));
const KioskSettings = lazy(() => import("../kiosk/KioskSettings"));
const OnlineSettings = lazy(() => import("../online/OnlineSettings"));
const ByoSettings = lazy(() => import("../online/ByoSettings"));
const PartnersPage = lazy(() => import("../partners/PartnersPage"));
const TransportSettings = lazy(() => import("../stores/TransportSettings"));
const SaleDeductSettings = lazy(() => import("../stores/SaleDeductSettings"));
const BuyStockSettings = lazy(() => import("../stores/BuyStockSettings"));
const ZonesMap = lazy(() => import("../delivery/ZonesMap").then((m) => ({ default: m.ZonesMap })));
import { kioskOf } from "../kiosk/setup";
import { CountToleranceCard } from "./CountTolerance";
import { onlineOf } from "../online/setup";
import { DeliverySection } from "../delivery/DeliveryPage";
import { useDb, useLive } from "@/data/hooks";
import { useDraftGuard } from "../Drafts";
import { Head, HelpLabel } from "../Help";
import { DeviceList } from "../devices/DeviceList";
import { MakersSettings } from "../mfg/MakersSettings";
import { PrinterList } from "../print/PrinterList";
import { CASHIER_KINDS, HALL_KINDS } from "../devices/model";
import type { DriverRules, KitchenTicketDesign, KitchenTime, MfgSettings, PrintSetup } from "@/data/types";
import { DEFAULT_REVIEW_MIN, kitchenTimeOf, orderMinutes } from "@/modules/kitchen/autoTime";
import { printNode } from "@/lib/receipt";
import { Button, Card, Dialog, IconButton, Input, Segmented, Select, Skeleton, Switch } from "@/ui";
import { listsOf } from "../lib";
import { KitchenTicketView, SAMPLE_TICKET, TICKET_KEYS, ticketLayout } from "../print/KitchenTicket";
import { allPrinters, devicePrinter, savedPrintOf, setDevicePrinter, withPrintAll, withPrintFor } from "../print/setup";
import { useSession } from "@/auth/session";
import { DailySettings } from "@/modules/kitchen/daily/DailySettings";
import { mainBranchOf, onMenuOf } from "../menu/menuBranch";
import { cn } from "@/lib/cn";

const InvoiceDesigner = lazy(() => import("@/modules/settings/invoice/InvoiceDesigner"));

type Part = "cashier" | "callcenter" | "kitchen" | "delivery" | "hall" | "tasks" | "kiosk" | "mfg" | "online" | "stores";
const PARTS: Part[] = ["cashier", "callcenter", "kitchen", "hall", "delivery", "kiosk", "mfg", "online", "stores"];
type Sub = "devices" | "printers" | "settings" | "labels" | "partners" | "zones" | "zonesmap" | "drivers" | "makers" | "site" | "design" | "ads" | "local" | "pay" | "otp" | "byo" | "transport" | "sale" | "buy";

/**
 * اعدادات التشغيل عامة لكل الفروع (Saqr 2026-12-08): الإعداد بيتحفظ لكل الفروع مرة واحدة، والأجهزة والطابعات كل واحد
 * فيهم مربوط بفرعه. كل خانة فيها قوائم فرعية: الأجهزة (والطابعات) والإعدادات.
 */
export default function OpsConstants({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const [params] = useSearchParams();
  const p0 = params.get("part") as Part | null;
  const guard = useDraftGuard();
  const [part, setPart] = useState<Part>(p0 && PARTS.includes(p0) ? p0 : "cashier");
  const s0 = params.get("sub") as Sub | null;
  const [sub, setSub] = useState<Sub>(s0 ?? "devices");
  const db = useDb();
  const { branches, branchId } = useSession();
  const lists = listsOf(settings);
  const ids = branches.map((b) => b.id);
  // the general settings are shown from the working branch (they are the same in every branch once saved)
  const ref = branchId && ids.includes(branchId) ? branchId : ids[0] ?? "";
  const setup = savedPrintOf(lists, ref);
  const save = (p: Partial<PrintSetup>) => db.update("mfgSettings", settings.id, { lists: withPrintAll(lists, ids.length ? ids : [ref], p) });
  // نظام العمل في الصالة والمطبخ وشكل الصالة لكل فرع (Saqr 2026-12-14)
  const [opsBranch, setOpsBranch] = useState(ref);
  const ob = ids.includes(opsBranch) ? opsBranch : ref;
  const saveBranch = (p: Partial<PrintSetup>) => db.update("mfgSettings", settings.id, { lists: withPrintFor(lists, ob, p) });
  const branchPick = branches.length > 1 ? (
    <Card className="flex flex-wrap items-center gap-3 p-3">
      <Select aria-label="الفرع" className="min-w-44" value={ob} onChange={(e) => guard(() => setOpsBranch(e.target.value))} options={branches.map((b) => ({ value: b.id, label: b.name.ar }))} />
      <p className="text-[13px] text-muted">{part === "hall" ? "نظام الصالة وطريقة الاستدعاء وشكل الصالة خاصين بالفرع ده. باقي الإعدادات لكل الفروع." : "نظام العمل في المطبخ خاص بالفرع ده. باقي الإعدادات لكل الفروع."}</p>
    </Card>
  ) : null;
  const go = (p: Part) => guard(() => { setPart(p); setSub(p === "mfg" ? "printers" : p === "online" ? "site" : "devices"); });
  const siteOn = onlineOf(lists).on;
  const subs: { value: Sub; label: string }[] =
    part === "kitchen" ? [{ value: "devices", label: "الأجهزة" }, { value: "printers", label: "الطابعات" }, { value: "settings", label: "الإعدادات" }, { value: "labels", label: "ستيكرات اليومي" }]
    : part === "mfg" ? [{ value: "devices", label: "الأجهزة" }, { value: "makers", label: "مين بيصنّع" }, { value: "printers", label: "طابعات الستيكرات" }]
    : part === "delivery" ? [{ value: "settings", label: "الإعدادات" }, { value: "zones", label: "مناطق التوصيل" }, { value: "zonesmap", label: "حدود المناطق على الخريطة" }, { value: "drivers", label: "المناديب" }, { value: "partners", label: "شركات التوصيل والتطبيقات" }]
    : part === "tasks" ? [{ value: "settings", label: "الإعدادات" }]
    : part === "stores" ? [{ value: "transport", label: "التوريد والنقل" }, { value: "sale", label: "خصم البيع" }, { value: "buy", label: "دخول المشتريات" }]
    // الموقع والطلب أونلاين (Saqr 12-27): باقي الخانات بتظهر بعد ما اللينك يشتغل
    : part === "online" ? [{ value: "site", label: "إعدادات الموقع" }, ...(siteOn ? [{ value: "design", label: "تصميم الموقع" }, { value: "local", label: "الطلب المحلي" }, { value: "pay", label: "طرق الدفع والتحقق" }, { value: "otp", label: "كود التحقق OTP" }, { value: "byo", label: "صنفك بنفسك" }] as { value: Sub; label: string }[] : [])]
    : [{ value: "devices", label: "الأجهزة" }, { value: "settings", label: "الإعدادات" }];
  const s = subs.some((x) => x.value === sub) ? sub : subs[0].value;
  const P = { setup, save, readOnly };
  return (
    <div className="grid gap-5">
      <Segmented label="التشغيل" value={part} onChange={go} options={[{ value: "cashier", label: "الكاشير", icon: <Receipt /> }, { value: "callcenter", label: "الكول سنتر", icon: <Headset /> }, { value: "kitchen", label: "المطبخ", icon: <ChefHat /> }, { value: "hall", label: "الصالة", icon: <Utensils /> }, { value: "delivery", label: "التوصيل", icon: <Bike /> }, { value: "kiosk", label: "الكشك", icon: <MonitorSmartphone /> }, { value: "mfg", label: "التصنيع", icon: <Factory /> }, { value: "online", label: "الطلب أونلاين", icon: <Globe /> }, { value: "stores", label: "المخازن", icon: <Warehouse /> }]} />
      {subs.length > 1 ? <div><Segmented size="sm" label="القائمة" value={s} onChange={(v) => guard(() => setSub(v))} options={subs} /></div> : null}
      {part === "cashier" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={CASHIER_KINDS} report title="أجهزة الكاشير" help="كل جهاز ليه اسم وفرع ونوع (كاشير رئيسي أو مساعد إدخال طلبات) وطابعة فواتير بتاعته. اسم الجهاز بيتسجل على كل طلب. تسجيل جهاز الكاشير إجباري: الجهاز الجديد بيختار نفسه من القائمة أو بيطلب التسجيل ويستنى موافقة الإدارة." />
        : <Cashier {...P} branchId={ref} />)
        : part === "callcenter" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={["callcenter"]} title="أجهزة الكول سنتر" help="الجهاز بيفتح شاشة الكول سنتر بس، والطلب بيروح لكاشير ومطبخ فرع العميل. اسم الجهاز بيتسجل على كل طلب." />
        : <CallCenterSettings settings={settings} readOnly={readOnly} />)
        : part === "kitchen" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={["kitchen"]} title="أجهزة شاشة المطبخ" help={`${setup.kitchenPrint ? "المطبخ شغال بنظام الطابعات: شاشة المطبخ للعرض بس وبتفتح على أي جهاز. " : ""}في نظام شاشة KDS تسجيل أجهزة شاشة المطبخ إجباري. الجهاز «التفاعلي» بس الشيف يتعامل منه (بيتعمل، جاهز، خلصان) بصلاحية «التعامل مع شاشة المطبخ»، وباقي الأجهزة للعرض.`} />
        : s === "printers" ? <KitchenPrinters settings={settings} readOnly={readOnly} setup={setup} />
        : s === "labels" ? <DailySettings settings={settings} readOnly={readOnly} />
        : <div className="grid gap-5">{branchPick}<Kitchen {...P} setup={savedPrintOf(lists, ob)} saveBranch={saveBranch} branchId={ob} /></div>)
        : part === "kiosk" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={["kiosk"]} title="أجهزة الكشك" help="الشاشة اللي الزبون بيطلب منها بنفسه. تسجيلها إجباري زي الكاشير، وكل جهاز ممكن يكون ليه طابعة إيصالات بتاعته. اسم الجهاز بيتسجل على كل طلب." />
        : <Suspense fallback={<Skeleton className="h-40" />}><KioskSettings kiosk={kioskOf(lists, ref)} save={save} readOnly={readOnly} /></Suspense>)
        : part === "hall" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={HALL_KINDS} title="أجهزة الصالة" help="أجهزة كابتن الأوردر (بيدخل طلبات الصالة ويبعتها للمطبخ وتتسجل عند الكاشير، من غير دفع ولا فواتير مغلقة) وشاشات الهوست والخدمات. القائمة ظاهرة في كل أنظمة الصالة." />
        : <div className="grid gap-5">{branchPick}<Suspense fallback={<Skeleton className="h-40" />}><HallSettings hall={hallOf(lists, ob)} save={save} saveBranch={saveBranch} branchId={ob} readOnly={readOnly} /></Suspense></div>)
        : part === "tasks" ? <Suspense fallback={<Skeleton className="h-40" />}><TasksSettings hall={hallOf(lists, ref)} save={save} readOnly={readOnly} branchId={ref} /></Suspense>
        : part === "mfg" ? (s === "devices"
        ? <DeviceList settings={settings} readOnly={readOnly} kinds={["mfg"]} title="أجهزة المطبخ المركزي" help="الجهاز اللي بيتعرف هنا بيفتح على التصنيع على فرع المطبخ المركزي (تصنيع صنف، التشغيلات، الستيكرات)، وما بيفتحش الشاشة الرئيسية بتاعة الموبايل. افتح الشاشة دي من الجهاز نفسه واضغط «سجّله جهاز جديد» أو اختاره من القائمة." />
        : s === "makers" ? <MakersSettings settings={settings} readOnly={readOnly} />
        : <PrinterList settings={settings} readOnly={readOnly} kind="label" title="طابعات الستيكرات" help="ستيكرات الصلاحية بتاعة التشغيلات بتطلع على الطابعة الأساسية في فرع التشغيلة (عادة المطبخ المركزي). عرّف كل طابعة بفرعها." />)
        : part === "stores" ? <Suspense fallback={<Skeleton className="h-40" />}>{s === "sale" ? <SaleDeductSettings settings={settings} readOnly={readOnly} /> : s === "buy" ? <BuyStockSettings settings={settings} readOnly={readOnly} /> : <TransportSettings settings={settings} readOnly={readOnly} />}</Suspense>
        : part === "online" ? <Suspense fallback={<Skeleton className="h-40" />}>{s === "byo" ? <ByoSettings readOnly={readOnly} /> : <OnlineSettings readOnly={readOnly} section={s === "design" || s === "local" || s === "pay" || s === "otp" ? s : "site"} />}</Suspense>
        : s === "zones" ? <DeliverySection part="zones" />
        : s === "zonesmap" ? <Suspense fallback={<Skeleton className="h-40" />}><ZonesMap readOnly={readOnly} /></Suspense>
        : s === "drivers" ? <DeliverySection part="drivers" />
        : s === "partners" ? <Suspense fallback={<Skeleton className="h-40" />}><PartnersPage readOnly={readOnly} /></Suspense>
        : <Delivery {...P} />}
    </div>
  );
}

/** اعدادات الكول سنتر: تفعيله */
function CallCenterSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  return (
    <Card className="grid gap-3 p-4">
      <Head title="الكول سنتر" help="شاشة بياخد منها موظف الكول سنتر طلبات التليفون ويبعتها لكاشير ومطبخ فرع العميل." />
      <Switch checked={lists.callCenterOn !== false} disabled={readOnly} onChange={(v) => void db.update("mfgSettings", settings.id, { lists: { ...lists, callCenterOn: v } })} label={<HelpLabel label="تفعيل الكول سنتر" help="لما يتقفل، شاشة الكول سنتر بتختفي من القائمة." />} />
    </Card>
  );
}

/** المطبخ ← الطابعات: طابعات المطبخ بفروعها وفئاتها، والجهاز ده متوصل بأنهي طابعة */
function KitchenPrinters({ settings, readOnly, setup }: { settings: MfgSettings; readOnly: boolean; setup: PrintSetup }) {
  const [mine, setMine] = useState(devicePrinter());
  const { branches } = useSession();
  const printers = allPrinters(listsOf(settings), branches.map((b) => b.id)).filter((p) => p.kind !== "label");
  return (
    <div className="grid gap-5">
      {!setup.kitchenPrint ? <p className="rounded-xl border border-line px-3 py-2 text-[13.5px] text-muted">المطبخ شغال بنظام شاشة KDS دلوقتي: طابعات المطبخ مش هتطبع غير لما تغير نظام العمل لـ «طابعات» من الإعدادات.</p> : null}
      <PrinterList settings={settings} readOnly={readOnly} kind="kitchen" title="طابعات المطبخ" help="طلبيات المطبخ بتتطبع حسب فئة الصنف على طابعات فرعها. كل طابعة بفرعها والفئات اللي بتطبعها، والفئة اللي من غير طابعة بتطبع على الطابعة الافتراضية للفرع." />
      {printers.length && !setup.stationOn ? (
        <Card className="grid gap-3 p-4">
          <Head title="الجهاز ده" help="لما محطة الطباعة مقفولة، المتصفح بيطبع على الطابعة المتعرفة على الجهاز (ويندوز). اختار الطابعة اللي الجهاز ده بيطبع عليها، وهو هيطبع لوحده طلبيات المطبخ بتاعتها. علشان يطبع من غير ما يسأل كل مرة: شغّل كروم بخيار الطباعة الصامتة (--kiosk-printing) وخلي الطابعة دي هي الافتراضية في ويندوز." />
          <Select aria-label="الجهاز ده متوصل بـ" value={mine ?? ""} onChange={(e) => { const v = e.target.value || null; setDevicePrinter(v); setMine(v); window.dispatchEvent(new Event("westeros-printer")); }}
            options={[{ value: "", label: "الجهاز ده مش متوصل بطابعة" }, ...printers.map((p) => ({ value: p.id, label: `${p.name}${p.ip ? ` (${p.ip})` : ""}` }))]} />
        </Card>
      ) : null}
    </div>
  );
}

type Props = { setup: PrintSetup; save: (p: Partial<PrintSetup>) => Promise<unknown>; readOnly: boolean };

/** التوصيل (Saqr 2026-11-29): طريقة قفل عهدة المندوبين مع تسليم الوردية، ومقدم خدمة التوصيل والمندوبين */
function Delivery(p: Props) {
  return <div className="grid gap-4"><DriverRulesCard {...p} /><DeliverySection /></div>;
}

/** شاشة المندوب والمشرف (Saqr 2026-12-02): المسافة المسموحة للاستلام والتسليم، وأوقات التأخير */
function DriverRulesCard({ setup, save, readOnly }: Props) {
  const r = driverRulesOf(setup.driverRules);
  const set = (k: keyof DriverRules, v: string) => {
    const n = Math.max(0, Math.round(Number(v) || 0));
    if (n !== r[k]) void save({ driverRules: { ...r, [k]: n } });
  };
  const field = (k: keyof DriverRules, label: string, unit: string, hint?: string) => (
    // الوحدة في اسم الخانة مش جوه الإدخال (Saqr 2026-12-03)
    <Input key={k} label={`${label} (${unit})`} inputMode="numeric" dir="ltr" defaultValue={String(r[k])} disabled={readOnly} hint={hint} onBlur={(e) => set(k, e.target.value)} />
  );
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<Bike />} title="شاشة المندوب ومشرف المندوبين" help="المسافات بالمتر: الاستلام من لوكيشن الفرع، والتسليم من لوكيشن الزبون (0 = من غير شرط). الأوقات بالدقيقة: الطلب من غير مندوب من وقت فتحه، تأخير الاستلام من وقت ما يجهز، تأخير التسليم من وقت الاستلام، وبيتلون بيها المتأخر في شاشة المشرف. أقصى كاش: لو المندوب معاه أكتر منه، يورّد للكاشير قبل ما ياخد طلب جديد. إثبات التسليم: الزبون بيشوف الكود في لينك المتابعة ويقوله للمندوب، أو المندوب يصوّر الطلب عند الباب." />
      <div className="grid gap-3 lg:grid-cols-[1fr_1.7fr_1fr] [&_input]:h-10 [&_input]:text-[14px] [&_label]:text-[12.5px]">
        <RuleGroup title="المسافة المسموحة">
          {field("pickupM", "الاستلام في حدود", "متر")}
          {field("dropM", "التسليم في حدود", "متر")}
        </RuleGroup>
        <RuleGroup title="أوقات التنبيه بالتأخير">
          {field("unassignedMin", "من غير مندوب بعد", "دقيقة")}
          {field("latePickupMin", "تأخير الاستلام بعد", "دقيقة")}
          {field("lateRoadMin", "تأخير التسليم بعد", "دقيقة")}
          {field("staleGpsMin", "الموقع مقطوع بعد", "دقيقة")}
        </RuleGroup>
        <RuleGroup title="الكاش وإثبات التسليم">
          {field("maxCash", "أقصى كاش مع المندوب", "جنيه", "0 = من غير حد")}
          <Select label="إثبات التسليم" value={r.proof ?? "none"} disabled={readOnly} onChange={(e) => void save({ driverRules: { ...r, proof: e.target.value as NonNullable<DriverRules["proof"]> } })}
            options={[{ value: "none", label: "من غير إثبات" }, { value: "code", label: "كود الزبون (4 أرقام)" }, { value: "photo", label: "صورة عند الباب" }, { value: "either", label: "كود أو صورة" }]} />
        </RuleGroup>
      </div>
    </Card>
  );
}

function RuleGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid content-start gap-2.5 rounded-2xl border border-line bg-surface-2/40 p-3.5">
      <h4 className="flex items-center gap-2 text-[13px] font-bold text-ink before:h-3.5 before:w-1 before:rounded-full before:bg-brass">{title}</h4>
      <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,10.5rem),1fr))]">{children}</div>
    </section>
  );
}

/** قفل العهدة مع تسليم الوردية (Saqr 2026-11-29، اتنقل لخانة الكاشير 2026-11-30) */
function ShiftCloseCard({ setup, save, readOnly }: Props) {
  const mode = setup.deliveryClose ?? "carry";
  return (
    <Card className="grid gap-3 p-4">
      <Head title="قفل العهدة مع تسليم الوردية" help="المندوب بياخد الطلب من غير ما يحاسب، وبيحاسب قبل إقفال اليوم. اختار إزاي الفواتير المفتوحة تتعامل وقت تسليم الوردية." />
      <Segmented label="قفل العهدة" value={mode} onChange={(v) => !readOnly && void save({ deliveryClose: v })}
        options={[{ value: "close_all", label: "قفل كل الفواتير المفتوحة الأول" }, { value: "carry", label: "ترحيل الفواتير المفتوحة" }]} />
      <p className="text-[12.5px] text-muted">{mode === "close_all" ? "الوردية مش هتتقفل إلا لما كل الفواتير المفتوحة في الفرع تتقفل." : "الوردية تتقفل والفواتير المفتوحة تترحل للوردية اللي بعدها، وإجماليها بيظهر في تقرير Z."}</p>
    </Card>
  );
}

/** أسباب حركات الدرج (Saqr 2026-12-03): الكاشير بيختار السبب من القايمة دي في الإيداع والصرف وفتح الصندوق */
export const DEFAULT_DRAWER_REASONS = { in: ["فكة زيادة", "من المالك"], out: ["تلج", "مواصلات", "خضار ناقص", "إيداع بنك"], no_sale: ["فكة لعميل", "تصحيح", "مراجعة"] };
function DrawerReasonsCard({ setup, save, readOnly }: Props) {
  const r = setup.drawerReasons ?? DEFAULT_DRAWER_REASONS;
  const KINDS = [["in", "الإيداع"], ["out", "الصرف"], ["no_sale", "فتح الصندوق بدون بيع"]] as const;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const put = (k: (typeof KINDS)[number][0], list: string[]) => void save({ drawerReasons: { ...r, [k]: list } });
  return (
    <Card className="grid gap-3 p-4">
      <Head title="أسباب حركات الدرج" help="الكاشير بيختار السبب من القايمة دي لما يعمل إيداع أو صرف أو يفتح الصندوق من غير بيع" />
      {KINDS.map(([k, label]) => (
        <div key={k} className="grid gap-2">
          <p className="text-[13.5px] font-semibold">{label}</p>
          <div className="flex flex-wrap gap-2">
            {r[k].map((x) => (
              <span key={x} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[13.5px]">
                {x}
                {!readOnly ? <button type="button" aria-label={`شيل ${x}`} className="text-muted hover:text-danger" onClick={() => put(k, r[k].filter((y) => y !== x))}><Trash2 className="size-3.5" /></button> : null}
              </span>
            ))}
            {!r[k].length ? <span className="text-[12.5px] text-muted">مفيش أسباب، الكاشير هيكتب السبب بنفسه</span> : null}
          </div>
          {!readOnly ? (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = (draft[k] ?? "").trim(); if (v && !r[k].includes(v)) put(k, [...r[k], v]); setDraft({ ...draft, [k]: "" }); }}>
              <Input aria-label={`سبب ${label} جديد`} placeholder="سبب جديد" value={draft[k] ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} wrapClassName="flex-1" />
              <Button type="submit" variant="outline" icon={<Plus />} disabled={!(draft[k] ?? "").trim()}>ضيف</Button>
            </form>
          ) : null}
        </div>
      ))}
    </Card>
  );
}

function Cashier({ setup, save, readOnly, branchId }: Props & { branchId: string }) {
  const { branches } = useSession();
  const posCats = useLive("menuCategories", { where: { active: true }, orderBy: [{ field: "sort" }] }).data.filter(onMenuOf(branchId, mainBranchOf(branches)));
  const [posOpen, setPosOpen] = useState(false);
  return (
    <div className="grid gap-5">
      <ShiftCloseCard setup={setup} save={save} readOnly={readOnly} />
      {/* كان صلاحية دور «البيع لمنتجات غير متوفرة» وصار إعداد تشغيل (Saqr 2026-12-30) */}
      <Card className="grid gap-3 p-4">
        <Head title="البيع لمنتجات غير متوفرة في الفرع" help={setup.sellOut ? "مسموح: الصنف اللي عليه علامة تعجب (مكوناته مش كفاية في مخزون الفرع) بيتباع عادي، ورصيد الخامات بينزل بالسالب." : "ممنوع: الكاشير بيرفض الصنف اللي عليه علامة تعجب لحد ما المخزون يكفي."} />
        <Segmented label="البيع لمنتجات غير متوفرة في الفرع" value={setup.sellOut ? "on" : "off"} onChange={(v) => !readOnly && void save({ sellOut: v === "on" })} options={[{ value: "off", label: "ممنوع" }, { value: "on", label: "مسموح" }]} />
      </Card>
      <DrawerReasonsCard setup={setup} save={save} readOnly={readOnly} />
      <CountToleranceCard readOnly={readOnly} />
      <Card className="grid gap-3 p-4">
        <Head title="ترتيب فئات الكاشير" help="ترتيب ظهور فئات الأصناف في شاشة الكاشير" />
        <Segmented label="ترتيب فئات الكاشير" value={setup.posCatOrder?.length ? "custom" : "menu"} onChange={(v) => !readOnly && (void save({ posCatOrder: v === "custom" ? posCats.map((c) => c.id) : [] }), setPosOpen(v === "custom"))}
          options={[{ value: "menu", label: "زي ترتيب المنيو" }, { value: "custom", label: "ترتيب خاص" }]} />
        {setup.posCatOrder?.length ? <CustomCatOrder cats={posCats} order={setup.posCatOrder} readOnly={readOnly} where="شاشة الكاشير" open={posOpen} setOpen={setPosOpen} onSave={(posCatOrder) => void save({ posCatOrder })} /> : null}
      </Card>
      <CatColorsEdit setup={setup} save={save} readOnly={readOnly} cats={posCats} />
      <Suspense fallback={<Skeleton className="h-64" />}><InvoiceDesigner embedded /></Suspense>
    </div>
  );
}

const FIELDS: [keyof KitchenTicketDesign, string][] = [
  ["appCode", "كود الطلب (تطبيق توصيل)"], ["channel", "قناة البيع"], ["table", "رقم الترابيزة"], ["customer", "اسم العميل"], ["modifiers", "الإضافات"], ["notes", "الملاحظات"], ["time", "الوقت"], ["cashier", "الموظف"],
];

function Kitchen({ setup, save, saveBranch, readOnly, branchId }: Props & { saveBranch: (p: Partial<PrintSetup>) => Promise<unknown>; branchId: string }) {
  const k = setup.kitchen;
  const [catOpen, setCatOpen] = useState(false);
  // the branch's own menu categories (منيو منفصل لكل فرع)
  const { branches } = useSession();
  const main = mainBranchOf(branches);
  const cats = useLive("menuCategories", { where: { active: true }, orderBy: [{ field: "sort" }] }).data.filter(onMenuOf(branchId, main));
  const setK = (p: Partial<KitchenTicketDesign>) => void save({ kitchen: { ...k, ...p } });
  const paper = setup.printers.find((p) => p.id === setup.kitchenDefaultPrinterId)?.paper ?? "80";
  return (
    <div className="grid gap-5">
      {/* نظام العمل في المطبخ أولاً، والإعدادات تحته حسبه (Saqr 2026-12-04 19:34) */}
      <Card className="grid gap-3 p-4">
        <Head title="نظام العمل في المطبخ" help={setup.kitchenPrint ? "نظام الطابعات: الطلبيات بتتطبع على طابعات الفئات، وشاشة المطبخ للعرض بس، وشاشة التسليم هي اللي بتحدد إن الأوردر جاهز." : "شاشة KDS: الشيفات بيضغطوا «بدأ» و«جاهز» على شاشة المطبخ التفاعلية."} />
        <Segmented label="نظام العمل في المطبخ" value={setup.kitchenPrint ? "print" : "kds"} onChange={(v) => !readOnly && (v === "print") !== !!setup.kitchenPrint && void saveBranch({ kitchenPrint: v === "print" })} options={[{ value: "kds", label: "شاشة KDS", icon: <MonitorSmartphone /> }, { value: "print", label: "طابعات", icon: <Printer /> }]} />
      </Card>
      <Card className="grid gap-3 p-4">
        <Head title="ترتيب الأصناف" help="ترتيب الأصناف في طلبية المطبخ المطبوعة وفي شاشة المطبخ" />
        <Segmented label="ترتيب الأصناف" value={setup.kitchenSort ?? "entry"} onChange={(v) => !readOnly && (void save({ kitchenSort: v }), setCatOpen(v === "custom"))}
          options={[{ value: "entry", label: "زي ما الكاشير دخلها" }, { value: "category", label: "حسب فئة الصنف" }, { value: "custom", label: "ترتيب خاص" }]} />
        {setup.kitchenSort === "category" ? <p className="text-[13px] text-muted">الأصناف بتترتب بترتيب الفئات في المنيو (أول فئة فوق).</p> : null}
        {setup.kitchenSort === "custom" ? <CustomCatOrder cats={cats} order={setup.kitchenCatOrder ?? []} readOnly={readOnly} open={catOpen} setOpen={setCatOpen} onSave={(kitchenCatOrder) => void save({ kitchenCatOrder })} /> : null}
      </Card>
      <KitchenTimeEdit setup={setup} save={save} readOnly={readOnly} />
      {setup.kitchenPrint ? <CatPrepEdit setup={setup} save={save} readOnly={readOnly} cats={cats} /> : null}
      {!setup.kitchenPrint ? <ReviewEdit setup={setup} save={save} readOnly={readOnly} /> : null}
      {setup.kitchenPrint ? <>
      <div className="sf-masonry">
        <Card className="grid gap-3 p-4">
          <Head title="شكل طلبية المطبخ" />
          <Input label="العنوان فوق الطلبية" defaultValue={k.header} disabled={readOnly} onBlur={(e) => e.target.value !== k.header && setK({ header: e.target.value })} />
          <Select label="حجم الخط" value={String(k.fontSize)} disabled={readOnly} onChange={(e) => setK({ fontSize: Number(e.target.value) })} options={[12, 13, 14, 15, 16, 18, 20, 22].map((n) => ({ value: String(n), label: `${n}` }))} />
          <Select label="المسافة الفاضية فوق الطلبية" value={String(k.topMarginMm ?? 0)} disabled={readOnly} onChange={(e) => setK({ topMarginMm: Number(e.target.value) })} options={[0, 5, 10, 15, 20, 25, 30, 40, 50].map((n) => ({ value: String(n), label: n ? `${n} مم` : "بدون" }))} />
          <div className="grid gap-2 sm:grid-cols-2">
            {FIELDS.map(([key, label]) => <Switch key={key} checked={key === "appCode" ? k.appCode !== false : !!k[key]} disabled={readOnly} onChange={(v) => setK({ [key]: v })} label={label} />)}
          </div>
          <Button variant="outline" icon={<Printer />} onClick={() => void printNode(<KitchenTicketView data={SAMPLE_TICKET} design={k} paper={paper} />, paper)}>اطبع طلبية تجربة</Button>
          <TicketOrder design={k} set={setK} readOnly={readOnly} />
        </Card>
        <div className="grid place-items-center rounded-2xl bg-surface-3 p-4">
          <div className="shadow-sf-lg"><KitchenTicketView data={SAMPLE_TICKET} design={k} paper={paper} /></div>
        </div>
      </div>
      </> : null}
    </div>
  );
}

/** محطة الطباعة: the switch, the program download (permission "محطة الطباعة") and the station screen */
/** وقت الأوردر في نظام الطابعات (Saqr 2026-11-26) */
function KitchenTimeEdit({ setup, save, readOnly }: Props) {
  const t = kitchenTimeOf(setup.kitchenTime);
  const set = (p: Partial<KitchenTime>) => void save({ kitchenTime: { ...t, ...p } });
  const num = (label: string, key: keyof KitchenTime, unit: string) => (
    <Input key={key} label={`${label} (${unit})`} type="number" inputMode="numeric" min={0} dir="ltr" className="num" defaultValue={String(t[key] ?? 0)} disabled={readOnly}
      onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); if (v !== (t[key] ?? 0)) set({ [key]: v }); }} />
  );
  const ex = [1, 2, 3, 4, 5, 6].map((n) => `الأوردر ${n} = ${orderMinutes(n, 0, t)} د`).join("، ");
  return (
    <Card className="grid gap-3 p-4">
      <Head title="حساب الوقت المتوقع للتجهيز" help="الوقت بيظهر للكاشير فوق زر الإرسال، وبيظهر على شاشة التسليم كوقت متبقي" />
      <div className="grid gap-3 sm:grid-cols-2">
        {num("وقت الأوردر العادي", "baseMin", "دقيقة")}
        {num("لحد كام أوردر في المطبخ", "baseOrders", "أوردر")}
        {num("زيادة لكل أوردر بعدهم", "perOrder", "دقيقة")}
        {num("زيادة لكل فئة مختلفة في الأوردر", "perCategory", "دقيقة")}
        {num("عدد الأصناف: كل كام صنف", "itemsEvery", "صنف")}
        {num("يزود كام دقيقة", "itemsMin", "دقيقة")}
      </div>
      <p className="text-[13px] text-muted">{t.itemsEvery && t.itemsMin ? `كل ${t.itemsEvery} صنف في الأوردر (بالكمية) بيزود ${t.itemsMin} دقيقة، مثلاً ${t.itemsEvery * 2} أصناف = +${(t.itemsMin) * 2} د.` : "عدد الأصناف مش مفعّل: حط كل كام صنف وكام دقيقة."}</p>
      <p className="text-[13px] text-muted">مثال من غير زيادة الفئات: {ex}</p>
    </Card>
  );
}

type CatRow = { id: string; name: { ar: string; en: string }; color?: string | null };

/** وقت التجهيز لكل فئة (Saqr 2026-12-10): نظام الطابعات بس؛ الأوردر بياخد أطول وقت بين فئاته */
function CatPrepEdit({ setup, save, readOnly, cats }: Props & { cats: CatRow[] }) {
  const t = kitchenTimeOf(setup.kitchenTime);
  const m = setup.catPrepMin ?? {};
  const put = (id: string, v: number) => {
    const next = { ...m };
    if (v > 0) next[id] = v;
    else delete next[id];
    void save({ catPrepMin: next });
  };
  return (
    <Card className="grid gap-3 p-4" data-cat-prep>
      <Head title="وقت التجهيز لكل فئة" help={`الأوردر بياخد أطول وقت بين فئاته، وبعدها زيادة الأوردرات والفئات زي ما هي. الفئة الفاضية بتاخد وقت الأوردر العادي (${t.baseMin} د).`} />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {cats.map((c) => (
          <label key={c.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.name.ar || c.name.en}</span>
            <input type="number" inputMode="numeric" min={0} dir="ltr" disabled={readOnly} aria-label={`وقت تجهيز ${c.name.ar || c.name.en}`} placeholder={String(t.baseMin)} defaultValue={m[c.id] ? String(m[c.id]) : ""}
              className="num h-9 w-16 rounded-lg border border-line bg-surface px-2 text-center text-[15px] outline-none focus:border-primary"
              onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); if (v !== (m[c.id] ?? 0)) put(c.id, v); }} />
            <span className="text-[12.5px] text-muted">د</span>
          </label>
        ))}
      </div>
      {!cats.length ? <p className="text-[13px] text-muted">مفيش فئات في منيو الفرع.</p> : null}
    </Card>
  );
}

/** لون الفئة في شاشة الكاشير (Saqr 2026-12-10): للتمييز بين الفئات وكروت أصنافها */
export const CAT_SWATCHES = ["#E53935", "#F4511E", "#F8BB18", "#7CB342", "#2E9E5B", "#00897B", "#039BE5", "#3949AB", "#8E24AA", "#D81B60", "#6D4C41", "#546E7A"];
function CatColorsEdit({ setup, save, readOnly, cats }: Props & { cats: CatRow[] }) {
  const m = setup.posCatColors ?? {};
  const [open, setOpen] = useState<string | null>(null);
  const put = (id: string, v: string | null) => {
    const next = { ...m };
    if (v) next[id] = v;
    else delete next[id];
    void save({ posCatColors: next });
  };
  return (
    <Card className="grid gap-3 p-4" data-cat-colors>
      <Head title="ألوان الفئات" help="لون كل فئة في شاشة الكاشير: زر الفئة وكروت أصنافها بتاخد اللون ده عشان تتميز" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {cats.map((c) => {
          const col = m[c.id] ?? c.color ?? "#F8BB18";
          return (
            <div key={c.id} className="grid gap-2 rounded-xl border border-line px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="size-6 shrink-0 rounded-full border border-line" style={{ background: col }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.name.ar || c.name.en}</span>
                {!readOnly ? <Button size="sm" variant="outline" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "تمام" : "غيّر اللون"}</Button> : null}
              </div>
              {open === c.id ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {CAT_SWATCHES.map((x) => (
                    <button key={x} type="button" aria-label={`لون ${x}`} onClick={() => put(c.id, x)} className={cn("size-8 rounded-full border-2", col.toLowerCase() === x.toLowerCase() ? "border-ink" : "border-transparent")} style={{ background: x }} />
                  ))}
                  <label className="relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full border border-line text-[11px] font-bold text-muted" title="لون تاني">
                    +
                    <input type="color" value={col} onChange={(e) => put(c.id, e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="لون تاني" />
                  </label>
                  {m[c.id] ? <Button size="sm" variant="ghost" onClick={() => put(c.id, null)}>الأصلي</Button> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** مراجعة الطلبات المتأخرة (Saqr 2026-11-27): شاشة المطبخ التفاعلية بس */
function ReviewEdit({ setup, save, readOnly }: Props) {
  const v = setup.kitchenReviewMin ?? DEFAULT_REVIEW_MIN;
  return (
    <Card className="grid gap-3 p-4" data-review-card>
      <Head title="مراجعة الطلبات المتأخرة" help="الطلب اللي ما يتعملش جاهز بعد المدة دي من إرساله للمطبخ بيتحول لخانة «مراجعة» بعد «الباس»، وصاحب الصلاحية بيحدد عليه جاهز أو هدر أو خرج" />
      <Input label="الطلب يتحول للمراجعة بعد (دقيقة من الإرسال للمطبخ)" type="number" inputMode="numeric" min={0} dir="ltr" className="num" defaultValue={String(v)} disabled={readOnly}
        onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== v) void save({ kitchenReviewMin: n }); }} />
      <p className="text-[13px] text-muted">{v ? `دلوقتي: بعد ${v} دقيقة. ` : "المراجعة مقفولة. "}اكتب 0 عشان تقفل المراجعة. التقرير بيوصل لأصحاب صلاحية «مراجعة طلبات المطبخ المتأخرة» مع إنهاء اليوم.</p>
    </Card>
  );
}

/** ترتيب بيانات طلبية المطبخ ومكانها (Saqr 2026-11-25) */
function TicketOrder({ design, set, readOnly }: { design: KitchenTicketDesign; set: (p: Partial<KitchenTicketDesign>) => void; readOnly: boolean }) {
  const { order, bottom } = ticketLayout(design);
  const label = (k: string) => TICKET_KEYS.find((m) => m.key === k)?.label ?? k;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    set({ layout: { order: next, bottom } });
  };
  const place = (k: string, under: boolean) => set({ layout: { order, bottom: under ? [...bottom.filter((x) => x !== k), k] : bottom.filter((x) => x !== k) } });
  return (
    <div className="grid gap-1 border-t border-line pt-3">
      <p className="text-[13.5px] font-semibold">ترتيب البيانات ومكانها في الطلبية</p>
      <p className="text-[12.5px] text-muted">رتّب بالأسهم، واختار كل سطر يظهر فوق الأصناف ولا تحتها.</p>
      <div className="divide-y divide-line">
        {order.map((k, i) => (
          <div key={k} className="flex items-center gap-2 py-1.5" data-ticket-order={k}>
            <span className="num w-5 text-[12.5px] text-muted">{i + 1}</span>
            <span className="flex-1 text-[14px] font-medium">{label(k)}</span>
            <Segmented size="sm" label={label(k)} value={bottom.includes(k) ? "bottom" : "top"} onChange={(v) => !readOnly && place(k, v === "bottom")} options={[{ value: "top", label: "فوق" }, { value: "bottom", label: "تحت" }]} />
            <Button size="sm" variant="ghost" aria-label="لفوق" disabled={readOnly || i === 0} onClick={() => move(i, -1)} icon={<ArrowUp className="size-4" />} />
            <Button size="sm" variant="ghost" aria-label="لتحت" disabled={readOnly || i === order.length - 1} onClick={() => move(i, 1)} icon={<ArrowDown className="size-4" />} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** ترتيب خاص للفئات (Saqr 2026-11-28): the kitchen shows the lines in the order the categories are put here */
/** الترتيب الخاص (Saqr 2026-11-30): الفئات في قائمة لوحدها، بتفتح لما تدوس «ترتيب خاص» أو «رتّب الفئات» */
function CustomCatOrder({ cats, order, readOnly, onSave, open, setOpen, where = "طلبية وشاشة المطبخ" }: { cats: { id: string; name: { ar: string; en: string }; sort: number }[]; order: string[]; readOnly: boolean; onSave: (o: string[]) => void; open: boolean; setOpen: (v: boolean) => void; where?: string }) {
  const at = new Map(order.map((id, i) => [id, i]));
  const list = [...cats].sort((a, b) => (at.get(a.id) ?? order.length + a.sort) - (at.get(b.id) ?? order.length + b.sort));
  const move = (i: number, d: -1 | 1) => {
    const ids = list.map((c) => c.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    onSave(ids);
  };
  const names = list.map((c) => c.name.ar || c.name.en);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2" data-cat-order>
        <p className="min-w-0 flex-1 truncate text-[13px] text-muted">{names.slice(0, 5).join(" ← ")}{names.length > 5 ? " …" : ""}</p>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>رتّب الفئات ({list.length})</Button>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="ترتيب الفئات" footer={<Button onClick={() => setOpen(false)}>تمام</Button>}>
        <p className="mb-2 text-[13px] text-muted">رتّب بالأسهم: الفئة اللي فوق أصنافها بتظهر الأول في {where}.</p>
        <ol className="grid max-h-[60dvh] gap-1 overflow-y-auto">
          {list.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5">
              <span className="num w-6 text-[13px] text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.name.ar || c.name.en}</span>
              <IconButton size="sm" label="لفوق" disabled={readOnly || i === 0} onClick={() => move(i, -1)}>↑</IconButton>
              <IconButton size="sm" label="لتحت" disabled={readOnly || i === list.length - 1} onClick={() => move(i, 1)}>↓</IconButton>
            </li>
          ))}
        </ol>
      </Dialog>
    </>
  );
}
