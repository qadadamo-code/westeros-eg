/** فرق العدّ المسموح في عهدة الكاشير (Saqr 12-27): نقل من ثوابت النظام لاعدادات التشغيل > الكاشير */
import { Scale } from "lucide-react";
import { major, UNITS_PER_MAJOR } from "@/lib/money";
import { useDb } from "@/data/hooks";
import { Card, CardHeader, Input, useToast } from "@/ui";
import { baseOf, currencySymbol } from "../finance/currency";
import { saveSettings } from "../finance/ops";
import { useFinance } from "../finance/useFinance";

export function CountToleranceCard({ readOnly }: { readOnly: boolean }) {
  const fin = useFinance();
  const db = useDb();
  const { toast } = useToast();
  const s = fin.settings;
  const base = baseOf(s);
  const save = async (patch: Parameters<typeof saveSettings>[1], title = "تم الحفظ") => {
    try { await saveSettings(db, patch); toast({ tone: "success", title }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error)?.message ?? e) }); }
  };
  return (
    <Card>
      <CardHeader icon={<Scale />} title="فرق العدّ المسموح في عهدة الكاشير" subtitle="لو الفرق بين العدّ والمتوقع أقل من المبلغ ده، ما بيبانش إن فيه غلط في العدّ، والعجز ما بيتحسبش على حساب الموظف (بيروح فروق خزينة)" />
      <div className="grid gap-3 px-5 pb-5">
        <Input label={`أقل من (${currencySymbol(base)})`} dir="ltr" inputMode="decimal" disabled={readOnly} key={String(s.countTolerance ?? 0)} defaultValue={s.countTolerance ? String(s.countTolerance / UNITS_PER_MAJOR) : ""} placeholder="0 = أي فرق بيبان"
          onBlur={(e) => { const n = Number(e.target.value.replace(/,/g, "").trim() || 0); if (!Number.isFinite(n) || n < 0) { e.target.value = s.countTolerance ? String(s.countTolerance / UNITS_PER_MAJOR) : ""; return; } const u = major(n); if (u !== (s.countTolerance ?? 0)) void save({ countTolerance: u }, n ? `الفرق المسموح: أقل من ${n}` : "أي فرق في العدّ هيبان"); }} />
      </div>
    </Card>
  );
}
