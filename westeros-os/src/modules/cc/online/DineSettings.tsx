/**
 * التسويق > الطلب أونلاين (Saqr 2026-12-18):
 *   «الطلب من جوا المطعم»: QR لكل ترابيزة؛ الزبون يطلب من موبايله والطلب بيوصل لزرار «المحلي» في الكاشير، والدفع
 *   كاش أو كارت عند الكاشير أو تحويل بصورة الإشعار.
 *   «بوابة الدفع أونلاين»: اختيار الشركة والطرق جاهز للتعاقد؛ المفاتيح السرية بتتحط على السيرفر بس، والزبون مش بيشوف
 *   الدفع أونلاين إلا لما الربط يتأكد ويتفتح.
 */
import { useEffect, useState } from "react";
import { CreditCard, MessageSquareText, Printer, UtensilsCrossed } from "lucide-react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { channelsOf } from "@/data/channels";
import type { OnlineDine, OnlineGateway, OnlinePay, OnlineSetup, OnlineSms } from "@/data/productionTypes";
import { Badge, Button, Card, Input, Segmented, Select, Switch } from "@/ui";
import { cn } from "@/lib/cn";
import { useBrand } from "@/lib/brand";
import type { HallSystem } from "@/data/productionTypes";
import { CARD_CSS, DESIGN_LABEL, cardHtml, printPage, textsOf, type CardDesign, type CardTexts, type TableCardSetup } from "./tableCards";
import { Head } from "../Help";
import { dineFlow, dineOf, dineUrl } from "./setup";
import { listsOf } from "../lib";
import { HALL_LABEL, hallOf } from "../hall/setup";

export function DineCard({ o, readOnly, put }: { o: OnlineSetup; readOnly: boolean; put: (p: Partial<OnlineSetup>) => Promise<void> }) {
  const { restaurant, branches } = useSession();
  const settings = useLive("settings").data[0];
  const allTables = useLive("tables").data;
  const d = dineOf(o);
  const tills = branches.filter((b) => !b.isCentral);
  const branchId = d.branchId ?? tills.find((b) => b.isDefault)?.id ?? tills[0]?.id ?? null;
  const set = (p: Partial<OnlineDine>) => put({ dine: { ...d, ...p } });
  const floor = allTables.filter((t) => t.branchId === branchId && t.label.trim()).map((t) => t.label.trim()).sort((a, b) => a.localeCompare(b, "ar", { numeric: true }));
  const [count, setCount] = useState("");
  // نظام الصالة بتاع الفرع بيحدد شكل الـQR ومين بيأكد الطلب؛ بيتنسخ هنا علشان صفحة الزبون تقراه (Saqr 2026-12-18)
  const hall = hallOf(listsOf(useLive("mfgSettings").data[0]), branchId);
  const full = hall.system === "full";
  useEffect(() => {
    if (readOnly || !d.on) return;
    if (d.system !== hall.system || !!d.pickup !== hall.qr.on) void set({ system: hall.system, pickup: hall.qr.on });
  }, [readOnly, d.on, d.system, d.pickup, hall.system, hall.qr.on]); // eslint-disable-line react-hooks/exhaustive-deps
  const channels = channelsOf(settings).filter((c) => c.kind === "dine_in");
  const slug = restaurant?.slug ?? "";
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<UtensilsCrossed />} title="الطلب المحلي (QR على الترابيزة)" help="الزبون يمسح الـQR اللي على ترابيزته، يطلب من موبايله، والطلب بيرن في الكاشير في زرار «المحلي». الكاشير يقبله فيتفتح طلب صالة على الترابيزة ويتبعت للمطبخ. محتاج «اللينك شغال» و«استلام من الفرع» يكونوا شغالين." />
      <div className="grid sm:grid-cols-2"><Switch boxed label="الطلب من الترابيزة شغال" checked={d.on} disabled={readOnly} onChange={(on) => void set({ on, branchId })} /></div>
      {d.on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {tills.length > 1 ? <Select label="الفرع" value={branchId ?? ""} options={tills.map((b) => ({ value: b.id, label: b.name.ar }))} disabled={readOnly} onChange={(e) => void set({ branchId: e.target.value || null })} /> : null}
            <Select label="قناة البيع" value={d.channelId ?? ""} options={[{ value: "", label: "قناة الصالة" }, ...channels.map((c) => ({ value: c.id, label: c.name }))]} disabled={readOnly} onChange={(e) => void set({ channelId: e.target.value || null })} />
          </div>
          <p className="text-[12.5px] text-muted">طرق الدفع للطلب المحلي بتتحدد من تبويب «طرق الدفع والتحقق».</p>
          <div className="grid gap-2">
            <Segmented label="آخر خطوة عند الزبون" value={dineFlow(d)} onChange={(flow) => !readOnly && void set({ flow })}
              options={[{ value: "cashier", label: "ابعت الطلب للكاشير" }, { value: "waiter", label: "نادي الجرسون" }, { value: "show", label: "اطلب من الكاشير" }]} />
            <p className="text-[12.5px] text-muted">{dineFlow(d) === "cashier" ? "الزبون بيكبس «ابعت الطلب للكاشير» والطلب بيرن عند الكاشير يقبله."
              : dineFlow(d) === "waiter" ? "الزبون بيجهز طلبه ويكبس «نادي الجرسون»، والطلب بيوصل لأجهزة الويتر، والجرسون بيبعته."
              : "الزبون بيجهز طلبه بس، وبيكبس «اطلب من الكاشير» فبتطلعله شاشة بالطلب يعرضها على الكاشير. ما في إشي بيتبعت."}</p>
            {dineFlow(d) === "cashier" && full ? <p className="text-[12.5px] font-semibold text-warn">الفرع شغال بنظام الصالة الكاملة، فالجرسون بيأكد الطلب من جهازه قبل ما يوصل للكاشير.</p> : null}
            {dineFlow(d) === "waiter" && !full ? <p className="text-[12.5px] font-semibold text-warn">«نادي الجرسون» محتاج نظام الصالة الكاملة في الفرع (اعدادات التشغيل ← الصالة)، غير هيك الطلب بيروح للكاشير.</p> : null}
          </div>
          <div className="grid gap-1 rounded-2xl bg-surface-2 p-3 text-[13px]">
            <p className="font-bold">نظام الصالة في الفرع: {HALL_LABEL[hall.system]} <span className="font-normal text-muted">(بيتغير من اعدادات التشغيل ← الصالة)</span></p>
            <p className="text-muted">{full ? "QR لكل ترابيزة. الزبون بيطلب ويكبس «نادي الجرسون»، والطلب بيرن على أجهزة الويتر، والجرسون بيأكده من جهازه فيتبعت للمطبخ."
              : hall.system === "semi" ? "QR واحد لكل الترابيزات. الكاشير بيقبل الطلب، والزبون بيشوف فاتورته و«انتظر طلبك» والويتر بيجيبله الأكل."
              : `QR واحد لكل الترابيزات. الكاشير بيقبل الطلب، والزبون ${hall.qr.on ? "بيتنقل لشاشة استدعاء الطلب لحد ما يجهز" : "بيشوف فاتورته ورقم طلبه ويستلم من الكاشير"}.`}</p>
          </div>
          {full ? <div className="grid gap-2">
            <span className="text-[13px] font-bold">الترابيزات <span className="num text-muted">({d.tables.length})</span></span>
            <Input label="أسماء الترابيزات (افصل بفاصلة)" defaultValue={d.tables.join("، ")} key={d.tables.join("|")} disabled={readOnly}
              onBlur={(e) => { const tables = [...new Set(e.target.value.split(/[,،\n]+/).map((x) => x.trim().slice(0, 20)).filter(Boolean))].slice(0, 200); if (tables.join("|") !== d.tables.join("|")) void set({ tables }); }} />
            <div className="flex flex-wrap items-end gap-2">
              {floor.length ? <Button size="sm" variant="outline" disabled={readOnly} onClick={() => void set({ tables: floor })}>هات ترابيزات الصالة ({floor.length})</Button> : null}
              <Input className="w-28" label="أو عددها" inputMode="numeric" dir="ltr" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 3))} />
              <Button size="sm" variant="outline" disabled={readOnly || !Number(count)} onClick={() => { void set({ tables: Array.from({ length: Math.min(200, Number(count)) }, (_, i) => String(i + 1)) }); setCount(""); }}>اعمل من 1 لـ {count || "…"}</Button>
            </div>
          </div> : null}
          {slug && (!full || d.tables.length) ? <CardDesigner d={d} system={hall.system} readOnly={readOnly} slug={slug} branchId={branchId} onCard={(card) => void set({ card })} /> : null}
        </>
      ) : null}
    </Card>
  );
}

/** كروت الـQR (Saqr 2026-12-18): 3 تصاميم، تختار واحد، تعدل الكلام المكتوب فيه، وتشوفه قدامك قبل ما تطبع */
function CardDesigner({ d, system, readOnly, slug, branchId, onCard }: { d: OnlineDine; system: HallSystem; readOnly: boolean; slug: string; branchId: string | null; onCard: (c: TableCardSetup) => void }) {
  const brand = useBrand();
  const b = { name: brand.nameAr || brand.nameEn, nameEn: brand.nameEn, logo: brand.logo };
  const full = system === "full";
  const card: TableCardSetup = d.card ?? { design: 1 };
  const saved = textsOf(card, system);
  const [tx, setTx] = useState<CardTexts>(saved);
  const savedKey = JSON.stringify(saved);
  useEffect(() => setTx(JSON.parse(savedKey) as CardTexts), [savedKey]);
  const [copies, setCopies] = useState("10");
  const live: TableCardSetup = { design: card.design, texts: tx, lang: card.lang };
  const sample = full ? d.tables[0] ?? "1" : "";
  const url = dineUrl(slug, branchId, sample);
  const save = () => { if (!readOnly && JSON.stringify(tx) !== savedKey) onCard({ design: card.design, texts: tx, lang: card.lang }); };
  const pick = (design: CardDesign) => { if (!readOnly && design !== card.design) onCard({ design, lang: card.lang }); };
  const print = () => {
    const n = Math.max(1, Math.min(60, Number(copies) || 1));
    const cards = full ? d.tables.map((t) => cardHtml(live, system, b, dineUrl(slug, branchId, t), t))
      : Array.from({ length: n }, () => cardHtml(live, system, b, dineUrl(slug, branchId, ""), ""));
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(printPage(cards));
    w.document.close();
  };
  const field = (label: string, k: "head" | "sub" | "foot") => (
    <Input label={label} value={tx[k]} disabled={readOnly} maxLength={80} onChange={(e) => setTx({ ...tx, [k]: e.target.value })} onBlur={save} />
  );
  return (
    <div className="grid gap-3">
      <style>{CARD_CSS}</style>
      <span className="text-[13px] font-bold">شكل كارت الـQR</span>
      <div><Segmented size="sm" label="لغة الطباعة" value={card.lang ?? "ar"} onChange={(lang) => !readOnly && onCard({ ...card, texts: tx, lang })} options={[{ value: "ar", label: "عربي" }, { value: "en", label: "إنجليزي" }, { value: "both", label: "الاتنين" }]} /></div>
      <div className="grid grid-cols-3 gap-2">
        {([1, 2, 3] as CardDesign[]).map((k) => (
          <button key={k} type="button" disabled={readOnly} onClick={() => pick(k)}
            className={cn("grid justify-items-center gap-2 rounded-2xl border p-2 transition-colors", card.design === k ? "border-accent bg-accent/10" : "border-line bg-surface-2 hover:border-accent/50")}>
            <div className="pointer-events-none h-[123px] w-[86px] overflow-hidden">
              <div className="origin-top-right scale-[.24]" dangerouslySetInnerHTML={{ __html: cardHtml({ design: k }, system, b, url, sample) }} />
            </div>
            <span className="text-center text-[12px] font-bold leading-tight">{DESIGN_LABEL[k]}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <div className="grid content-start gap-2">
          {field("العنوان", "head")}
          {field("سطر تحت العنوان", "sub")}
          {!full ? field("السطر اللي تحت الكود", "foot") : null}
          {card.design === 2 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {tx.steps.map((s, i) => (
                <Input key={i} label={`خطوة ${i + 1}`} value={s} disabled={readOnly} maxLength={40} onBlur={save}
                  onChange={(e) => setTx({ ...tx, steps: tx.steps.map((x, j) => (j === i ? e.target.value : x)) })} />
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
          </div>
          <p className="text-[12px] text-muted">الاسم واللوجو بييجوا من ملف الشركة. {full ? "كل ترابيزة ليها كارت باسمها." : "كارت واحد لكل الترابيزات، اطبع منه العدد اللي محتاجه."}</p>
          <div className="mt-1 flex flex-wrap items-end gap-2 rounded-2xl bg-surface-2 p-3">
            {!full ? <Input className="w-24" label="عدد النسخ" inputMode="numeric" dir="ltr" value={copies} onChange={(e) => setCopies(e.target.value.replace(/\D/g, "").slice(0, 2))} /> : null}
            <Button icon={<Printer />} onClick={print}>{full ? `اطبع كروت الترابيزات (${d.tables.length})` : "اطبع"}</Button>
            <a className="text-[12px] font-bold text-accent underline" href={url} target="_blank" rel="noreferrer">جرب الطلب بنفسك</a>
          </div>
        </div>
        <div className="grid justify-items-center gap-1">
          <div className="h-[316px] w-[222px] overflow-hidden rounded-[14px] shadow-lg">
            <div className="origin-top-right scale-[.62]" dangerouslySetInnerHTML={{ __html: cardHtml(live, system, b, url, sample) }} />
          </div>
          <span className="text-[11px] text-muted">معاينة{full ? ` (ترابيزة ${sample})` : ""}</span>
        </div>
      </div>
    </div>
  );
}


export const GW_DEFAULT: OnlineGateway = { on: false, provider: "paymob", methods: ["card", "wallet"], mode: "test", merchantId: "", linked: false, dine: true };
const PROVIDERS: { id: OnlineGateway["provider"]; name: string; keys: string[] }[] = [
  { id: "paymob", name: "Paymob", keys: ["API Key", "Integration ID لكل طريقة دفع", "HMAC Secret", "iFrame ID"] },
  { id: "kashier", name: "Kashier", keys: ["Merchant ID", "Payment API Key", "Secret Key"] },
  { id: "fawry", name: "Fawry", keys: ["Merchant Code", "Security Key"] },
  { id: "geidea", name: "Geidea", keys: ["Merchant Public Key", "API Password"] },
];
const METHODS: { id: OnlineGateway["methods"][number]; label: string }[] = [
  { id: "card", label: "كارت (فيزا / ماستركارد / ميزة)" }, { id: "wallet", label: "محافظ الموبايل" }, { id: "applepay", label: "Apple Pay" }, { id: "kiosk", label: "كود دفع في المنافذ" },
];

export function GatewayCard({ o, readOnly, put }: { o: OnlineSetup; readOnly: boolean; put: (p: Partial<OnlineSetup>) => Promise<void> }) {
  const g = { ...GW_DEFAULT, ...(o.gateway ?? {}) };
  const set = (p: Partial<OnlineGateway>) => put({ gateway: { ...g, ...p } });
  const prov = PROVIDERS.find((x) => x.id === g.provider) ?? PROVIDERS[0];
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<CreditCard />} title="بوابة الدفع أونلاين" help="جهّز الشركة والطرق من دلوقتي. وقت التعاقد بنحط المفاتيح السرية على السيرفر (مش بتتكتب هنا ولا في الشات)، نجرب دفعة تجربة، وبعدها زر التفعيل بيتفتح." />
      <div className="flex flex-wrap items-center gap-2">
        {g.linked ? <Badge tone="ok" dot>اتربطت</Badge> : <Badge tone="warn" dot>لسه مش مربوطة (مستنية التعاقد)</Badge>}
        <Badge>{g.mode === "live" ? "حقيقي" : "تجربة"}</Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Switch boxed label="الدفع أونلاين يظهر للزباين" checked={g.on && g.linked} disabled={readOnly || !g.linked} onChange={(on) => void set({ on })}
          description={g.linked ? undefined : "مقفول لحد ما الربط يتأكد"} />
        <Switch boxed label="يظهر في الطلب من الترابيزة كمان" checked={g.dine} disabled={readOnly} onChange={(dine) => void set({ dine })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="شركة الدفع" value={g.provider} options={PROVIDERS.map((p) => ({ value: p.id, label: p.name }))} disabled={readOnly} onChange={(e) => void set({ provider: e.target.value as OnlineGateway["provider"] })} />
        <Segmented label="الوضع" value={g.mode} onChange={(mode) => void set({ mode })} options={[{ value: "test", label: "تجربة" }, { value: "live", label: "حقيقي" }]} />
        <Input label="رقم التاجر (Merchant ID)" dir="ltr" defaultValue={g.merchantId} key={g.provider} disabled={readOnly} onBlur={(e) => e.target.value.trim() !== g.merchantId && void set({ merchantId: e.target.value.trim().slice(0, 60) })} />
      </div>
      <div className="grid gap-2">
        <span className="text-[13px] font-bold text-muted">طرق الدفع</span>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {METHODS.map((m) => <Switch boxed key={m.id} label={m.label} checked={g.methods.includes(m.id)} disabled={readOnly} onChange={(on) => void set({ methods: on ? [...g.methods, m.id] : g.methods.filter((x) => x !== m.id) })} />)}
        </div>
      </div>
      <div className="rounded-2xl bg-surface-2 p-3 text-[12.5px]">
        <p className="font-bold">وقت التعاقد مع {prov.name} هنحتاج منهم:</p>
        <ul className="mt-1 list-disc ps-5 text-muted">{prov.keys.map((k) => <li key={k}>{k}</li>)}</ul>
        <p className="mt-1 text-muted">المفاتيح دي سرية: بتتحط على السيرفر بس، ومش بتتبعت في واتساب.</p>
      </div>
    </Card>
  );
}

const SMS_DEFAULT: OnlineSms = { on: false, provider: "victorylink", sender: "", linked: false, digits: 4, ttl: 5 };
const SMS_PROVIDERS: { id: OnlineSms["provider"]; name: string; keys: string[] }[] = [
  { id: "victorylink", name: "Victory Link", keys: ["Username", "Password", "Sender ID (اسم المرسل المعتمد)"] },
  { id: "cequens", name: "Cequens", keys: ["API Key", "Sender ID"] },
  { id: "smsmisr", name: "SMS Misr", keys: ["Username", "Password", "Sender Token"] },
  { id: "twilio", name: "Twilio", keys: ["Account SID", "Auth Token", "Verify Service SID"] },
  { id: "whatsapp", name: "واتساب (رسائل Meta الرسمية)", keys: ["Phone Number ID", "Access Token", "قالب رسالة الكود (Authentication template)"] },
];

/** شركة الرسائل (Saqr 2026-12-19): دخول الزبون برقم الموبايل وكود تحقق. بيتجهز دلوقتي ويتفعّل بعد الاشتراك والربط */
export function SmsCard({ o, readOnly, put }: { o: OnlineSetup; readOnly: boolean; put: (p: Partial<OnlineSetup>) => Promise<void> }) {
  const s = { ...SMS_DEFAULT, ...(o.sms ?? {}) };
  const set = (p: Partial<OnlineSms>) => put({ sms: { ...s, ...p } });
  const prov = SMS_PROVIDERS.find((x) => x.id === s.provider) ?? SMS_PROVIDERS[0];
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<MessageSquareText />} title="شركة الرسائل (كود التحقق)" help="الزبون يسجل دخول برقم موبايله، يوصله كود في رسالة، يكتبه ويدخل. جهّز الشركة واسم المرسل من دلوقتي. وقت الاشتراك بنحط المفاتيح السرية على السيرفر، نبعت رسالة تجربة، وبعدها زر التفعيل بيتفتح. لحد ما يتفعّل، تسجيل الدخول بالكود مش بيظهر في الموقع خالص." />
      <div className="flex flex-wrap items-center gap-2">
        {s.linked ? <Badge tone="ok" dot>اتربطت</Badge> : <Badge tone="warn" dot>لسه مش مربوطة (مستنية الاشتراك)</Badge>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Switch boxed label="الدخول بكود على الموبايل يظهر للزباين" checked={s.on && s.linked} disabled={readOnly || !s.linked} onChange={(on) => void set({ on })}
          description={s.linked ? undefined : "مقفول لحد ما الربط يتأكد"} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="شركة الرسائل" value={s.provider} options={SMS_PROVIDERS.map((p) => ({ value: p.id, label: p.name }))} disabled={readOnly} onChange={(e) => void set({ provider: e.target.value as OnlineSms["provider"] })} />
        <Input label="اسم المرسل (Sender ID)" hint="الاسم اللي بيظهر للزبون بدل الرقم، بيتسجل عند الشركة" dir="ltr" defaultValue={s.sender} key={`sn-${s.provider}`} disabled={readOnly}
          onBlur={(e) => { const v = e.target.value.trim().slice(0, 11); if (v !== s.sender) void set({ sender: v }); }} />
        <Segmented label="طول الكود" value={String(s.digits)} onChange={(v) => void set({ digits: v === "6" ? 6 : 4 })} options={[{ value: "4", label: "4 أرقام" }, { value: "6", label: "6 أرقام" }]} />
        <Segmented label="الكود صالح لمدة" value={String(s.ttl)} onChange={(v) => void set({ ttl: Number(v) })} options={[{ value: "3", label: "3 دقايق" }, { value: "5", label: "5 دقايق" }, { value: "10", label: "10 دقايق" }]} />
      </div>
      <div className="rounded-2xl bg-surface-2 p-3 text-[12.5px]">
        <p className="font-bold">وقت الاشتراك مع {prov.name} هنحتاج منهم:</p>
        <ul className="mt-1 list-disc ps-5 text-muted">{prov.keys.map((k) => <li key={k}>{k}</li>)}</ul>
        <p className="mt-1 text-muted">المفاتيح دي سرية: بتتحط على السيرفر بس، ومش بتتبعت في واتساب.</p>
      </div>
    </Card>
  );
}

/** بيانات التحويل اللي بتظهر للزبون: لينك إنستاباي بيفتح التطبيق، ورقم/لينك فودافون كاش (Saqr 2026-12-18) */
export function TransferFields({ value, readOnly, onChange }: { value: OnlinePay; readOnly: boolean; onChange: (v: OnlinePay) => void }) {
  const field = (k: "walletNo" | "instaLink" | "vfNo" | "vfLink" | "waNo", label: string, hint?: string) => (
    <Input label={label} hint={hint} dir="ltr" defaultValue={value[k] ?? ""} disabled={readOnly}
      onBlur={(e) => { const v = e.target.value.trim().slice(0, 200); if (v !== (value[k] ?? "")) onChange({ ...value, [k]: v }); }} />
  );
  return (
    <div className="grid gap-3 rounded-2xl border border-line p-3">
      <p className="text-[13px] font-bold text-muted">بيانات التحويل (اكتب اللي عندك بس)</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("instaLink", "لينك إنستاباي", "من تطبيق إنستاباي ← شارك لينك الدفع")}
        {field("walletNo", "رقم أو عنوان إنستاباي / محفظة")}
        {field("vfLink", "لينك فودافون كاش (لو موجود)")}
        {field("vfNo", "رقم فودافون كاش")}
        {field("waNo", "رقم واتساب لاستلام إشعار التحويل", "الزبون بيلاقي زر «ابعت الإشعار على واتساب» بيفتح المحادثة مع الرقم ده")}
      </div>
      <p className="text-[12px] text-muted">الزبون بيدوس على اللينك فيفتح التطبيق، وبيرفع صورة الوصل (اختياري) أو يبعت الإشعار على الواتساب. الكاشير بيتأكد من التحويل قبل ما يقبل.</p>
    </div>
  );
}
