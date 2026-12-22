/**
 * «حدد مقدم خدمة التوصيل» (Saqr 2026-12-22 20:30): طلب توصيل من غير مقدم خدمة ما بيتحسبش فيه نصيب المندوب، فالكاشير بيحدده
 * من شاشة الدفع أو طلبات التوصيل أو التوريد. بيتحفظ على الطلب نفسه، فالوردية والقيود وتوريد المندوب بيمشوا عليه بعدها.
 */
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { Order } from "@/data/types";
import { methodsOf, providersFor } from "@/modules/cc/finance/delivery";
import { Select, useToast } from "@/ui";

export function useProviders() {
  const { branchId } = useSession();
  const fin = useLive("finSettings").data[0];
  return providersFor(methodsOf((fin?.data ?? {}) as never), branchId);
}

/** the order needs a provider picked: a delivery order with none while the branch has some */
export const needsProvider = (o: Pick<Order, "mode" | "delivery"> | null | undefined, providers: unknown[]) => !!o && o.mode === "delivery" && !o.delivery?.providerId && providers.length > 0;

export async function setProvider(db: ReturnType<typeof useDb>, o: Pick<Order, "id" | "delivery">, providerId: string) {
  const base = o.delivery ?? { address: "", area: "", notes: "", lat: null, lng: null };
  await db.update("orders", o.id, { delivery: { ...base, providerId } });
}

export function ProviderPick({ order, label = "حدد مقدم خدمة التوصيل", onDone }: { order: Pick<Order, "id" | "delivery">; label?: string; onDone?: () => void }) {
  const db = useDb();
  const providers = useProviders();
  const { toast } = useToast();
  return (
    <Select
      aria-label={label}
      className="min-w-44 border-warn"
      value=""
      onChange={(e) => {
        const id = e.target.value;
        if (!id) return;
        void setProvider(db, order, id).then(onDone, (err) => toast({ tone: "error", title: "ما اتحفظش", description: String((err as Error)?.message ?? err) }));
      }}
      options={[{ value: "", label: `⚠ ${label}` }, ...providers.map((m) => ({ value: m.id, label: m.name }))]}
    />
  );
}
