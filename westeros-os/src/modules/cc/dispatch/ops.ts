/** تحريك طلب التوصيل (Saqr 2026-12-02): المشرف بيعين المندوب، والمندوب بس اللي بيقول «استلمت» و«سلمت». */
import type { Db } from "@/data/hooks";
import type { DispatchInfo, Order } from "@/data/types";

const at = () => new Date().toISOString();
const disp = (o: Order, patch: Partial<DispatchInfo>) => ({ ...(o.dispatch ?? {}), ...patch }) as DispatchInfo;

export const assignDriver = (db: Db, o: Order, driverId: string | null) =>
  db.update("orders", o.id, { driverId, ...(o.deliveryStatus === "picked_up" || o.deliveryStatus === "delivered" ? {} : { deliveryStatus: driverId ? "assigned" : "pending" }), dispatch: disp(o, { assignedAt: driverId ? at() : null }) });

/** استلمت: وقت ما الطلب جهز بيتحفظ معاه علشان متوسط انتظار المندوب (وقت الوصول المتوقع) */
export const pickUp = (db: Db, o: Order, readyAt?: string | null) => db.update("orders", o.id, { deliveryStatus: "picked_up", dispatch: disp(o, { pickedUpAt: at(), readyAt: o.dispatch?.readyAt ?? readyAt ?? null, problem: null }) });

/** وصلت للزبون (شاشة المندوب «زر واحد»، Saqr 2026-12-11): الحالة لسه في الطريق، والوقت بيتسجل */
export const arrive = (db: Db, o: Order) => db.update("orders", o.id, { dispatch: disp(o, { arrivedAt: at() }) });

/** سلّمت (وخدت الفلوس): بيتسجل اللي حصّله والمكان لو معروف، فأي شكوى «موصلش» تتحل بالدليل */
export const deliver = (db: Db, o: Order, x?: { collected?: number; at?: { lat: number; lng: number } | null }) =>
  db.update("orders", o.id, { deliveryStatus: "delivered", dispatch: disp(o, { deliveredAt: at(), problem: null, ...(x?.collected ? { collected: { method: "cash", amount: x.collected } } : {}), ...(x?.at ? { dropAt: x.at } : {}) }) });

export const PROBLEMS = { no_answer: { icon: "📵", label: "الزبون مش بيرد" }, address: { icon: "📍", label: "العنوان غلط" }, refused: { icon: "✋", label: "رفض الطلب" } } as const;
export type ProblemKind = keyof typeof PROBLEMS;
/** زر «مشكلة»: بيظهر للمشرف فورًا. الحل (null) من المشرف أو لما المندوب يكمّل */
export const reportProblem = (db: Db, o: Order, kind: ProblemKind | null) => db.update("orders", o.id, { dispatch: disp(o, { problem: kind ? { kind, at: at() } : null }) });

/** لينك الخريطة للزبون: اللوكيشن لو متسجل، وإلا البحث بالعنوان */
export const navUrl = (o: Pick<Order, "delivery">) =>
  o.delivery?.lat != null && o.delivery?.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${o.delivery.lat},${o.delivery.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([o.delivery?.address, o.delivery?.area].filter(Boolean).join(" "))}`;
export const waUrl = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^0/, "20")}`;
