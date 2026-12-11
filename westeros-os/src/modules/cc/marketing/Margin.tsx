/** هامش الربح بعد الخصم، تحت فورم العرض: السعر، تكلفة الوصفة، السعر بعد الخصم والهامش، والأحمر لما العرض يبيع تحت التكلفة. */
import { useMemo } from "react";
import { TrendingDown } from "lucide-react";
import { useLive } from "@/data/hooks";
import { formatMoney } from "@/lib/money";
import type { PromoDraft } from "@/modules/marketing/PromotionsPage";
import { useItemCost } from "../menu/itemCost";
import { promoMargins, type MarginItem } from "./margin";

const m = (u: number) => formatMoney(u, { lang: "ar" });
const p = (x: number | null) => (x == null ? "—" : `${x}%`);

/** the active menu items with their price and their cost (null = no recipe yet) */
export function useMenuCosts() {
  const items = useLive("menuItems", { where: { active: true }, orderBy: [{ field: "sort" }] }).data;
  const groups = useLive("modifierGroups").data;
  const mods = useLive("modifiers").data;
  const costOf = useItemCost(groups, mods);
  return useMemo(() => {
    const list: MarginItem[] = items.map((i) => ({ id: i.id, categoryId: i.categoryId, name: i.name.ar || i.name.en, price: i.price }));
    const byId = new Map(items.map((i) => [i.id, i]));
    return { items: list, cost: (id: string) => { const i = byId.get(id); return i ? costOf(i).total : null; } };
  }, [items, costOf]);
}

export default function Margin({ draft }: { draft: PromoDraft }) {
  const { items, cost } = useMenuCosts();
  const r = useMemo(() => promoMargins(draft, items, cost), [draft, items, cost]);
  if (!r.rows.length && !r.combo) return draft.type === "amount" && r.whole ? <p className="rounded-2xl bg-surface-2 px-4 py-2 text-[12.5px] text-muted">خصم مبلغ على الفاتورة كلها: الهامش بيبان في «تحليل المنيو» بعد البيع.</p> : null;
  const loss = r.rows.filter((x) => x.profitAfter != null && x.profitAfter < 0);
  const noCost = r.rows.filter((x) => x.cost == null).length;
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2 p-3">
      <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-2"><TrendingDown className="size-4 text-brass" />هامش الربح بعد الخصم (من تكلفة الوصفة)</span>
      {r.combo ? (
        <p className="text-[13px]">الكومبو بـ <b className="num">{m(r.combo.price)}</b> بدل <span className="num">{m(r.combo.listPrice)}</span> · التكلفة <span className="num">{r.combo.cost == null ? "ناقصة وصفة" : m(r.combo.cost)}</span> · الهامش <b className={`num ${r.combo.margin != null && r.combo.margin < 0 ? "text-danger" : ""}`}>{p(r.combo.margin)}</b></p>
      ) : (
        <>
          {loss.length ? <p className="rounded-xl bg-danger-soft px-3 py-1.5 text-[12.5px] text-danger">{loss.length} صنف هيتباع بأقل من تكلفته بالعرض ده.</p> : null}
          <div className="max-h-48 overflow-y-auto thin-scrollbar">
            <table className="w-full text-[12.5px]">
              <thead className="text-muted"><tr><th className="py-1 text-start font-medium">الصنف</th><th className="text-end font-medium">السعر</th><th className="text-end font-medium">التكلفة</th><th className="text-end font-medium">بعد الخصم</th><th className="text-end font-medium">الهامش</th></tr></thead>
              <tbody>
                {r.rows.slice(0, 60).map((x) => (
                  <tr key={x.id} className="border-t border-line/60">
                    <td className="py-1">{x.name}</td>
                    <td className="num text-end">{m(x.price)}</td>
                    <td className="num text-end text-muted">{x.cost == null ? "—" : m(x.cost)}</td>
                    <td className="num text-end">{m(x.after)}</td>
                    <td className={`num text-end font-semibold ${x.profitAfter != null && x.profitAfter < 0 ? "text-danger" : ""}`}>{p(x.marginBefore)} ← {x.after <= 0 && x.cost ? `خسارة ${m(x.cost)}` : p(x.marginAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {noCost ? <p className="text-[12px] text-muted">{noCost} صنف مالوش وصفة، فتكلفته مش معروفة.</p> : null}
        </>
      )}
    </div>
  );
}
