/**
 * موقع الطلب أونلاين من بيانات النظام (Saqr 2026-12-25): الموقع بيفتح من غير دخول، فاللوجو والتعريف واللون والتليفونات
 * واللينكات اللي في ملف الشركة بتتنسخ لإعدادات الأونلاين (اللي الموقع بيقراها) أول ما تتغير، من أي شاشة مفتوحة للمالك أو الأدمن.
 */
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { CompanyProfile, OnlineBrand, OnlineSetup } from "@/data/types";
import { listsOf } from "../lib";
import { printOf } from "../print/setup";
import { kitchenTimeOf } from "@/modules/kitchen/autoTime";
import { coordsOf } from "../finance/delivery";
import { trimImage, useTrimmed } from "@/lib/trimImage";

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
  const branches = useLive("branches", undefined, { enabled: can }).data;
  // خانات الكسور من ثوابت النظام > الحسابات (Saqr 2026-12-26): الموقع يعرض المبالغ زيها
  const fin = useLive("finSettings", undefined, { enabled: can }).data[0];
  const places = (fin?.data as { moneyPlaces?: number } | undefined)?.moneyPlaces ?? 2;
  const done = useRef("");
  const company = mfg ? (listsOf(mfg) as { company?: CompanyProfile }).company : undefined;
  const raw = brandFromCompany(company).logo;
  // اللوجو على الموقع من غير الهوامش الزيادة (Saqr 2026-12-26)؛ بيستنى القص يخلص عشان ميكتبش مرتين
  const trimmed = useTrimmed(raw);
  const [ready, setReady] = useState(false);
  useEffect(() => { let off = false; setReady(false); if (!raw) { setReady(true); return; } void trimImage(raw).then(() => { if (!off) setReady(true); }); return () => { off = true; }; }, [raw]);
  useEffect(() => {
    if (!can || !mfg || !branches.length || !ready) return;
    const lists = listsOf(mfg) as ReturnType<typeof listsOf> & { company?: CompanyProfile };
    const co = { ...brandFromCompany(lists.company), logo: trimmed };
    // وقت التجهيز لكل فرع من «وقت المطبخ» (الوقت التقديري في صفحة متابعة الطلب)
    const prep = Object.fromEntries(branches.filter((b) => !b.isCentral).map((b) => [b.id, Math.max(1, Math.round(kitchenTimeOf(printOf(lists, b.id).kitchenTime).baseMin || 0))]));
    const spots = Object.fromEntries(branches.filter((b) => !b.isCentral).flatMap((b) => { const c = coordsOf(b.mapUrl); return c ? [[b.id, c]] : []; }));
    const cur: Partial<OnlineSetup> = lists.online ?? {};
    const want = lists.company ? { ...co, prep } : { logo: cur.logo ?? null, brand: cur.brand ?? {}, prep };
    const same = (cur.logo ?? null) === want.logo && JSON.stringify(cur.brand ?? {}) === JSON.stringify(want.brand) && JSON.stringify(cur.prep ?? {}) === JSON.stringify(prep) && (cur.places ?? 2) === places && JSON.stringify(cur.spots ?? {}) === JSON.stringify(spots);
    if (same) return;
    const key = JSON.stringify({ want, places, spots });
    if (done.current === key) return;
    done.current = key;
    void db.update("mfgSettings", mfg.id, { lists: { ...lists, online: { ...cur, logo: want.logo, brand: want.brand, prep, places, spots } } } as never).catch(() => (done.current = ""));
  }, [can, mfg, branches, db, places, ready, trimmed]);
  return null;
}
