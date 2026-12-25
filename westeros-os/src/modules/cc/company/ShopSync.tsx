/**
 * موقع الطلب أونلاين من بيانات النظام (Saqr 2026-12-25): الموقع بيفتح من غير دخول، فاللوجو والتعريف واللون والتليفونات
 * واللينكات اللي في ملف الشركة بتتنسخ لإعدادات الأونلاين (اللي الموقع بيقراها) أول ما تتغير، من أي شاشة مفتوحة للمالك أو الأدمن.
 */
import { useEffect, useRef } from "react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { CompanyProfile, OnlineBrand, OnlineSetup } from "@/data/types";
import { listsOf } from "../lib";

const first = (s: string | undefined) => (s ?? "").split(/[,،;\n/|]+/).map((x) => x.trim()).filter(Boolean)[0] ?? "";
const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => !!v && !!String(v).trim()).map(([k, v]) => [k, String(v).trim()]));

export function brandFromCompany(co: CompanyProfile | undefined): { logo: string | null; brand: OnlineBrand } {
  const c = co?.contact ?? {};
  return {
    logo: co?.brand?.logo || co?.brand?.logoPrint || co?.brand?.icon || null,
    brand: clean({
      about: co?.trade?.about, slogan: co?.slogan, color: co?.brand?.primary, phone: first(c.phones), whatsapp: first(c.whatsapp), email: c.email,
      address: c.address, website: c.website, facebook: c.facebook, instagram: c.instagram, tiktok: c.tiktok,
    }) as OnlineBrand,
  };
}

export function ShopSync() {
  const db = useDb();
  const { staff } = useSession();
  const can = !!staff && (staff.role === "owner" || staff.role === "admin");
  const mfg = useLive("mfgSettings", undefined, { enabled: can }).data[0];
  const done = useRef("");
  useEffect(() => {
    if (!can || !mfg) return;
    const lists = listsOf(mfg) as ReturnType<typeof listsOf> & { company?: CompanyProfile };
    if (!lists.company) return;
    const want = brandFromCompany(lists.company);
    const cur: Partial<OnlineSetup> = lists.online ?? {};
    const same = (cur.logo ?? null) === want.logo && JSON.stringify(cur.brand ?? {}) === JSON.stringify(want.brand);
    if (same) return;
    const key = JSON.stringify(want);
    if (done.current === key) return;
    done.current = key;
    void db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...cur, logo: want.logo, brand: want.brand } } } as never).catch(() => (done.current = ""));
  }, [can, mfg, db]);
  return null;
}
