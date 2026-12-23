/** تحريك طلب التوصيل (Saqr 2026-12-02): المشرف بيعين المندوب، والمندوب بس اللي بيقول «استلمت» و«سلمت». */
import type { Db } from "@/data/hooks";
import type { DispatchInfo, Order } from "@/data/types";

const at = () => new Date().toISOString();
const disp = (o: Order, patch: Partial<DispatchInfo>) => ({ ...(o.dispatch ?? {}), ...patch }) as DispatchInfo;

export const assignDriver = (db: Db, o: Order, driverId: string | null) =>
  db.update("orders", o.id, { driverId, ...(o.deliveryStatus === "picked_up" || o.deliveryStatus === "delivered" ? {} : { deliveryStatus: driverId ? "assigned" : "pending" }), dispatch: disp(o, { assignedAt: driverId ? at() : null }) });

/** «نادي المندوب» (Saqr 2026-12-21): الوقت بيتسجل على الطلب، وشاشة المندوب بترن لما تشوفه */
export const callDriverAt = (db: Db, o: Order) => db.update("orders", o.id, { dispatch: disp(o, { calledAt: at() }) });

/** كود التسليم: 4 أرقام الزبون يشوفها في لينك المتابعة ويقولها للمندوب */
export const newOtp = () => String(1000 + Math.floor(Math.random() * 9000));
/** قبل ما لينك المتابعة يتبعت: الطلب لازم يكون له كود تسليم */
export const ensureOtp = async (db: Db, o: Order) => { if (!o.dispatch?.otp) await db.update("orders", o.id, { dispatch: disp(o, { otp: newOtp() }) }); };

/** استلمت: وقت ما الطلب جهز بيتحفظ معاه علشان متوسط انتظار المندوب، والوقت المتوقع للوصول للزبون */
export const pickUp = (db: Db, o: Order, readyAt?: string | null, roadMin?: number | null) =>
  db.update("orders", o.id, { deliveryStatus: "picked_up", dispatch: disp(o, { pickedUpAt: at(), readyAt: o.dispatch?.readyAt ?? readyAt ?? null, problem: null, otp: o.dispatch?.otp ?? newOtp(), etaAt: roadMin ? new Date(Date.now() + roadMin * 60000).toISOString() : (o.dispatch?.etaAt ?? null) }) });

/** وصلت للزبون (شاشة المندوب «زر واحد»، Saqr 2026-12-11): الحالة لسه في الطريق، والوقت بيتسجل */
export const arrive = (db: Db, o: Order) => db.update("orders", o.id, { dispatch: disp(o, { arrivedAt: at() }) });

/** سلّمت (وخدت الفلوس): بيتسجل اللي حصّله والمكان لو معروف، فأي شكوى «موصلش» تتحل بالدليل */
export const deliver = (db: Db, o: Order, x?: { collected?: number; at?: { lat: number; lng: number } | null; proof?: { kind: "photo" | "otp"; photo?: string | null } | null }) =>
  db.update("orders", o.id, { deliveryStatus: "delivered", dispatch: disp(o, { deliveredAt: at(), problem: null, ...(x?.collected ? { collected: { method: "cash", amount: x.collected } } : {}), ...(x?.at ? { dropAt: x.at } : {}), ...(x?.proof ? { proof: { ...x.proof, at: at() } } : {}) }) });

/** المشرف يقفل طلب اتسلم والمندوب نسي يدوس «سلّمت» (Saqr 2026-12-11 21:13) */
export const markDelivered = (db: Db, o: Order) =>
  db.update("orders", o.id, { deliveryStatus: "delivered", dispatch: disp(o, { pickedUpAt: o.dispatch?.pickedUpAt ?? at(), deliveredAt: at(), problem: null }) });

/**
 * تراجع المشرف (Saqr 2026-12-23): «اتسلم للمندوب» بالغلط يرجع الطلب للمطعم (جاهز للتسليم ولسه ما استلمش)،
 * و«اتسلم للزبون» بالغلط يرجعه في الطريق.
 */
export const undoPickUp = (db: Db, o: Order) =>
  db.update("orders", o.id, { deliveryStatus: o.driverId ? "assigned" : "pending", dispatch: disp(o, { pickedUpAt: null, arrivedAt: null, etaAt: null }) });
export const undoDelivered = (db: Db, o: Order) =>
  db.update("orders", o.id, { deliveryStatus: "picked_up", dispatch: disp(o, { deliveredAt: null }) });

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
