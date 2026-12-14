/** ملف الشركة (Saqr 2026-12-14): pure helpers over lists.company. */
import type { CompanyProfile } from "@/data/types";

export const LEGAL_KINDS = ["السجل التجاري", "البطاقة الضريبية", "رقم التسجيل بالقيمة المضافة", "كود النشاط", "رقم التأمينات الاجتماعية", "رخصة المحل", "الشهادة الصحية للمنشأة", "رخصة الدفاع المدني"];
export const DOC_CATS = ["عقود", "سجلات ورخص", "ضرائب", "تأمينات", "شهادات", "صور", "أخرى"];
export const LEGAL_FORMS = ["منشأة فردية", "شركة تضامن", "شركة توصية بسيطة", "شركة ذات مسؤولية محدودة", "شركة مساهمة", "شركة شخص واحد"];
export const SIGNER_ROLES = ["المحاسب", "المدير المالي", "المدير العام", "صاحب المنشأة"];

export const companyOf = (lists: { company?: CompanyProfile } | null | undefined): CompanyProfile => lists?.company ?? {};

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export interface Expiry { id: string; what: string; expires: string; days: number }
/** registrations and documents that ran out, or run out within `within` days */
export function expiries(c: CompanyProfile, today: string, within = 30): Expiry[] {
  const out: Expiry[] = [];
  const limit = addDays(today, within);
  const days = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  for (const l of c.legal ?? []) if (l.expires && l.expires <= limit) out.push({ id: `legal:${l.id}`, what: l.kind, expires: l.expires, days: days(l.expires) });
  for (const d of c.docs ?? []) if (d.expires && d.expires <= limit) out.push({ id: `doc:${d.id}`, what: d.name, expires: d.expires, days: days(d.expires) });
  return out.sort((a, b) => a.expires.localeCompare(b.expires));
}

/** how much of the profile is filled, 0..100 */
export function completeness(c: CompanyProfile): number {
  const checks = [c.nameAr, c.nameEn, c.legalForm, c.activity, c.contact?.address, c.contact?.phones, c.contact?.email, c.brand?.logo,
    (c.legal ?? []).some((l) => l.kind === "السجل التجاري" && l.number), (c.legal ?? []).some((l) => l.kind === "البطاقة الضريبية" && l.number),
    (c.banks ?? []).length > 0, (c.signers ?? []).length > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}
export const signerName = (c: CompanyProfile, role: string) => (c.signers ?? []).find((s) => s.role === role)?.name ?? "";
