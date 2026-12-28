/** اعدادات التشغيل ← المخازن ← التوريد والنقل (Saqr 2026-12-28): رقابة سواق التوريد */
import { useDb } from "@/data/hooks";
import type { MfgSettings, TransportCfg } from "@/data/types";
import { Card, Input, Switch } from "@/ui";
import { listsOf } from "../lib";
import { transportOf } from "./transport";

export default function TransportSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  const cfg = transportOf(lists);
  const set = (p: Partial<TransportCfg>) => void db.update("mfgSettings", settings.id, { lists: { ...lists, supplyTransport: { ...cfg, ...p } } });
  const row = "flex flex-wrap items-center gap-3 rounded-2xl border border-line px-3 py-2.5";
  const help = "block text-[12.5px] text-muted";
  return (
    <Card className="grid gap-3 p-4">
      <div className={row}>
        <span className="min-w-0 flex-1"><Switch checked={cfg.on} disabled={readOnly} onChange={(on) => set({ on })} label="رقابة سواق التوريد" /><span className={help}>أمين المخزن بيختار السواق وقت الإرسال، والسواق بيشوف رحلاته في المخازن ← «رحلات التوريد». السواق لازم دوره عليه صلاحية «سواق توريد».</span></span>
      </div>
      {cfg.on ? (
        <>
          <div className={row}><span className="min-w-0 flex-1"><Switch checked={cfg.countAtLoad} disabled={readOnly} onChange={(countAtLoad) => set({ countAtLoad })} label="السواق يعد الحمولة وقت التحميل" /><span className={help}>الفرق وقت الاستلام بيتقسم على حسب عدّه.</span></span></div>
          <div className={row}><span className="min-w-0 flex-1"><Switch checked={cfg.loadPhoto} disabled={readOnly} onChange={(loadPhoto) => set({ loadPhoto })} label="صورة الحمولة إجباري" /></span></div>
          <div className={row}><span className="min-w-0 flex-1"><Switch checked={cfg.gps} disabled={readOnly} onChange={(gps) => set({ gps })} label="تتبع موقع السواق في الطريق" /><span className={help}>بيظهر في المخازن ← «متابعة النقل». الموقع بيتبعت بس والحمولة معاه.</span></span></div>
          <div className={row}><span className="min-w-0 flex-1"><Switch checked={cfg.code} disabled={readOnly} onChange={(code) => set({ code })} label="التسليم بكود" /><span className={help}>الفرع بيكتب الكود اللي على موبايل السواق قبل تأكيد الاستلام.</span></span></div>
          <div className={row}><span className="min-w-0 flex-1"><Switch checked={cfg.autoSplit} disabled={readOnly} onChange={(autoSplit) => set({ autoSplit })} label="تقسيم الفرق تلقائي" /><span className={help}>الناقص عن عدّ السواق على السواق، والناقص بين المرسل وعدّ السواق على المخزن اللي بعت. الفرق على السواق محتاج صلاحية «اعتماد فرق التوريد على السواق».</span></span></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="أقصى مدة للرحلة (دقيقة)" inputMode="numeric" dir="ltr" disabled={readOnly} value={String(cfg.maxTripMin)} onChange={(e) => set({ maxTripMin: Number(e.target.value.replace(/\D/g, "")) || 0 })} hint="بعدها الرحلة بتظهر متأخرة في متابعة النقل" />
            <Input label="تنبيه لو السواق وقف أكتر من (دقيقة)" inputMode="numeric" dir="ltr" disabled={readOnly} value={String(cfg.stopMin)} onChange={(e) => set({ stopMin: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
          </div>
        </>
      ) : null}
    </Card>
  );
}
