import { useEffect } from "react";

/**
 * شاشات على نسخة قديمة (Saqr 2026-12-14 19:08): a tablet or phone that stays open all day kept running the old copy
 * of the app after a fix went live (a kitchen ticket printed twice because one screen was still on the old copy).
 * Every few minutes the page asks for the app's front page (a small file, not the database); when it names a newer
 * build, the page reloads itself the first time nobody is using it: no tap or key for a minute, no window open and
 * no box being typed in. A hidden screen reloads at once.
 */
const EVERY = 4 * 60_000;
const IDLE = 60_000;
const scriptOf = (html: string) => html.match(/<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/)?.[1] ?? null;

export function AutoUpdate() {
  useEffect(() => {
    const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute("src");
    if (!mine) return; // dev server: nothing to compare
    let last = Date.now();
    let newer = false;
    const touched = () => void (last = Date.now());
    const busy = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!document.querySelector('[role="dialog"], [role="alertdialog"]') || (!!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable));
    };
    const tryReload = () => {
      if (!newer) return;
      if (document.visibilityState === "hidden" || (Date.now() - last > IDLE && !busy())) location.reload();
    };
    const look = async () => {
      if (newer || !navigator.onLine) return tryReload();
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}index.html?v=${Date.now()}`, { cache: "no-store" });
        if (!r.ok) return;
        const src = scriptOf(await r.text());
        if (src && src !== mine) newer = true;
      } catch {
        /* offline: try later */
      }
      tryReload();
    };
    const t = setInterval(() => void look(), EVERY);
    const idle = setInterval(tryReload, 15_000);
    const vis = () => (document.visibilityState === "visible" ? void look() : tryReload());
    for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, touched, { passive: true });
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      clearInterval(idle);
      for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) removeEventListener(ev, touched);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
  return null;
}
