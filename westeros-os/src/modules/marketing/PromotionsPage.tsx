import { useMemo, useState, type ComponentType } from "react";
import { BadgePercent, BarChart3, Clock3, Copy, CopyPlus, KeyRound, Pencil, Plus, Ticket, Zap } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { Localized, Promotion } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { formatMoney, major } from "@/lib/money";
import { normalizeCode, referralCode, windowCheck, type PromoType } from "@/lib/promo";
import { OFFER_GROUP_LABEL, offerGroupOf, type DeliveryBearer, type OfferGroup } from "@/lib/promo/types";
import { Badge, Button, Dialog, EmptyState, Input, Segmented, Select, Switch, Table, useToast, type Column } from "@/ui";
import { LocalizedInput, MoneyInput, NumberInput } from "./ui";
import { Help } from "@/modules/cc/Help";
import { TargetPicker } from "./TargetPicker";
import { channelsOf } from "@/data/channels";
import { isoToLocalInput, localInputToIso } from "@/lib/localInput";

export const TYPE_LABEL: Record<PromoType, Localized> = {
  percent: { ar: "خصم ٪", en: "% off" },
  amount: { ar: "خصم مبلغ", en: "Amount off" },
  bogo: { ar: "اشتري واحصل", en: "Buy X get Y" },
  combo: { ar: "كومبو بسعر", en: "Combo price" },
  free_delivery: { ar: "عرض على التوصيل (مجاني أو بسعر ثابت)", en: "Delivery offer (free or fixed price)" },
  free_item: { ar: "صنف مجاني", en: "Free item" },
};
const DAYS: Localized[] = [
  { ar: "حد", en: "Sun" }, { ar: "اتنين", en: "Mon" }, { ar: "تلات", en: "Tue" }, { ar: "أربع", en: "Wed" }, { ar: "خميس", en: "Thu" }, { ar: "جمعة", en: "Fri" }, { ar: "سبت", en: "Sat" },
];

type Draft = Omit<Promotion, "id" | "restaurantId" | "createdAt" | "updatedAt"> & { id?: string };
const blank = (): Draft => ({
  name: { ar: "", en: "" }, description: { ar: "", en: "" }, kind: "coupon", type: "percent", code: "", value: 1000, maxDiscount: null, minSpend: null, target: null, bogo: { buyQty: 1, getQty: 1 },
  combo: { itemIds: [] }, window: null, channels: [], modes: [], firstOrderOnly: false, limits: { total: null, perCustomer: null }, stackable: false, priority: 10, active: true, uses: 0,
  createdBy: null, campaignId: null,
});

export function describePromo(p: Pick<Promotion, "type" | "value" | "minSpend" | "maxDiscount" | "bogo">, lang: "ar" | "en") {
  const m = (u: number) => formatMoney(u, { lang, compact: true });
  const L = (a: string, e: string) => (lang === "ar" ? a : e);
  const base =
    p.type === "percent" ? L(`${p.value / 100}٪ خصم`, `${p.value / 100}% off`)
    : p.type === "amount" ? L(`${m(p.value)} خصم`, `${m(p.value)} off`)
    : p.type === "bogo" ? L(`اشتري ${p.bogo?.buyQty ?? 1} وخد ${p.bogo?.getQty ?? 1} ${p.value >= 10_000 ? "مجانًا" : `بخصم ${p.value / 100}٪`}`, `Buy ${p.bogo?.buyQty ?? 1} get ${p.bogo?.getQty ?? 1} ${p.value >= 10_000 ? "free" : `${p.value / 100}% off`}`)
    : p.type === "combo" ? L(`كومبو بـ ${m(p.value)}`, `Combo for ${m(p.value)}`)
    : p.type === "free_delivery" ? (p.value ? L(`التوصيل بـ ${m(p.value)}`, `Delivery for ${m(p.value)}`) : L("توصيل مجاني", "Free delivery"))
    : L(`${p.value || 1} صنف مجاني`, `${p.value || 1} free item`);
  return [base, p.minSpend ? L(`فوق ${m(p.minSpend)}`, `over ${m(p.minSpend)}`) : null, p.maxDiscount ? L(`لحد ${m(p.maxDiscount)}`, `up to ${m(p.maxDiscount)}`) : null].filter(Boolean).join(" · ");
}

/** نسخ عرض (Saqr 2026-12-27): نفس الشروط باسم جديد، متوقف لحد ما تشغّله، من غير كود مشترك ولا استخدامات */
const copyOf = (p: Promotion): Draft => {
  const { id: _id, restaurantId: _r, createdAt: _c, updatedAt: _u, ...rest } = p;
  return { ...rest, name: { ar: `${p.name.ar} (نسخة)`, en: `${p.name.en} (copy)` }, code: p.code ? "" : null, uses: 0, active: false, createdBy: null, campaignId: null };
};

export type PromoDraft = Draft;
/**
 * `kind` keeps the page to one kind (العروض / الكوبونات in التسويق of the Cost Control app); `canEdit` replaces the
 * role check there (the tab's detailed permissions); `Extra` is drawn under the editor's form (هامش الربح بعد الخصم).
 */
export default function PromotionsPage({ kind, canEdit, Extra }: { kind?: "auto" | "coupon"; canEdit?: boolean; Extra?: ComponentType<{ draft: Draft }> } = {}) {
  const { L, lang, loc } = useT();
  const session = useSession();
  const can = (p: Parameters<typeof session.can>[0]) => canEdit ?? session.can(p);
  const promos = useLive("promotions", { orderBy: [{ field: "priority" }] }).data;
  const reds = useLive("promoRedemptions", { where: { status: "redeemed" } }).data;
  const codes = useLive("couponCodes").data;
  const [tab, setTab] = useState<"all" | "auto" | "coupon" | "off">("all");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [gen, setGen] = useState<Promotion | null>(null);
  const [report, setReport] = useState<Promotion | null>(null);
  const now = new Date();

  const rows = promos.filter((p) => (!kind || p.kind === kind) && (tab === "all" ? p.active : tab === "off" ? !p.active : p.active && p.kind === tab));
  const byPromo = useMemo(() => {
    const m = new Map<string, { n: number; disc: number; rev: number }>();
    for (const r of reds) {
      if (!r.promotionId) continue;
      const x = m.get(r.promotionId) ?? { n: 0, disc: 0, rev: 0 };
      x.n++;
      x.disc += r.discount + r.deliveryDiscount;
      x.rev += r.revenue;
      m.set(r.promotionId, x);
    }
    return m;
  }, [reds]);

  const cols: Column<Promotion>[] = [
    {
      key: "name",
      header: L("العرض", "Offer"),
      cell: (p) => (
        <span className="grid min-w-0 gap-0.5">
          <span className="flex items-center gap-2">
            {p.kind === "auto" ? <Zap className="size-4 shrink-0 text-brass" /> : <Ticket className="size-4 shrink-0 text-primary" />}
            <span className="truncate font-semibold">{loc(p.name)}</span>
          </span>
          <span className="truncate text-[12.5px] text-muted">{describePromo(p, lang)}</span>
        </span>
      ),
    },
    { key: "code", header: L("الكود", "Code"), cell: (p) => (p.code ? <span className="num rounded-lg bg-surface-3 px-2 py-0.5 font-semibold" dir="ltr">{p.code}</span> : p.kind === "coupon" ? <Badge size="sm">{L(`${codes.filter((c) => c.promotionId === p.id).length} كود شخصي`, `${codes.filter((c) => c.promotionId === p.id).length} unique`)}</Badge> : <Badge size="sm" tone="brass">{L("تلقائي", "Auto")}</Badge>) },
    {
      key: "when",
      header: L("الوقت", "When"),
      hideOnMobile: true,
      cell: (p) => {
        const w = windowCheck(p, now);
        return (
          <span className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
            {p.window?.from ? <span className="num inline-flex items-center gap-1"><Clock3 className="size-3.5" />{p.window.from}–{p.window.to}</span> : null}
            {p.window?.days?.length ? <span>{p.window.days.map((d) => DAYS[d][lang]).join("، ")}</span> : null}
            {w ? <Badge size="sm" tone={w === "expired" ? "danger" : "neutral"}>{w}</Badge> : <Badge size="sm" tone="ok" dot>{L("شغّال دلوقتي", "Live now")}</Badge>}
          </span>
        );
      },
    },
    { key: "group", header: L("التصنيف", "Group"), cell: (p) => <span className="text-[12.5px] font-semibold text-muted">{OFFER_GROUP_LABEL[offerGroupOf(p)]}</span> },
    { key: "uses", header: L("استخدام", "Uses"), align: "end", cell: (p) => <span className="num">{p.uses}{p.limits?.total ? <span className="text-muted">/{p.limits.total}</span> : null}</span> },
    { key: "disc", header: L("خصومات", "Discounts"), align: "end", hideOnMobile: true, cell: (p) => <span className="num text-muted">{formatMoney(byPromo.get(p.id)?.disc ?? 0, { lang, whole: true })}</span> },
    {
      key: "act",
      header: "",
      align: "end",
      cell: (p) =>
        can("marketing.manage") ? (
          <span className="flex justify-end gap-1">
            {p.kind === "coupon" ? (
              <Button size="sm" variant="ghost" icon={<KeyRound className="size-4" />} onClick={(e) => (e.stopPropagation(), setGen(p))}>
                {L("أكواد", "Codes")}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" icon={<BarChart3 className="size-4" />} onClick={(e) => (e.stopPropagation(), setReport(p))}>
              تقرير
            </Button>
            <Button size="sm" variant="ghost" icon={<CopyPlus className="size-4" />} onClick={(e) => (e.stopPropagation(), setEdit(copyOf(p)))}>
              نسخ
            </Button>
            <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={(e) => (e.stopPropagation(), setEdit({ ...p }))}>
              {L("تعديل", "Edit")}
            </Button>
          </span>
        ) : null,
    },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={L("فلتر", "Filter")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: L("الشغّال", "Active"), badge: promos.filter((p) => p.active && (!kind || p.kind === kind)).length },
            ...(kind ? [] : [{ value: "auto" as const, label: L("تلقائي", "Automatic") }, { value: "coupon" as const, label: L("كوبونات", "Coupons") }]),
            { value: "off", label: L("متوقف", "Paused") },
          ]}
        />
        <div className="flex-1" />
        {can("marketing.manage") ? (
          <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ ...blank(), ...(kind ? { kind } : {}) })}>
            {kind === "coupon" ? L("كوبون جديد", "New coupon") : L("عرض جديد", "New offer")}
          </Button>
        ) : null}
      </div>
      <p className="text-[13px] text-muted">{L("كل الخصومات بتتحسب على الأصناف قبل الضريبة والخدمة. العروض اللي «مابتتجمعش» بتشتغل لوحدها — النظام بيختار الأوفر للزبون.", "Every discount is applied to the lines before VAT and service. Non-combinable offers apply alone — the engine picks whichever saves the guest more.")}</p>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-sf-sm">
        <Table columns={cols} rows={rows} rowKey={(p) => p.id} onRowClick={can("marketing.manage") ? (p) => setEdit({ ...p }) : undefined} caption={L("العروض", "Offers")} empty={<EmptyState compact icon={<BadgePercent />} title={L("مفيش عروض هنا", "No offers here")} />} />
      </div>
      <PromoEditor draft={edit} onClose={() => setEdit(null)} Extra={Extra} />
      <CodesDialog promo={gen} onClose={() => setGen(null)} />
      <OfferReport promo={report} onClose={() => setReport(null)} />
    </div>
  );
}

function PromoEditor({ draft, onClose, Extra }: { draft: Draft | null; onClose: () => void; Extra?: ComponentType<{ draft: Draft }> }) {
  const { L, lang, loc } = useT();
  const db = useDb();
  const { toast } = useToast();
  const menu = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const cats = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data;
  const segments = useLive("segments").data;
  const program = useLive("loyaltyPrograms").data[0];
  const salesChannels = channelsOf(useLive("settings").data[0] ?? null);
  const [d, setD] = useState<Draft | null>(draft);
  const [lastDraft, setLastDraft] = useState(draft);
  if (draft !== lastDraft) {
    setLastDraft(draft);
    setD(draft);
  }
  // قفل العرض قبل الحفظ بيسأل: حفظ ولا إلغاء التعديلات (Saqr 2026-12-27)
  const [ask, setAsk] = useState(false);
  if (!d) return <Dialog open={false} onClose={onClose} />;
  const changed = JSON.stringify(d) !== JSON.stringify(draft);
  const close = () => (changed ? setAsk(true) : onClose());
  const set = (x: Partial<Draft>) => setD({ ...d, ...x });
  const target = d.target ?? { itemIds: [], categoryIds: [] };
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const save = async () => {
    const row = { ...d, code: d.kind === "coupon" && d.code ? normalizeCode(d.code) : null, target: target.itemIds.length || target.categoryIds.length ? target : null };
    const { id, ...rest } = row;
    if (id) await db.update("promotions", id, rest);
    else await db.insert("promotions", { ...rest, createdBy: db.actorId });
    await db.audit(id ? "promo.edit" : "promo.create", "promotions", id ?? null, { name: d.name.ar });
    toast({ title: L("العرض اتحفظ", "Offer saved"), tone: "success" });
    onClose();
  };
  // شرح كل خانة في «؟» (Saqr 2026-12-20)
  const hl = (t: string, help: string) => <span className="inline-flex items-center gap-1">{t}<Help>{help}</Help></span>;
  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" aria-pressed={on} onClick={onClick} className={`h-8 rounded-full border px-2.5 text-[12.5px] font-semibold ${on ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-surface-2"}`}>
      {label}
    </button>
  );
  return (
    <>
    <Dialog open={ask} onClose={() => setAsk(false)} size="sm" title={L("عندك تعديلات مش محفوظة", "Unsaved changes")}
      footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => { setAsk(false); onClose(); }}>{L("إلغاء التعديلات", "Discard")}</Button><Button disabled={!d.name.ar.trim()} onClick={() => { setAsk(false); void save(); }}>{L("حفظ التعديلات", "Save changes")}</Button></div>}>
      <p className="text-[14px] text-muted">{L("التعديلات على العرض لسه ما اتحفظتش.", "The offer changes are not saved yet.")}</p>
    </Dialog>
    <Dialog
      open={!!draft}
      onClose={close}
      size="xl"
      title={d.id ? L("تعديل العرض", "Edit offer") : L("عرض جديد", "New offer")}
      description={describePromo(d, lang)}
      footer={
        <div className="flex w-full flex-wrap items-center gap-3">
          <Switch checked={d.active} onChange={(v) => set({ active: v })} label={L("شغّال", "Active")} />
          <div className="flex-1" />
          <Button size="lg" onClick={save} disabled={!d.name.ar.trim()}>{L("احفظ العرض", "Save offer")}</Button>
        </div>
      }
    >
      <div className="grid gap-5 pb-1 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <LocalizedInput label={hl(L("اسم العرض", "Offer name"), L("الاسم اللي بيظهر للكاشير وعلى الفاتورة وفي التقارير.", "Shown to the cashier, on the bill and in reports."))} value={d.name} onChange={(v) => set({ name: v })} />
          <span className="-mb-2 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">{L("النوع", "Kind")}<Help>{L("كوبون بكود: الخصم بينزل لما الزبون يقول أو يكتب الكود. عرض تلقائي: بيتطبق لوحده على الشيك أول ما شروطه تتحقق.", "Coupon: applies when the code is entered. Automatic: applies by itself when its conditions hold.")}</Help></span>
          <Segmented block label={L("النوع", "Kind")} value={d.kind} onChange={(k) => set({ kind: k })} options={[{ value: "coupon", label: L("كوبون بكود", "Coupon code"), icon: <Ticket /> }, { value: "auto", label: L("عرض تلقائي", "Automatic"), icon: <Zap /> }]} />
          <Select label={hl(L("التصنيف", "Group"), L("بيحدد العرض يظهر في أنهي قائمة في السيستم: تسويق (العروض العادية)، ولاء (مكافآت النقاط ومزايا المستويات)، تعويضات (كوبونات تعويض الزبون من التقييمات)، موظفين (مكافآت الموظفين).", "Where the offer can be picked: marketing, loyalty rewards, make-good coupons, staff rewards."))} value={offerGroupOf(d)} onChange={(e) => set({ limits: { ...d.limits, group: e.target.value as OfferGroup } })} options={(Object.keys(OFFER_GROUP_LABEL) as OfferGroup[]).map((g) => ({ value: g, label: OFFER_GROUP_LABEL[g] }))} />
          {d.kind === "coupon" ? <Input label={hl(L("الكود المشترك (سيبه فاضي للأكواد الشخصية)", "Shared code (leave empty for unique codes)"), L("كود واحد لكل الناس، مثلاً SAVE15. لو سبته فاضي تقدر تطلع كود مختلف لكل زبون من زرار الأكواد.", "One code for everyone. Leave empty to generate a unique code per customer."))} dir="ltr" value={d.code ?? ""} onChange={(e) => set({ code: e.target.value.toUpperCase() })} placeholder="SAVE15" /> : null}
          <Select label={hl(L("نوع الخصم", "Discount type"), L("نسبة من السعر، أو مبلغ ثابت، أو اشتري وخد، أو صنف مجاني، أو كومبو بسعر ثابت، أو توصيل مجاني.", "Percent, fixed amount, buy X get Y, free item, combo price or free delivery."))} value={d.type} onChange={(e) => set({ type: e.target.value as PromoType, value: e.target.value === "percent" ? 1000 : e.target.value === "bogo" ? 10_000 : e.target.value === "free_item" ? 1 : e.target.value === "free_delivery" ? 0 : major(50) })} options={(Object.keys(TYPE_LABEL) as PromoType[]).map((t) => ({ value: t, label: loc(TYPE_LABEL[t]) }))} />
          <div className="grid gap-3 sm:grid-cols-2">
            {d.type === "percent" ? <NumberInput label={hl(L("النسبة", "Percent"), L("نسبة الخصم من قيمة الأصناف اللي عليها العرض (أو الشيك كله لو مااخترتش أصناف).", "Percent off the targeted items, or the whole bill."))} value={d.value / 100} suffix="%" onChange={(n) => set({ value: Math.round(n * 100) })} /> : null}
            {d.type === "amount" || d.type === "combo" ? <MoneyInput label={hl(d.type === "combo" ? L("سعر الكومبو", "Combo price") : L("المبلغ", "Amount"), d.type === "combo" ? L("السعر اللي الزبون بيدفعه لأصناف الكومبو مع بعض.", "What the combo items cost together.") : L("المبلغ اللي بيتخصم من الأصناف المختارة أو من الشيك.", "Amount taken off."))} value={d.value} onChange={(u) => set({ value: u })} /> : null}
            {d.type === "bogo" ? (
              <>
                <NumberInput label={hl(L("اشتري", "Buy"), L("عدد القطع اللي الزبون لازم يشتريها من الأصناف المختارة.", "Units the guest must buy."))} value={d.bogo?.buyQty ?? 1} onChange={(n) => set({ bogo: { ...(d.bogo ?? { getQty: 1 }), buyQty: Math.max(1, Math.round(n)) } })} />
                <NumberInput label={hl(L("وخد", "Get"), L("عدد القطع اللي بياخدها بالخصم أو مجاناً.", "Units the guest gets discounted or free."))} value={d.bogo?.getQty ?? 1} onChange={(n) => set({ bogo: { ...(d.bogo ?? { buyQty: 1 }), getQty: Math.max(1, Math.round(n)) } })} />
                <NumberInput label={hl(L("خصم على اللي بياخده", "Off the reward units"), L("١٠٠٪ يعني القطع دي مجاناً، ٥٠٪ يعني بنص السعر.", "100% = free, 50% = half price."))} value={d.value / 100} suffix="%" onChange={(n) => set({ value: Math.round(n * 100) })} hint={L("١٠٠٪ = مجانًا", "100% = free")} />
              </>
            ) : null}
            {d.type === "free_delivery" ? (
              <>
                <MoneyInput label={hl(L("الزبون بيدفع للتوصيل", "Guest pays for delivery"), L("صفر = توصيل مجاني. أي مبلغ = التوصيل بسعر ثابت، والفرق عن رسوم المنطقة هو الخصم.", "0 = free delivery. Any amount = a fixed delivery price; the gap to the area fee is the discount."))} value={d.value} hint={L("٠ = مجاني", "0 = free")} onChange={(u) => set({ value: u })} />
                <Select label={hl(L("مين بيتحمّل الخصم", "Who bears the discount"), L("المطعم: المندوب أو شركة التوصيل ياخدوا رسوم المنطقة كاملة والفرق يتسجل مصروف تسويق. المندوب: نصيبه من الرسوم بعد الخصم. بالنص: كل واحد نص الخصم.", "Restaurant: the driver gets the full area fee and the gap is a marketing expense. Driver: his share of the reduced fee. Half: split."))} value={d.limits?.deliveryBy ?? "restaurant"} onChange={(e) => set({ limits: { ...d.limits, deliveryBy: e.target.value as DeliveryBearer } })} options={[{ value: "restaurant", label: L("المطعم (المندوب ياخد رسومه كاملة)", "Restaurant (driver gets the full fee)") }, { value: "driver", label: L("المندوب", "Driver") }, { value: "half", label: L("بالنص", "Half each") }]} />
              </>
            ) : null}
            {d.type === "free_item" ? <NumberInput label={hl(L("عدد الأصناف المجانية", "Free units"), L("كام قطعة مجانية من الأصناف المختارة.", "How many free units of the chosen items."))} value={d.value || 1} onChange={(n) => set({ value: Math.max(1, Math.round(n)) })} /> : null}
            <MoneyInput label={hl(L("أقل طلب", "Minimum spend"), L("العرض مايشتغلش غير لما الشيك كله يوصل للمبلغ ده (قبل الضريبة). صفر = من غير حد أدنى.", "The whole bill must reach this (pre-tax). 0 = no minimum."))} value={d.minSpend ?? 0} onChange={(u) => set({ minSpend: u || null })} />
            {d.type === "percent" ? <MoneyInput label={hl(L("أقصى خصم", "Max discount"), L("أكبر خصم ممكن في المرة الواحدة، مفيد مع النسبة. صفر = من غير سقف.", "Cap per use. 0 = no cap."))} value={d.maxDiscount ?? 0} onChange={(u) => set({ maxDiscount: u || null })} /> : null}
            <NumberInput label={hl(L("حد الاستخدام الكلي", "Total uses limit"), L("بعد العدد ده من الاستخدامات العرض بيقف لوحده.", "The offer stops after this many uses."))} value={d.limits?.total ?? 0} hint={L("٠ = مفتوح", "0 = unlimited")} onChange={(n) => set({ limits: { ...d.limits, total: n ? Math.round(n) : null } })} />
            <NumberInput label={hl(L("لكل زبون", "Per customer"), L("كام مرة الزبون الواحد يستفيد. لازم الزبون يكون متسجل على الشيك.", "Uses per guest; the guest must be on the bill."))} value={d.limits?.perCustomer ?? 0} hint={L("٠ = مفتوح", "0 = unlimited")} onChange={(n) => set({ limits: { ...d.limits, perCustomer: n ? Math.round(n) : null } })} />
            <MoneyInput label={hl("ميزانية الشهر", "أقصى خصومات للعرض ده في الشهر. لما خصومات الشهر توصلها العرض بيقف لوحده لحد أول الشهر الجاي. صفر = من غير ميزانية.")} value={d.limits?.monthBudget ?? 0} onChange={(u) => set({ limits: { ...d.limits, monthBudget: u || null } })} />
            <NumberInput label={hl(L("الأولوية", "Priority"), L("لو في أكتر من عرض على نفس الشيك، الرقم الأقل بيتطبق الأول.", "Lower numbers apply first."))} value={d.priority} hint={L("الأقل يتطبق الأول", "lower applies first")} onChange={(n) => set({ priority: Math.round(n) })} />
          </div>
          {Extra ? <Extra draft={{ ...d, target: target.itemIds.length || target.categoryIds.length ? target : null }} /> : null}
          <div className="grid gap-1 rounded-2xl bg-surface-2 px-4 py-2">
            <Switch checked={d.stackable} onChange={(v) => set({ stackable: v })} label={hl(L("يتجمع مع عروض تانية", "Combines with other offers"), L("لو مقفول، العرض ده مابيتطبقش مع عرض تاني على نفس الشيك.", "Off = never together with another offer."))} />
            <Switch checked={!!d.firstOrderOnly} onChange={(v) => set({ firstOrderOnly: v })} label={hl(L("لأول طلب بس", "First order only"), L("للزبون اللي بيطلب لأول مرة بس (لازم يكون متسجل على الشيك).", "First order of a guest only."))} />
          </div>
        </div>

        <div className="grid content-start gap-4">
          {d.type === "combo" ? (
            <div className="grid gap-2">
              <span className="text-[13px] font-semibold text-ink-2">{L("أصناف الكومبو (واحد من كل صنف)", "Combo items (one of each)")}</span>
              <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto thin-scrollbar">{menu.map((m) => chip((d.combo?.itemIds ?? []).includes(m.id), loc(m.name), () => set({ combo: { itemIds: toggle(d.combo?.itemIds ?? [], m.id) } })))}</div>
            </div>
          ) : d.type !== "free_delivery" ? (
            <div className="grid gap-2">
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">{L("على أقسام / أصناف (فاضي = الشيك كله)", "On categories / items (empty = whole bill)")}<Help>{L("الخصم بينزل على الفئات أو الأصناف المختارة بس. اختار فئة كاملة أو افتحها واختار أصناف منها، أو دوّر بالاسم. فاضي = على الشيك كله.", "Pick whole categories or single items, or search. Empty = the whole bill.")}</Help></span>
              <TargetPicker cats={cats} items={menu} value={target} onChange={(t) => set({ target: t })} />
            </div>
          ) : null}
          <div className="grid gap-2">
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">{L("الوقت", "Schedule")}<Help>{L("من ولحد: أول وآخر يوم للعرض. الساعات: كل يوم في الوقت ده بس (هابي آور). الأيام: أيام الأسبوع. فاضي = طول الوقت.", "Dates, daily hours and weekdays. Empty = always.")}</Help></span>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input type="datetime-local" label={L("من", "Starts")} value={isoToLocalInput(d.window?.startsAt)} onChange={(e) => set({ window: { ...d.window, startsAt: localInputToIso(e.target.value) } })} />
              <Input type="datetime-local" label={L("لحد", "Ends")} value={isoToLocalInput(d.window?.endsAt)} onChange={(e) => set({ window: { ...d.window, endsAt: localInputToIso(e.target.value) } })} />
              <Input type="time" label={L("كل يوم من الساعة", "Daily from")} value={d.window?.from ?? ""} onChange={(e) => set({ window: { ...d.window, from: e.target.value || null } })} hint={L("هابي آور", "Happy hour")} />
              <Input type="time" label={L("للساعة", "to")} value={d.window?.to ?? ""} onChange={(e) => set({ window: { ...d.window, to: e.target.value || null } })} />
            </div>
            <div className="flex flex-wrap gap-1.5">{DAYS.map((x, i) => chip(!!d.window?.days?.includes(i), x[lang], () => set({ window: { ...d.window, days: toggle((d.window?.days ?? []).map(String), String(i)).map(Number) } })))}</div>
          </div>
          <div className="grid gap-2">
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">{L("فين (فاضي = كله)", "Where (empty = everywhere)")}<Help>{L("الكاشير أو منيو QR أو الطلب أونلاين، ونوع الطلب (صالة، تيك أواي، دليفري). فاضي = في كل مكان.", "Where and which order types. Empty = everywhere.")}</Help></span>
            <div className="flex flex-wrap gap-1.5">
              {/* قنوات البيع المعرّفة بس، والموقع واحد منها (Saqr 2026-12-22) */}
              {salesChannels.map((c) => {
                const sc = d.limits?.salesChannels ?? [];
                return chip(sc.includes(c.id), c.name, () => set({ limits: { ...d.limits, salesChannels: toggle(sc, c.id) } }));
              })}
              {/* عروض قديمة اتحددت بالطريقة القديمة: بتفضل ظاهرة لحد ما تتشال */}
              {(d.channels.length || d.modes?.length) ? (
                <button type="button" onClick={() => set({ channels: [], modes: [] })} className="h-9 rounded-full border border-warn/50 bg-warn-soft px-3 text-[12.5px] font-semibold text-warn">
                  {L("قديم", "Old")}: {[...d.channels.map((c) => (c === "pos" ? "الكاشير" : c === "qr" ? "QR" : "أونلاين")), ...(d.modes ?? []).map((m) => (m === "dine_in" ? "صالة" : m === "takeaway" ? "تيك أواي" : "دليفري"))].join("، ")} ✕
                </button>
              ) : null}
            </div>
          </div>
          <div className="grid gap-2">
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">{L("لمين (فاضي = الكل)", "Who (empty = everyone)")}<Help>{L("شرائح زباين معينة أو مستويات الولاء (برونزي، فضي…). فاضي = كل الزباين.", "Customer segments or loyalty tiers. Empty = everyone.")}</Help></span>
            <div className="flex flex-wrap gap-1.5">
              {segments.map((s) => chip(!!d.segmentIds?.includes(s.id), loc(s.name), () => set({ segmentIds: toggle(d.segmentIds ?? [], s.id) })))}
              {(program?.tiers ?? []).map((t) => chip(!!d.tierIds?.includes(t.id), `👑 ${loc(t.name)}`, () => set({ tierIds: toggle(d.tierIds ?? [], t.id) })))}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
    </>
  );
}

function CodesDialog({ promo, onClose }: { promo: Promotion | null; onClose: () => void }) {
  const { L, loc } = useT();
  const db = useDb();
  const { toast } = useToast();
  const codes = useLive("couponCodes", { where: { promotionId: promo?.id ?? "-" } }, { enabled: !!promo }).data;
  const [n, setN] = useState(20);
  const [prefix, setPrefix] = useState("SUF");
  const make = async () => {
    if (!promo) return;
    const stamp = Date.now().toString(36);
    for (let i = 0; i < n; i++) await db.insert("couponCodes", { promotionId: promo.id, code: referralCode(`${promo.id}:${stamp}:${i}`, prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "CP"), customerId: null, campaignId: null, usedAt: null, checkId: null, expiresAt: promo.window?.endsAt ?? null });
    toast({ title: L(`اتعمل ${n} كود`, `${n} codes created`), tone: "success" });
  };
  const used = codes.filter((c) => c.usedAt).length;
  return (
    <Dialog open={!!promo} onClose={onClose} size="lg" title={L("أكواد شخصية (استخدام مرة واحدة)", "Unique single-use codes")} description={promo ? loc(promo.name) : ""}>
      <div className="grid gap-4 pb-1">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <NumberInput label={L("العدد", "How many")} value={n} onChange={(x) => setN(Math.min(500, Math.max(1, Math.round(x))))} />
          <Input label={L("بادئة", "Prefix")} dir="ltr" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          <Button onClick={make}>{L("اعمل أكواد", "Generate")}</Button>
        </div>
        <div className="flex items-center gap-2 text-[13px]">
          <Badge>{L(`${codes.length} كود`, `${codes.length} codes`)}</Badge>
          <Badge tone="ok">{L(`${used} اتستخدم`, `${used} used`)}</Badge>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard?.writeText(codes.filter((c) => !c.usedAt).map((c) => c.code).join("\n"))}>
            {L("انسخ المتاح", "Copy unused")}
          </Button>
        </div>
        <ul className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto text-[13px] sm:grid-cols-3 thin-scrollbar">
          {codes.map((c) => (
            <li key={c.id} className={`num rounded-lg border px-2 py-1 ${c.usedAt ? "border-line text-faint line-through" : "border-line"}`} dir="ltr">
              {c.code}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

/** تقرير العرض (Saqr 2026-12-27): الاستخدام والخصومات والمبيعات والزباين، الشهر ده مقابل الميزانية، وحسب القناة والشهر */
function OfferReport({ promo, onClose }: { promo: Promotion | null; onClose: () => void }) {
  const { lang, loc } = useT();
  const reds = useLive("promoRedemptions", { where: { promotionId: promo?.id ?? "-", status: "redeemed" } }).data;
  const codes = useLive("couponCodes", { where: { promotionId: promo?.id ?? "-" } }).data;
  if (!promo) return <Dialog open={false} onClose={onClose} />;
  const m = (u: number) => formatMoney(u, { lang, whole: true });
  const m0 = new Date();
  m0.setDate(1);
  m0.setHours(0, 0, 0, 0);
  const disc = (r: (typeof reds)[number]) => r.discount + r.deliveryDiscount;
  const sum = (xs: typeof reds, f: (r: (typeof reds)[number]) => number) => xs.reduce((a, r) => a + f(r), 0);
  const month = reds.filter((r) => Date.parse(r.at) >= m0.getTime());
  const budget = promo.limits?.monthBudget ?? 0;
  const guests = new Set(reds.map((r) => r.customerId).filter(Boolean)).size;
  const CH: Record<string, string> = { pos: "الكاشير", qr: "QR الترابيزة", online: "الموقع" };
  const byCh = Object.entries(reds.reduce<Record<string, typeof reds>>((a, r) => ((a[r.channel] ??= []).push(r), a), {}));
  const byMonth = Object.entries(reds.reduce<Record<string, typeof reds>>((a, r) => ((a[r.at.slice(0, 7)] ??= []).push(r), a), {})).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
  const tile = (label: string, value: string, sub?: string) => (
    <div className="grid gap-0.5 rounded-2xl border border-line bg-surface-2/50 p-3">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="num text-[18px] font-bold">{value}</span>
      {sub ? <span className="text-[12px] text-muted">{sub}</span> : null}
    </div>
  );
  return (
    <Dialog open onClose={onClose} size="lg" title={`تقرير: ${loc(promo.name)}`} description={`${describePromo(promo, lang)} · ${OFFER_GROUP_LABEL[offerGroupOf(promo)]}${promo.active ? "" : " · متوقف"}`}>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tile("مرات الاستخدام", String(reds.length), promo.limits?.total ? `من ${promo.limits.total}` : undefined)}
          {tile("إجمالي الخصومات", m(sum(reds, disc)))}
          {tile("مبيعات الفواتير", m(sum(reds, (r) => r.revenue)), reds.length ? `متوسط الفاتورة ${m(sum(reds, (r) => r.revenue) / reds.length)}` : undefined)}
          {tile("زباين استفادوا", String(guests), codes.length ? `${codes.filter((c) => c.usedAt).length} من ${codes.length} كود شخصي اتستخدم` : undefined)}
        </div>
        <div className="grid gap-2 rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">الشهر ده</span>
            <span className="num text-[13px] text-muted">{month.length} استخدام · خصومات {m(sum(month, disc))}{budget ? ` من ميزانية ${m(budget)}` : ""}</span>
          </div>
          {budget ? (
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
              <div className={`h-full rounded-full ${sum(month, disc) >= budget ? "bg-danger" : "bg-primary"}`} style={{ width: `${Math.min(100, (sum(month, disc) / budget) * 100)}%` }} />
            </div>
          ) : <span className="text-[12.5px] text-muted">مفيش ميزانية شهرية (تقدر تحطها من تعديل العرض)</span>}
          {budget && sum(month, disc) >= budget ? <span className="text-[12.5px] font-semibold text-danger">الميزانية خلصت: العرض واقف لحد أول الشهر الجاي</span> : null}
        </div>
        {reds.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 rounded-2xl border border-line p-3">
              <span className="font-semibold">حسب القناة</span>
              {byCh.map(([ch, xs]) => <div key={ch} className="flex justify-between text-[13px]"><span>{CH[ch] ?? ch}</span><span className="num text-muted">{xs.length} · {m(sum(xs, disc))}</span></div>)}
            </div>
            <div className="grid gap-1.5 rounded-2xl border border-line p-3">
              <span className="font-semibold">آخر الشهور</span>
              {byMonth.map(([k, xs]) => <div key={k} className="flex justify-between text-[13px]"><span className="num">{k}</span><span className="num text-muted">{xs.length} · {m(sum(xs, disc))} · مبيعات {m(sum(xs, (r) => r.revenue))}</span></div>)}
            </div>
          </div>
        ) : <EmptyState compact icon={<BarChart3 />} title="العرض لسه ما اتستخدمش" />}
      </div>
    </Dialog>
  );
}
