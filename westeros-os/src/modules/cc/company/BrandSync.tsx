/** ملف الشركة → اسم النشاط واللوجو اللي بيظهروا في كل الشاشات (Saqr 2026-12-17) */
import { useEffect } from "react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import type { CompanyProfile } from "@/data/types";
import { setBrand } from "@/lib/brand";
import { useTrimmed } from "@/lib/trimImage";

export function BrandSync() {
  const { restaurant, staff } = useSession();
  const mfg = useLive("mfgSettings", undefined, { enabled: !!staff }).data[0];
  const co = (mfg?.lists as { company?: CompanyProfile } | undefined)?.company;
  const r = restaurant?.name as { ar?: string; en?: string } | undefined;
  // اللوجو من غير الهوامش الزيادة (Saqr 2026-12-26)
  const logo = useTrimmed(co?.brand?.logo || co?.brand?.icon || null);
  useEffect(() => {
    if (!mfg) return;
    const nameAr = (co?.trade?.nameAr || co?.trade?.nameEn || r?.ar || "").trim();
    const nameEn = (co?.trade?.nameEn || co?.trade?.nameAr || r?.en || "").trim();
    setBrand({ nameAr, nameEn, about: (co?.trade?.about ?? "").trim(), logo });
    // اسم التاب في المتصفح
    if (nameAr && /وستروس OS|^وستروس$/.test(document.title)) document.title = nameAr;
  }, [mfg, co?.trade?.nameAr, co?.trade?.nameEn, co?.trade?.about, logo, r?.ar, r?.en]);
  return null;
}
