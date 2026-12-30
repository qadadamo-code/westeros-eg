/** التسويق > الطلب أونلاين: تشغيل اللينك، التوصيل والاستلام، الفرع وقنوات البيع، أقل طلب، الفئات، الدفع، وخصم أول طلب. */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Globe, Share2, UserRound, LayoutGrid, Flame, Search, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useDbNow, useLive } from "@/data/hooks";
import { channelsOf } from "@/data/channels";
import type { MenuLook, OnlineSetup } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { major } from "@/lib/money";
import { Button, Card, Dialog, Input, Segmented, Select, Switch, useToast } from "@/ui";
import type { MenuItem } from "@/data/types";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { useMenu } from "@/modules/pos/usePos";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { catShown, isOnlineCh, onlineChannelsPlan, onlineOf, shopUrl, siteCatOrder } from "./setup";
import { itemChKey } from "@/data/channels";
import { PAY_METHODS, payMOf } from "./shopKit";
import { shopVars } from "./shopTheme";
import { useBrand } from "@/lib/brand";
import { SEASONS, SEASON_KEYS, SeasonArt, SeasonGreet, SeasonHat, seasonBg, seasonNow } from "./seasons";

const MenuPreview = lazy(() => import("./MenuPreview"));
const MENU_FONT_LABELS: Record<NonNullable<MenuLook["font"]>, string> = { tajawal: "تجوّل (الأساسي)", plex: "IBM Plex عربي", cairo: "القاهرة Cairo", almarai: "المراعي Almarai", kufi: "كوفي Noto Kufi" };
import { DineCard, GatewayCard, GW_DEFAULT, SmsCard } from "./DineSettings";
import type { OnlinePay, SitePayMethod, PayMode, PayRule } from "@/data/productionTypes";

export type OnlineSection = "site" | "design" | "local" | "pay" | "otp";

/** الموقع والطلب أونلاين (Saqr 12-27): في اعدادات التشغيل، كل قسم تبويب لحاله، وما بيظهر غير «إعدادات الموقع» لحد ما اللينك يشتغل */
export default function OnlineSettings({ readOnly, section = "site" }: { readOnly: boolean; section?: OnlineSection }) {
  const db = useDb();
  const { toast } = useToast();
  const { restaurant, branches } = useSession();
  const mfg = useLive("mfgSettings").data[0];
  const settings = useLive("settings").data[0];
  const zones = useLive("deliveryZones").data.filter((z) => z.active);
  const menu = useMenu();
  const o = onlineOf(listsOf(mfg));
  const siteCats = siteCatOrder(menu.cats, o.catOrder);
  const [copied, setCopied] = useState(false);
  const [editDesign, setEditDesign] = useState<"list" | "grid" | "big" | null>(null);
  const look: MenuLook = o.look ?? {};
  const setLook = (p: Partial<MenuLook>) => put({ look: { ...look, ...p } });
  const put = async (p: Partial<OnlineSetup>) => {
    if (readOnly || !mfg) return;
    const lists = listsOf(mfg);
    await db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...o, ...p } } });
  };
  // اللوجو وبيانات النشاط بتتنسخ من ملف الشركة تلقائي (company/ShopSync)
  const url = restaurant?.slug ? shopUrl(restaurant.slug) : "";
  const channels = channelsOf(settings);
  const tills = branches.filter((b) => !b.isCentral);
  const allItems = useLive("menuItems").data;
  const [, setSplitting] = useState(false);
  const plan = onlineChannelsPlan(channels, o);
  /** الأونلاين قناة بيع لحالها (Saqr 2026-12-19): الأصناف والخيارات المقفولة على القناة القديمة بتتقفل على الجديدة كمان، فالمنيو على اللينك ما بيتغيرش */
  const split = async () => {
    if (readOnly || !settings || !mfg || !plan.changed) return;
    setSplitting(true);
    try {
      await db.update("settings", settings.id, { salesChannels: plan.next });
      for (const m of plan.moved) {
        if (!m.from) continue;
        for (const it of allItems) {
          const off = it.offChannels ?? [];
          if (off.includes(m.from) && !off.includes(m.to)) await db.update("menuItems", it.id, { offChannels: [...off, m.to] });
        }
      }
      const lists = listsOf(mfg);
      const offMods = { ...(lists.itemOffMods ?? {}) };
      for (const m of plan.moved) {
        if (!m.from) continue;
        for (const [k, v] of Object.entries(lists.itemOffMods ?? {})) {
          const [itemId, ch] = k.split("@");
          if (ch === m.from && !offMods[itemChKey(itemId, m.to)]) offMods[itemChKey(itemId, m.to)] = v;
        }
      }
      await db.update("mfgSettings", mfg.id, { lists: { ...lists, itemOffMods: offMods, online: { ...o, ...plan.patch } } });
      toast({ tone: "success", title: "الأونلاين صار قناة بيع لحاله", description: "تحكم بالأصناف من كارت الصنف أو جدول الأسعار في المنيو" });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setSplitting(false);
    }
  };
  // Saqr 12-27: قناة الأونلاين بتنعمل لحالها أول ما الموقع يشتغل، من غير ما حدا يختارها
  const autoSplit = useRef(false);
  useEffect(() => {
    if (!o.on || readOnly || !plan.changed || !settings || !mfg || autoSplit.current) return;
    autoSplit.current = true;
    void split();
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // خصم أول طلب (Saqr 12-27): اتنقل للعروض؛ لو كان شغال بيتعمل عرض تلقائي بنفس القيمة للأونلاين ولأول طلب بس، والقديم بيتقفل
  const dbNow = useDbNow();
  const movedFirst = useRef(false);
  useEffect(() => {
    if (readOnly || !mfg || !o.firstOrder.on || movedFirst.current) return;
    movedFirst.current = true;
    void (async () => {
      const f = o.firstOrder;
      const onlineChs = [o.deliveryChannelId, o.takeawayChannelId].filter((x): x is string => !!x);
      await dbNow.insert("promotions", {
        name: { ar: "خصم أول طلب أونلاين", en: "First online order" }, description: { ar: "", en: "" }, kind: "auto",
        type: f.kind === "amount" ? "amount" : "percent", code: null, value: f.kind === "amount" ? major(f.value) : Math.min(10_000, Math.round(f.value * 100)),
        maxDiscount: null, minSpend: null, target: null, bogo: null, combo: null, window: null, channels: [], modes: [], firstOrderOnly: true,
        limits: { total: null, perCustomer: 1, salesChannels: [...onlineChs, "online"] }, stackable: false, priority: 10, active: true, uses: 0, createdBy: dbNow.actorId, campaignId: null,
      } as never);
      const lists = listsOf(mfg);
      await dbNow.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...onlineOf(lists), firstOrder: { ...f, on: false } } } });
      toast({ tone: "success", title: "خصم أول طلب صار عرض تلقائي", description: "تلاقيه في التسويق ← العروض والخصومات" });
    })().catch(() => { movedFirst.current = false; });
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast({ tone: "warn", title: "انسخ اللينك يدوي" }); }
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`اطلب من ${restaurant?.name.ar ?? "المطعم"} أونلاين: ${url}`)}`;

  if (section === "site" || !o.on) return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <Head icon={<Globe />} title="لينك الطلب أونلاين" help="الزبون يطلب من موبايله (توصيل أو استلام)، الطلب بيرن عند كاشير الفرع في زرار «أونلاين»، والكاشير يقبله فيتفتح ويتبعت للمطبخ، أو يرفضه بسبب. الأسعار والعروض والنقاط بتتحسب في الكاشير زي أي طلب." />
        <div className="grid sm:grid-cols-2"><Switch boxed label="اللينك شغال والزباين يقدروا يطلبوا" checked={o.on} disabled={readOnly} onChange={(on) => void put({ on })} /></div>
        {url ? (
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface-2 p-3">
            <div className="rounded-xl bg-white p-1.5"><QrSvg value={url} fg="#000" className="size-24" /></div>
            <div className="grid min-w-0 flex-1 gap-2">
              <a href={url} target="_blank" rel="noreferrer" className="num truncate text-[13px] text-primary underline" dir="ltr">{url}</a>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold">{copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}{copied ? "اتنسخ" : "انسخ اللينك"}</button>
                <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold"><Share2 className="size-4" />ابعته واتساب</a>
              </div>
              <p className="text-[12px] text-muted">حطه في بايو انستجرام وفيسبوك وحالة الواتساب، واطبع الـQR على الشنط والمنيو.</p>
            </div>
          </div>
        ) : null}
      </Card>
      {o.on ? (
        <>
          <Card className="grid gap-3 p-4">
            <Head icon={<UserRound />} title="دخول الزبون بجيميل أو فيسبوك" help="الزبون يعمل حساب بضغطة بحساب جوجل أو فيسبوك، وبياناته (الاسم والموبايل والعناوين والصورة) بتتحفظ في ملفه عندك في العملاء، واللي بتغيّره في ملفه بيظهر له. شغّل الزرار بعد ما الدخول ده يتفعّل في إعدادات قاعدة البيانات، وإلا الزبون هيشوف غلط." />
            <div className="grid gap-2 sm:grid-cols-2">
              <Switch boxed label="الدخول بجيميل (جوجل)" checked={!!o.login?.google} disabled={readOnly} onChange={(google) => void put({ login: { ...o.login, google } })} />
              <Switch boxed label="الدخول بفيسبوك" checked={!!o.login?.facebook} disabled={readOnly} onChange={(facebook) => void put({ login: { ...o.login, facebook } })} />
            </div>
          </Card>
          <Card className="grid gap-3 p-4">
            <Head title="نوع الطلب والمواعيد" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Switch boxed label="توصيل" checked={o.delivery} disabled={readOnly || (o.delivery && !o.takeaway)} onChange={(delivery) => void put({ delivery })} />
              <Switch boxed label="استلام من الفرع" checked={o.takeaway} disabled={readOnly || (o.takeaway && !o.delivery)} onChange={(takeaway) => void put({ takeaway })} />
            </div>
            {(o.delivery && isOnlineCh(o.deliveryChannelId)) || (o.takeaway && isOnlineCh(o.takeawayChannelId)) ? (
              <p className="text-[12.5px] text-ok">✓ الأونلاين قناة بيع لحاله (اتعملت تلقائي): من المنيو افتح كارت الصنف ← «قنوات البيع المفعل فيها» أو جدول الأسعار، وشيل «أونلاين» عن الصنف اللي ما بدك يظهر.</p>
            ) : null}
            <p className="text-[12.5px] text-muted">الطلب بيروح تلقائي لفرع منطقة الزبون، والاستلام الزبون بيختار فرعه. مناطق التوصيل الشغالة: <span className="num">{zones.length}</span> (من اعدادات التشغيل ← التوصيل).</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="أقل طلب (جنيه، 0 = مفيش)" inputMode="decimal" dir="ltr" defaultValue={String(o.minOrder || 0)} disabled={readOnly} onBlur={(e) => void put({ minOrder: Math.max(0, Number(e.target.value) || 0) })} />
              <Switch boxed label="الزبون يقدر يطلب لمعاد بعدين" description="في مواعيد شغل الفرع بس" checked={o.later !== false} disabled={readOnly} onChange={(later) => void put({ later })} />
            </div>
          </Card>
        </>
      ) : <p className="text-[13px] text-muted">شغّل اللينك عشان تظهر باقي إعدادات الموقع.</p>}
    </div>
  );
  if (section === "design") return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <Head icon={<LayoutGrid />} title="شكل المنيو على الموقع" help="3 تصاميم كاملة، وتحت كل واحد معاينة بأصناف من المنيو بتاعك. وتحتهم إعدادات العرض (الخط وحجمه، والوصف والسعر والخصم والشارات) بتتطبق على أي تصميم. اللي تختاره بيظهر للزباين على طول." />
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            ["list", "قائمة", "صورة جنب الاسم، وصف سطرين، الخصم نسبة ٪، والفئات أزرار"],
            ["grid", "شبكة", "صنفين جنب بعض بصورة مربعة كبيرة، الخصم بالمبلغ «وفّر»، والفئات بخط تحتها"],
            ["big", "صور كبيرة", "صورة عرض الشاشة والاسم والسعر عليها، الوصف كامل، والفئات دواير بصورها"],
          ] as const).map(([k, title, body]) => {
            const on = (o.design ?? "list") === k;
            return (
              <button key={k} type="button" onClick={() => setEditDesign(k)}
                className={"grid content-start gap-2 rounded-2xl border p-3 text-start transition-colors " + (on ? "border-primary bg-primary/10" : "border-line bg-surface-2")}>
                <span className="flex items-center gap-1.5 text-[14.5px] font-black">{on ? <Check className="size-4 text-primary" /> : null}{title}{on ? <span className="ms-auto rounded-full bg-primary px-2 py-0.5 text-[11px] text-white">المعتمد</span> : null}</span>
                <span className="text-[12px] text-muted">{body}</span>
                <span className="text-[12px] font-bold text-primary">اضغط للمعاينة والتعديل</span>
                <Suspense fallback={<span className="block h-40 animate-pulse rounded-xl bg-surface-3" />}>
                  <MenuPreview items={menu.items} design={k} look={look} className="max-h-[340px]" />
                </Suspense>
              </button>
            );
          })}
        </div>
        <DesignEditor design={editDesign} onClose={() => setEditDesign(null)} current={o.design ?? "list"} look={look} setLook={setLook} readOnly={readOnly} items={menu.items}
          brand={o.brand?.color ?? null} onUse={(d) => void put({ design: d })}
          name={(restaurant?.name as { ar?: string } | undefined)?.ar ?? undefined} cats={siteCats.slice(0, 5).map((c) => c.name.ar)} />
      </Card>
      <PicksCard ids={o.picks ?? []} items={menu.items} readOnly={readOnly} onChange={(picks) => void put({ picks })} />
      <SeasonCard look={look} setLook={setLook} readOnly={readOnly} cover={o.cover ?? null} />
      <Card className="grid gap-3 p-4">
        <Head title="المنيو على اللينك" help="رتّب الفئات زي ما بدك تظهر على الموقع بالأسهم، وبزر العين بتخفي أو بتظهر الفئة. الفئة المخفية ما بتظهر على الموقع خالص. الأصناف بتظهر بأسعار قناة البيع، والأصناف الخلصانة بتبان «خلص»." />
        <div className="grid gap-1.5">
          {siteCats.map((c, i) => {
            const on = catShown(o, c.id);
            // first tap moves the old «shown» list into a «hidden» list, so hiding every category really hides them
            const hidden = o.hiddenCatIds ?? siteCats.filter((x) => !catShown(o, x.id)).map((x) => x.id);
            const move = (d: number) => { const ids = siteCats.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; void put({ catOrder: ids }); };
            return (
              <div key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5">
                <span className="num w-6 text-center text-[12px] font-bold text-muted">{i + 1}</span>
                <button type="button" disabled={readOnly} onClick={() => void put({ hiddenCatIds: on ? [...hidden, c.id] : hidden.filter((x) => x !== c.id) })}
                  className={cn("inline-flex h-9 flex-1 items-center gap-2 rounded-lg px-2 text-start text-[13.5px] font-semibold", on ? "text-primary" : "")}>
                  {on ? <Eye className="size-5" /> : <EyeOff className="size-5 text-muted" />}
                  {c.name.ar || c.name.en}
                </button>
                <button type="button" aria-label="لفوق" disabled={readOnly || i === 0} onClick={() => move(-1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-30"><ChevronUp className="size-4" /></button>
                <button type="button" aria-label="لتحت" disabled={readOnly || i === siteCats.length - 1} onClick={() => move(1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-30"><ChevronDown className="size-4" /></button>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
  if (section === "local") return <DineCard o={o} readOnly={readOnly} put={put} />;
  if (section === "otp") return <SmsCard o={o} readOnly={readOnly} put={put} />;
  return (
    <div className="grid gap-4">
      <PayMethods o={o} readOnly={readOnly} put={put} branches={tills} />
    </div>
  );
}


const METHOD_INFO: Record<SitePayMethod, { title: string; help: string }> = {
  cash: { title: "كاش عند الاستلام", help: "الزبون بيدفع كاش لما يستلم (للمحلي: عند الكاشير)." },
  wallet: { title: "تحويل محفظة", help: "فودافون كاش وغيرها: الزبون بيحوّل ويرفع صورة الوصل أو يبعت الإشعار واتساب، والكاشير بيتأكد قبل ما يقبل." },
  insta: { title: "تحويل بنكي (إنستاباي)", help: "الزبون بيدوس لينك إنستاباي أو بيحوّل للعنوان، وبيرفع صورة الوصل أو يبعت الإشعار واتساب." },
  gateway: { title: "بوابة الدفع", help: "دفع أونلاين بالكارت أو المحفظة من خلال شركة دفع. بتشتغل بعد التعاقد والربط." },
};
const MODE_LABEL: Record<PayMode, string> = { delivery: "توصيل", takeaway: "استلام", dine: "محلي" };

/** طرق الدفع والتحقق (Saqr 12-27): لكل طريقة تفعيل، وين بتظهر، لأنهي فروع، وكرت بياناتها */
function PayMethods({ o, readOnly, put, branches }: { o: OnlineSetup; readOnly: boolean; put: (p: Partial<OnlineSetup>) => Promise<void>; branches: { id: string; name: { ar: string } }[] }) {
  const m = payMOf(o);
  const pay: OnlinePay = o.pay ?? { cash: true, card: false, wallet: false };
  const setRule = (k: SitePayMethod, r: Partial<PayRule>) => {
    const next = { ...m, [k]: { ...m[k], ...r } };
    const transfer = next.wallet.on || next.insta.on;
    return put({ payM: next, pay: { ...pay, cash: next.cash.on, card: false, wallet: transfer }, ...(k === "gateway" && r.on !== undefined ? { gateway: { ...(o.gateway ?? GW_DEFAULT), on: r.on } as OnlineSetup["gateway"] } : {}) });
  };
  const field = (k: "walletNo" | "instaLink" | "vfNo" | "vfLink" | "waNo", label: string, hint?: string) => (
    <Input label={label} hint={hint} dir="ltr" defaultValue={pay[k] ?? ""} disabled={readOnly}
      onBlur={(e) => { const v = e.target.value.trim().slice(0, 200); if (v !== (pay[k] ?? "")) void put({ pay: { ...pay, [k]: v } }); }} />
  );
  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" disabled={readOnly} onClick={onClick}
      className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold", on ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface")}>
      {on ? <Check className="size-4" /> : null}{label}
    </button>
  );
  return (
    <div className="grid gap-4">
      {PAY_METHODS.map((k) => {
        const r = m[k];
        const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
        return (
          <Card key={k} className="grid gap-3 p-4">
            <Head title={METHOD_INFO[k].title} help={METHOD_INFO[k].help} />
            <div className="grid sm:grid-cols-2"><Switch boxed label="مفعّلة" checked={r.on} disabled={readOnly} onChange={(on) => void setRule(k, { on })} /></div>
            {r.on ? (
              <>
                <div className="grid gap-1.5">
                  <span className="text-[13px] font-bold text-muted">بتظهر في</span>
                  <div className="flex flex-wrap gap-2">{(["delivery", "takeaway", "dine"] as PayMode[]).map((md) => chip(r.modes.includes(md), MODE_LABEL[md], () => void setRule(k, { modes: toggle(r.modes, md) })))}</div>
                </div>
                {branches.length > 1 ? (
                  <div className="grid gap-1.5">
                    <span className="text-[13px] font-bold text-muted">الفروع</span>
                    <div className="flex flex-wrap gap-2">
                      {chip(!r.branches.length, "كل الفروع", () => void setRule(k, { branches: [] }))}
                      {branches.map((b) => chip(r.branches.includes(b.id), b.name.ar, () => void setRule(k, { branches: toggle(r.branches, b.id) })))}
                    </div>
                  </div>
                ) : null}
                {k === "wallet" ? (
                  <div className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
                    {field("vfNo", "رقم المحفظة (فودافون كاش)")}
                    {field("vfLink", "لينك المحفظة (لو موجود)")}
                    {field("waNo", "رقم واتساب لاستلام إشعار التحويل", "نفس الرقم للمحفظة وإنستاباي")}
                  </div>
                ) : k === "insta" ? (
                  <div className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
                    {field("instaLink", "لينك إنستاباي", "من تطبيق إنستاباي ← شارك لينك الدفع")}
                    {field("walletNo", "عنوان إنستاباي أو رقم الحساب")}
                    {field("waNo", "رقم واتساب لاستلام إشعار التحويل", "نفس الرقم للمحفظة وإنستاباي")}
                  </div>
                ) : k === "gateway" ? <GatewayCard o={o} readOnly={readOnly} put={put} /> : null}
                {r.modes.length ? null : <p className="text-[12.5px] text-warn">اختار نوع طلب واحد على الأقل عشان تظهر للزبون.</p>}
              </>
            ) : null}
          </Card>
        );
      })}
      <p className="text-[12.5px] text-muted">لو ولا طريقة ظاهرة لنوع طلب أو فرع، الكاش بيظهر لحاله عشان الزبون يقدر يطلب.</p>
    </div>
  );
}

const DESIGN_NAME = { list: "قائمة", grid: "شبكة", big: "صور كبيرة" } as const;
const COLORS = ["#e0a100", "#F8BB18", "#d62828", "#1d7a46", "#1f4fd1", "#7b2cbf", "#111111"];

/** شاشة معاينة وتعديل التصميم (Saqr 12-27): معاينة حيّة كبيرة بأصناف المنيو وجنبها كل خيارات الشكل */
function DesignEditor({ design, onClose, current, look, setLook, readOnly, items, brand, onUse, name, cats }: {
  design: "list" | "grid" | "big" | null; onClose: () => void; current: string; look: MenuLook; setLook: (p: Partial<MenuLook>) => void; readOnly: boolean;
  items: MenuItem[]; brand: string | null; onUse: (d: "list" | "grid" | "big") => void; name?: string; cats?: string[];
}) {
  const [wide, setWide] = useState(false);
  const color = look.color || brand || "#e0a100";
  return (
    <Dialog open={!!design} onClose={onClose} size="2xl" title={design ? `تصميم «${DESIGN_NAME[design]}»` : ""}
      footer={design ? (
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {current === design ? <span className="me-auto text-[13px] font-bold text-ok">✓ ده التصميم المعتمد على الموقع</span> : null}
          <Button variant="ghost" onClick={onClose}>إغلاق</Button>
          {current !== design ? <Button disabled={readOnly} onClick={() => { onUse(design); onClose(); }}>اعتمد التصميم ده</Button> : null}
        </div>
      ) : undefined}>
      {design ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="grid content-start gap-3">
            <div className="grid gap-1.5">
              <span className="text-[13px] font-bold">لون الأزرار والأسعار</span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={readOnly} onClick={() => setLook({ color: undefined })} className={cn("h-9 rounded-full border px-3 text-[12.5px] font-semibold", !look.color ? "border-primary bg-primary-soft text-primary" : "border-line")}>لون العلامة</button>
                {COLORS.map((c) => <button key={c} type="button" aria-label={c} disabled={readOnly} onClick={() => setLook({ color: c })} className={cn("size-9 rounded-full border-2", look.color === c ? "border-ink ring-2 ring-primary" : "border-white shadow-sf")} style={{ background: c }} />)}
                <input type="color" aria-label="لون تاني" disabled={readOnly} value={color} onChange={(e) => setLook({ color: e.target.value })} className="size-9 cursor-pointer rounded-full border border-line bg-transparent" />
              </div>
            </div>
          <div className="grid gap-3 rounded-2xl border border-line p-3">
            <p className="text-[14px] font-black">طريقة العرض</p>
            <div className="grid gap-3">
              <Select label="نوع الخط" value={look.font ?? "tajawal"} disabled={readOnly} onChange={(e) => void setLook({ font: e.target.value as MenuLook["font"] })}
                options={Object.entries(MENU_FONT_LABELS).map(([value, label]) => ({ value, label }))} />
              <Segmented label="حجم الخط" value={look.size ?? "m"} onChange={(size) => void setLook({ size })} options={[{ value: "s", label: "صغير" }, { value: "m", label: "عادي" }, { value: "l", label: "كبير" }]} />
              <Select label="عرض الخصم" value={look.discount ?? "auto"} disabled={readOnly} onChange={(e) => void setLook({ discount: e.target.value as MenuLook["discount"] })}
                options={[{ value: "auto", label: "حسب التصميم" }, { value: "pct", label: "نسبة ٪" }, { value: "amount", label: "بالمبلغ «وفّر»" }, { value: "none", label: "مخفي (السعر بعد الخصم بس)" }]} />
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
                <span className="text-[13px] font-bold">لون خلفية «وفّر» والخصم</span>
                <span className="flex items-center gap-2">
                  {look.saveBg ? <button type="button" disabled={readOnly} onClick={() => void setLook({ saveBg: undefined })} className="text-[12px] font-bold text-muted">الافتراضي</button> : null}
                  <input type="color" aria-label="لون خلفية وفّر" disabled={readOnly} value={look.saveBg ?? "#d7f53b"} onChange={(e) => void setLook({ saveBg: e.target.value })} className="size-9 cursor-pointer rounded-full border border-line bg-transparent" />
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
                <span className="text-[13px] font-bold">لون بطاقة العروض</span>
                <span className="flex items-center gap-2">
                  {look.offerBg ? <button type="button" disabled={readOnly} onClick={() => void setLook({ offerBg: undefined })} className="text-[12px] font-bold text-muted">الافتراضي</button> : null}
                  <input type="color" aria-label="لون بطاقة العروض" disabled={readOnly} value={look.offerBg ?? "#ffffff"} onChange={(e) => void setLook({ offerBg: e.target.value })} className="size-9 cursor-pointer rounded-full border border-line bg-transparent" />
                </span>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Switch boxed label="عرض الوصف" checked={look.desc !== false} disabled={readOnly} onChange={(desc) => void setLook({ desc })} />
              <Switch boxed label="عرض السعر" checked={look.price !== false} disabled={readOnly} onChange={(price) => void setLook({ price })} />
              <Switch boxed label="شارات (الأكثر طلباً، ترند، جديد)" checked={look.badges !== false} disabled={readOnly} onChange={(badges) => void setLook({ badges })} />
            </div>
          </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5"><span className="text-[13px] font-bold">الأرقام على الموقع</span><Segmented label="الأرقام" value={look.digits ?? "en"} onChange={(digits) => !readOnly && setLook({ digits })} options={[{ value: "en", label: "123" }, { value: "ar", label: "١٢٣" }]} /></div>
              {design === "list" ? <Switch boxed label="صور الأصناف" checked={look.photos !== false} disabled={readOnly} onChange={(photos) => setLook({ photos })} /> : null}
            </div>
            <div className="grid gap-3 rounded-2xl border border-line p-3">
              <p className="text-[14px] font-black">شكل الصفحة</p>
              <div className="grid gap-1.5"><span className="text-[13px] font-bold">الهيدر (صورة الغلاف)</span>
                <Segmented label="الهيدر" value={look.header ?? "big"} onChange={(header) => !readOnly && setLook({ header })} options={[{ value: "big", label: "كبير" }, { value: "small", label: "صغير" }, { value: "none", label: "من غير صورة" }]} /></div>
              <div className="grid gap-1.5"><span className="text-[13px] font-bold">شريط الفئات</span>
                <Segmented label="شريط الفئات" value={look.catBar ?? "line"} onChange={(catBar) => !readOnly && setLook({ catBar })} options={[{ value: "line", label: "خط تحت" }, { value: "pills", label: "كبسولات" }, { value: "boxes", label: "مربعات" }]} /></div>
              <div className="grid gap-1.5"><span className="text-[13px] font-bold">زر الإضافة</span>
                <Segmented label="زر الإضافة" value={look.addBtn ?? "round"} onChange={(addBtn) => !readOnly && setLook({ addBtn })} options={[{ value: "round", label: "دايرة +" }, { value: "square", label: "مربع +" }, { value: "text", label: "كلمة «أضف»" }]} /></div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Switch boxed label="الوضع الليلي" checked={!!look.dark} disabled={readOnly} onChange={(dark) => setLook({ dark: dark || undefined })} />
                <Switch boxed label="حركة طيران الصنف للسلة" checked={!!look.fly} disabled={readOnly} onChange={(fly) => setLook({ fly: fly || undefined })} />
              </div>
              <Switch boxed label="شريط إعلان متحرك فوق الصفحة" checked={!!look.ticker?.on} disabled={readOnly} onChange={(on) => setLook({ ticker: { ...look.ticker, on } })} />
              {look.ticker?.on ? <Input label="نص الإعلان" value={look.ticker?.text ?? ""} disabled={readOnly} maxLength={140} placeholder="مثلاً: توصيل مجاني فوق ٣٠٠ ج.م لحد آخر الشهر" onChange={(e) => setLook({ ticker: { ...look.ticker, text: e.target.value } })} /> : null}
            </div>
            {design !== "list" || look.photos !== false ? (
              <div className="grid gap-1.5"><span className="text-[13px] font-bold">{design === "list" ? "شكل الصورة" : design === "grid" ? "شكل الكارت والصورة" : "حواف الكارت"}</span>
              <Segmented label={design === "list" ? "شكل الصورة" : design === "grid" ? "شكل الكارت والصورة" : "حواف الكارت"} value={design === "big" && look.imgShape === "circle" ? "rounded" : look.imgShape ?? "rounded"} onChange={(imgShape) => !readOnly && setLook({ imgShape })}
                options={[{ value: "rounded", label: "حواف دايرية" }, { value: "square", label: "مربعة" }, ...(design === "big" ? [] : [{ value: "circle" as const, label: design === "grid" ? "صورة دايرة" : "دايرة" }])]} /></div>
            ) : null}
          </div>
          <div className="grid content-start gap-2 self-start lg:sticky lg:top-0">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold">المعاينة</span>
              <Segmented size="sm" label="الجهاز" value={wide ? "pc" : "phone"} onChange={(v) => setWide(v === "pc")} options={[{ value: "phone", label: "موبايل" }, { value: "pc", label: "كمبيوتر" }]} />
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl bg-surface-3 p-3" style={shopVars(color, look.dark) as React.CSSProperties}>
              <div className={cn("mx-auto", wide ? "max-w-none" : "max-w-[390px]")}>
                <Suspense fallback={<span className="block h-80 animate-pulse rounded-xl bg-surface-2" />}>
                  <MenuPreview items={items} design={design} look={look} count={wide ? 8 : 6} chrome name={name} cats={cats} />
                </Suspense>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

/** ثيم المناسبة (Saqr 2026-12-27): بيشتغل لوحده من تاريخ البداية لتاريخ النهاية، ومعاينة حية بالطاقية على اللوجو وصورة الزبون.
 *  Saqr 2026-12-29: فوق الثيم الفعال؛ الضغط على ثيم بيفتح تبويبه، واللي بتكتبه مسودة ما بتشتغلش على الموقع لحد «اعتمد الثيم» */
function SeasonCard({ look, setLook, readOnly, cover }: { look: MenuLook; setLook: (p: Partial<MenuLook>) => void; readOnly: boolean; cover: string | null }) {
  const logo = useBrand().logo;
  type S = NonNullable<MenuLook["season"]>;
  const saved: S | null = look.season?.key ? look.season : null;
  const [draft, setDraft] = useState<S | null>(null);
  const open = (k: string) => setDraft(saved?.key === k ? { ...saved } : { key: k });
  const set = (p: Partial<S>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const changed = !!draft && JSON.stringify(draft) !== JSON.stringify(saved?.key === draft.key ? saved : null);
  const apply = () => { if (readOnly || !draft) return; setLook({ season: draft }); };
  const stop = () => { if (readOnly) return; setLook({ season: { key: "" } }); setDraft(null); };
  const shown = draft ? seasonNow({ ...draft, from: undefined, to: undefined }) : saved ? seasonNow({ ...saved, from: undefined, to: undefined }) : null;
  const live = seasonNow(saved);
  const def = draft && draft.key in SEASONS ? SEASONS[draft.key as keyof typeof SEASONS] : null;
  const savedName = saved && saved.key in SEASONS ? SEASONS[saved.key as keyof typeof SEASONS].name : "";
  const dates = (x: S) => (x.from || x.to ? `${x.from ?? "…"} ← ${x.to ?? "…"}` : "من غير تاريخ نهاية");
  return (
    <Card className="grid gap-3 p-4">
      <Head title="ثيم المناسبة" help="رسومات خفيفة متحركة فوق صورة الغلاف (الغلاف بيفضل باين)، نقشة ورا الأصناف، طاقية على اللوجو وصورة الزبون من غير ما تغطيهم، وجملة ترحيب بتعدّلها. اختار الثيم واكتب بياناته، وما بيشتغل على الموقع غير لما تدوس «اعتمد الثيم». بيشتغل لوحده من تاريخ البداية لتاريخ النهاية، ولو سبت التواريخ فاضية بيفضل شغال لحد ما توقفه." />
      <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border p-3", live ? "border-ok/40 bg-ok/10" : "border-line bg-surface-2")}>
        <span className={cn("size-2.5 shrink-0 rounded-full", live ? "bg-ok" : saved ? "bg-warn" : "bg-faint")} />
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] text-muted">الثيم الفعال</span>
          <span className="block text-[15px] font-black">{saved ? savedName : "مافي ثيم"}</span>
          {saved ? <span className="block text-[12.5px] text-muted">{dates(saved)} · {live ? "شغال على الموقع دلوقتي" : "مش شغال النهارده (برا التواريخ)"}</span> : null}
        </span>
        {saved && !readOnly ? <Button size="sm" variant="secondary" onClick={() => open(saved.key)}>تعديل</Button> : null}
        {saved && !readOnly ? <Button size="sm" variant="ghost" onClick={stop}>إيقاف الثيم</Button> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {SEASON_KEYS.map((k) => (
          <button key={k} type="button" disabled={readOnly} onClick={() => open(k)}
            className={cn("h-9 rounded-full border px-3 text-[13px] font-bold", draft?.key === k ? "border-primary bg-primary-soft text-primary" : "border-line")}>
            {SEASONS[k].name}{saved?.key === k ? " ✓" : ""}
          </button>
        ))}
      </div>
      {draft ? (
        <div className="grid gap-3 rounded-2xl border border-line p-3">
          <p className="text-[14px] font-black">{def?.name}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input type="date" label="من يوم" value={draft.from ?? ""} disabled={readOnly} onChange={(e) => set({ from: e.target.value || undefined })} />
            <Input type="date" label="لحد يوم" value={draft.to ?? ""} disabled={readOnly} onChange={(e) => set({ to: e.target.value || undefined })} />
            <Input label="جملة الترحيب" value={draft.greet ?? ""} placeholder={def?.greet} disabled={readOnly} onChange={(e) => set({ greet: e.target.value })} />
            <Input label="السطر الصغير جنبها" value={draft.sub ?? def?.sub ?? ""} disabled={readOnly} onChange={(e) => set({ sub: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-[12.5px] text-muted">{changed ? "مسودة: مش ظاهرة على الموقع لحد ما تعتمدها" : saved?.key === draft.key ? "ده الثيم المعتمد" : ""}</span>
            <Button variant="ghost" onClick={() => setDraft(null)}>إغلاق</Button>
            <Button disabled={readOnly || !changed} onClick={apply}>اعتمد الثيم</Button>
          </div>
        </div>
      ) : null}
      {shown ? (
        <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-2xl border border-line" style={seasonBg(shown)}>
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-3">
            {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <div className="size-full" style={{ background: "linear-gradient(135deg,#444,#111)" }} />}
            <SeasonArt art={shown.art} />
            <SeasonGreet s={shown} />
          </div>
          <div className="flex items-center gap-3 bg-surface px-4 pb-3 pt-9">
            {/* زي الموقع: اللوجو في دايرة سودا والطاقية على الدايرة (Saqr 2026-12-30) */}
            <span className="relative grid size-16 shrink-0 place-items-center rounded-full bg-black p-1.5 text-[22px] font-black text-brass shadow-sf ring-1 ring-line">{logo ? <img src={logo} alt="" className="size-full rounded-full object-contain" /> : "W"}<SeasonHat k={shown.key} w={64} shape="circle" /></span>
            <span className="flex-1 text-[16px] font-black">اسم المطعم</span>
            <span className="relative mt-2 size-14 shrink-0 rounded-full bg-line"><span className="absolute inset-[3px] rounded-full border-2 border-surface bg-surface-3" /><SeasonHat k={shown.key} w={56} shape="circle" /></span>
          </div>
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <div key={i} className="h-16 rounded-2xl bg-surface shadow-sf" />)}</div>
        </div>
      ) : null}
    </Card>
  );
}

/** «اختيارات على ذوقك» أول المنيو (Saqr 2026-12-28): تلقائي = الأكثر طلباً آخر 30 يوم، أو المطعم يختار الأصناف ويرتّبها */
function PicksCard({ ids, items, readOnly, onChange }: { ids: string[]; items: { id: string; name: { ar: string; en?: string }; available: boolean }[]; readOnly: boolean; onChange: (ids: string[]) => void }) {
  const [manual, setManual] = useState(ids.length > 0);
  const [q, setQ] = useState("");
  const byId = new Map(items.map((i) => [i.id, i]));
  const chosen = ids.filter((id) => byId.has(id));
  const hits = q.trim() ? items.filter((i) => !chosen.includes(i.id) && (i.name.ar.includes(q.trim()) || (i.name.en ?? "").toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 12) : [];
  const move = (k: number, d: number) => { const n = [...chosen]; [n[k], n[k + d]] = [n[k + d], n[k]]; onChange(n); };
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<Flame />} title="اختيارات على ذوقك 🔥" help="أول قسم في المنيو على الموقع: صنفين جنب بعض بصور كبيرة. تلقائي = أكتر 6 أصناف اتطلبت آخر 30 يوم (ولو السيستم لسه جديد: أول صنف بصورة من كل فئة). أو اختار الأصناف بنفسك ورتّبها (لحد 10)." />
      <div className="grid gap-2 sm:grid-cols-2">
        {([[false, "تلقائي", "الأكثر طلباً آخر 30 يوم، بيتغير لحاله"], [true, "أنا أختار", "الأصناف اللي تختارها بالترتيب اللي بدك إياه"]] as const).map(([m, title, body]) => (
          <button key={title} type="button" disabled={readOnly} onClick={() => { setManual(m); if (!m && ids.length) onChange([]); }}
            className={cn("grid gap-0.5 rounded-2xl border p-3 text-start", manual === m ? "border-primary bg-primary/10" : "border-line bg-surface-2")}>
            <span className="flex items-center gap-1.5 text-[14px] font-black">{manual === m ? <Check className="size-4 text-primary" /> : null}{title}</span>
            <span className="text-[12px] text-muted">{body}</span>
          </button>
        ))}
      </div>
      {manual ? (
        <div className="grid gap-2">
          {chosen.map((id, k) => (
            <div key={id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5">
              <span className="num w-6 text-center text-[12px] font-bold text-muted">{k + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{byId.get(id)?.name.ar}{byId.get(id)?.available === false ? <span className="ms-1 text-[11.5px] text-danger">(مقفول)</span> : null}</span>
              <button type="button" aria-label="لفوق" disabled={readOnly || k === 0} onClick={() => move(k, -1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-30"><ChevronUp className="size-4" /></button>
              <button type="button" aria-label="لتحت" disabled={readOnly || k === chosen.length - 1} onClick={() => move(k, 1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-30"><ChevronDown className="size-4" /></button>
              <button type="button" aria-label="شيل" disabled={readOnly} onClick={() => onChange(chosen.filter((x) => x !== id))} className="grid size-9 place-items-center rounded-lg border border-line text-danger"><X className="size-4" /></button>
            </div>
          ))}
          {chosen.length < 10 && !readOnly ? (
            <>
              <Input icon={<Search />} placeholder="ابحث عن صنف تضيفه" value={q} onChange={(e) => setQ(e.target.value)} />
              {hits.length ? <div className="flex flex-wrap gap-1.5">{hits.map((i) => <button key={i.id} type="button" onClick={() => { onChange([...chosen, i.id]); setQ(""); }} className="min-h-9 rounded-xl border border-line bg-surface px-3 text-[13px] font-semibold hover:border-primary">+ {i.name.ar}</button>)}</div> : null}
            </>
          ) : null}
          {!chosen.length ? <p className="text-[12.5px] text-muted">لحد ما تختار، الموقع بيعرض التلقائي.</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
