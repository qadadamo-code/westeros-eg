/**
 * موقع الطلب أونلاين منفصل عن السيستم (Saqr 2026-12-25): صفحات الزبون (/r/...) بتتفتح على /order/ مش /app/،
 * فلما السيستم يكون متثبت على الموبايل لينك الطلب ما بيفتحش جواه، وتثبيت الموقع بيثبت موقع الطلب لوحده.
 * /order/* is served by the same build (vercel.json rewrite); old /app/r/... links move there at start.
 */
const LIVE = import.meta.env.PROD && import.meta.env.BASE_URL === "/app/";
export const ORDER_BASE = "/order/";
/** this page is the ordering site (not the system) */
export const isOrderSite = () => typeof location !== "undefined" && (location.pathname === "/order" || location.pathname.startsWith(ORDER_BASE));
/** where customer links start: /order/ on the live app, the build's base elsewhere (dev, /full/) */
export const guestBase = (): string => (LIVE ? ORDER_BASE : import.meta.env.BASE_URL ?? "/");
/** the router base of this page */
export const routerBase = () => (isOrderSite() ? "/order" : (import.meta.env.BASE_URL ?? "/").replace(/\/$/, ""));
/** an old customer link inside the system (/app/r/...) → the ordering site, before anything loads */
export function moveGuestLink(): boolean {
  if (!LIVE || typeof location === "undefined") return false;
  if (!location.pathname.startsWith("/app/r/")) return false;
  location.replace(`/order/${location.pathname.slice("/app/".length)}${location.search}${location.hash}`);
  return true;
}
