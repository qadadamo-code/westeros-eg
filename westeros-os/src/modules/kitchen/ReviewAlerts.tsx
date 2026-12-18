/**
 * تقرير طلبات المطبخ المحتاجة مراجعة: الطلبات اللي ما اتعملتش جاهز في وقتها ولسه في «مراجعة»، بالشيف المشرف ووقت الإرسال.
 * Saqr 2026-12-16: بيظهر للمدير جوه «إقفال اليوم» بعد الرقم السري والصلاحية (مش لوحده مع التحديث)، وفي الإقفال التلقائي
 * بيوصل إشعار واضح في مركز التنبيهات لأصحاب صلاحية «مراجعة طلبات المطبخ المتأخرة».
 */
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ChefHat, ClipboardCheck } from "lucide-react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import type { Membership, Order, OrderItem } from "@/data/types";
import type { Repo } from "@/data/repo";
import { memberCan } from "@/modules/cc/perms";
import { notifyMembers } from "@/modules/cc/hall/staffPush";
import { saveRaw } from "@/lib/storage";
import { Button, Dialog } from "@/ui";
import { businessDayOf, hm, todayCairo } from "./review";

const inReview = (i: { reviewAt?: string | null; reviewResult?: string | null }) => !!i.reviewAt && !i.reviewResult;

export interface KitchenReview { groups: { order: Order; items: OrderItem[] }[]; key: string; /** يوم فات أو كل الورديات اتقفلت: وقت المراجعة */ due: boolean }

/** the orders of this branch still in «مراجعة» */
export function useKitchenReview(enabled: boolean): KitchenReview | null {
  const { branchId } = useSession();
  const lines = useLive("orderItems", { where: { status: ["sent", "preparing"] } }, { enabled }).data.filter(inReview);
  const orderIds = useMemo(() => [...new Set(lines.map((i) => i.orderId))], [lines]);
  const orders = useLive("orders", { where: { id: orderIds } }, { enabled: enabled && orderIds.length > 0 }).data.filter((o) => !branchId || o.branchId === branchId);
  const since = useMemo(() => new Date(Date.now() - 2 * 86_400_000).toISOString(), []);
  const shifts = useLive("shifts", { where: branchId ? { branchId } : {}, gte: { openedAt: since } }, { enabled: enabled && orders.length > 0 }).data;
  return useMemo(() => {
    const byId = new Map(orders.map((o) => [o.id, o]));
    const mine = lines.filter((i) => byId.has(i.orderId));
    if (!mine.length) return null;
    const first = mine.reduce((m, i) => (i.reviewAt! < m ? i.reviewAt! : m), mine[0].reviewAt!);
    const stale = businessDayOf(first) < todayCairo();
    const lastClose = shifts.filter((s) => s.status === "closed" && s.closedAt).reduce<string | null>((m, s) => (!m || s.closedAt! > m ? s.closedAt! : m), null);
    const dayEnded = !shifts.some((s) => s.status === "open") && !!lastClose && lastClose >= first;
    const groups = [...new Set(mine.map((i) => i.orderId))].map((id) => ({ order: byId.get(id)!, items: mine.filter((i) => i.orderId === id) }));
    return { groups, key: mine.map((i) => i.id).sort().join(","), due: stale || dayEnded };
  }, [lines, orders, shifts]);
}

/** التقرير جوه إقفال اليوم: «فتح المراجعة» أو «كمّل الإقفال» */
export function KitchenReviewDialog({ report, onClose, onContinue }: { report: KitchenReview | null; onClose: () => void; onContinue?: () => void }) {
  const nav = useNavigate();
  const members = useLive("memberships", undefined, { enabled: !!report }).data;
  if (!report) return null;
  const name = (id: string | null | undefined) => (id ? members.find((m) => m.id === id)?.name ?? "—" : "—");
  return (
    <Dialog open onClose={onClose} size="lg" title="تقرير طلبات المطبخ المحتاجة مراجعة" description="طلبات ما اتعملتش جاهز في الوقت المحدد. حدد على كل طلب: جاهز أو هدر أو خرج."
      footer={<div className="flex flex-wrap justify-end gap-2">
        {onContinue ? <Button variant="ghost" onClick={onContinue}>كمّل إقفال اليوم</Button> : <Button variant="ghost" onClick={onClose}>لاحقاً</Button>}
        <Button icon={<ClipboardCheck />} onClick={() => { onClose(); saveRaw("sufra-os.kds.view", "review"); nav("/kitchen?view=review"); }}>فتح المراجعة</Button>
      </div>}>
      <div className="grid gap-2" data-review-report>
        {report.groups.map(({ order, items }) => {
          const fired = items.reduce<string | null>((m, i) => (i.firedAt && (!m || i.firedAt < m) ? i.firedAt : m), null);
          return (
            <div key={order.id} className="grid gap-1 rounded-xl border border-line p-3 text-[14px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="num text-[16px]" dir="ltr">#{order.number}</b>
                <span className="inline-flex items-center gap-1"><ChefHat className="size-4 text-primary" aria-hidden />{name(items.find((i) => i.chefId)?.chefId)}</span>
                <span className="text-muted">الإرسال <span className="num" dir="ltr">{fired ? hm(fired) : "—"}</span></span>
              </div>
              <span className="text-[13px] text-muted">{items.map((i) => `${i.qty}× ${i.name.ar || i.name.en}`).join("، ")}</span>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

/** Saqr 2026-12-18: بعد إقفال اليوم التقرير بيروح للمدير (صلاحية مراجعة المطبخ) على جهازه كإشعار، مش للكاشير */
export async function notifyKitchenReview(repo: Repo, restaurantId: string, members: Membership[], lists: Parameters<typeof memberCan>[1], report: KitchenReview) {
  const ids = members.filter((m) => m.active !== false && memberCan(m, lists, "kitchen.review")).map((m) => m.id);
  if (!ids.length) return;
  const n = report.groups.length;
  await notifyMembers(repo, restaurantId, ids, {
    title: `🍳 ${n} طلب في المطبخ محتاج مراجعة`,
    body: `اتقفل اليوم وفيه طلبات ما اتعملتش جاهز: ${report.groups.slice(0, 4).map((g) => `#${g.order.number}`).join("، ")}`,
    url: `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/kitchen?view=review`,
    tag: `kitchen-review-${report.key.slice(0, 40)}`,
  });
}
