/** الجنسيات (Saqr 2026-12-17): الكود ISO-2 في ملف الموظف، والاسم بالعربي في الشاشات والشيت */
export const NATIONS: { code: string; name: string }[] = [
  { code: "EG", name: "مصري" }, { code: "PS", name: "فلسطيني" }, { code: "SD", name: "سوداني" }, { code: "SY", name: "سوري" },
  { code: "JO", name: "أردني" }, { code: "YE", name: "يمني" }, { code: "LY", name: "ليبي" }, { code: "NG", name: "نيجيري" },
  { code: "SO", name: "صومالي" }, { code: "ET", name: "إثيوبي" }, { code: "ER", name: "إريتري" }, { code: "SS", name: "جنوب سوداني" },
  { code: "IQ", name: "عراقي" }, { code: "LB", name: "لبناني" }, { code: "SA", name: "سعودي" }, { code: "MA", name: "مغربي" },
  { code: "TN", name: "تونسي" }, { code: "DZ", name: "جزائري" }, { code: "PH", name: "فلبيني" }, { code: "IN", name: "هندي" },
];
const norm = (s: string) => s.trim().replace(/[أإآ]/g, "ا").replace(/ة$/, "").replace(/ه$/, "").replace(/ى$/, "ي");
/** «مصري» / «مصرية» / «EG» → "EG"; unknown text → null */
export function nationCode(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (!t) return null;
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  const n = norm(t);
  return NATIONS.find((x) => norm(x.name) === n || n.startsWith(norm(x.name)))?.code ?? null;
}
export const nationName = (code: string | null | undefined) => NATIONS.find((x) => x.code === code)?.name ?? (code || "—");
/** رقم البصمة رقم صحيح (Saqr 2026-12-17): «1,234» أو «12.0» من الشيت → «1234» / «12» */
export function fingerNo(v: string | number | null | undefined): string {
  const s = String(v ?? "").trim().replace(/[,\s٬،]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return /^\d+\.0*$/.test(s) ? s.split(".")[0] : s.replace(/[^\d]/g, "");
}
