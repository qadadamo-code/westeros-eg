/** تقييمات الزبائن: مين ليه علاقة بالطلب، حفظ متابعة خدمة العملاء، موافقة المدير (نقاط الموظفين)، كوبون التعويض، والنقاط التلقائية للتقييم الحلو */
import type { Db } from "@/data/hooks";
import type { GuestFeedback, MfgLists, Membership, Order } from "@/data/types";
import { major } from "@/lib/money";
import { K } from "../hr/model";
import { saveDoc } from "../hr/ops";
import { userTypeOf } from "../lib";
import { autoCredit, type BlameCat, type Care, type CarePerson, type RateSetup } from "./model";

const HOUR = 3_600_000;
const PRESENT = new Set(["in", "break_start", "break_end"]);

/** a staff member's group from the role: kitchen roles → المطبخ, the rest of the shift → الخدمة */
export function catOfMember(m: Pick<Membership, "id" | "role">, lists: MfgLists | null): BlameCat | null {
  if (m.role === "delivery") return "driver";
  if (m.role === "chef" || m.role === "kitchen") return "kitchen";
  const t = lists ? userTypeOf(m, lists) : null;
  if (t && /مطبخ|شيف|طباخ|كيتشن|kitchen|chef|cook/i.test(t.name)) return "kitchen";
  if (t && /مندوب|دليفري|توصيل|driver|delivery/i.test(t.name)) return "driver";
  return "service";
}

/**
 * Everyone related to the order: the staff clocked in at the branch when it was made (last punch before = in/break),
 * whoever took / served / accepted it, and its driver.
 */
export async function relatedPeople(db: Db, order: Order, members: Membership[], lists: MfgLists | null): Promise<Omit<CarePerson, "pts">[]> {
  const at = Date.parse(order.openedAt);
  const punches = await db.list("attendancePunches", { gte: { at: new Date(at - 16 * HOUR).toISOString() }, lte: { at: new Date(at + 1).toISOString() } }).catch(() => []);
  const last = new Map<string, { kind: string; at: string }>();
  for (const p of punches) {
    if (!p.membershipId || p.voided || (order.branchId && p.branchId && p.branchId !== order.branchId)) continue;
    const x = last.get(p.membershipId);
    if (!x || p.at > x.at) last.set(p.membershipId, { kind: p.kind, at: p.at });
  }
  const ids = new Set([...last].filter(([, p]) => PRESENT.has(p.kind)).map(([id]) => id));
  for (const id of [order.openedBy, order.waiterId, order.dispatch?.acceptedBy]) if (id) ids.add(id);
  const out: Omit<CarePerson, "pts">[] = [];
  for (const id of ids) {
    const m = members.find((x) => x.id === id);
    if (m && m.role !== "owner") out.push({ kind: "member", id, name: m.name, cat: catOfMember(m, lists) });
  }
  if (order.driverId) {
    const d = await db.get("finDocs", order.driverId).catch(() => null);
    if (d) out.push({ kind: "driver", id: d.id, name: d.name, cat: "driver" });
  }
  const rank: Record<string, number> = { kitchen: 0, service: 1, driver: 2 };
  return out.sort((a, b) => (rank[a.cat ?? "service"] - rank[b.cat ?? "service"]) || a.name.localeCompare(b.name, "ar"));
}

export const careOf = (f: GuestFeedback): Care => f.care ?? {};
export async function saveCare(db: Db, f: GuestFeedback, patch: Partial<Care>): Promise<GuestFeedback> {
  try {
    return await db.update("guestFeedback", f.id, { care: { ...careOf(f), ...patch } } as never);
  } catch (e) {
    if (/care|column|schema/i.test(String((e as Error)?.message))) throw new Error("not_ready");
    throw e;
  }
}

/** HR points rows for the staff in the list (drivers count in the driver ranking from the rating itself) */
async function writePoints(db: Db, people: CarePerson[], reason: string, date: string, fbId: string, by: string): Promise<string[]> {
  const ids: string[] = [];
  for (const p of people) if (p.kind === "member" && p.pts) ids.push((await saveDoc(db, null, { kind: K.points, memberId: p.id, name: reason, date, status: "active", data: { pts: p.pts, by, rating: fbId } })).id);
  return ids;
}

export async function decideBlame(db: Db, f: GuestFeedback, ok: boolean, by: string, people?: CarePerson[], note = ""): Promise<GuestFeedback> {
  const b = careOf(f).blame;
  if (!b || b.status !== "pending") throw new Error("not_pending");
  const final = people ?? b.people;
  const pointIds = ok && !b.none ? await writePoints(db, final, `تقييم زبون: ${b.reason || "تقييم ضعيف"}`, f.createdAt.slice(0, 10), f.id, by) : [];
  await db.audit(ok ? "rating.blame_approved" : "rating.blame_rejected", "guestFeedback", f.id, { people: final.map((p) => [p.name, p.pts]), none: b.none });
  return saveCare(db, f, { blame: { ...b, people: final, status: ok ? "approved" : "rejected", decidedBy: by, decidedAt: new Date().toISOString(), note, pointIds } });
}

const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => "CS-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => CODE_ABC[n % CODE_ABC.length]).join("");

/** المدير وافق على كوبون التعويض: عرض كوبون لمرة واحدة باسم الزبون وكود شخصي */
export async function approveCoupon(db: Db, f: GuestFeedback, by: string, customerId: string | null, edit?: Partial<NonNullable<Care["coupon"]>>): Promise<GuestFeedback> {
  const c0 = careOf(f).coupon;
  if (!c0 || c0.status !== "pending") throw new Error("not_pending");
  const c = { ...c0, ...(edit ?? {}) };
  const ends = new Date(Date.now() + Math.max(1, c.days) * 86_400_000).toISOString();
  const offer = c.offerId ? await db.get("promotions", c.offerId) : null;
  const promo = offer ?? await db.insert("promotions", {
    name: { ar: `تعويض تقييم: ${c.reason || "زبون"}`.slice(0, 80), en: "Rating make-good" }, kind: "coupon",
    type: c.kind === "pct" ? "percent" : c.kind === "amount" ? "amount" : "free_item", code: null,
    value: c.kind === "pct" ? Math.round(c.value * 100) : c.kind === "amount" ? major(c.value) : 1,
    target: null, window: { endsAt: ends }, channels: [], stackable: true, priority: 30, active: true, uses: 0, createdBy: db.actorId, campaignId: null, limits: { total: 1, perCustomer: 1 },
  } as never);
  const code = makeCode();
  await db.insert("couponCodes", { promotionId: promo.id, code, customerId, campaignId: null, usedAt: null, checkId: null, expiresAt: ends });
  await db.audit("rating.coupon_approved", "guestFeedback", f.id, { code, kind: c.kind, value: c.value });
  return saveCare(db, f, { coupon: { ...c, status: "approved", decidedBy: by, decidedAt: new Date().toISOString(), code, promotionId: promo.id } });
}

/** التقييم الحلو: النقاط للي ليهم علاقة بالطلب، تلقائي ومرة واحدة */
export async function creditGood(db: Db, f: GuestFeedback, s: RateSetup, related: Omit<CarePerson, "pts">[]): Promise<boolean> {
  const people = autoCredit(f as never, s, related);
  if (f.stars < s.needCareBelow || careOf(f).credit) return false;
  // mark first so a second screen doing the same skips it
  const marked = await saveCare(db, f, { credit: { at: new Date().toISOString(), people, pointIds: [] } });
  const pointIds = await writePoints(db, people, `تقييم زبون حلو ${f.stars}★`, f.createdAt.slice(0, 10), f.id, "تلقائي");
  if (pointIds.length) await saveCare(db, marked, { credit: { at: careOf(marked).credit!.at, people, pointIds } });
  return true;
}
