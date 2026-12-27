/** التسويق > الطلب أونلاين: تشغيل اللينك، التوصيل والاستلام، الفرع وقنوات البيع، أقل طلب، الفئات، الدفع، وخصم أول طلب. */
import { lazy, Suspense, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Globe, Share2, UserRound, LayoutGrid } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { channelsOf } from "@/data/channels";
import type { MenuLook, OnlineSetup } from "@/data/productionTypes";
import { cn } from "@/lib/cn";
import { Button, Card, Input, Segmented, Select, Switch, useToast } from "@/ui";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { useMenu } from "@/modules/pos/usePos";
import { Head } from "../Help";
import { listsOf } from "../lib";
import { isOnlineCh, onlineChannelsPlan, onlineOf, shopUrl, siteCatOrder } from "./setup";
import { itemChKey } from "@/data/channels";
import { payOf } from "./shopKit";

const MenuPreview = lazy(() => import("./MenuPreview"));
const MENU_FONT_LABELS: Record<NonNullable<MenuLook["font"]>, string> = { tajawal: "تجوّل (الأساسي)", plex: "IBM Plex عربي", cairo: "القاهرة Cairo", almarai: "المراعي Almarai", kufi: "كوفي Noto Kufi" };
import { DineCard, GatewayCard, SmsCard, TransferFields } from "./DineSettings";
import type { OnlinePay } from "@/data/productionTypes";

export default function OnlineSettings({ readOnly }: { readOnly: boolean }) {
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
  const chOpts = (kind: "delivery" | "takeaway") => [{ value: "", label: "أول قناة من النوع ده" }, ...channels.filter((c) => c.kind === kind).map((c) => ({ value: c.id, label: c.name }))];
  const tills = branches.filter((b) => !b.isCentral);
  const allItems = useLive("menuItems").data;
  const [splitting, setSplitting] = useState(false);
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
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast({ tone: "warn", title: "انسخ اللينك يدوي" }); }
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`اطلب من ${restaurant?.name.ar ?? "المطعم"} أونلاين: ${url}`)}`;

  return (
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
              <button key={k} type="button" disabled={readOnly} onClick={() => void put({ design: k })}
                className={"grid content-start gap-2 rounded-2xl border p-3 text-start transition-colors " + (on ? "border-primary bg-primary/10" : "border-line bg-surface-2")}>
                <span className="flex items-center gap-1.5 text-[14.5px] font-black">{on ? <Check className="size-4 text-primary" /> : null}{title}</span>
                <span className="text-[12px] text-muted">{body}</span>
                <Suspense fallback={<span className="block h-40 animate-pulse rounded-xl bg-surface-3" />}>
                  <MenuPreview items={menu.items} design={k} look={look} className="max-h-[340px]" />
                </Suspense>
              </button>
            );
          })}
        </div>
        {/* إعدادات طريقة العرض (Saqr 2026-12-26) */}
        <div className="grid gap-3 rounded-2xl border border-line p-3">
          <p className="text-[14px] font-black">طريقة العرض</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select label="نوع الخط" value={look.font ?? "tajawal"} disabled={readOnly} onChange={(e) => void setLook({ font: e.target.value as MenuLook["font"] })}
              options={Object.entries(MENU_FONT_LABELS).map(([value, label]) => ({ value, label }))} />
            <Segmented label="حجم الخط" value={look.size ?? "m"} onChange={(size) => void setLook({ size })} options={[{ value: "s", label: "صغير" }, { value: "m", label: "عادي" }, { value: "l", label: "كبير" }]} />
            <Select label="عرض الخصم" value={look.discount ?? "auto"} disabled={readOnly} onChange={(e) => void setLook({ discount: e.target.value as MenuLook["discount"] })}
              options={[{ value: "auto", label: "حسب التصميم" }, { value: "pct", label: "نسبة ٪" }, { value: "amount", label: "بالمبلغ «وفّر»" }, { value: "none", label: "مخفي (السعر بعد الخصم بس)" }]} />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Switch boxed label="عرض الوصف" checked={look.desc !== false} disabled={readOnly} onChange={(desc) => void setLook({ desc })} />
            <Switch boxed label="عرض السعر" checked={look.price !== false} disabled={readOnly} onChange={(price) => void setLook({ price })} />
            <Switch boxed label="شارات (الأكثر طلباً، ترند، جديد)" checked={look.badges !== false} disabled={readOnly} onChange={(badges) => void setLook({ badges })} />
          </div>
        </div>
      </Card>

      <Card className="grid gap-3 p-4">
        <Head icon={<UserRound />} title="دخول الزبون بجيميل أو فيسبوك" help="الزبون يعمل حساب بضغطة بحساب جوجل أو فيسبوك، وبياناته (الاسم والموبايل والعناوين والصورة) بتتحفظ في ملفه عندك في العملاء، واللي بتغيّره في ملفه بيظهر له. شغّل الزرار بعد ما الدخول ده يتفعّل في إعدادات قاعدة البيانات، وإلا الزبون هيشوف غلط." />
        <div className="grid gap-2 sm:grid-cols-2">
          <Switch boxed label="الدخول بجيميل (جوجل)" checked={!!o.login?.google} disabled={readOnly} onChange={(google) => void put({ login: { ...o.login, google } })} />
          <Switch boxed label="الدخول بفيسبوك" checked={!!o.login?.facebook} disabled={readOnly} onChange={(facebook) => void put({ login: { ...o.login, facebook } })} />
        </div>
      </Card>

      <Card className="grid gap-3 p-4">
        <Head title="نوع الطلب والفرع" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Switch boxed label="توصيل" checked={o.delivery} disabled={readOnly || (o.delivery && !o.takeaway)} onChange={(delivery) => void put({ delivery })} />
          <Switch boxed label="استلام من الفرع" checked={o.takeaway} disabled={readOnly || (o.takeaway && !o.delivery)} onChange={(takeaway) => void put({ takeaway })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {o.delivery ? <Select label="قناة البيع لطلبات التوصيل" value={o.deliveryChannelId ?? ""} options={chOpts("delivery")} disabled={readOnly} onChange={(e) => void put({ deliveryChannelId: e.target.value || null })} /> : null}
          {o.takeaway ? <Select label="قناة البيع لطلبات الاستلام" value={o.takeawayChannelId ?? ""} options={chOpts("takeaway")} disabled={readOnly} onChange={(e) => void put({ takeawayChannelId: e.target.value || null })} /> : null}
          {tills.length > 1 ? <Select label="الفرع اللي بيستقبل الطلبات" value={o.branchId ?? ""} options={[{ value: "", label: "الفرع الرئيسي" }, ...tills.map((b) => ({ value: b.id, label: b.name.ar }))]} disabled={readOnly} onChange={(e) => void put({ branchId: e.target.value || null })} /> : null}
        </div>
        {plan.changed ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-primary-soft px-3 py-2.5">
            <p className="min-w-0 flex-1 text-[13px]">الموقع شغال على نفس قناة الكاشير. خليه قناة بيع لحاله عشان تتحكم بالأصناف اللي تظهر أونلاين من غير ما تأثر على الكاشير (الأسعار بتضل زي ما هي).</p>
            {!readOnly ? <Button size="sm" disabled={splitting} onClick={() => void split()}>{splitting ? "لحظة…" : "خلي الأونلاين قناة لحاله"}</Button> : null}
          </div>
        ) : (o.delivery && isOnlineCh(o.deliveryChannelId)) || (o.takeaway && isOnlineCh(o.takeawayChannelId)) ? (
          <p className="text-[12.5px] text-ok">✓ الأونلاين قناة بيع لحاله: من المنيو افتح كارت الصنف ← «قنوات البيع المفعل فيها» أو جدول الأسعار، وشيل «أونلاين» عن الصنف اللي ما بدك يظهر.</p>
        ) : null}
        <p className="text-[12.5px] text-muted">منطقة التوصيل المربوطة بفرع بتروح لفرعها. مناطق التوصيل الشغالة: <span className="num">{zones.length}</span> (من اعدادات التشغيل ← التوصيل).</p>
      </Card>

      <Card className="grid gap-3 p-4">
        <Head title="الطلب والمواعيد" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="أقل طلب (جنيه، 0 = مفيش)" inputMode="decimal" dir="ltr" defaultValue={String(o.minOrder || 0)} disabled={readOnly} onBlur={(e) => void put({ minOrder: Math.max(0, Number(e.target.value) || 0) })} />
          <Input label="جملة الترحيب" defaultValue={o.welcome} disabled={readOnly} onBlur={(e) => e.target.value.trim() !== o.welcome && void put({ welcome: e.target.value.trim() })} />
          <Input label="نقاط تقييم الطلب (للزبون العضو، 0 = مفيش)" inputMode="numeric" dir="ltr" defaultValue={String(o.ratePoints ?? 10)} disabled={readOnly} onBlur={(e) => void put({ ratePoints: Math.max(0, Math.min(1000, Math.floor(Number(e.target.value) || 0))) })} />
          <Switch boxed label="الزبون يقدر يطلب لمعاد بعدين" description="في مواعيد شغل الفرع بس" checked={o.later !== false} disabled={readOnly} onChange={(later) => void put({ later })} />
        </div>
      </Card>

      <Card className="grid gap-3 p-4">
        <Head title="طرق الدفع" help="اللي بيظهر للزبون في آخر خطوة. لكل فرع تقدر تخلي طرق خاصة بيه. التحويل (محفظة أو إنستاباي) بيظهر برقم التحويل، والزبون بيبعت صورة التحويل واتساب، والكاشير بيتأكد قبل ما يقبل." />
        <PayRow label="كل الفروع" value={payOf(o, null)} readOnly={readOnly} onChange={(pay) => void put({ pay })} />
        {tills.length > 1 ? tills.map((b) => {
          const own = o.payBy?.[b.id];
          return (
            <div key={b.id} className="grid gap-2 rounded-2xl border border-line p-3">
              <Switch label={`طرق دفع خاصة لفرع ${b.name.ar}`} description={own ? "الفرع ده ليه طرقه تحت" : "الفرع ده ماشي على «كل الفروع»"} checked={!!own} disabled={readOnly}
                onChange={(on) => { const payBy = { ...(o.payBy ?? {}) }; if (on) payBy[b.id] = payOf(o, null); else delete payBy[b.id]; void put({ payBy }); }} />
              {own ? <PayRow value={own} readOnly={readOnly} onChange={(v) => void put({ payBy: { ...(o.payBy ?? {}), [b.id]: v } })} /> : null}
            </div>
          );
        }) : null}
        <p className="text-[12.5px] text-muted">الدفع أونلاين بالكارت محتاج ربط بشركة دفع، وإعداداتها تحت في «بوابة الدفع أونلاين».</p>
      </Card>

      <GatewayCard o={o} readOnly={readOnly} put={put} />

      <SmsCard o={o} readOnly={readOnly} put={put} />

      <DineCard o={o} readOnly={readOnly} put={put} />

      <Card className="grid gap-3 p-4">
        <Head title="خصم أول طلب أونلاين" help="بيتطبق لوحده لما الكاشير يقبل أول طلب لزبون رقمه مش متسجل قبل كده أو ملوش طلبات. بيشجّع الزبون يجرّب اللينك." />
        <div className="grid sm:grid-cols-2"><Switch boxed label="فيه خصم على أول طلب" checked={o.firstOrder.on} disabled={readOnly} onChange={(on) => void put({ firstOrder: { ...o.firstOrder, on } })} /></div>
        {o.firstOrder.on ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Segmented label="نوع الخصم" value={o.firstOrder.kind} onChange={(kind) => void put({ firstOrder: { ...o.firstOrder, kind } })} options={[{ value: "pct", label: "نسبة ٪" }, { value: "amount", label: "مبلغ" }]} />
            <Input label={o.firstOrder.kind === "pct" ? "النسبة ٪" : "المبلغ (جنيه)"} inputMode="decimal" dir="ltr" defaultValue={String(o.firstOrder.value)} key={o.firstOrder.kind} disabled={readOnly}
              onBlur={(e) => void put({ firstOrder: { ...o.firstOrder, value: Math.max(0, Math.min(o.firstOrder.kind === "pct" ? 100 : 1e6, Number(e.target.value) || 0)) } })} />
          </div>
        ) : null}
      </Card>

      <Card className="grid gap-3 p-4">
        <Head title="المنيو على اللينك" help="رتّب الفئات زي ما بدك تظهر على الموقع بالأسهم، وشيل العلامة عن اللي ما بدك تظهر. لو ولا فئة متعلّمة، كل الفئات بتظهر. الأصناف بتظهر بأسعار قناة البيع، والأصناف الخلصانة بتبان «خلص»." />
        <div className="grid gap-1.5">
          {siteCats.map((c, i) => {
            const on = o.catIds.includes(c.id);
            const move = (d: number) => { const ids = siteCats.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; void put({ catOrder: ids }); };
            return (
              <div key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5">
                <span className="num w-6 text-center text-[12px] font-bold text-muted">{i + 1}</span>
                <button type="button" disabled={readOnly} onClick={() => void put({ catIds: on ? o.catIds.filter((x) => x !== c.id) : [...o.catIds, c.id] })}
                  className={cn("inline-flex h-9 flex-1 items-center gap-2 rounded-lg px-2 text-start text-[13.5px] font-semibold", on ? "text-primary" : "")}>
                  <span className={cn("grid size-5 place-items-center rounded-md border-2", on ? "border-primary bg-primary text-white" : "border-line-strong")}>{on ? <Check className="size-3.5" strokeWidth={3} /> : null}</span>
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
}

function PayRow({ label, value, readOnly, onChange }: { label?: string; value: OnlinePay; readOnly: boolean; onChange: (v: OnlinePay) => void }) {
  return (
    <div className="grid gap-2">
      {label ? <span className="text-[13px] font-bold text-muted">{label}</span> : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <Switch boxed label="كاش عند الاستلام" checked={value.cash} disabled={readOnly} onChange={(cash) => onChange({ ...value, cash })} />
        <Switch boxed label="كارت عند الاستلام" checked={value.card} disabled={readOnly} onChange={(card) => onChange({ ...value, card })} />
        <Switch boxed label="تحويل (إنستاباي / فودافون كاش)" checked={value.wallet} disabled={readOnly} onChange={(wallet) => onChange({ ...value, wallet })} />
      </div>
      {value.wallet ? <TransferFields value={value} readOnly={readOnly} onChange={onChange} /> : null}
    </div>
  );
}
