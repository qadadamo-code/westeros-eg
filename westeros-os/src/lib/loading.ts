/**
 * Screens still loading their data (Saqr 2026-12-29: «أي شاشة بتحمّل ما يظهر إنه ما في، يظهر جاري التحميل»).
 * Every live query counts itself while its first rows are on the way; empty states and tables read it and say
 * «جاري التحميل…» instead of «مفيش» until everything on screen has arrived.
 */
import { useSyncExternalStore } from "react";

let pending = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
export function startLoading(): () => void {
  pending++;
  tell();
  let done = false;
  return () => { if (done) return; done = true; pending = Math.max(0, pending - 1); tell(); };
}
export const useAnyLoading = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pending > 0, () => false);
