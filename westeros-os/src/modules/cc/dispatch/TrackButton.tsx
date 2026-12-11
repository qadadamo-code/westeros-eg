/** «📲 لينك المتابعة» (Saqr 2026-12-11، التوصيل مرحلة 2): بيفتح واتساب برسالة جاهزة للزبون فيها لينك متابعة طلبه، ببلاش. */
import type { Order } from "@/data/types";
import { useDb } from "@/data/hooks";
import { useSession } from "@/auth/session";
import { cn } from "@/lib/cn";
import { ensureOtp } from "./ops";
import { trackUrl, trackWa } from "./track";

export function TrackButton({ o, phone, className, children }: { o: Order; phone: string; className?: string; children?: React.ReactNode }) {
  const db = useDb();
  const { restaurant } = useSession();
  if (!phone || !restaurant?.slug) return null;
  const href = trackWa(phone, restaurant.name.ar, o.number, trackUrl(restaurant.slug, o.id));
  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={(e) => { e.stopPropagation(); void ensureOtp(db, o).catch(() => undefined); }} className={cn(className)}>
      {children ?? "📲 لينك المتابعة"}
    </a>
  );
}
