/**
 * Planet CRM page bubbles + split screen inside the Westeros shell (Mohammed 2026-12-12: «البابلز والشاشات المنقسمة،
 * خود الميزة تماماً بالتصميم والتفصيل وكل شيء من Planet CRM»). The Planet components live in src/planet; this file
 * is the glue: the page-only layout used inside a split/bubble frame (?embed=1), the menu items they list,
 * and the two top-bar buttons.
 */
import { Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useT } from "@/i18n/i18n";
import { ErrorBoundary } from "./ErrorBoundary";
import { useNav } from "./nav";
import { detectEmbedded, SPLIT_MSG } from "@planet/lib/splitScreen";
import { setHostNav } from "@planet/lib/hostNav";
import { SplitScreenButton, SplitScreenFrame, useSplitActive } from "@planet/components/layout/SplitScreen";
import { PageBubbles } from "@planet/components/bubbles/PageBubbles";
import { BubblePopoutButton } from "@planet/components/bubbles/BubblePopoutButton";
import { Skeleton } from "@/ui";
import { PlanetHost } from "@/modules/cc/planet/PlanetHost";
import { COST_CONTROL_ONLY } from "@/costControl";

let embeddedOnce: boolean | null = null;
/** this window is the second page of a split screen or a page bubble */
export function isEmbedded(): boolean {
  if (embeddedOnce === null) embeddedOnce = detectEmbedded();
  return embeddedOnce;
}

/** inside the frame: the page alone (no menu, top bar or engines); tells the parent where it navigated */
export function EmbeddedLayout() {
  const { lang } = useT();
  const loc = useLocation();
  useEffect(() => {
    try {
      window.parent.postMessage({ type: SPLIT_MSG, url: loc.pathname + loc.search + loc.hash }, window.location.origin);
    } catch {
      /* not framed */
    }
  }, [loc.pathname, loc.search, loc.hash]);
  return (
    <div className="sf-ambient min-h-dvh px-3 pt-3 pb-6 md:px-4">
      {COST_CONTROL_ONLY ? <PlanetHost embedded /> : null}
      <ErrorBoundary lang={lang} resetKey={loc.pathname}>
        <Suspense fallback={<Skeleton className="h-72" rounded="rounded-[20px]" />}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

/** publishes the menu this person sees, for the split-screen picker and bubble names */
export function HostNavPublisher() {
  const { items } = useNav();
  const { loc } = useT();
  const flat = useMemo(() => {
    const out: { href: string; label: string; Icon: never }[] = [];
    const seen = new Set<string>();
    for (const m of items) {
      const list = m.nav?.members?.length ? m.nav.members : [m];
      for (const x of list) {
        const href = x.nav?.path;
        if (!href || seen.has(href)) continue;
        seen.add(href);
        out.push({ href, label: loc(x.title), Icon: x.icon as never });
      }
    }
    return out;
  }, [items, loc]);
  useEffect(() => setHostNav(flat), [flat]);
  return null;
}

/** the main page area: Planet's split frame around it, and the bubbles layer over the screen */
export function PlanetPageArea({ children }: { children: ReactNode }) {
  const split = useSplitActive();
  return (
    <>
      <HostNavPublisher />
      <div className={split ? "flex h-[calc(100dvh-76px)] min-h-0 flex-col pt-2" : "flex flex-1 flex-col"}>
        <SplitScreenFrame>{children}</SplitScreenFrame>
      </div>
      <div className="planet-ui">
        <PageBubbles />
      </div>
    </>
  );
}

/** top-bar buttons: «حوّلها لفقاعة» and «شاشة مقسومة» (wide screens) */
export function PlanetTopButtons() {
  return (
    <div className="planet-ui flex items-center gap-0.5">
      <BubblePopoutButton />
      <div className="hidden lg:flex">
        <SplitScreenButton />
      </div>
    </div>
  );
}
