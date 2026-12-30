/** علامات الصنف (صحي، حار، نباتي…) من كارت الصنف، ورمزها بيظهر على بطاقة الصنف في كل مكان (Saqr 2026-12-30). */
import type { MenuTag } from "@/data/types";
import { cn } from "@/lib/cn";

export const ITEM_TAGS: { id: MenuTag; emoji: string; ar: string; en: string }[] = [
  { id: "spicy", emoji: "🌶️", ar: "حار", en: "Spicy" },
  { id: "healthy", emoji: "🥗", ar: "صحي", en: "Healthy" },
  { id: "veg", emoji: "🌱", ar: "نباتي", en: "Vegetarian" },
  { id: "chef", emoji: "👨‍🍳", ar: "اختيار الشيف", en: "Chef's pick" },
  { id: "kids", emoji: "🧒", ar: "للأطفال", en: "Kids" },
  { id: "gluten_free", emoji: "🌾", ar: "بدون جلوتين", en: "Gluten-free" },
];

export const tagsOf = (tags: readonly string[] | null | undefined) => ITEM_TAGS.filter((t) => tags?.includes(t.id));

/** رموز العلامات جنب اسم الصنف؛ لما مفيش علامات ما بيرسمش حاجة */
export function TagIcons({ tags, lang = "ar", className, pill }: { tags: readonly string[] | null | undefined; lang?: "ar" | "en"; className?: string; pill?: boolean }) {
  const list = tagsOf(tags);
  if (!list.length) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5 leading-none", pill && "rounded-full bg-white/90 px-1.5 py-0.5 shadow-sf-sm", className)}>
      {list.map((t) => <span key={t.id} role="img" title={t[lang]} aria-label={t[lang]}>{t.emoji}</span>)}
    </span>
  );
}
