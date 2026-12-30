import { useEffect, useMemo, useState } from "react";
import { useDrafts } from "@/modules/cc/Drafts";
import { CalendarClock, Coins, Crown, Dices, Gift, Plus, Save, Stamp, Store, Trash2, Trophy, UserPlus, Wallet } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { LoyaltyProgram } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { formatMoney, major, sumUnits } from "@/lib/money";
import { DEFAULT_PRIZES, EXTRA_KEYS, pointsFor, type ClubGame, type GamePrize, type LoyaltyExtras, type PointsBoost, type Reward, type StampCard, type Tier, type TierBasis } from "@/lib/promo";
import { channelsOf } from "@/data/channels";
import { listsOf } from "@/modules/cc/lib";
import { Badge, Button, IconButton, Input, Segmented, Select, Switch, SwitchTrack, useToast } from "@/ui";
import { DEFAULT_RULES } from "./ops";
import { OFFER_GROUP_LABEL, offerGroupOf } from "@/lib/promo/types";
import { LocalizedInput, MoneyInput, NumberInput, Section, TierBadge } from "./ui";

/** `canEdit` replaces the role check (التسويق in the Cost Control app); `noStamps` hides كروت الأختام (Saqr chose points) */
export default function LoyaltyPage({ canEdit, noStamps }: { canEdit?: boolean; noStamps?: boolean } = {}) {
  const { L, lang, loc } = useT();
  const db = useDb();
  const session = useSession();
  const can = (x: Parameters<typeof session.can>[0]) => canEdit ?? session.can(x);
  const { toast } = useToast();
  const row = useLive("loyaltyPrograms").data[0] ?? null;
  const mfg = useLive("mfgSettings").data[0] ?? null;
  // إضافات الولاء محفوظة في الثوابت (مالهاش عمود في جدول البرنامج)
  const saved = row ? { ...row, ...(mfg?.lists?.loyaltyX ?? {}) } : null;
  const customers = useLive("customers").data;
  const menu = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  // مكافآت الولاء بتختار من عروض «ولاء» (كوبون من غير كود، عشان ما تنزلش تلقائي على الكل) — Saqr 2026-12-27
  const allOffers = useLive("promotions").data;
  const loyaltyOffers = allOffers.filter((o) => o.active && o.kind === "coupon" && !o.code && offerGroupOf(o) === "loyalty").map((o) => ({ value: o.id, label: loc(o.name) }));
  // هدية الترشيح: كوبون من غير كود مشترك، تصنيف ولاء أو تسويق (Saqr 2026-12-27)
  const referralOffers = allOffers.filter((o) => (o.active || o.id === saved?.referralPromotionId) && o.kind === "coupon" && !o.code && ["loyalty", "marketing"].includes(offerGroupOf(o))).map((o) => ({ value: o.id, label: `${loc(o.name)} (${OFFER_GROUP_LABEL[offerGroupOf(o)]})` }));
  const cats = useLive("menuCategories", { orderBy: [{ field: "sort" }] }).data;
  const salesChannels = channelsOf(useLive("settings").data[0]);
  const [local, setP] = useState<Omit<LoyaltyProgram, "id" | "restaurantId" | "createdAt" | "updatedAt"> | null>(null);
  // جوه صفحة فيها «حفظ التعديلات» (التسويق ← الولاء): كل تعديل بيروح المسودة على طول وما بيتنقلش قبل الحفظ (Saqr 2026-12-27)
  const drafts = useDrafts();
  const live = drafts && row && saved ? (saved as unknown as NonNullable<typeof local>) : null;
  const p = live ?? local;
  useEffect(() => {
    if (!p) setP(saved ? { ...saved } : { ...DEFAULT_RULES, name: { ar: "نادي الولاء", en: "Loyalty club" }, referralPromotionId: null, referralMonthlyCap: 10, terms: { ar: "", en: "" } });
  }, [row, mfg?.lists?.loyaltyX]); // eslint-disable-line react-hooks/exhaustive-deps
  const editable = can("marketing.manage");
  const liability = useMemo(() => sumUnits(customers.map((c) => c.loyaltyPoints)) * (p?.pointValue ?? 0), [customers, p?.pointValue]);
  if (!p) return null;
  const split = (all: typeof p) => {
    const base: Record<string, unknown> = { ...all };
    const extras: Record<string, unknown> = {};
    for (const k of EXTRA_KEYS) {
      extras[k] = base[k];
      delete base[k];
    }
    for (const k of ["id", "restaurantId", "createdAt", "updatedAt"]) delete base[k];
    return { base, extras };
  };
  const set = (x: Partial<typeof p>) => {
    if (!live || !row) return setP({ ...p, ...x });
    const { base, extras } = split({ ...p, ...x });
    void db.update("loyaltyPrograms", row.id, base as typeof p);
    if (mfg) void db.update("mfgSettings", mfg.id, { lists: { ...listsOf(mfg), loyaltyX: extras as LoyaltyExtras } });
  };
  const backPct = p.earnSpend ? ((p.earnPoints * p.pointValue) / p.earnSpend) * 100 : 0;

  const basis: TierBasis = p.tierBasis ?? "points";
  const months = p.tierMonths ?? 6;
  const boosts = p.boosts ?? [];
  const setBoost = (i: number, x: Partial<PointsBoost>) => set({ boosts: boosts.map((b, j) => (j === i ? { ...b, ...x } : b)) });
  const DAYS = ["أحد", "اتنين", "تلات", "أربع", "خميس", "جمعة", "سبت"];
  const challenge = p.challenge ?? { on: false, visits: 4, points: 200 };
  const earnCh = p.earnSalesChannels ?? [];

  const save = async () => {
    const { base, extras } = split(p);
    if (row) await db.update("loyaltyPrograms", row.id, base as typeof p);
    else await db.insert("loyaltyPrograms", base as typeof p);
    if (mfg) await db.update("mfgSettings", mfg.id, { lists: { ...listsOf(mfg), loyaltyX: extras as LoyaltyExtras } });
    await db.audit("loyalty.settings", "loyaltyPrograms", saved?.id ?? null, {});
    toast({ title: L("إعدادات الولاء اتحفظت", "Loyalty settings saved"), tone: "success" });
  };
  const tierRow = (t: Tier, i: number) => (
    <li key={t.id} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-[auto_minmax(0,1.2fr)_repeat(2,minmax(0,0.7fr))_auto] sm:items-end">
      <input type="color" aria-label={L("اللون", "Colour")} value={t.color} onChange={(e) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })} className="h-11 w-12 cursor-pointer rounded-xl border border-line bg-surface p-1" />
      <LocalizedInput label={L("الاسم", "Name")} value={t.name} onChange={(v) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, name: v } : x)) })} />
      {basis === "spend" ? (
        <MoneyInput label={`من مصروف (آخر ${months} شهر)`} value={t.minPoints} onChange={(u) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, minPoints: u } : x)) })} />
      ) : (
        <NumberInput label={basis === "visits" ? `من عدد زيارات (آخر ${months} شهر)` : L("من نقطة (تراكمي)", "From (lifetime pts)")} value={t.minPoints} onChange={(n) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, minPoints: Math.round(n) } : x)) })} />
      )}
      <NumberInput label={L("مضاعف النقاط", "Multiplier")} step={0.05} value={t.multiplier / 10_000} suffix="×" onChange={(n) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, multiplier: Math.round(n * 10_000) } : x)) })} />
      <IconButton label={L("امسح المستوى", "Remove tier")} onClick={() => set({ tiers: p.tiers.filter((_, j) => j !== i) })} disabled={p.tiers.length <= 1}>
        <Trash2 />
      </IconButton>
      <div className="grid gap-3 sm:col-span-5 sm:grid-cols-2 sm:items-end">
        <Switch checked={!!t.freeDelivery} onChange={(v) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, freeDelivery: v } : x)) })} label="توصيل مجاني" description="رسوم التوصيل بتتشال عن طلبات الزبون" />
        {t.monthlyOfferId ? <span /> : <Select label="صنف مجاني كل شهر" value={t.monthlyItemId ?? ""} onChange={(e) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, monthlyItemId: e.target.value || null } : x)) })} options={[{ value: "", label: "من غير" }, ...menu.map((m) => ({ value: m.id, label: loc(m.name) }))]} />}
        <Select label="عرض شغّال طول ما هو في المستوى (من العروض، تصنيف ولاء)" value={t.offerId ?? ""} onChange={(e) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, offerId: e.target.value || null } : x)) })} options={[{ value: "", label: "من غير" }, ...loyaltyOffers]} />
        <Select label="عرض مرة كل شهر (بيغلب الصنف المجاني)" value={t.monthlyOfferId ?? ""} onChange={(e) => set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, monthlyOfferId: e.target.value || null } : x)) })} options={[{ value: "", label: "من غير" }, ...loyaltyOffers]} />
      </div>
      <div className="sm:col-span-5">
        <LocalizedInput label={L("المميزات (سطر لكل ميزة)", "Perks (one per line)")} multiline value={{ ar: t.perks.map((x) => x.ar).join("\n"), en: t.perks.map((x) => x.en).join("\n") }} onChange={(v) => {
          const ar = v.ar.split("\n");
          const en = v.en.split("\n");
          set({ tiers: p.tiers.map((x, j) => (j === i ? { ...x, perks: Array.from({ length: Math.max(ar.length, en.length) }, (_, k) => ({ ar: ar[k] ?? "", en: en[k] ?? "" })) } : x)) });
        }} />
      </div>
    </li>
  );

  return (
    <div className="grid gap-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Section title={L("البرنامج", "Program")} icon={<Coins />} action={editable && !live ? <Button icon={<Save className="size-4" />} onClick={save}>{L("احفظ", "Save")}</Button> : null}>
          <div className="grid gap-4">
            <Switch checked={p.enabled} onChange={(v) => set({ enabled: v })} label={L("برنامج الولاء شغّال", "Loyalty program on")} description={L("الكاشير والطلب أونلاين بيكسبوا ويصرفوا نقاط", "POS and online orders earn and redeem points")} />
            <Switch checked={!!p.posRedeem} onChange={(v) => set({ posRedeem: v })} label="استخدام النقاط من الكاشير" description="مقفول: الكاشير بيكسّب الزبون نقاط بس، وما بيقدرش يخصم بيها ولا يصرف مكافآت ولا يحوّلها لكود. الزبون بيستخدمها أونلاين." />
            <LocalizedInput label={L("اسم البرنامج", "Program name")} value={p.name} onChange={(v) => set({ name: v })} />
            <div className="grid gap-3 sm:grid-cols-3">
              <NumberInput label={L("نقاط", "Points")} value={p.earnPoints} onChange={(n) => set({ earnPoints: Math.round(n) })} hint={L("بتتكسب على كل…", "earned for every…")} />
              <MoneyInput label={L("صرف", "Spend")} value={p.earnSpend} onChange={(u) => set({ earnSpend: u })} hint={L("قبل الضريبة والخدمة", "before VAT and service")} />
              <MoneyInput label={L("قيمة النقطة", "Point value")} value={p.pointValue} onChange={(u) => set({ pointValue: u })} hint={L(`يعني ${backPct.toFixed(1)}٪ راجعين للزبون`, `= ${backPct.toFixed(1)}% back to the guest`)} />
              <NumberInput label={L("أقل صرف للنقاط", "Minimum redemption")} value={p.minRedeem} suffix={L("نقطة", "pts")} onChange={(n) => set({ minRedeem: Math.round(n) })} />
              <NumberInput label={L("النقاط بتنتهي بعد", "Points expire after")} value={p.expiryDays ?? 0} suffix={L("يوم", "days")} hint={L("٠ = مابتنتهيش", "0 = never")} onChange={(n) => set({ expiryDays: n ? Math.round(n) : null })} />
              <NumberInput label={L("هدية الترحيب", "Welcome bonus")} value={p.welcomeBonus} suffix={L("نقطة", "pts")} onChange={(n) => set({ welcomeBonus: Math.round(n) })} />
              <NumberInput label={L("هدية عيد الميلاد", "Birthday bonus")} value={p.birthdayBonus} suffix={L("نقطة", "pts")} onChange={(n) => set({ birthdayBonus: Math.round(n) })} />
              <NumberInput label={L("مكافأة ترشيح صاحب", "Referral reward")} value={p.referrerPoints} suffix={L("نقطة", "pts")} onChange={(n) => set({ referrerPoints: Math.round(n) })} />
              <NumberInput label={L("حد الترشيحات في الشهر", "Referrals per month")} value={p.referralMonthlyCap} onChange={(n) => set({ referralMonthlyCap: Math.round(n) })} />
            </div>
            <Select label="هدية الصاحب المرشَّح (عرض من العروض والخصومات)" hint="الصاحب اللي بيسجّل بكود الترشيح بياخد كود شخصي على العرض ده صالح ٣٠ يوم" value={p.referralPromotionId ?? ""} onChange={(e) => set({ referralPromotionId: e.target.value || null })} options={[{ value: "", label: "من غير هدية" }, ...referralOffers]} />
            <div className="grid gap-2">
              <span className="text-[13px] font-semibold text-ink-2">{L("أقسام مابتكسبش نقاط", "Categories that don't earn")}</span>
              <div className="flex flex-wrap gap-1.5">
                {/* the same section exists once per branch menu: one chip per name, toggling all its copies */}
                {[...new Map(cats.map((c) => [loc(c.name).trim(), cats.filter((x) => loc(x.name).trim() === loc(c.name).trim()).map((x) => x.id)])).entries()].map(([name, ids]) => {
                  const on = ids.some((id) => p.excludedCategoryIds.includes(id));
                  return (
                    <button key={name} type="button" aria-pressed={on} onClick={() => set({ excludedCategoryIds: on ? p.excludedCategoryIds.filter((x) => !ids.includes(x)) : [...new Set([...p.excludedCategoryIds, ...ids])] })} className={`h-9 rounded-full border px-3 text-[13px] font-semibold transition-colors ${on ? "border-danger/40 bg-danger-soft text-danger" : "border-line hover:bg-surface-2"}`}>
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
            <LocalizedInput label={L("الشروط (بتظهر للزبون)", "Terms (shown to guests)")} multiline value={p.terms} onChange={(v) => set({ terms: v })} />
          </div>
        </Section>

        <div className="grid content-start gap-5">
          <Section title={L("ازاي بيشتغل", "How it works")} icon={<Wallet />}>
            <ul className="grid gap-2 text-[14px]">
              {[major(250), major(800), major(2000)].map((s) => (
                <li key={s} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
                  <span>{L("شيك", "A bill of")} <b>{formatMoney(s, { lang, whole: true })}</b></span>
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {p.tiers.map((t) => (
                      <Badge key={t.id} size="sm" tone="brass">{loc(t.name)} +{pointsFor(s, p, t)}</Badge>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-muted">{L(`${p.minRedeem} نقطة = ${formatMoney(p.minRedeem * p.pointValue, { lang })} خصم`, `${p.minRedeem} points = ${formatMoney(p.minRedeem * p.pointValue, { lang })} off`)}</p>
          </Section>
          <Section title={L("التزام النقاط", "Points liability")} icon={<Coins />} subtitle={L("قيمة النقاط اللي مع الزباين لو اتصرفت كلها", "Value of all outstanding points if redeemed")}>
            <p className="num font-display text-[34px] font-semibold">{formatMoney(liability, { lang, whole: true })}</p>
            <p className="text-[13px] text-muted">{L(`${sumUnits(customers.map((c) => c.loyaltyPoints)).toLocaleString("en")} نقطة عند ${customers.filter((c) => c.loyaltyPoints > 0).length} زبون`, `${sumUnits(customers.map((c) => c.loyaltyPoints)).toLocaleString("en")} points held by ${customers.filter((c) => c.loyaltyPoints > 0).length} guests`)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.tiers.map((t) => (
                <span key={t.id} className="inline-flex items-center gap-1.5">
                  <TierBadge tier={t} size="sm" />
                  <span className="num text-[13px] text-muted">{customers.filter((c) => c.tierId === t.id).length}</span>
                </span>
              ))}
            </div>
          </Section>
          <Section title={L("كارت في المحفظة", "Wallet pass")} icon={<Wallet />}>
            <p className="text-[13.5px] text-muted">{L("Apple Wallet / Google Wallet: الكارت بيتعمل على السيرفر (pass موقّع بشهادة Apple، أو Google Wallet API) وبيتحدّث لما النقاط تتغير. التصميم والخطوات في marketing/DESIGN.md.", "Apple Wallet / Google Wallet: the pass is generated server-side (signed .pkpass / Google Wallet API) and updated on every points change. Design and steps in marketing/DESIGN.md.")}</p>
          </Section>
        </div>
      </div>

      <Section title={L("المستويات", "Tiers")} icon={<Crown />} action={editable ? <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => set({ tiers: [...p.tiers, { id: `tier${Date.now().toString(36)}`, name: { ar: "بلاتيني", en: "Platinum" }, minPoints: (p.tiers.at(-1)?.minPoints ?? 0) + 2000, multiplier: 20_000, perks: [], color: "#5b6a64" }] })}>{L("مستوى", "Tier")}</Button> : null}>
        <div className="mb-3 grid gap-3 rounded-2xl bg-surface-2 p-3 sm:grid-cols-[auto_minmax(0,180px)] sm:items-end">
          <div className="grid gap-1.5">
            <span className="text-[13px] font-semibold text-ink-2">طريقة حساب التصنيف</span>
            <Segmented size="sm" label="طريقة حساب التصنيف" value={basis} onChange={(v) => set({ tierBasis: v })} options={[{ value: "points", label: "النقاط من الأول" }, { value: "spend", label: "المصروف" }, { value: "visits", label: "عدد الزيارات" }]} />
          </div>
          {basis !== "points" ? <NumberInput label="خلال آخر" suffix="شهر" value={months} onChange={(n) => set({ tierMonths: Math.max(1, Math.min(24, Math.round(n))) })} /> : null}
        </div>
        <ul className="grid gap-3">{p.tiers.map(tierRow)}</ul>
      </Section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="قنوات البيع اللي بتكسب نقاط" icon={<Store />} subtitle="الطلب من قناة مش متعلّم عليها بيتسجل زيارة من غير نقاط. مافيش ولا واحدة متعلّمة = كل القنوات">
          <div className="flex flex-wrap gap-1.5">
            {salesChannels.map((c) => {
              const on = earnCh.includes(c.id);
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ earnSalesChannels: on ? earnCh.filter((x) => x !== c.id) : [...earnCh, c.id] })} className={`h-9 rounded-full border px-3 text-[13px] font-semibold transition-colors ${on ? "border-brass bg-brass-soft text-brass-text" : "border-line hover:bg-surface-2"}`}>
                  {c.name}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12.5px] text-muted">{earnCh.length ? `النقاط بتنكسب من: ${salesChannels.filter((c) => earnCh.includes(c.id)).map((c) => c.name).join("، ")}` : "دلوقتي: كل القنوات بتكسب نقاط"}</p>
        </Section>

        <Section title="التحدي ونقاط الاستطلاع" icon={<Trophy />}>
          <div className="grid gap-3">
            <Switch checked={challenge.on} onChange={(v) => set({ challenge: { ...challenge, on: v } })} label="التحدي" description="الزبون اللي يطلب العدد ده في الأسبوع أو الشهر بياخد نقاط زيادة، مرة واحدة كل فترة" />
            {challenge.on ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 grid gap-1.5">
                  <span className="text-[13px] font-semibold text-ink-2">كل</span>
                  <Segmented size="sm" label="فترة التحدي" value={challenge.period ?? "month"} onChange={(v) => set({ challenge: { ...challenge, period: v } })} options={[{ value: "week", label: "أسبوع (من السبت)" }, { value: "month", label: "شهر" }]} />
                </div>
                <NumberInput label={challenge.period === "week" ? "عدد الطلبات في الأسبوع" : "عدد الطلبات في الشهر"} value={challenge.visits} onChange={(n) => set({ challenge: { ...challenge, visits: Math.max(1, Math.round(n)) } })} />
                <NumberInput label="النقاط الزيادة" suffix="نقطة" value={challenge.points} onChange={(n) => set({ challenge: { ...challenge, points: Math.max(0, Math.round(n)) } })} />
              </div>
            ) : null}
            <NumberInput label="نقاط لما الزبون يجاوب استطلاع ما بعد الطلب" suffix="نقطة" hint="للزبون المسجل بس، مرة لكل طلب. ٠ = من غير" value={p.surveyPoints ?? 0} onChange={(n) => set({ surveyPoints: Math.max(0, Math.round(n)) })} />
          </div>
        </Section>
      </div>

      {/* نادي الولاء على موقع الطلب (Saqr 2026-12-30): الانضمام التلقائي والألعاب */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="الانضمام التلقائي للنادي" icon={<UserPlus />} subtitle="قبل ما يوصل العدد الطلب بيتسجل من غير نقاط، والطلب اللي بيكمّل العدد بيدخّله النادي وبيكسب (وهدية الترحيب لو موجودة)">
          <div className="grid gap-3">
            <Switch checked={(p.joinAfter ?? 0) > 0} onChange={(v) => set({ joinAfter: v ? 3 : 0 })} label="الانضمام بعد عدد طلبات" description="مقفول: كل زبون عضو من أول طلب" />
            {(p.joinAfter ?? 0) > 0 ? (
              <>
                <NumberInput label="بعد كام طلب يدخل النادي" suffix="طلب" value={p.joinAfter ?? 3} onChange={(n) => set({ joinAfter: Math.max(1, Math.min(20, Math.round(n))) })} />
                <div className="grid gap-1.5">
                  <span className="text-[13px] font-semibold text-ink-2">الطلبات اللي بتنحسب</span>
                  <Segmented size="sm" label="الطلبات اللي بتنحسب" value={(p.joinChannels ?? []).length === 1 ? p.joinChannels![0] : "both"} onChange={(v) => set({ joinChannels: v === "both" ? [] : [v] })}
                    options={[{ value: "both", label: "أونلاين + كاشير" }, { value: "online", label: "أونلاين بس" }, { value: "pos", label: "كاشير بس" }]} />
                </div>
              </>
            ) : null}
          </div>
        </Section>
        <Section title="سقف نقاط الألعاب" icon={<Dices />} subtitle="أكتر عدد نقاط الزبون بيكسبه من عجلة الحظ وكرت الخربشة في الشهر">
          <NumberInput label="السقف في الشهر" suffix="نقطة" hint="٠ = من غير سقف" value={p.gameCap ?? 0} onChange={(n) => set({ gameCap: Math.max(0, Math.round(n)) })} />
        </Section>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <GameEditor title="🎡 عجلة الحظ" g={p.wheel} rewards={p.rewards.filter((r) => r.active && !r.birthday)} loc={loc} modes={[{ value: "daily", label: "مرة كل يوم" }, { value: "open", label: "مفتوحة" }, { value: "order", label: "بعد كل طلب" }]} onChange={(g) => set({ wheel: g })} />
        <GameEditor title="🪙 كرت الخربشة" g={p.scratch} rewards={p.rewards.filter((r) => r.active && !r.birthday)} loc={loc} modes={[{ value: "order", label: "بعد كل طلب" }, { value: "daily", label: "مرة كل يوم" }, { value: "open", label: "مفتوح" }]} onChange={(g) => set({ scratch: g })} />
      </div>

      <Section title="نقاط مضاعفة في أيام وساعات" icon={<CalendarClock />} subtitle="عشان تحرّك الأيام والساعات الهادية. لو أكتر من واحدة شغالة في نفس الوقت بيتاخد الأعلى" action={editable ? <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => set({ boosts: [...boosts, { id: `bst${Date.now().toString(36)}`, name: "التلات ×2", days: [2], from: "", to: "", multiplier: 20_000, active: true }] })}>إضافة</Button> : null}>
        <ul className="grid gap-3">
          {boosts.map((b, i) => (
            <li key={b.id} className="grid gap-3 rounded-2xl border border-line p-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,0.6fr))_auto] sm:items-end">
                <Input label="الاسم" value={b.name} onChange={(e) => setBoost(i, { name: e.target.value })} />
                <NumberInput label="المضاعف" step={0.25} suffix="×" value={b.multiplier / 10_000} onChange={(n) => setBoost(i, { multiplier: Math.max(10_000, Math.round(n * 10_000)) })} />
                <Input label="من الساعة" type="time" value={b.from} onChange={(e) => setBoost(i, { from: e.target.value })} />
                <Input label="لحد الساعة" type="time" value={b.to} onChange={(e) => setBoost(i, { to: e.target.value })} />
                <IconButton label="امسح" onClick={() => set({ boosts: boosts.filter((_, j) => j !== i) })}><Trash2 /></IconButton>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {DAYS.map((d, k) => {
                  const on = b.days.includes(k);
                  return <button key={k} type="button" aria-pressed={on} onClick={() => setBoost(i, { days: on ? b.days.filter((x) => x !== k) : [...b.days, k].sort() })} className={`h-8 rounded-full border px-3 text-[12.5px] font-semibold ${on ? "border-brass bg-brass-soft text-brass-text" : "border-line text-muted hover:bg-surface-2"}`}>{d}</button>;
                })}
                <span className="ms-1 text-[12px] text-muted">{b.days.length ? "" : "كل الأيام"}{!b.from || !b.to ? " · طول اليوم" : ""}</span>
                <span className="flex-1" />
                <Switch checked={b.active} onChange={(v) => setBoost(i, { active: v })} label="شغّالة" />
              </div>
            </li>
          ))}
          {!boosts.length ? <p className="text-[13.5px] text-muted">مثلًا: التلات ×2 طول اليوم، أو بعد ١١ بالليل ×1.5</p> : null}
        </ul>
      </Section>

      <div className={noStamps ? "grid gap-5" : "grid gap-5 xl:grid-cols-2"}>
        {noStamps ? null : <Section title={L("كروت الأختام", "Stamp cards")} icon={<Stamp />} action={editable ? <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => set({ stampCards: [...p.stampCards, { id: `stamp${Date.now().toString(36)}`, name: { ar: "اشتري ٥ والسادس مجانًا", en: "Buy 5, the 6th free" }, itemIds: [], categoryIds: [], required: 6, rewardItemId: null, active: true }] })}>{L("كارت", "Card")}</Button> : null}>
          <ul className="grid gap-3">
            {p.stampCards.map((s, i) => (
              <StampEditor key={s.id} s={s} offers={loyaltyOffers} menu={menu.map((m) => ({ value: m.id, label: loc(m.name) }))} onChange={(v) => set({ stampCards: p.stampCards.map((x, j) => (j === i ? v : x)) })} onRemove={() => set({ stampCards: p.stampCards.filter((_, j) => j !== i) })} />
            ))}
            {!p.stampCards.length ? <p className="text-[13.5px] text-muted">{L("مثلًا: اشرب ٩ قهوة والعاشرة علينا", "e.g. drink 9 coffees, the 10th is on us")}</p> : null}
          </ul>
        </Section>}
        <Section title={L("المكافآت", "Rewards")} icon={<Gift />} action={editable ? <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => set({ rewards: [...p.rewards, { id: `rw${Date.now().toString(36)}`, name: { ar: "مكافأة", en: "Reward" }, cost: 300, kind: "amount", value: major(75), itemId: null, active: true }] })}>{L("مكافأة", "Reward")}</Button> : null}>
          <ul className="grid gap-3">
            {p.rewards.map((r, i) => (
              <RewardEditor key={r.id} r={r} offers={loyaltyOffers} menu={menu.map((m) => ({ value: m.id, label: loc(m.name) }))} onChange={(v) => set({ rewards: p.rewards.map((x, j) => (j === i ? v : x)) })} onRemove={() => set({ rewards: p.rewards.filter((_, j) => j !== i) })} />
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function StampEditor({ s, offers, menu, onChange, onRemove }: { s: StampCard; offers: { value: string; label: string }[]; menu: { value: string; label: string }[]; onChange: (s: StampCard) => void; onRemove: () => void }) {
  const { L } = useT();
  return (
    <li className="grid gap-3 rounded-2xl border border-line p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <LocalizedInput label={L("الاسم", "Name")} value={s.name} onChange={(v) => onChange({ ...s, name: v })} />
        </div>
        <IconButton label={L("امسح", "Remove")} onClick={onRemove}>
          <Trash2 />
        </IconButton>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberInput label={L("عدد الأختام للمكافأة", "Stamps for the reward")} value={s.required} onChange={(n) => onChange({ ...s, required: Math.max(2, Math.round(n)) })} />
        <Select label="المكافأة: عرض (تصنيف ولاء)" value={s.offerId ?? ""} onChange={(e) => onChange({ ...s, offerId: e.target.value || null })} options={[{ value: "", label: "صنف مجاني من هنا" }, ...offers]} />
        {s.offerId ? null : <Select label={L("الصنف المجاني", "Reward item")} value={s.rewardItemId ?? ""} onChange={(e) => onChange({ ...s, rewardItemId: e.target.value || null })} options={[{ value: "", label: L("أي صنف من الكارت", "Any item on the card") }, ...menu]} />}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {menu.slice(0, 60).map((m) => {
          const on = s.itemIds.includes(m.value);
          return (
            <button key={m.value} type="button" aria-pressed={on} onClick={() => onChange({ ...s, itemIds: on ? s.itemIds.filter((x) => x !== m.value) : [...s.itemIds, m.value] })} className={`h-8 rounded-full border px-2.5 text-[12.5px] font-semibold ${on ? "border-brass bg-brass-soft text-brass-text" : "border-line text-muted hover:bg-surface-2"}`}>
              {m.label}
            </button>
          );
        })}
      </div>
      <Switch checked={s.active} onChange={(v) => onChange({ ...s, active: v })} label={L("شغّال", "Active")} />
    </li>
  );
}

function RewardEditor({ r, offers, menu, onChange, onRemove }: { r: Reward; offers: { value: string; label: string }[]; menu: { value: string; label: string }[]; onChange: (r: Reward) => void; onRemove: () => void }) {
  const { L } = useT();
  return (
    <li className={`grid gap-3 rounded-2xl border border-line bg-surface-2/40 p-4 ${r.active ? "" : "opacity-60"}`}>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <LocalizedInput label={L("الاسم", "Name")} value={r.name} onChange={(v) => onChange({ ...r, name: v })} />
        </div>
        <label className="flex h-11 shrink-0 cursor-pointer items-center gap-2 text-[13px] font-semibold">
          <input type="checkbox" role="switch" className="sr-only" checked={r.active} onChange={(e) => onChange({ ...r, active: e.target.checked })} />
          <SwitchTrack on={r.active} small />{L("متاحة", "Available")}
        </label>
        <label className="flex h-11 shrink-0 cursor-pointer items-center gap-2 text-[13px] font-semibold" title={L("بتوصل الزبون ببلاش كوبون في أسبوع عيد ميلاده، مرة في السنة", "Sent free as a coupon in the guest's birthday week, once a year")}>
          <input type="checkbox" role="switch" className="sr-only" checked={!!r.birthday} onChange={(e) => onChange({ ...r, birthday: e.target.checked })} />
          <SwitchTrack on={!!r.birthday} small />{L("هدية عيد الميلاد", "Birthday gift")}
        </label>
        <IconButton label={L("امسح", "Remove")} onClick={onRemove}>
          <Trash2 />
        </IconButton>
      </div>
      <Select label={L("العرض (من العروض والخصومات، تصنيف ولاء)", "Offer (loyalty group)")} value={r.offerId ?? ""} onChange={(e) => onChange({ ...r, offerId: e.target.value || null })} options={[{ value: "", label: L("بدون عرض: النوع والقيمة من هنا", "No offer: type and value below") }, ...offers]} />
      <div className="grid gap-3 sm:grid-cols-3">
        {r.birthday ? <p className="self-end pb-3 text-[13px] text-muted">{L("ببلاش في أسبوع الميلاد", "Free in the birthday week")}</p> : <NumberInput label={L("بكام نقطة", "Cost (points)")} value={r.cost} onChange={(n) => onChange({ ...r, cost: Math.round(n) })} />}
        {r.offerId ? null : <><Select label={L("النوع", "Type")} value={r.kind} onChange={(e) => onChange({ ...r, kind: e.target.value as Reward["kind"], value: e.target.value === "percent" ? 1000 : e.target.value === "amount" ? major(50) : 0 })} options={[{ value: "free_item", label: L("صنف مجاني", "Free item") }, { value: "percent", label: L("خصم ٪", "% off") }, { value: "amount", label: L("خصم مبلغ", "Amount off") }]} />
        {r.kind === "free_item" ? (
          <Select label={L("الصنف", "Item")} value={r.itemId ?? ""} onChange={(e) => onChange({ ...r, itemId: e.target.value || null })} options={[{ value: "", label: "—" }, ...menu]} />
        ) : r.kind === "percent" ? (
          <NumberInput label={L("النسبة", "Percent")} value={r.value / 100} suffix="%" onChange={(n) => onChange({ ...r, value: Math.round(n * 100) })} />
        ) : (
          <MoneyInput label={L("المبلغ", "Amount")} value={r.value} onChange={(u) => onChange({ ...r, value: u })} />
        )}</>}
      </div>
    </li>
  );
}

/** عجلة الحظ / كرت الخربشة (Saqr 2026-12-30): الجوايز ونسبة كل جايزة؛ الجايزة نقاط، أو مكافأة من «المكافآت» بتوصل كود ببلاش، أو «حظ أوفر» */
function GameEditor({ title, g, rewards, loc, modes, onChange }: { title: string; g: ClubGame | undefined; rewards: Reward[]; loc: (x: { ar: string; en: string }) => string; modes: { value: ClubGame["mode"]; label: string }[]; onChange: (g: ClubGame) => void }) {
  const cur: ClubGame = g ?? { on: false, mode: modes[0].value, prizes: DEFAULT_PRIZES.map((x) => ({ ...x })) };
  const total = cur.prizes.reduce((a, x) => a + Math.max(0, x.weight), 0) || 1;
  const setPrize = (i: number, x: Partial<GamePrize>) => onChange({ ...cur, prizes: cur.prizes.map((y, j) => (j === i ? { ...y, ...x } : y)) });
  return (
    <Section title={title} icon={<Dices />} action={cur.on ? <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => onChange({ ...cur, prizes: [...cur.prizes, { id: `pz${Date.now().toString(36)}`, label: "جايزة", kind: "points", points: 25, rewardId: null, weight: 10, color: "#264653" }] })}>جايزة</Button> : null}>
      <div className="grid gap-3">
        <Switch checked={cur.on} onChange={(v) => onChange({ ...cur, on: v })} label="شغّالة على موقع الطلب" description="بتظهر للأعضاء في «حسابي ← مكافآت». الجايزة بيختارها السيرفر بالنسبة اللي هنا" />
        {cur.on ? (
          <>
            <div className="grid gap-1.5">
              <span className="text-[13px] font-semibold text-ink-2">متاحة</span>
              <Segmented size="sm" label="متاحة" value={cur.mode} onChange={(v) => onChange({ ...cur, mode: v })} options={modes} />
            </div>
            <ul className="grid gap-2">
              {cur.prizes.map((x, i) => (
                <li key={x.id} className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.6fr)_auto] sm:items-end">
                  <input type="color" aria-label="اللون" value={x.color} onChange={(e) => setPrize(i, { color: e.target.value })} className="h-11 w-12 cursor-pointer rounded-xl border border-line bg-surface p-1" />
                  <Input label="اللي بيظهر" value={x.label} onChange={(e) => setPrize(i, { label: e.target.value.slice(0, 14) })} />
                  <Select label="الجايزة" value={x.kind} onChange={(e) => setPrize(i, { kind: e.target.value as GamePrize["kind"] })} options={[{ value: "points", label: "نقاط" }, { value: "reward", label: "مكافأة (كود)" }, { value: "none", label: "حظ أوفر" }]} />
                  {x.kind === "points" ? <NumberInput label="النقاط" value={x.points} onChange={(n) => setPrize(i, { points: Math.max(0, Math.round(n)) })} />
                    : x.kind === "reward" ? <Select label="المكافأة" value={x.rewardId ?? ""} onChange={(e) => setPrize(i, { rewardId: e.target.value || null })} options={[{ value: "", label: "اختار" }, ...rewards.map((r) => ({ value: r.id, label: loc(r.name) }))]} />
                    : <span className="hidden sm:block" />}
                  <NumberInput label="النسبة" suffix="٪" value={x.weight} hint={`فعلياً ${Math.round((Math.max(0, x.weight) / total) * 100)}٪`} onChange={(n) => setPrize(i, { weight: Math.max(0, Math.round(n)) })} />
                  <IconButton label="امسح" onClick={() => onChange({ ...cur, prizes: cur.prizes.filter((_, j) => j !== i) })} disabled={cur.prizes.length <= 2}><Trash2 /></IconButton>
                </li>
              ))}
            </ul>
            <p className="text-[12.5px] text-muted">المكافآت بتتعمل من قسم «المكافآت» تحت (ممكن تربطها بعرض من العروض والخصومات). الكود بيوصل الزبون ببلاش وصالح ٣٠ يوم.</p>
          </>
        ) : null}
      </div>
    </Section>
  );
}
