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
    // once per opening (Saqr 2026-12-22 11:00: asking on every touch made the screen blink when the keyboard opened, since
    // the keyboard can leave full screen). A touch on a text field never asks.
    let asked = false;
    const editable = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]");
    const go = (e: PointerEvent) => {
      if (asked || document.fullscreenElement || editable(e.target)) return;
      asked = true;
      void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
    };
    const back = () => { if (document.visibilityState === "hidden") asked = false; };
    window.addEventListener("pointerdown", go, { capture: true, passive: true });
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("pointerdown", go, { capture: true }); document.removeEventListener("visibilitychange", back); };
  }, []);
  return null;
}
