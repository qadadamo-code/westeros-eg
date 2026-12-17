/**
 * اسم النشاط في كل مكان (Saqr 2026-12-16 18:41): الاسم اللي متعرف في ملف الشركة > النشاط هو اسم المطعم اللي بيظهر
 * في كل الشاشات (القايمة، الدخول، شاشة الزبون، الطلب أونلاين، الحجز...). لما يتغير في ملف الشركة بيتنسخ لاسم المطعم.
 */
import { useEffect, useRef } from "react";
import { useSession } from "@/auth/session";
import { useLive, useRepo } from "@/data/hooks";
import type { CompanyProfile } from "@/data/types";

export function ActivityNameSync() {
  const repo = useRepo();
  const { restaurant, staff } = useSession();
  const mfg = useLive("mfgSettings", undefined, { enabled: !!staff }).data[0];
  const trade = (mfg?.lists as { company?: CompanyProfile } | undefined)?.company?.trade;
  const done = useRef("");
  useEffect(() => {
    if (!restaurant || !staff || !(staff.role === "owner" || staff.role === "admin")) return;
    const ar = (trade?.nameAr || trade?.nameEn || "").trim();
    const en = (trade?.nameEn || trade?.nameAr || "").trim();
    if (!ar) return;
    const cur = restaurant.name as { ar?: string; en?: string };
    const key = `${restaurant.id}|${ar}|${en}`;
    if ((cur?.ar ?? "") === ar && (cur?.en ?? "") === en) return;
    if (done.current === key) return;
    done.current = key;
    void repo.update("restaurants", restaurant.id, { name: { ar, en } } as never).catch(() => (done.current = ""));
  }, [restaurant, staff, trade?.nameAr, trade?.nameEn]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
