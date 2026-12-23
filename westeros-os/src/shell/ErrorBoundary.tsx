import { Component, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { translate, type Lang } from "@/i18n/i18n";
import { Button, EmptyState } from "@/ui";

/** A page chunk from before the last release no longer exists on the server: the tab needs the new build. */
const STALE = /dynamically imported module|Importing a module script failed|error loading dynamically|Unable to preload|is not a valid JavaScript MIME type/i;
const RELOAD_KEY = "westeros.reloaded-at";
/** Reloads once for a stale build (at most once a minute, so a real outage cannot loop). */
export function reloadIfStale(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (!STALE.test(msg)) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  hardReload();
  return true;
}

/**
 * يجيب النسخة الجديدة فعلاً (Saqr 2026-12-21: «Failed to fetch dynamically imported module» حتى بعد «جرّب تاني»):
 * a plain reload could get the old page back from the browser cache, so the address gets a fresh mark and the app's
 * service worker checks for its new copy first
 */
export function hardReload() {
  const go = () => {
    const u = new URL(window.location.href);
    u.searchParams.set("_r", String(Date.now()));
    window.location.replace(u.toString());
  };
  try {
    if (!("serviceWorker" in navigator)) return go();
    const t = setTimeout(go, 1500);
    void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined).finally(() => (clearTimeout(t), go()));
  } catch {
    go();
  }
}

const TRIES_KEY = "westeros.stale-tries";
export const isStale = (error: unknown) => STALE.test(error instanceof Error ? error.message : String(error ?? ""));

/**
 * الشاشة ما بتوقفش على «حصلت مشكلة» (Saqr 2026-12-23): a stale build or a network blip while loading a page keeps
 * retrying by itself (10s, 20s, 40s… at most every minute), and at once when the device is back online or shown again.
 */
function AutoRetry() {
  const [tries] = useState(() => { try { return Number(sessionStorage.getItem(TRIES_KEY) ?? 0); } catch { return 0; } });
  const wait = Math.min(60, 10 * 2 ** Math.min(tries, 3));
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    const go = () => { try { sessionStorage.setItem(TRIES_KEY, String(tries + 1)); } catch { /* private mode */ } hardReload(); };
    const t = setInterval(() => setLeft((n) => { if (n <= 1) { clearInterval(t); go(); return 0; } return n - 1; }), 1000);
    const now = () => { if (navigator.onLine && document.visibilityState === "visible") go(); };
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    return () => { clearInterval(t); window.removeEventListener("online", now); document.removeEventListener("visibilitychange", now); };
  }, [tries]);
  return <span className="mt-2 block text-[13px] text-muted">بنحاول تاني لوحدنا بعد <span className="num">{left}</span> ثانية…</span>;
}

/** a page that opened fine clears the retry count */
export function clearStaleTries() { try { sessionStorage.removeItem(TRIES_KEY); } catch { /* private mode */ } }

export class ErrorBoundary extends Component<{ children: ReactNode; lang: Lang; resetKey?: string }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error) {
    console.error(error);
    if (reloadIfStale(error)) return;
    // picked up by the support diagnostics (src/modules/ops/support/diagnostics.ts)
    window.dispatchEvent(new CustomEvent("sufra:error", { detail: error }));
  }
  override componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    const l = this.props.lang;
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title={translate(l, "error.title")}
        body={<>{translate(l, "error.body")}<span dir="ltr" className="mt-2 block break-all font-mono text-[11px] text-muted">{String(this.state.error?.message ?? this.state.error).slice(0, 240)}</span>{isStale(this.state.error) ? <AutoRetry /> : null}</>}
        action={<Button onClick={() => hardReload()}>{translate(l, "common.retry")}</Button>}
      />
    );
  }
}
