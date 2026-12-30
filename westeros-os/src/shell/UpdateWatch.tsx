/**
 * التطبيق المتثبت بيفضل على نسخة قديمة (Saqr 2026-12-30: جواله فتح على نسخة من أسبوعين، من غير شاشة الأزرار):
 * an installed app that is only sent to the background is never reloaded, so it keeps running the build it was opened with.
 * This checks the server's index.html for a newer build when the app comes back to the front and every 10 minutes.
 * Back after 30 s or more away → reload at once (nothing is being typed). Still on screen → a small bar «في نسخة جديدة».
 * The cashier screen never reloads by itself (an open bill may be on screen): it only gets the bar.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { RotateCw } from "lucide-react";
import { hardReload } from "./ErrorBoundary";

const mainScript = (html: string) => /<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? /src="([^"]*\/assets\/index-[^"]+\.js)"/.exec(html)?.[1] ?? null;
const current = () => {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? new URL(s.src, location.href).pathname : null;
};

async function newerBuild(): Promise<boolean> {
  if (import.meta.env.DEV) return false;
  const mine = current();
  if (!mine) return false;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}index.html?_v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return false;
    const theirs = mainScript(await res.text());
    return !!theirs && new URL(theirs, location.href).pathname !== mine;
  } catch {
    return false;
  }
}

const AWAY_MS = 30_000;
const EVERY_MS = 10 * 60_000;

export function UpdateWatch() {
  const { pathname } = useLocation();
  const [ready, setReady] = useState(false);
  const hiddenAt = useRef<number | null>(null);
  const path = useRef(pathname);
  path.current = pathname;

  useEffect(() => {
    let alive = true;
    const check = async (back: boolean) => {
      if (!(await newerBuild()) || !alive) return;
      // never loop: at most one automatic reload every 2 minutes
      const last = Number(sessionStorage.getItem("westeros.autoUpdate") ?? 0);
      if (back && !path.current.startsWith("/pos") && Date.now() - last > 120_000) {
        sessionStorage.setItem("westeros.autoUpdate", String(Date.now()));
        hardReload();
      }
      else setReady(true);
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current !== null && Date.now() - hiddenAt.current >= AWAY_MS;
      hiddenAt.current = null;
      void check(away);
    };
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(() => document.visibilityState === "visible" && void check(false), EVERY_MS);
    void check(true);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(t);
    };
  }, []);

  if (!ready) return null;
  return (
    <button
      type="button"
      onClick={() => hardReload()}
      className="fixed inset-x-0 top-[env(safe-area-inset-top)] z-[95] mx-auto mt-2 flex w-fit items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-ink shadow-lg"
    >
      <RotateCw className="size-4" />
      في نسخة جديدة من النظام، اضغط للتحديث
    </button>
  );
}
