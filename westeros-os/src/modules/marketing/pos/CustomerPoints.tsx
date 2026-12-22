/** نقاط الزبون عند الكاشير (Saqr 2026-12-17, اقتراح 1): أول ما الزبون يتختار بيظهر تصنيفه ورصيده وقيمته، وزرار «استخدمها». */
import { useState } from "react";
import { Coins } from "lucide-react";
import { useLive } from "@/data/hooks";
import { useT } from "@/i18n/i18n";
import { formatMoney } from "@/lib/money";
import { tierFor } from "@/lib/promo";
import { TierBadge } from "../ui";
import { PointsCodeDialog } from "./PointsCodeDialog";
import { listsOf } from "@/modules/cc/lib";

/** استخدام النقاط من الكاشير (Saqr 2026-12-22): مقفول لحد ما يتفتح من إعدادات الولاء */
export function usePosRedeem() {
  const mfg = useLive("mfgSettings").data[0] ?? null;
  return !!listsOf(mfg).loyaltyX?.posRedeem;
}

export function CustomerPoints({ customerId, onUse }: { customerId: string | null | undefined; onUse?: () => void }) {
  const { lang } = useT();
  const [toCode, setToCode] = useState(false);
  const c = useLive("customers", { where: { id: customerId ?? "-" } }, { enabled: !!customerId }).data[0];
  const program = useLive("loyaltyPrograms", undefined, { enabled: !!customerId }).data[0];
  const posRedeem = usePosRedeem();
  if (!customerId || !c || !program?.enabled) return null;
  const tier = (c.tierId ? program.tiers.find((t) => t.id === c.tierId) : null) ?? tierFor(c.lifetimePoints ?? 0, program.tiers);
  const pts = c.loyaltyPoints ?? 0;
  const perks = [tier?.freeDelivery ? "توصيل مجاني" : null, tier?.monthlyItemId ? "هدية الشهر" : null].filter(Boolean);
  const can = posRedeem && pts >= program.minRedeem;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-brass/30 bg-brass-soft/50 px-3 py-2 text-[13px]">
      <TierBadge tier={tier} size="sm" />
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <Coins className="size-4 shrink-0 text-brass-text" />
        <b className="num">{pts.toLocaleString("en")}</b> نقطة
        <span className="text-muted">= {formatMoney(pts * program.pointValue, { lang })}</span>
        {perks.length ? <span className="truncate text-[11.5px] font-semibold text-ok">· {perks.join(" · ")} (من «عروض وكوبونات»)</span> : null}
      </span>
      {can ? (
        <span className="flex gap-1.5">
          {onUse ? <button type="button" onClick={onUse} className="h-7 rounded-full bg-brass px-3 text-[12px] font-bold text-white">استخدمها</button> : null}
          <button type="button" onClick={() => setToCode(true)} className="h-7 rounded-full border border-brass/50 bg-surface px-3 text-[12px] font-bold text-brass-text">حوّلها لكود</button>
        </span>
      ) : pts && posRedeem ? <span className="text-[12px] text-muted">أقل استخدام {program.minRedeem}</span> : null}
      {toCode ? <PointsCodeDialog open onClose={() => setToCode(false)} customer={c} program={program} /> : null}
    </div>
  );
}
