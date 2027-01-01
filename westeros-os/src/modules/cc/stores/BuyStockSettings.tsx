/** اعدادات التشغيل ← المخازن ← دخول المشتريات (Saqr 2027-01-01): البضاعة المشتراة بتدخل المخزن بعد إيش */
import { useDb } from "@/data/hooks";
import type { MfgSettings } from "@/data/types";
import { Card, Segmented } from "@/ui";
import { listsOf } from "../lib";
import { BUY_STOCK, buyStockOf, type BuyStock } from "./buyStock";

export default function BuyStockSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  const mode = buyStockOf(lists);
  const set = (v: BuyStock) => { if (!readOnly && v !== mode) void db.update("mfgSettings", settings.id, { lists: { ...lists, buyStock: v } }); };
  return (
    <Card className="grid gap-3 p-4">
      <span className="text-[14px] font-bold">البضاعة المشتراة بتدخل المخزن بعد</span>
      <Segmented label="البضاعة المشتراة بتدخل المخزن بعد" value={mode} onChange={set} className="max-sm:grid max-sm:w-full max-sm:grid-cols-1" options={BUY_STOCK.map((x) => ({ value: x.value, label: x.label }))} />
      <p className="text-[13px] text-muted">{BUY_STOCK.find((x) => x.value === mode)!.help}</p>
      {mode !== "invoice" ? <p className="text-[12.5px] text-muted">الفاتورة اللي بتنسجل قبل الاستلام بيتعمل لها طلب شراء «تم الشراء» عند أمين المخزن عشان يوثق استلامه، ولحد ما توصل بتضل بحساب «بضاعة مستلمة لم تصل فاتورتها». أي فرق بالكمية بين الفاتورة والاستلام بيظهر بالحسابات ← المشتريات ← فروقات التوريد، وفرق السعر بيروح فروق الأسعار.</p> : null}
      <p className="text-[12.5px] text-muted">التغيير بيمشي على الفواتير والاستلامات الجديدة بس. فواتير صرف درج الكاشير دايماً بتدخل المخزن مع الفاتورة.</p>
    </Card>
  );
}
