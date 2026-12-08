/**
 * التشغيل > اعدادات التشغيل (Saqr 2026-11-25; moved out of ثوابت النظام the same day, one setup per branch):
 *   الكاشير       طابعات النظام (الاسم، الـ IP، الورق)، الجهاز ده متوصل بأنهي طابعة، طابعة فواتير الكاشير،
 *                 طابعات كل فئة في المنيو (أكتر من طابعة للفئة)، وشكل فاتورة الكاشير
 *   شاشة المطبخ  تفعيل طابعة المطبخ (أو الشغل على شاشة المطبخ الداخلية بس)، وشكل طلبية المطبخ
 */
import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Bike, Check, ChefHat, ClipboardCheck, Headset, MonitorSmartphone, Plus, Printer, Receipt, Trash2, Utensils } from "lucide-react";
import { hallOf } from "../hall/setup";
import { driverRulesOf } from "../dispatch/rules";
const HallSettings = lazy(() => import("../hall/HallSettings"));
const TasksSettings = lazy(() => import("../tasks/TasksSettings"));
const KioskSettings = lazy(() => import("../kiosk/KioskSettings"));
import { kioskOf } from "../kiosk/setup";
import { DeliverySection } from "../delivery/DeliveryPage";
import { useDb, useLive } from "@/data/hooks";
import { useDraftGuard } from "../Drafts";
import type { DriverRules, KitchenTicketDesign, KitchenTime, MfgSettings, PrintSetup, PrinterDef } from "@/data/types";
import { DEFAULT_REVIEW_MIN, kitchenTimeOf, orderMinutes } from "@/modules/kitchen/autoTime";
import { uuid } from "@/lib/id";
import { cn } from "@/lib/cn";
import { printNode } from "@/lib/receipt";
import { Button, Card, CardHeader, Dialog, EmptyState, IconButton, Input, Segmented, Select, Skeleton, Switch } from "@/ui";
import { listsOf } from "../lib";
import { Confirm } from "../finance/ui";
import { DevicesCard } from "../devices/DevicesCard";
import { KitchenTicketView, SAMPLE_TICKET, TICKET_KEYS, ticketLayout } from "../print/KitchenTicket";
import { devicePrinter, isReceipt, printOf, setDevicePrinter, withPrintFor } from "../print/setup";
import { queuePrint } from "../print/station";
import { StationLink, StationSetup } from "../print/StationSetup";
import { useMay } from "../useAccess";
import { useSession } from "@/auth/session";
import { mainBranchOf, onMenuOf } from "../menu/menuBranch";

/** اعدادات الكول سنتر (Saqr 2026-12-04 19:03): تفعيله، وأجهزته */
function CallCenterSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  const on = lists.callCenterOn !== false;
  return (
    <div className="grid gap-5">
      <Card className="grid gap-3 p-4">
        <CardHeader title="الكول سنتر" subtitle="شاشة بياخد منها موظف الكول سنتر طلبات التليفون ويبعتها لكاشير ومطبخ فرع العميل." />
        <Switch checked={on} disabled={readOnly} onChange={(v) => void db.update("mfgSettings", settings.id, { lists: { ...lists, callCenterOn: v } })} label="تفعيل الكول سنتر" description="لما يتقفل، شاشة الكول سنتر بتختفي من القائمة" />
      </Card>
      {on ? <DevicesCard settings={settings} readOnly={readOnly} kinds={["callcenter"]} title="أجهزة الكول سنتر" subtitle="تسجيل جهاز الكول سنتر إجباري: الجهاز بيطلب التسجيل من شاشة الكول سنتر ويستنى موافقة الإدارة، وبعدها بيفتح شاشة الكول سنتر بس. اسم الجهاز بيتسجل على كل طلب." /> : null}
    </div>
  );
}

const InvoiceDesigner = lazy(() => import("@/modules/settings/invoice/InvoiceDesigner"));

export default function OpsConstants({ settings, branchId, readOnly }: { settings: MfgSettings; branchId: string; readOnly: boolean }) {
  const [params] = useSearchParams();
  const p0 = params.get("part");
  const guard = useDraftGuard();
  const [part, setPart] = useState<"cashier" | "callcenter" | "kitchen" | "delivery" | "hall" | "tasks" | "kiosk">(p0 === "delivery" || p0 === "kitchen" || p0 === "hall" || p0 === "tasks" || p0 === "kiosk" || p0 === "callcenter" ? p0 : "cashier");
  const db = useDb();
  const lists = listsOf(settings);
  const setup = printOf(lists, branchId);
  const save = (p: Partial<PrintSetup>) => db.update("mfgSettings", settings.id, { lists: withPrintFor(lists, branchId, p) });
  return (
    <div className="grid gap-5">
      <Segmented label="التشغيل" value={part} onChange={(v) => guard(() => setPart(v))} options={[{ value: "cashier", label: "الكاشير", icon: <Receipt /> }, { value: "callcenter", label: "الكول سنتر", icon: <Headset /> }, { value: "kitchen", label: "المطبخ", icon: <ChefHat /> }, { value: "hall", label: "الصالة", icon: <Utensils /> }, { value: "delivery", label: "التوصيل", icon: <Bike /> }, { value: "tasks", label: "مهام الموظفين", icon: <ClipboardCheck /> }, { value: "kiosk", label: "الكشك", icon: <MonitorSmartphone /> }]} />
      {part === "cashier" ? <><DevicesCard settings={settings} readOnly={readOnly} subtitle="تسجيل جهاز الكاشير إجباري: أي جهاز جديد بيطلب التسجيل من شاشة الكاشير ويستنى موافقة الإدارة. كل جهاز له اسم وفرع ونوع (كاشير رئيسي أو مساعد إدخال طلبات)، واسمه بيتسجل على كل طلب." /><Cashier setup={setup} save={save} readOnly={readOnly} branchId={branchId} /></>
        : part === "callcenter" ? <CallCenterSettings settings={settings} readOnly={readOnly} />
        : part === "kitchen" ? <Kitchen setup={setup} save={save} readOnly={readOnly} branchId={branchId} devices={<DevicesCard settings={settings} readOnly={readOnly} kinds={["kitchen"]} report={false} title="أجهزة شاشة المطبخ" subtitle="تسجيل أجهزة شاشة المطبخ إجباري في نظام شاشة KDS: الجهاز بيطلب التسجيل من شاشة المطبخ ويستنى موافقة الإدارة. الجهاز «التفاعلي» بس الشيف يتعامل منه (بيتعمل، جاهز، خلصان) بصلاحية «التعامل مع شاشة المطبخ» في الأدوار، وباقي الأجهزة للعرض بس." />} />
        : part === "kiosk" ? <><Suspense fallback={<Skeleton className="h-40" />}><KioskSettings kiosk={kioskOf(lists, branchId)} save={save} readOnly={readOnly} /></Suspense><DevicesCard settings={settings} readOnly={readOnly} kinds={["kiosk"]} title="أجهزة الكشك" subtitle="تسجيل جهاز الكشك إجباري زي الكاشير: الجهاز بيطلب التسجيل من شاشة الكشك ويستنى موافقة الإدارة. اسم الجهاز بيتسجل على كل طلب." /></> : part === "tasks" ? <Suspense fallback={<Skeleton className="h-40" />}><TasksSettings hall={hallOf(lists, branchId)} save={save} readOnly={readOnly} branchId={branchId} /></Suspense> : part === "hall" ? <><Suspense fallback={<Skeleton className="h-40" />}><HallSettings hall={hallOf(lists, branchId)} save={save} readOnly={readOnly} /></Suspense>{hallOf(lists, branchId).system === "full" ? <DevicesCard settings={settings} readOnly={readOnly} kinds={["captain"]} title="أجهزة كابتن الأوردر" subtitle="الجهاز اللي الكابتن بيدخل منه طلبات الصالة: بتروح للمطبخ وتتسجل عند الكاشير. بيشوف طلبات الصالة بس، من غير دفع ولا فواتير مغلقة. الجهاز بيطلب التسجيل من الكاشير وتختار له النوع ده." /> : null}</> : <Delivery setup={setup} save={save} readOnly={readOnly} />}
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
      <CardHeader icon={<Bike />} title="شاشة المندوب ومشرف المندوبين" subtitle="المسافات بالمتر من لوكيشن الفرع ولوكيشن الزبون (0 = من غير شرط). الأوقات بالدقيقة وبيتلون بيها المتأخر في شاشة المشرف." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {field("pickupM", "الاستلام مسموح في حدود", "متر", "من لوكيشن الفرع (لينك موقع الفرع في المخازن والفروع)")}
        {field("dropM", "التسليم مسموح في حدود", "متر", "من لوكيشن الزبون اللي اتسجل في الطلب")}
        {field("unassignedMin", "طلب من غير مندوب بعد", "دقيقة", "من وقت فتح الطلب")}
        {field("latePickupMin", "تأخير المندوب في الاستلام بعد", "دقيقة", "من وقت ما الطلب يجهز")}
        {field("lateRoadMin", "تأخير في التسليم بعد", "دقيقة", "من وقت الاستلام")}
        {field("staleGpsMin", "الموقع مقطوع لو أقدم من", "دقيقة")}
      </div>
    </Card>
  );
}

/** قفل العهدة مع تسليم الوردية (Saqr 2026-11-29، اتنقل لخانة الكاشير 2026-11-30) */
function ShiftCloseCard({ setup, save, readOnly }: Props) {
  const mode = setup.deliveryClose ?? "carry";
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader title="قفل العهدة مع تسليم الوردية" subtitle="المندوب بياخد الطلب من غير ما يحاسب، وبيحاسب قبل إقفال اليوم. اختار إزاي الفواتير المفتوحة تتعامل وقت تسليم الوردية." />
      <Segmented label="قفل العهدة" value={mode} onChange={(v) => !readOnly && void save({ deliveryClose: v })}
        options={[{ value: "close_all", label: "قفل كل الفواتير المفتوحة الأول" }, { value: "carry", label: "ترحيل الفواتير المفتوحة" }]} />
      <p className="text-[12.5px] text-muted">{mode === "close_all" ? "الوردية مش هتتقفل إلا لما كل الفواتير المفتوحة في الفرع تتقفل." : "الوردية تتقفل والفواتير المفتوحة تترحل للوردية اللي بعدها، وإجماليها بيظهر في تقرير Z."}</p>
    </Card>
  );
}

/** إقفال اليوم (Saqr 2026-12-05): ساعة الإقفال التلقائي لو محدش قفل، ومنع الإقفال مع فواتير مفتوحة */
function DayCloseCard({ setup, save, readOnly }: Props) {
  const hour = setup.dayAutoHour ?? null;
  const label = (h: number) => `${h === 0 ? 12 : h > 12 ? h - 12 : h}:00 ${h < 12 ? "صباحاً" : "مساءً"}`;
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader title="إقفال اليوم" subtitle="اليوم بيبدأ من آخر إقفال وبيخلص لما حد بصلاحية «إقفال اليوم» يقفله من شاشة الوردية. كل التقارير بتتحسب بيوم الشغل ده." />
      <Select label="إقفال تلقائي لو محدش قفل اليوم" value={hour == null ? "" : String(hour)} disabled={readOnly}
        onChange={(e) => void save({ dayAutoHour: e.target.value === "" ? null : Number(e.target.value) })}
        options={[{ value: "", label: "من غير إقفال تلقائي" }, ...Array.from({ length: 24 }, (_, i) => (i + 5) % 24).map((h) => ({ value: String(h), label: `الساعة ${label(h)}` }))]} />
      <p className="text-[12.5px] text-muted">{hour == null ? "اليوم مش هيتقفل غير بإيد حد." : `لو اليوم ما اتقفلش، بيتقفل لوحده الساعة ${label(hour)} (من أي جهاز كاشير مفتوح)، والفواتير المفتوحة بتترحل لليوم اللي بعده.`}</p>
      <Switch checked={!!setup.dayBlockOpen} disabled={readOnly} onChange={(v) => void save({ dayBlockOpen: v })} label="ممنوع إقفال اليوم لو فيه فواتير مفتوحة"
        description={setup.dayBlockOpen ? "لازم كل الفواتير المفتوحة في الفرع تتقفل الأول." : "الفواتير المفتوحة بتترحل لليوم اللي بعده، وعددها وإجماليها بيظهر في تقرير الإقفال."} />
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
      <CardHeader title="أسباب حركات الدرج" subtitle="الكاشير بيختار السبب من القايمة دي لما يعمل إيداع أو صرف أو يفتح الصندوق من غير بيع" />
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
  const posCats = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data.filter(onMenuOf(branchId, mainBranchOf(branches)));
  const [del, setDel] = useState<PrinterDef | null>(null);
  const [mine, setMine] = useState(devicePrinter());
  const [posOpen, setPosOpen] = useState(false);
  const setPrinter = (id: string, p: Partial<PrinterDef>) => void save({ printers: setup.printers.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const add = () => void save({ printers: [...setup.printers, { id: uuid(), name: `طابعة ${setup.printers.length + 1}`, paper: "80", ip: "" }] });
  const remove = (id: string) => {
    const categoryPrinters = Object.fromEntries(Object.entries(setup.categoryPrinters).map(([c, ids]) => [c, ids.filter((x) => x !== id)]));
    void save({ printers: setup.printers.filter((x) => x.id !== id), categoryPrinters, receiptPrinterId: setup.receiptPrinterId === id ? null : setup.receiptPrinterId, kitchenDefaultPrinterId: setup.kitchenDefaultPrinterId === id ? null : setup.kitchenDefaultPrinterId });
  };
  const opts = [{ value: "", label: "بدون" }, ...setup.printers.filter((p) => isReceipt(p) || p.id === setup.receiptPrinterId).map((p) => ({ value: p.id, label: p.name }))];
  return (
    <div className="grid gap-5">
      <Card className="grid gap-3 p-4">
        <CardHeader title="طابعات النظام" subtitle="كل طابعة باسمها وعنوانها على الشبكة (IP) ومقاس ورقها" action={readOnly ? null : <Button size="sm" variant="outline" icon={<Plus />} onClick={add}>طابعة جديدة</Button>} />
        {!setup.printers.length ? <EmptyState compact icon={<Printer />} title="مفيش طابعات لسه" body="ضيف الطابعات الأول، وبعدين حدد طابعة الفواتير وطابعات فئات المنيو." /> : null}
        {setup.printers.map((p) => (
          <div key={p.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_9rem_8rem_auto]" data-printer={p.id}>
            <Input label="الاسم" defaultValue={p.name} disabled={readOnly} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) setPrinter(p.id, { name: v }); }} />
            <Input label="IP" dir="ltr" placeholder="192.168.1.50" defaultValue={p.ip ?? ""} disabled={readOnly} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (p.ip ?? "")) setPrinter(p.id, { ip: v }); }} />
            <Select label="النوع" value={p.kind ?? "receipt"} disabled={readOnly} onChange={(e) => setPrinter(p.id, { kind: e.target.value as PrinterDef["kind"] })} options={[{ value: "receipt", label: "فواتير (الكاشير)" }, { value: "kitchen", label: "طلبيات (المطبخ)" }, { value: "label", label: "ستيكرات" }]} />
            {p.kind === "label" ? <Input label="الورق" value="مقاس الستيكر" disabled hint="بيتحدد وقت طباعة الستيكر" /> : <Select label="الورق" value={p.paper} disabled={readOnly} onChange={(e) => setPrinter(p.id, { paper: e.target.value as PrinterDef["paper"] })} options={[{ value: "80", label: "80 مم" }, { value: "58", label: "58 مم" }]} />}
            {readOnly ? <span /> : <IconButton label="حذف الطابعة" onClick={() => setDel(p)}><Trash2 /></IconButton>}
          </div>
        ))}
      </Card>

      <StationCard setup={setup} save={save} readOnly={readOnly} />

      {setup.printers.length && !setup.stationOn ? (
        <Card className="grid gap-3 p-4">
          <CardHeader title="الجهاز ده" subtitle="المتصفح بيطبع على الطابعة المتعرفة على الجهاز (ويندوز). اختار الطابعة اللي الجهاز ده بيطبع عليها، وهو هيطبع لوحده طلبيات المطبخ بتاعتها." />
          <Select aria-label="الجهاز ده متوصل بـ" value={mine ?? ""} onChange={(e) => { const v = e.target.value || null; setDevicePrinter(v); setMine(v); window.dispatchEvent(new Event("westeros-printer")); }}
            options={[{ value: "", label: "الجهاز ده مش متوصل بطابعة" }, ...setup.printers.map((p) => ({ value: p.id, label: `${p.name}${p.ip ? ` (${p.ip})` : ""}` }))]} />
          <p className="text-[12.5px] text-muted">علشان يطبع من غير ما يسأل كل مرة: شغّل كروم على الجهاز ده بخيار الطباعة الصامتة (--kiosk-printing) وخلي الطابعة دي هي الافتراضية في ويندوز.</p>
        </Card>
      ) : null}

      <ShiftCloseCard setup={setup} save={save} readOnly={readOnly} />
      <DayCloseCard setup={setup} save={save} readOnly={readOnly} />
      <DrawerReasonsCard setup={setup} save={save} readOnly={readOnly} />

      <Card className="grid gap-3 p-4">
        <CardHeader title="ترتيب فئات الكاشير" subtitle="ترتيب ظهور فئات الأصناف في شاشة الكاشير" />
        <Segmented label="ترتيب فئات الكاشير" value={setup.posCatOrder?.length ? "custom" : "menu"} onChange={(v) => !readOnly && (void save({ posCatOrder: v === "custom" ? posCats.map((c) => c.id) : [] }), setPosOpen(v === "custom"))}
          options={[{ value: "menu", label: "زي ترتيب المنيو" }, { value: "custom", label: "ترتيب خاص" }]} />
        {setup.posCatOrder?.length ? <CustomCatOrder cats={posCats} order={setup.posCatOrder} readOnly={readOnly} where="شاشة الكاشير" open={posOpen} setOpen={setPosOpen} onSave={(posCatOrder) => void save({ posCatOrder })} /> : null}
      </Card>

      <Card className="grid gap-3 p-4">
        <CardHeader title="طابعة فواتير الكاشير" subtitle="الفاتورة بتطلع على مقاس ورق الطابعة دي" />
        <Select aria-label="طابعة فواتير الكاشير" value={setup.receiptPrinterId ?? ""} disabled={readOnly} onChange={(e) => void save({ receiptPrinterId: e.target.value || null })} options={opts} />
      </Card>

      <Card className="grid gap-3 p-4">
        <CardHeader title="طابعة ستيكرات الصلاحية (التصنيع)" subtitle="ستيكرات التشغيلات بتطلع عليها لما محطة الطباعة تكون مفعلة" />
        <Select aria-label="طابعة ستيكرات الصلاحية" value={setup.stickerPrinterId ?? ""} disabled={readOnly} onChange={(e) => void save({ stickerPrinterId: e.target.value || null })} options={[{ value: "", label: "بدون" }, ...setup.printers.filter((p) => p.kind === "label").map((p) => ({ value: p.id, label: p.name }))]} />
        {!setup.printers.some((p) => p.kind === "label") ? <p className="text-[12.5px] text-muted">عرّف طابعة نوعها (ستيكرات) في طابعات النظام الأول.</p> : null}
      </Card>

      <Suspense fallback={<Skeleton className="h-64" />}><InvoiceDesigner embedded /></Suspense>

      <Confirm open={!!del} onClose={() => setDel(null)} danger confirmLabel="حذف" title={`حذف ${del?.name ?? ""}؟`} description="هتتشال من الفئات ومن طابعة الفواتير لو كانت متحددة."
        onConfirm={() => { if (del) remove(del.id); setDel(null); }} />
    </div>
  );
}

const FIELDS: [keyof KitchenTicketDesign, string][] = [
  ["appCode", "كود الطلب (تطبيق توصيل)"], ["channel", "قناة البيع"], ["table", "رقم الترابيزة"], ["customer", "اسم العميل"], ["modifiers", "الإضافات"], ["notes", "الملاحظات"], ["time", "الوقت"], ["cashier", "الموظف"],
];

function Kitchen({ setup, save, readOnly, branchId, devices }: Props & { branchId: string; devices: React.ReactNode }) {
  const k = setup.kitchen;
  const [catOpen, setCatOpen] = useState(false);
  const [switchTo, setSwitchTo] = useState<"kds" | "print" | null>(null);
  // the branch's own menu categories (منيو منفصل لكل فرع)
  const { branches } = useSession();
  const main = mainBranchOf(branches);
  const cats = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data.filter(onMenuOf(branchId, main));
  // طابعات الطلبيات (Saqr 2026-11-25): only order printers; one already picked stays shown
  const picked = new Set([setup.kitchenDefaultPrinterId, ...Object.values(setup.categoryPrinters).flat()]);
  const kitchenPrinters = setup.printers.filter((p) => p.kind === "kitchen" || picked.has(p.id));
  const toggleCat = (catId: string, pid: string) => {
    const cur = setup.categoryPrinters[catId] ?? [];
    void save({ categoryPrinters: { ...setup.categoryPrinters, [catId]: cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid] } });
  };

  const setK = (p: Partial<KitchenTicketDesign>) => void save({ kitchen: { ...k, ...p } });
  const paper = setup.printers.find((p) => p.id === setup.kitchenDefaultPrinterId)?.paper ?? "80";
  return (
    <div className="grid gap-5">
      {/* نظام العمل في المطبخ أولاً، والإعدادات تحته حسبه (Saqr 2026-12-04 19:34) */}
      <Card className="grid gap-3 p-4">
        <CardHeader title="نظام العمل في المطبخ" subtitle={setup.kitchenPrint ? "نظام الطابعات: الطلبيات بتتطبع على طابعات الفئات، وشاشة المطبخ للعرض بس، وكل أوردر بيبقى جاهز لوحده لما وقته يخلص." : "شاشة KDS: الشيفات بيضغطوا «بدأ» و«جاهز» على شاشة المطبخ التفاعلية."} />
        <Segmented label="نظام العمل في المطبخ" value={setup.kitchenPrint ? "print" : "kds"} onChange={(v) => !readOnly && (v === "print") !== setup.kitchenPrint && setSwitchTo(v)} options={[{ value: "kds", label: "شاشة KDS", icon: <MonitorSmartphone /> }, { value: "print", label: "طابعات", icon: <Printer /> }]} />
      </Card>
      <Confirm open={!!switchTo} onClose={() => setSwitchTo(null)} confirmLabel="غيّر النظام" title={`تغيير نظام العمل في المطبخ لـ «${switchTo === "print" ? "طابعات" : "شاشة KDS"}»؟`}
        description={switchTo === "print" ? "الطلبيات هتتطبع على طابعات الفئات، وشاشة المطبخ هتبقى للعرض بس، وكل أوردر هيبقى جاهز لوحده لما وقته يخلص." : "الشيفات هيضغطوا «بدأ» و«جاهز» على شاشة المطبخ، وأجهزة شاشة المطبخ لازم تتسجل وتتوافق عليها، وطابعات المطبخ هتقف."}
        onConfirm={() => { if (switchTo) void save({ kitchenPrint: switchTo === "print" }); setSwitchTo(null); }} />
      {!setup.kitchenPrint ? devices : null}
      <Card className="grid gap-3 p-4">
        <CardHeader title="ترتيب الأصناف" subtitle="ترتيب الأصناف في طلبية المطبخ المطبوعة وفي شاشة المطبخ" />
        <Segmented label="ترتيب الأصناف" value={setup.kitchenSort ?? "entry"} onChange={(v) => !readOnly && (void save({ kitchenSort: v }), setCatOpen(v === "custom"))}
          options={[{ value: "entry", label: "زي ما الكاشير دخلها" }, { value: "category", label: "حسب فئة الصنف" }, { value: "custom", label: "ترتيب خاص" }]} />
        {setup.kitchenSort === "category" ? <p className="text-[13px] text-muted">الأصناف بتترتب بترتيب الفئات في المنيو (أول فئة فوق).</p> : null}
        {setup.kitchenSort === "custom" ? <CustomCatOrder cats={cats} order={setup.kitchenCatOrder ?? []} readOnly={readOnly} open={catOpen} setOpen={setCatOpen} onSave={(kitchenCatOrder) => void save({ kitchenCatOrder })} /> : null}
      </Card>
      <KitchenTimeEdit setup={setup} save={save} readOnly={readOnly} />
      {!setup.kitchenPrint ? <ReviewEdit setup={setup} save={save} readOnly={readOnly} /> : null}
      {setup.kitchenPrint ? <>
      <Card className="grid gap-3 p-4">
        <CardHeader title="طابعة المطبخ" />
        {(
          <>
            <Select label="طابعة المطبخ الافتراضية" value={setup.kitchenDefaultPrinterId ?? ""} disabled={readOnly} onChange={(e) => void save({ kitchenDefaultPrinterId: e.target.value || null })}
              options={[{ value: "", label: "بدون" }, ...kitchenPrinters.map((p) => ({ value: p.id, label: p.name }))]} />
            {!kitchenPrinters.length ? <p className="text-[13px] font-semibold text-warn">مفيش طابعات طلبيات: عرّفها بنوع (طلبيات) من تبويب الكاشير.</p> : null}
          </>
        )}
      </Card>

      <Card className="grid gap-3 p-4">
        <CardHeader title="طابعات فئات المنيو" subtitle="طلبيات المطبخ بتتطبع حسب فئة الصنف. كل فئة تقدر تطبع على أكتر من طابعة، والفئة اللي من غير طابعة بتطبع على طابعة المطبخ الافتراضية." />
        {!kitchenPrinters.length ? <p className="text-[13.5px] text-muted">عرّف طابعة نوعها (طلبيات) في طابعات النظام من تبويب الكاشير الأول.</p> : !cats.length ? <p className="text-[13.5px] text-muted">مفيش فئات في المنيو.</p> : (
          <div className="divide-y divide-line">
            {cats.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-2 py-2.5" data-cat-printers={c.id}>
                <p className="min-w-36 flex-1 text-[14.5px] font-semibold">{c.name.ar || c.name.en}</p>
                {kitchenPrinters.map((p) => {
                  const on = (setup.categoryPrinters[c.id] ?? []).includes(p.id);
                  return (
                    <button key={p.id} type="button" disabled={readOnly} onClick={() => toggleCat(c.id, p.id)}
                      className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13.5px] font-semibold", on ? "border-brass bg-brass/15 text-brass-text" : "border-line text-muted hover:text-ink")}>
                      {on ? <Check className="size-3.5" /> : null}{p.name}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="grid gap-3 p-4">
          <CardHeader title="شكل طلبية المطبخ" />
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
    <Input key={key} label={`${label} (${unit})`} type="number" inputMode="numeric" min={0} dir="ltr" className="num" defaultValue={String(t[key])} disabled={readOnly}
      onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); if (v !== t[key]) set({ [key]: v }); }} />
  );
  const ex = [1, 2, 3, 4, 5, 6].map((n) => `الأوردر ${n} = ${orderMinutes(n, 0, t)} د`).join("، ");
  return (
    <Card className="grid gap-3 p-4">
      <CardHeader title="حساب الوقت المتوقع للتجهيز" subtitle="الوقت بيظهر للكاشير فوق زر الإرسال، وفي نظام الطابعات الأوردر بيبقى جاهز لوحده لما وقته يخلص" />
      <div className="grid gap-3 sm:grid-cols-2">
        {num("وقت الأوردر العادي", "baseMin", "دقيقة")}
        {num("لحد كام أوردر في المطبخ", "baseOrders", "أوردر")}
        {num("زيادة لكل أوردر بعدهم", "perOrder", "دقيقة")}
        {num("زيادة لكل فئة مختلفة في الأوردر", "perCategory", "دقيقة")}
      </div>
      <p className="text-[13px] text-muted">مثال من غير زيادة الفئات: {ex}</p>
    </Card>
  );
}

/** مراجعة الطلبات المتأخرة (Saqr 2026-11-27): شاشة المطبخ التفاعلية بس */
function ReviewEdit({ setup, save, readOnly }: Props) {
  const v = setup.kitchenReviewMin ?? DEFAULT_REVIEW_MIN;
  return (
    <Card className="grid gap-3 p-4" data-review-card>
      <CardHeader title="مراجعة الطلبات المتأخرة" subtitle="الطلب اللي ما يتعملش جاهز بعد المدة دي من إرساله للمطبخ بيتحول لخانة «مراجعة» بعد «الباس»، وصاحب الصلاحية بيحدد عليه جاهز أو هدر أو خرج" />
      <Input label="الطلب يتحول للمراجعة بعد (دقيقة من الإرسال للمطبخ)" type="number" inputMode="numeric" min={0} dir="ltr" className="num" defaultValue={String(v)} disabled={readOnly}
        onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== v) void save({ kitchenReviewMin: n }); }} />
      <p className="text-[13px] text-muted">{v ? `دلوقتي: بعد ${v} دقيقة. ` : "المراجعة مقفولة. "}اكتب 0 عشان تقفل المراجعة. التقرير بيوصل لأصحاب صلاحية «مراجعة طلبات المطبخ المتأخرة» مع إنهاء اليوم.</p>
    </Card>
  );
}

function StationCard({ setup, save, readOnly }: Props) {
  const may = useMay();
  const db = useDb();
  const { staff } = useSession();
  const allowed = may("print.station", "view");
  return (
    <Card className="grid gap-3 p-4" data-station-card>
      <CardHeader title="محطة الطباعة" subtitle="جهاز واحد في المطعم (كمبيوتر ويندوز أو تابلت أندرويد) بيطبع طلبات كل الأجهزة (أندرويد، آيفون، ويندوز) على الطابعات بالـ IP" />
      <Switch checked={!!setup.stationOn} disabled={readOnly} onChange={(v) => void save({ stationOn: v })} label="تفعيل محطة الطباعة"
        description={setup.stationOn ? "الفواتير والستيكرات من أي جهاز بتروح للمحطة، وطلبيات المطبخ بتطلع منها على طابعات الفئات." : "مقفولة: كل جهاز بيطبع من المتصفح على الطابعة المتعرفة عليه."} />
      {allowed ? (
        <div className="grid gap-2 rounded-xl bg-surface-2 p-3 text-[13.5px]">
          <p className="font-semibold">تشغيل المحطة على جهاز الطباعة:</p>
          <StationSetup />
          <StationLink />
          {setup.stationOn ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {setup.printers.filter((p) => p.ip && p.kind !== "label").map((p) => (
                <Button key={p.id} size="sm" variant="outline" icon={<Printer />} onClick={() => void queuePrint(db, { printer: p, kind: "test", payload: {} }, staff?.id ?? null, setup)}>تجربة {p.name}</Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : <p className="text-[12.5px] text-muted">تنزيل البرنامج محتاج صلاحية (محطة الطباعة) من الأدوار.</p>}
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
