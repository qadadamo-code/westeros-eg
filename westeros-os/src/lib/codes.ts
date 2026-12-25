/**
 * الأكواد (Saqr 2026-12-22): كل كود = 3 حروف إنجليزي + الرقم التلقائي (WHS-003). الرقم المحفوظ ما بيتغيرش، والبادئة بتتعرض
 * في كل مكان. البحث والإكسل بيقبلوا الكود بالبادئة أو من غيرها. شجرة الحسابات وأرقام المستندات ما بتتغيرش.
 */
export const CODE_PREFIX = {
  branch: "BRN",
  warehouse: "WHS",
  supplier: "SUP",
  raw: "RAW",
  made: "MFG",
  sale: "MNU",
  staff: "EMP",
  /** مستخدم مش موظف (Saqr 2026-12-25) */
  user: "USR",
  centre: "CST",
  asset: "AST",
  device: "POS",
} as const;
export type CodeKind = keyof typeof CODE_PREFIX;
const PAD: Partial<Record<CodeKind, number>> = { branch: 3, warehouse: 3, supplier: 3, asset: 3, centre: 2, device: 2, staff: 3, user: 3 };

/** «WHS-003»; empty stays empty; a code that already has letters is shown as it is */
export function fmtCode(kind: CodeKind, code: string | number | null | undefined): string {
  if (code == null) return "";
  const s = String(code).trim();
  if (!s) return "";
  // made products keep their stored «M012»: shown as «MFG-012»
  const m = kind === "made" ? s.match(/^M(\d+)$/i) : null;
  if (m) return `${CODE_PREFIX.made}-${m[1].padStart(3, "0")}`;
  if (/[A-Za-z]/.test(s)) return s.toUpperCase();
  const pad = PAD[kind] ?? 0;
  return `${CODE_PREFIX[kind]}-${/^\d+$/.test(s) && pad ? s.padStart(pad, "0") : s}`;
}

/** the stored number from what a person typed: «WHS-003», «whs 3», «3» → «3»; anything else as typed */
export function bareCode(typed: string | number | null | undefined): string {
  const s = String(typed ?? "").trim();
  const m = s.match(/^[A-Za-z]{1,3}[\s\-_]*(\d+)$/);
  if (m) return String(Number(m[1]));
  if (/^\d+$/.test(s)) return String(Number(s));
  return s;
}

/** does a typed search hit this code (with or without the prefix, leading zeros ignored)? */
export function codeHit(q: string, kind: CodeKind, code: string | number | null | undefined): boolean {
  const n = q.trim().toLowerCase();
  if (!n || code == null || String(code) === "") return false;
  if (fmtCode(kind, code).toLowerCase().includes(n)) return true;
  const raw = String(code).toLowerCase();
  if (raw.includes(n)) return true;
  const b = bareCode(n);
  return /^\d+$/.test(b) && bareCode(code) === b;
}

/** a stock item's code: made items (kind prep) are MFG, the rest RAW */
export const itemCode = (i: { sku?: string | null; kind?: string } | null | undefined) => (i ? fmtCode(i.kind === "prep" ? "made" : "raw", i.sku) : "");
/** search helper for a stock item */
export const itemHit = (q: string, i: { sku?: string | null; kind?: string }) => codeHit(q, i.kind === "prep" ? "made" : "raw", i.sku);
