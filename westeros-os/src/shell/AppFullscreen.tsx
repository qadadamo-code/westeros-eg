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
    const go = () => {
      if (document.fullscreenElement) return;
      void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
    };
    window.addEventListener("pointerdown", go, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", go, { capture: true });
  }, []);
  return null;
}
