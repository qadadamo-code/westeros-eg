import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@/styles/index.css";
import { initLatinDigits } from "@/lib/latinInput";
import { initPwa } from "@/lib/pwa";
import { applyLite } from "@/lib/device";
import { clearStaleTries, reloadIfStale } from "@/shell/ErrorBoundary";
import { AutoUpdate } from "@/lib/autoUpdate";

// the fresh mark a stale-build reload adds (shell/ErrorBoundary hardReload) leaves the address once loaded
try {
  const u = new URL(window.location.href);
  if (u.searchParams.has("_r")) (u.searchParams.delete("_r"), history.replaceState(history.state, "", u.toString()));
} catch {
  /* */
}
initPwa();
applyLite();
initLatinDigits();
// A lazy page from a build that was replaced on the server: load the new build instead of showing an error.
window.addEventListener("vite:preloadError", (e) => {
  if (reloadIfStale((e as Event & { payload?: unknown }).payload)) e.preventDefault();
});

// a load that stayed up for a minute resets the auto-retry backoff of the error screen
setTimeout(clearStaleTries, 60_000);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <AutoUpdate />
  </StrictMode>,
);
