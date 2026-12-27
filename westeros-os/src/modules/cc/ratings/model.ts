/**
 * تقييمات الزبائن (Saqr 2026-12-27 16:41-17:03). Pure (model.test.ts).
 * - الأسئلة في mfgSettings.lists.online.ratings: كل سؤال نجوم، مين بيتحمّله (مطبخ / خدمة / مندوب)، يظهر في أنهي نوع طلب، ووزن كل نجمة بالنقاط.
 * - التقييم بيتسجل بنص السؤال وقته (scores[].t) فالسجل يفضل زي ما هو لو الأسئلة اتغيرت.
 * - أقل من needCareBelow = محتاج تواصل خدمة العملاء؛ هي بتختار مين يتحمّل (واحد، أكتر، الكل، أو محدش) والمدير يوافق.
 *   المسؤولية تشاركية: كل واحد اتختار بياخد النقاط كاملة (مش بتتقسم).
 * - التقييم الحلو بيدّي النقاط تلقائي للي ليهم علاقة بالطلب.
 */
export type RateMode = "delivery" | "pickup" | "dine";
export type BlameCat = "kitchen" | "service" | "driver";
export const BLAME_LABEL: Record<BlameCat, string> = { kitchen: "المطبخ", service: "الخدمة والمشرف", driver: "المندوب" };
export const MODE_LABEL: Record<RateMode, string> = { delivery: "توصيل", pickup: "استلام", dine: "في المطعم" };

export interface RateQ {
  k: string;
  text: string;
  emoji?: string;
  on: boolean;
  /** مين بيتحمّل نتيجة السؤال ده */
  cats: BlameCat[];
  /** يظهر في أنهي نوع طلب */
  modes: RateMode[];
  /** نقاط كل نجمة من 1 لـ 5 (index 0 = نجمة واحدة) */
  weights: [number, number, number, number, number];
}
export interface RateSetup {
  questions: RateQ[];
  /** أقل من كده = محتاج تواصل */
  needCareBelow: number;
  /** لينك تقييم جوجل بيظهر للزبون لما كل النجوم 5 */
  googleUrl: string;
  /** كام تقييم وحش في الأسبوع لنفس الموظف/المندوب = تنبيه للمدير */
  badWeek: number;
}
export const W: RateQ["weights"] = [-2, -1, 0, 1, 2];
export const DEFAULT_RATE: RateSetup = {
  questions: [
    { k: "food", text: "جودة الأكل", emoji: "🍔", on: true, cats: ["kitchen"], modes: ["delivery", "pickup", "dine"], weights: W },
    { k: "service", text: "الخدمة", emoji: "🤝", on: true, cats: ["service"], modes: ["delivery", "pickup", "dine"], weights: W },
    { k: "driver", text: "المندوب", emoji: "🛵", on: true, cats: ["driver"], modes: ["delivery"], weights: W },
  ],
  needCareBelow: 4, googleUrl: "", badWeek: 3,
};
export const rateSetupOf = (r: Partial<RateSetup> | null | undefined): RateSetup => ({
  ...DEFAULT_RATE, ...(r ?? {}),
  questions: (r?.questions?.length ? r.questions : DEFAULT_RATE.questions).map((q) => ({ ...q, cats: q.cats ?? [], modes: q.modes?.length ? q.modes : ["delivery", "pickup", "dine"], weights: (q.weights?.length === 5 ? q.weights : W) as RateQ["weights"] })),
});
export const questionsFor = (s: RateSetup, mode: RateMode) => s.questions.filter((q) => q.on && q.text.trim() && q.modes.includes(mode));

/* ── the stored rating ── */
export interface Score { k: string; t: string; s: number }
export interface CarePerson { kind: "member" | "driver"; id: string; name: string; cat: BlameCat | null; pts: number }
export interface Care {
  status?: "open" | "contacting" | "closed";
  contacts?: { at: string; by: string; how: "call" | "whatsapp" | "note"; note: string }[];
  blame?: {
    status: "pending" | "approved" | "rejected";
    /** none = مفيش حد بيتحمّل (بموافقة المدير) */
    none: boolean;
    people: CarePerson[];
    reason: string; by: string; at: string;
    decidedBy?: string; decidedAt?: string; note?: string;
    /** hr «points» docs written on approval */
    pointIds?: string[];
  };
  coupon?: {
    status: "pending" | "approved" | "rejected";
    kind: "pct" | "amount" | "item";
    /** العرض المختار من «العروض والخصومات» (تصنيف تعويضات): الكوبون بيطلع كود شخصي منه (Saqr 2026-12-27) */
    offerId?: string | null; offerName?: string;
    value: number; days: number; reason: string; by: string; at: string;
    decidedBy?: string; decidedAt?: string; note?: string;
    code?: string; promotionId?: string; sentAt?: string; usedAt?: string | null;
  };
  /** التقييم الحلو: النقاط اللي اتدّت تلقائي */
  credit?: { at: string; people: CarePerson[]; pointIds: string[] };
}
export interface FbLike { id: string; stars: number; tags: string[]; comment: string; createdAt: string; scores?: Score[] | null; care?: Care | null; orderId: string | null; branchId: string | null }

export type CareState = "need" | "doing" | "wait" | "closed" | "good";
export const CARE_LABEL: Record<CareState, { label: string; dot: string; tone: string }> = {
  need: { label: "محتاج تواصل", dot: "🔴", tone: "bg-danger-soft text-danger" },
  doing: { label: "جاري المتابعة", dot: "🟡", tone: "bg-warn-soft text-warn" },
  wait: { label: "مستني موافقة المدير", dot: "🟠", tone: "bg-warn-soft text-warn" },
  closed: { label: "اتقفل", dot: "🟢", tone: "bg-ok-soft text-ok" },
  good: { label: "تقييم حلو", dot: "🟢", tone: "bg-ok-soft text-ok" },
};
export function careState(f: FbLike, s: RateSetup): CareState {
  const c = f.care ?? {};
  if (c.blame?.status === "pending" || c.coupon?.status === "pending") return "wait";
  if (c.status === "closed") return "closed";
  if (f.stars >= s.needCareBelow) return "good";
  if (c.status === "contacting" || c.contacts?.length || c.blame || c.coupon) return "doing";
  return "need";
}

export const modeOf = (tags: string[]): RateMode => (tags.includes("delivery") ? "delivery" : tags.includes("dine") || tags.includes("qr") ? "dine" : "pickup");
/** a rating without per-question scores (old ones) counts as one score for all */
export const scoresOf = (f: Pick<FbLike, "scores" | "stars">): Score[] => (f.scores?.length ? f.scores : [{ k: "*", t: "التقييم", s: f.stars }]);
const wOf = (s: RateSetup, k: string) => s.questions.find((q) => q.k === k)?.weights ?? W;
const catsOf = (s: RateSetup, k: string): BlameCat[] => (k === "*" ? ["kitchen", "service", "driver"] : s.questions.find((q) => q.k === k)?.cats ?? []);

/** points a person in this category gets from the rating (sum over the questions about them); cat null = every question */
export function pointsFor(f: Pick<FbLike, "scores" | "stars">, s: RateSetup, cat: BlameCat | null): number {
  let p = 0;
  for (const x of scoresOf(f)) if (cat == null || catsOf(s, x.k).includes(cat)) p += wOf(s, x.k)[Math.max(1, Math.min(5, x.s)) - 1] ?? 0;
  return p;
}
/** the driver's points from one rating (driver ranking): the driver questions only */
export const driverRatePts = (f: Pick<FbLike, "scores" | "stars">, s: RateSetup) => pointsFor(f, s, "driver");
/** the score of a category (avg of its questions), for the ranking */
export function catScore(f: Pick<FbLike, "scores" | "stars">, s: RateSetup, cat: BlameCat): number | null {
  const xs = scoresOf(f).filter((x) => catsOf(s, x.k).includes(cat));
  return xs.length ? xs.reduce((a, x) => a + x.s, 0) / xs.length : null;
}

/** people who get the automatic credit of a good rating: everyone related, each the points of the questions about their category */
export function autoCredit(f: FbLike, s: RateSetup, related: Omit<CarePerson, "pts">[]): CarePerson[] {
  if (f.stars < s.needCareBelow || f.care?.credit) return [];
  return related.map((p) => ({ ...p, pts: pointsFor(f, s, p.cat) })).filter((p) => p.pts > 0);
}

/** people with ≥ s.badWeek approved blames in the last 7 days */
export function badWeekPeople(rows: FbLike[], s: RateSetup, now: Date): { id: string; name: string; n: number }[] {
  const from = now.getTime() - 7 * 864e5;
  const n = new Map<string, { id: string; name: string; n: number }>();
  for (const f of rows) {
    const b = f.care?.blame;
    if (b?.status !== "approved" || new Date(f.createdAt).getTime() < from) continue;
    for (const p of b.people) { const x = n.get(p.id) ?? { id: p.id, name: p.name, n: 0 }; x.n++; n.set(p.id, x); }
  }
  return [...n.values()].filter((x) => x.n >= s.badWeek).sort((a, b) => b.n - a.n);
}

/** ranking of staff/drivers by rating points in a period: approved blames + automatic credits */
export function ratingBoard(rows: FbLike[]): { id: string; name: string; kind: CarePerson["kind"]; pts: number; good: number; bad: number }[] {
  const m = new Map<string, { id: string; name: string; kind: CarePerson["kind"]; pts: number; good: number; bad: number }>();
  const add = (p: CarePerson, good: boolean) => {
    const x = m.get(p.id) ?? { id: p.id, name: p.name, kind: p.kind, pts: 0, good: 0, bad: 0 };
    x.pts += p.pts; if (good) x.good++; else x.bad++;
    m.set(p.id, x);
  };
  for (const f of rows) {
    for (const p of f.care?.credit?.people ?? []) add(p, true);
    if (f.care?.blame?.status === "approved" && !f.care.blame.none) for (const p of f.care.blame.people) add(p, false);
  }
  return [...m.values()].sort((a, b) => b.pts - a.pts);
}

/** worst item of the week: items in orders rated below the line, most often */
export function worstItems(rows: { fb: FbLike; items: { itemId: string; name: string }[] }[], s: RateSetup): { itemId: string; name: string; n: number }[] {
  const m = new Map<string, { itemId: string; name: string; n: number }>();
  for (const r of rows) {
    const food = catScore(r.fb, s, "kitchen");
    if (food == null || food >= s.needCareBelow) continue;
    for (const it of new Map(r.items.map((i) => [i.itemId, i])).values()) { const x = m.get(it.itemId) ?? { ...it, n: 0 }; x.n++; m.set(it.itemId, x); }
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

/** for the driver ranking: order → the driver's stars (driver questions) and points (good rating: weights; low: approved blame of that driver) */
export function driverRateMaps(rows: FbLike[], s: RateSetup, driverIdOf: (orderId: string) => string | null | undefined) {
  const stars = new Map<string, number>(), pts = new Map<string, number>();
  for (const f of rows) {
    if (!f.orderId) continue;
    stars.set(f.orderId, Math.round(catScore(f, s, "driver") ?? f.stars));
    // good rating: the weights; low rating: only what the manager approved
    let p = f.stars >= s.needCareBelow ? Math.max(0, pointsFor(f, s, "driver")) : 0;
    const b = f.care?.blame;
    const d = driverIdOf(f.orderId);
    if (b?.status === "approved" && !b.none) for (const x of b.people) if (x.kind === "driver" && x.id === d) p += x.pts;
    pts.set(f.orderId, p);
  }
  return { stars, pts };
}
