/**
 * (Saqr 2027-01-01 19:46-19:49)
 * ① أي جهاز أندرويد أو iOS مش متسجل كجهاز مطعم بيفتح بطريقة الجوال بالكامل، حتى التابلت العريض: the page is laid out at a
 *    phone width and the browser scales it to the screen. Registered restaurant devices (cashier, kitchen, entry…) keep their
 *    own wide screens.
 * ② جهاز المطبخ المركزي بيفتح على «تصنيع صنف» بس وما بيطلع منها.
 */
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isTouchOs } from "@/lib/pwa";
import { useThisDevice } from "./model";

const PHONE_W = 760; // under the md breakpoint (768), so every screen takes its phone layout
const WIDE = "width=device-width, initial-scale=1, viewport-fit=cover";
export const MFG_SCREEN = "/manufacturing/make";
/** what a manufacturing device may open: تصنيع صنف, and the supply request its shortage button opens */
const mfgAllows = (path: string) => path.startsWith(MFG_SCREEN) || path.startsWith("/stores/requests");

export function DeviceLayout() {
  const device = useThisDevice();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const registered = device.active && !!device.data;
  const phone = !device.loading && !registered && isTouchOs();

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    // a tablet (its short side 600px or more); a phone already lays out as a phone
    const tablet = Math.min(window.screen.width, window.screen.height) >= 600;
    meta.content = phone && tablet ? `width=${PHONE_W}, viewport-fit=cover` : WIDE;
  }, [phone]);

  const mfg = registered && device.data?.deviceKind === "mfg";
  // once, never in a loop: if تصنيع صنف itself sends the user away (no permission), the device stays where it landed
  // (Saqr 2027-01-01 22:27: جهاز التصنيع علق على شاشة بيضاء)
  const sent = useRef(0);
  useEffect(() => {
    if (!mfg || mfgAllows(pathname)) return;
    if (Date.now() - sent.current < 10_000) return;
    sent.current = Date.now();
    nav(MFG_SCREEN, { replace: true });
  }, [mfg, pathname, nav]);
  return null;
}
