/**
 * مين بيصنّع وفين (Saqr 2026-12-22): «تصنيع صنف» من جهاز المطبخ المركزي بس (لما يكون فيه جهاز متعرف)، كل جهاز بفئاته،
 * وكل مستخدم بالمنتجات المسموحاله. على الجهاز بيظهر بس اللي الجهاز والمستخدم سامحين بيه مع بعض.
 */
import { useMemo } from "react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import type { MfgLists, MfgProduct } from "@/data/types";
import { deviceOf, useDevices, useThisDevice } from "../devices/model";

export interface MakeAccess {
  loading: boolean;
  /** false = this isn't the central kitchen device (and one is registered) */
  deviceOk: boolean;
  /** false = the makers list is on and this user isn't on it */
  userOk: boolean;
  allows: (p: Pick<MfgProduct, "id" | "category">) => boolean;
  /** this machine is an approved central kitchen device */
  thisIsMfg?: boolean;
}

/** pure, for tests */
export function makeAccess(x: { mfgDeviceCount: number; thisIsMfg: boolean; cats: string[] | undefined; staffId: string | null; owner: boolean; makers: MfgLists["makers"] }): Omit<MakeAccess, "loading"> {
  const deviceOk = x.mfgDeviceCount === 0 || x.thisIsMfg;
  const on = !!x.makers?.on && !x.owner;
  const mine = x.staffId ? x.makers?.by?.[x.staffId] : undefined;
  const userOk = !on || mine !== undefined;
  const cats = x.thisIsMfg && x.cats?.length ? new Set(x.cats) : null;
  // [] أو ["*"] = كل المنتجات
  const prods = on && mine?.length && !mine.includes("*") ? new Set(mine) : null;
  return { deviceOk, userOk, allows: (p) => deviceOk && userOk && (!cats || cats.has(p.category)) && (!prods || prods.has(p.id)) };
}

export function useMakeAccess(): MakeAccess {
  const { staff } = useSession();
  const me = useThisDevice();
  const devices = useDevices();
  const [settings] = useLive("mfgSettings").data;
  const makers = settings?.lists?.makers;
  const mfg = devices.filter((r) => r.status === "active" && deviceOf(r).deviceKind === "mfg");
  const thisIsMfg = me.active && me.data?.deviceKind === "mfg";
  const key = `${mfg.length}|${thisIsMfg}|${(me.data?.mfgCats ?? []).join(",")}|${staff?.id}|${staff?.role}|${JSON.stringify(makers ?? null)}`;
  return useMemo(() => ({ loading: me.loading, thisIsMfg, ...makeAccess({ mfgDeviceCount: mfg.length, thisIsMfg, cats: me.data?.mfgCats, staffId: staff?.id ?? null, owner: staff?.role === "owner", makers }) }), [key, me.loading]); // eslint-disable-line react-hooks/exhaustive-deps
}
