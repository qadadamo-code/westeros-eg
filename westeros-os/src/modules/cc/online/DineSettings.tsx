/**
 * التسويق > الطلب أونلاين (Saqr 2026-12-18):
 *   «الطلب من جوا المطعم»: QR لكل ترابيزة؛ الزبون يطلب من موبايله والطلب بيوصل لزرار «المحلي» في الكاشير، والدفع
 *   كاش أو كارت عند الكاشير أو تحويل بصورة الإشعار.
 *   «بوابة الدفع أونلاين»: اختيار الشركة والطرق جاهز للتعاقد؛ المفاتيح السرية بتتحط على السيرفر بس، والزبون مش بيشوف
 *   الدفع أونلاين إلا لما الربط يتأكد ويتفتح.
 */
import { useEffect, useRef, useState } from "react";
import { CreditCard, Printer, UtensilsCrossed } from "lucide-react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { channelsOf } from "@/data/channels";
import type { OnlineDine, OnlineGateway, OnlinePay, OnlineSetup } from "@/data/productionTypes";
import { Badge, Button, Card, Input, Segmented, Select, Switch } from "@/ui";
import { cn } from "@/lib/cn";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { Head } from "../Help";
import { dineOf, dineUrl } from "./setup";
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
  const [copies, setCopies] = useState("10");
  const grid = useRef<HTMLDivElement>(null);
  const channels = channelsOf(settings).filter((c) => c.kind === "dine_in");
  const slug = restaurant?.slug ?? "";
  const print = () => {
    const w = window.open("", "_blank");
    if (!w || !grid.current) return;
    w.document.write(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>QR الترابيزات</title><style>body{font-family:system-ui,sans-serif;margin:0}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding:10mm}.c{border:1px solid #999;border-radius:4mm;padding:5mm;text-align:center;break-inside:avoid}.c svg{width:45mm;height:45mm}.t{font-size:22pt;font-weight:900;margin-top:2mm}.s{font-size:10pt;color:#444}</style></head><body><div class="g">${grid.current.innerHTML}</div><script>onload=()=>print()</script></body></html>`);
    w.document.close();
  };
  return (
    <Card className="grid gap-3 p-4">
      <Head icon={<UtensilsCrossed />} title="الطلب من جوا المطعم (QR على الترابيزة)" help="الزبون يمسح الـQR اللي على ترابيزته، يطلب من موبايله، والطلب بيرن في الكاشير في زرار «المحلي». الكاشير يقبله فيتفتح طلب صالة على الترابيزة ويتبعت للمطبخ. محتاج «اللينك شغال» و«استلام من الفرع» يكونوا شغالين." />
      <div className="grid sm:grid-cols-2"><Switch boxed label="الطلب من الترابيزة شغال" checked={d.on} disabled={readOnly} onChange={(on) => void set({ on, branchId })} /></div>
      {d.on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {tills.length > 1 ? <Select label="الفرع" value={branchId ?? ""} options={tills.map((b) => ({ value: b.id, label: b.name.ar }))} disabled={readOnly} onChange={(e) => void set({ branchId: e.target.value || null })} /> : null}
            <Select label="قناة البيع" value={d.channelId ?? ""} options={[{ value: "", label: "قناة الصالة" }, ...channels.map((c) => ({ value: c.id, label: c.name }))]} disabled={readOnly} onChange={(e) => void set({ channelId: e.target.value || null })} />
          </div>
          <div className="grid gap-2">
            <span className="text-[13px] font-bold">الدفع</span>
            <PayDine value={d.pay} readOnly={readOnly} onChange={(pay) => void set({ pay })} />
            
          </div>
          <div className="grid gap-1 rounded-2xl bg-surface-2 p-3 text-[13px]">
            <p className="font-bold">نظام الصالة في الفرع: {HALL_LABEL[hall.system]} <span className="font-normal text-muted">(بيتغير من اعدادات التشغيل ← الصالة)</span></p>
            <p className="text-muted">{full ? "QR لكل ترابيزة. الزبون بيطلب ويكبس «نادي الجرسون»، والطلب بيرن على أجهزة الويتر، والجرسون بيأكده من جهازه فيتبعت للمطبخ."
              : hall.system === "semi" ? "QR واحد لكل الترابيزات. الكاشير بيقبل الطلب، والزبون بيشوف فاتورته و«انتظر طلبك» والويتر بيجيبله الأكل."
              : `QR واحد لكل الترابيزات. الكاشير بيقبل الطلب، والزبون ${hall.qr.on ? "بيتنقل لشاشة استدعاء الطلب لحد ما يجهز" : "بيشوف فاتورته ورقم طلبه ويستلم من الكاشير"}.`}</p>
          </div>
          {!full && slug ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <span className="text-[13px] font-bold">QR واحد لكل الترابيزات</span>
                <div className="flex items-end gap-2">
                  <Input className="w-24" label="عدد النسخ" inputMode="numeric" dir="ltr" value={copies} onChange={(e) => setCopies(e.target.value.replace(/\D/g, "").slice(0, 3))} />
                  <Button size="sm" icon={<Printer />} onClick={print}>اطبع</Button>
                </div>
              </div>
              <div ref={grid} className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: Math.max(1, Math.min(60, Number(copies) || 1)) }, (_, i) => (
                  <a key={i} className={cn("c grid justify-items-center gap-1 rounded-2xl border border-line bg-white p-2 text-black", i > 0 && "hidden print-only")} href={dineUrl(slug, branchId, "")} target="_blank" rel="noreferrer">
                    <QrSvg value={dineUrl(slug, branchId, "")} fg="#000" className="size-24" />
                    <div className="t text-[15px] font-black">امسح واطلب</div>
                    <div className="s text-[11px]">اطلب، ادفع، واستلم برقم طلبك</div>
                  </a>
                ))}
              </div>
              <p className="text-[12px] text-muted">دوس على الـQR عشان تجرب الطلب بنفسك.</p>
            </div>
          ) : null}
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
          {full && d.tables.length && slug ? (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2"><span className="text-[13px] font-bold">QR كل ترابيزة</span><Button size="sm" icon={<Printer />} onClick={print}>اطبع الكل</Button></div>
              <div ref={grid} className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {d.tables.map((t) => (
                  <a key={t} className="c grid justify-items-center gap-1 rounded-2xl border border-line bg-white p-2 text-black" href={dineUrl(slug, branchId, t)} target="_blank" rel="noreferrer">
                    <QrSvg value={dineUrl(slug, branchId, t)} fg="#000" className="size-24" />
                    <div className="t text-[16px] font-black">ترابيزة {t}</div>
                    <div className="s text-[11px]">امسح واطلب من موبايلك</div>
                  </a>
                ))}
              </div>
              <p className="text-[12px] text-muted">دوس على أي QR عشان تجرب الطلب بنفسك.</p>
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function PayDine({ value, readOnly, onChange }: { value: OnlinePay; readOnly: boolean; onChange: (v: OnlinePay) => void }) {
  return (
    <div className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <Switch boxed label="كاش عند الكاشير" checked={value.cash} disabled={readOnly} onChange={(cash) => onChange({ ...value, cash })} />
        <Switch boxed label="كارت عند الكاشير" checked={value.card} disabled={readOnly} onChange={(card) => onChange({ ...value, card })} />
        <Switch boxed label="تحويل (إنستاباي / فودافون كاش)" checked={value.wallet} disabled={readOnly} onChange={(wallet) => onChange({ ...value, wallet })} />
      </div>
      {value.wallet ? <TransferFields value={value} readOnly={readOnly} onChange={onChange} /> : null}
    </div>
  );
}

const GW_DEFAULT: OnlineGateway = { on: false, provider: "paymob", methods: ["card", "wallet"], mode: "test", merchantId: "", linked: false, dine: true };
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

/** بيانات التحويل اللي بتظهر للزبون: لينك إنستاباي بيفتح التطبيق، ورقم/لينك فودافون كاش (Saqr 2026-12-18) */
export function TransferFields({ value, readOnly, onChange }: { value: OnlinePay; readOnly: boolean; onChange: (v: OnlinePay) => void }) {
  const field = (k: "walletNo" | "instaLink" | "vfNo" | "vfLink", label: string, hint?: string) => (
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
      </div>
      <p className="text-[12px] text-muted">الزبون بيدوس على اللينك فيفتح التطبيق، وبيرفع صورة الوصل قبل ما يأكد الطلب. الكاشير بيشوف الوصل قبل ما يقبل.</p>
    </div>
  );
}
