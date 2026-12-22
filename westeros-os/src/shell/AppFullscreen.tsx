/**
 * العرض الكامل (Saqr 2026-12-22): the installed app on Android still showed the phone's notification bar. The manifest
 * asks for full screen, but Chrome applies a changed manifest to an installed app only after it updates it (days), and
 * leaves full screen whenever the app goes to the background. So the installed app asks for the browser's full screen
 * on the first touch, and again on the first touch after coming back. iPhone/iPad allow no full screen for an app at all.
 */
import { useEffect } from "react";

const installed = () => ["fullscreen", "standalone", "minimal-ui"].some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches);
const android = () => /Android/i.test(navigator.userAgent);

export function AppFullscreen() {
  useEffect(() => {
    if (!installed() || !android() || !document.documentElement.requestFullscreen) return;
    // Saqr 2026-12-22: asking on every touch made the screen blink with the keyboard (it can leave full screen), and
    // asking once left the bar back after the first typing. So: never while a text field is in use; asked again on the
    // next touch outside one, and right after the keyboard closes. At most once every 2 s.
    const editable = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]");
    let last = 0;
    const ask = () => {
      if (document.fullscreenElement || editable(document.activeElement) || Date.now() - last < 2000) return;
      last = Date.now();
      void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
    };
    const go = (e: PointerEvent) => { if (!editable(e.target)) ask(); };
    const left = () => setTimeout(ask, 400);
    window.addEventListener("pointerdown", go, { capture: true, passive: true });
    document.addEventListener("focusout", left);
    return () => { window.removeEventListener("pointerdown", go, { capture: true }); document.removeEventListener("focusout", left); };
  }, []);
  return null;
}
