/**
 * شركات التوصيل والتطبيقات (Saqr 2026-12-11). Two kinds of company:
 *  - «تطبيق طلبات» (طلبات، هنقرستيشن، أوبر إيتس…): the orders come from it. Contract «طلبات + توصيل» (its rider picks the
 *    order up: not a delivery order here) or «توريد طلبات بس» (we deliver it, with our drivers or an external fleet).
 *  - «شركة توصيل خارجية» (سبيد ديليفري…): no orders of its own; its drivers (not our staff) deliver our orders, managed in
 *    our driver screen (tracking shown to the customer) or handed over without tracking. Cash its drivers keep until a
 *    weekly / monthly settlement is owed by the company, up to a maximum debt.
 * Activating a company builds its sales channel, payment methods, delivery provider and accounts (./activate). Pure.
 */
import type { Units } from "@/lib/money";

export type PartnerKind = "app" | "fleet";
export type AppMode = "full" | "orders";
export type Cycle = "daily" | "weekly" | "biweekly" | "monthly";
export type PriceMode = "same" | "level2" | "level3" | "markup";

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  /** من القائمة الجاهزة (talabat، breadfast…)؛ فاضي = «شركة تانية» */
  known?: string | null;
  active: boolean;
  /** الفروع اللي شغالة معاها؛ فاضي = كل الفروع */
  branchIds: string[];
  phone?: string;
  note?: string;

  /* ── تطبيق طلبات ── */
  appMode?: AppMode;
  /** كود طلب التطبيق إجباري في الكاشير */
  codeRequired?: boolean;
  /** وقت التجهيز المتوقع بالدقايق (يظهر للكاشير والمطبخ) */
  prepMin?: number | null;
  /** «توريد طلبات بس»: مين بيوصل: مندوبينا (own) أو شركة توصيل خارجية (id الشركة) */
  deliveredBy?: "own" | string;
  pricing?: { mode: PriceMode; pct?: number };
  /** الأصناف اللي مش متاحة على التطبيق */
  offItems?: string[];
  commissionPct?: number;
  /** رسوم ثابتة على كل طلب */
  fixedFee?: Units;
  /** ضريبة على العمولة ٪ (14 في مصر) */
  commissionVatPct?: number;
  /** خصومات التطبيق: علينا، عليهم، ولا بالنص */
  discountBearer?: "us" | "them" | "half";
  /** طرق الدفع على التطبيق */
  payOnline?: boolean;
  payCash?: boolean;

  /* ── شركة توصيل خارجية ── */
  /** إدارة مناديبهم: من برنامجنا (تتبع) أو من غير برنامجنا */
  driversInApp?: boolean;
  /**
   * طرق التحصيل مع الشركة (Saqr 2026-12-12): أكتر من طريقة مع بعض، كل واحدة بقيمتها؛ فاضي/null = مش مفعّلة.
   * لو مش موجودة بتتحسب من النظام القديم (feeModel) في partsOf.
   */
  parts?: FeeParts;
  /** نصيب الشركة من رسوم التوصيل بيتحصّل: مع المندوب (بياخده من الزبون) أو على الحساب (يتجمع للتسوية) */
  collectVia?: "driver" | "account";
  /** التسعير مع الشركة (القديم، اختيار واحد) */
  feeModel?: "order" | "area" | "km" | "pct" | "monthly";
  feeValue?: Units;
  feePct?: number;
  monthlyFee?: Units;
  /** رسوم التوصيل اللي على الفاتورة لمين */
  feeTo?: "restaurant" | "company";
  /** مين بيحصّل الكاش من الزبون */
  cashBy?: "company" | "restaurant";
  /** رسومهم بتتخصم من اللي بيوردوه */
  deductFees?: boolean;
  /** أقصى مديونية على الشركة (فلوس مع مناديبهم) */
  maxDebt?: Units;
  /** نسبة التنبيه الأصفر من الحد */
  alertPct?: number;
  /** فوق الحد: رقم سري لمدير قبل ما نسلّم طلب جديد للشركة */
  pinOverLimit?: boolean;

  /* ── التحاسب ── */
  cycle?: Cycle;
  /** الحساب البنكي (أو الخزينة) اللي بتحوّل / بتورّد عليه */
  bankAccountId?: string | null;

  /* ── اللي اتعمل لها (ids) ── */
  channelId?: string | null;
  payMethodIds?: string[];
  deliveryMethodId?: string | null;
  receivableId?: string | null;
  commissionId?: string | null;
  discountId?: string | null;
  expenseId?: string | null;
  /** نسب العمولة القديمة: كل تعديل بيسري من تاريخه */
  history?: { from: string; commissionPct: number; fixedFee: Units; commissionVatPct: number }[];
  activatedAt?: string | null;
  /** اتنقلت من الإعدادات القديمة (طلبات / سبيد ديليفري) */
  migrated?: boolean;
}

export interface FeeParts {
  /** اشتراك شهري ثابت */
  monthly?: Units | null;
  /** نسبة الشركة ٪ من رسوم التوصيل اللي على الفاتورة (100 = كلها) */
  feeShare?: number | null;
  /** نسبة ٪ من قيمة الطلب (من غير رسوم التوصيل) */
  orderPct?: number | null;
  /** مبلغ ثابت على كل طلب */
  perOrder?: Units | null;
}

export const KIND_LABEL: Record<PartnerKind, string> = { app: "تطبيق طلبات", fleet: "شركة توصيل خارجية" };
export const APP_MODE_LABEL: Record<AppMode, string> = { full: "طلبات + توصيل (مندوب التطبيق بيستلم من المحل)", orders: "توريد طلبات بس (التوصيل علينا)" };
export const CYCLE_LABEL: Record<Cycle, string> = { daily: "يومي", weekly: "أسبوعي", biweekly: "كل أسبوعين", monthly: "شهري" };
export const CYCLE_DAYS: Record<Cycle, number> = { daily: 1, weekly: 7, biweekly: 14, monthly: 30 };
export const PRICE_LABEL: Record<PriceMode, string> = { same: "نفس أسعار المحل", markup: "زيادة نسبة ٪ على كل الأصناف", level2: "السعر التاني للصنف (جدول الأسعار)", level3: "السعر التالت للصنف (جدول الأسعار)" };
export const FEE_MODEL_LABEL: Record<NonNullable<Partner["feeModel"]>, string> = { order: "سعر ثابت للطلب", area: "حسب المنطقة", km: "حسب الكيلو", pct: "نسبة من الفاتورة", monthly: "اشتراك شهري" };

/** الشركات المعروفة، بنظامها الافتراضي (المالك بيعدّل وقت التفعيل) */
export interface Known { key: string; name: string; kinds: PartnerKind[]; countries: string[]; color: string }
export const KNOWN: Known[] = [
  { key: "talabat", name: "طلبات", kinds: ["app"], countries: ["EG", "KW", "AE", "QA", "BH", "OM", "JO", "IQ"], color: "#FF5A00" },
  { key: "breadfast", name: "بريد فاست", kinds: ["app"], countries: ["EG"], color: "#E6007E" },
  { key: "elmenus", name: "المنيوز", kinds: ["app"], countries: ["EG"], color: "#E41E26" },
  { key: "instashop", name: "انستاشوب", kinds: ["app"], countries: ["EG", "AE"], color: "#00A859" },
  { key: "mrsool", name: "مرسول", kinds: ["app", "fleet"], countries: ["EG", "SA"], color: "#00B5AD" },
  { key: "hungerstation", name: "هنقرستيشن", kinds: ["app"], countries: ["SA"], color: "#FFD000" },
  { key: "jahez", name: "جاهز", kinds: ["app"], countries: ["SA"], color: "#D7002A" },
  { key: "ubereats", name: "أوبر إيتس", kinds: ["app"], countries: ["SA", "AE", "JO"], color: "#06C167" },
  { key: "careem", name: "كريم", kinds: ["app", "fleet"], countries: ["AE", "JO", "SA"], color: "#4CBB17" },
  { key: "deliveroo", name: "ديليفرو", kinds: ["app"], countries: ["AE", "KW", "QA"], color: "#00CCBC" },
  { key: "noon", name: "نون فود", kinds: ["app"], countries: ["AE", "SA"], color: "#FEEE00" },
  { key: "bosta", name: "بوسطة", kinds: ["fleet"], countries: ["EG"], color: "#0C2D57" },
  { key: "speed", name: "سبيد ديليفري", kinds: ["fleet"], countries: ["EG"], color: "#1F6FEB" },
];
export const knownFor = (country: string | null | undefined, kind: PartnerKind) => KNOWN.filter((k) => k.kinds.includes(kind) && (!country || k.countries.includes(country)));

export function newPartner(id: string, kind: PartnerKind, name = "", known: string | null = null): Partner {
  return kind === "app"
    ? { id, name, kind, known, active: false, branchIds: [], appMode: "full", codeRequired: true, prepMin: 15, deliveredBy: "own", pricing: { mode: "same" }, offItems: [], commissionPct: 0, fixedFee: 0 as Units, commissionVatPct: 14, discountBearer: "us", payOnline: true, payCash: false, cycle: "weekly", bankAccountId: null, payMethodIds: [] }
    : { id, name, kind, known, active: false, branchIds: [], driversInApp: false, feeModel: "order", feeValue: 0 as Units, feePct: 0, monthlyFee: 0 as Units, feeTo: "company", cashBy: "company", deductFees: true, maxDebt: 0 as Units, alertPct: 80, pinOverLimit: false, cycle: "weekly", bankAccountId: null, payMethodIds: [] };
}

export const partnersOf = (data: { partners?: Partner[] } | null | undefined): Partner[] => (data?.partners ?? []).map((p) => ({ ...newPartner(p.id, p.kind), ...p }));

/** the till keeps the company's cash in its account (not the drawer): a fleet whose drivers settle later, or an app's own cash */
export const settlesLater = (p: Partner) => p.kind === "fleet" ? p.cashBy === "company" && (p.cycle ?? "daily") !== "daily" : true;

/** مديونية الشركة بالنسبة للحد: ok / قربت (أصفر) / عدّت (أحمر) */
export function debtLevel(p: Pick<Partner, "maxDebt" | "alertPct">, debt: number): "ok" | "near" | "over" {
  const max = p.maxDebt ?? 0;
  if (!max || debt <= 0) return "ok";
  if (debt > max) return "over";
  return debt >= (max * (p.alertPct ?? 80)) / 100 ? "near" : "ok";
}

/** نسب العمولة اللي كانت سارية في تاريخ معين (التعديل بيسري من تاريخه) */
export function termsAt(p: Partner, day: string): { commissionPct: number; fixedFee: Units; commissionVatPct: number } {
  const now = { commissionPct: p.commissionPct ?? 0, fixedFee: (p.fixedFee ?? 0) as Units, commissionVatPct: p.commissionVatPct ?? 0 };
  const past = [...(p.history ?? [])].sort((a, b) => (a.from < b.from ? 1 : -1));
  // history rows are the terms that were in force BEFORE `from`
  let t = now;
  for (const h of past) if (day < h.from) t = { commissionPct: h.commissionPct, fixedFee: h.fixedFee, commissionVatPct: h.commissionVatPct };
  return t;
}

/** عمولة التطبيق على مجموعة طلبات: النسبة من الإجمالي + الرسوم الثابتة لكل طلب + الضريبة على العمولة */
export function commissionOf(p: Partner, orders: { total: number; day: string }[]): { commission: Units; vat: Units; total: Units } {
  let c = 0, v = 0;
  for (const o of orders) {
    const t = termsAt(p, o.day);
    const one = Math.round((o.total * t.commissionPct) / 100) + t.fixedFee;
    c += one;
    v += Math.round((one * t.commissionVatPct) / 100);
  }
  return { commission: c as Units, vat: v as Units, total: (c + v) as Units };
}

/** طرق التحصيل المفعّلة؛ الشركات القديمة (اختيار واحد) بتتحول لنفس المعنى */
export function partsOf(p: Partner): FeeParts {
  if (p.parts) return p.parts;
  const share = p.feeTo === "company" ? 100 : null;
  switch (p.feeModel) {
    case "order": return { perOrder: (p.feeValue ?? 0) as Units };
    case "pct": return { orderPct: p.feePct ?? 0 };
    case "monthly": return { monthly: (p.monthlyFee ?? 0) as Units, feeShare: share };
    default: return { feeShare: share };
  }
}
export const collectViaOf = (p: Partner): "driver" | "account" => p.collectVia ?? "driver";
const on = (v: number | null | undefined): v is number => v != null && v > 0;

/** تكلفة الشركة على طلب واحد، مقسومة: اللي المندوب بياخده من الزبون واللي بيتجمع على الحساب (الشهري برّه، مرة في الشهر) */
export function fleetCost(p: Partner, bill: { total: number; deliveryFee: number }): { share: Units; pct: Units; fixed: Units; total: Units; viaDriver: Units; onAccount: Units } {
  const x = partsOf(p);
  const share = on(x.feeShare) ? Math.round((bill.deliveryFee * Math.min(100, x.feeShare)) / 100) : 0;
  const pct = on(x.orderPct) ? Math.round((Math.max(0, bill.total - bill.deliveryFee) * x.orderPct) / 100) : 0;
  const fixed = on(x.perOrder) ? x.perOrder : 0;
  const viaDriver = collectViaOf(p) === "driver" ? share : 0;
  const total = share + pct + fixed;
  return { share: share as Units, pct: pct as Units, fixed: fixed as Units, total: total as Units, viaDriver: viaDriver as Units, onAccount: (total - viaDriver) as Units };
}

/** رسوم شركة التوصيل على طلب (كل الطرق ما عدا الاشتراك الشهري) */
export function fleetFee(p: Partner, bill: { total: number; deliveryFee: number }): Units {
  return fleetCost(p, bill).total;
}

/** طرق التحصيل في سطر: «اشتراك 10,000 ج في الشهر + رسوم التوصيل كلها + 5٪ من الطلب + 10 ج للطلب» */
export function partsText(p: Partner, money: (u: number) => string): string {
  const x = partsOf(p);
  const out: string[] = [];
  if (on(x.monthly)) out.push(`اشتراك ${money(x.monthly)} في الشهر`);
  if (on(x.feeShare)) out.push(x.feeShare >= 100 ? "رسوم التوصيل كلها" : `${x.feeShare}٪ من رسوم التوصيل`);
  if (on(x.orderPct)) out.push(`${x.orderPct}٪ من قيمة الطلب`);
  if (on(x.perOrder)) out.push(`${money(x.perOrder)} على كل طلب`);
  return out.length ? out.join(" + ") : "من غير رسوم";
}

/** تكلفة التوصيل الفعلية للطلب الواحد في فترة (تقرير المقارنة بين الشركات) */
export function costPerOrder(p: Partner, orders: { total: number; deliveryFee: number }[], months = 1): { count: number; perOrderFees: Units; monthly: Units; total: Units; each: Units } {
  const fees = orders.reduce((a, o) => a + fleetFee(p, o), 0);
  const x = partsOf(p);
  const monthly = on(x.monthly) ? Math.round(x.monthly * months) : 0;
  const total = fees + monthly;
  return { count: orders.length, perOrderFees: fees as Units, monthly: monthly as Units, total: total as Units, each: (orders.length ? Math.round(total / orders.length) : 0) as Units };
}

/** أعمار المديونية: كل مبلغ لسه ما اتحصّلش حسب عمره بالأيام */
export function aging(items: { day: string; amount: number }[], today: string): { d0: number; d8: number; d15: number; d30: number } {
  const out = { d0: 0, d8: 0, d15: 0, d30: 0 };
  const t = Date.parse(today);
  for (const x of items) {
    const age = Math.floor((t - Date.parse(x.day)) / 86_400_000);
    if (age > 30) out.d30 += x.amount;
    else if (age > 14) out.d15 += x.amount;
    else if (age > 7) out.d8 += x.amount;
    else out.d0 += x.amount;
  }
  return out;
}

/** مطابقة كشف الشركة مع طلباتنا بكود الطلب */
export interface MatchRow { code: string; ours: number | null; theirs: number | null; status: "ok" | "diff" | "missing_ours" | "missing_theirs" }
export function matchStatement(ours: { code: string; total: number }[], theirs: { code: string; total: number }[], tolerance = 1000): MatchRow[] {
  const norm = (c: string) => c.trim().replace(/^#/, "").toUpperCase();
  const a = new Map<string, number>();
  for (const o of ours) if (o.code) a.set(norm(o.code), (a.get(norm(o.code)) ?? 0) + o.total);
  const b = new Map<string, number>();
  for (const o of theirs) if (o.code) b.set(norm(o.code), (b.get(norm(o.code)) ?? 0) + o.total);
  const rows: MatchRow[] = [];
  for (const [code, v] of a) {
    const w = b.get(code);
    rows.push({ code, ours: v, theirs: w ?? null, status: w == null ? "missing_theirs" : Math.abs(w - v) <= tolerance ? "ok" : "diff" });
  }
  for (const [code, w] of b) if (!a.has(code)) rows.push({ code, ours: null, theirs: w, status: "missing_ours" });
  const rank = { diff: 0, missing_ours: 1, missing_theirs: 2, ok: 3 };
  return rows.sort((x, y) => rank[x.status] - rank[y.status] || x.code.localeCompare(y.code));
}

/** what is wrong before activating, or "" */
export function partnerProblem(p: Partner, all: Partner[]): string {
  if (!p.name.trim()) return "اكتب اسم الشركة";
  if (all.some((x) => x.id !== p.id && x.kind === p.kind && x.name.trim() === p.name.trim())) return "الاسم موجود";
  if (p.kind === "app" && !p.payOnline && !p.payCash) return "اختار طريقة دفع واحدة على الأقل";
  if (p.kind === "app" && p.appMode === "orders" && p.deliveredBy && p.deliveredBy !== "own" && !all.some((x) => x.id === p.deliveredBy && x.kind === "fleet")) return "شركة التوصيل مش موجودة";
  if ((p.commissionPct ?? 0) < 0 || (p.commissionPct ?? 0) > 100) return "نسبة العمولة من 0 لـ 100";
  if (p.pricing?.mode === "markup" && !((p.pricing.pct ?? 0) > 0)) return "اكتب نسبة الزيادة";
  return "";
}
