/**
 * Planet CRM features inside Westeros (Mohammed 2026-12-12: «خده زي ما هو بالتصميم والمزايا وكل شيء من Planet CRM»).
 * Sets who is acting (the employee signed in on this device), the restaurant, the team list and the Supabase client
 * for the ported screens (src/planet), installs the in-browser /api/ptt, and runs Planet's shell engines:
 * the emergency/ping ringer and the small player that keeps playing walkie messages on every page.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { useSession } from "@/auth/session";
import { useLive, useRepo } from "@/data/hooks";
import { useRoleTitle } from "@/auth/roleTitle";
import { setPlanetEnv, type PlanetNotice } from "@planet/lib/env";
import { installPlanetApi } from "@planet/lib/ptt/local";
import { startPresence } from "@planet/lib/presence";
import { localRealtimeClient } from "@planet/lib/localClient";
import { PttAlertEngine } from "@planet/components/ptt/PttAlertEngine";
import { PttLiveListener } from "@planet/components/ptt/PttLiveListener";
import { getSplit, subscribeSplit } from "@planet/lib/splitScreen";
import { getBubbles, subscribeBubbles } from "@planet/lib/bubbles/store";

const WALKIE = /^\/(walkie|radio)(\/|\?|$)/;
/** the walkie page is open in a split screen or a bubble: it runs its own live voice there (same voice id) */
function useWalkieFramed(): boolean {
  const split = useSyncExternalStore(subscribeSplit, getSplit, getSplit);
  const bub = useSyncExternalStore(subscribeBubbles, getBubbles, getBubbles);
  return (split.open && WALKIE.test(split.url)) || bub.mounted.some((id) => id === "walkie" || id.startsWith("p:/radio"));
}
import { notifyMembers, pushSupported, subscribeStaff } from "../hall/staffPush";
import "@planet/planet.css";
import "@planet/planet-ui.css";

const MGMT = new Set(["owner", "admin", "manager"]);
let localClient: ReturnType<typeof localRealtimeClient> | null = null;

/** `embedded`: inside a split-screen/bubble frame — the page's data only, no ringer, live voice or presence (the main window runs those) */
export function PlanetHost({ embedded = false }: { embedded?: boolean } = {}) {
  const { staff, restaurant, branchId, role } = useSession();
  const repo = useRepo();
  const members = useLive("memberships", { where: { active: true } }).data;
  const title = useRoleTitle();
  const nav = useNavigate();
  const walkieFramed = useWalkieFramed();
  const onWalkie = /^\/(walkie|radio)(\/|$)/.test(useLocation().pathname) || walkieFramed;
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

  const roster = useMemo(
    () => members.filter((m) => m.role !== "platform_admin").map((m) => ({ id: m.id, name: m.name, dept: title(m) || undefined, mgmt: MGMT.has(m.role) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members],
  );

  useEffect(() => {
    installPlanetApi();
  }, []);

  // «متصل الآن / آخر ظهور» in the chat
  useEffect(() => {
    if (!staff || !restaurant || embedded) return;
    return startPresence(staff.id, staff.name, () => location.pathname);
  }, [staff?.id, staff?.name, restaurant?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!staff || !restaurant) return void setPlanetEnv(null);
    const client = repo.kind === "supabase" ? (repo as unknown as { client: never }).client : (localClient ||= localRealtimeClient());
    const notify = repo.kind === "supabase"
      ? async (items: PlanetNotice[]) => {
          for (const n of items) await notifyMembers(repo, restaurant.id, [n.to], { title: n.title, body: n.body, url: `${base}${n.link}`, tag: n.id }).catch(() => {});
        }
      : undefined;
    setPlanetEnv({
      client,
      demo: repo.kind !== "supabase",
      restaurantId: restaurant.id,
      me: { id: staff.id, name: staff.name, dept: title(staff) || undefined, mgmt: MGMT.has(role ?? ""), manage: MGMT.has(role ?? "") },
      roster,
      notify,
      base,
    });
    // phone notifications for walkie messages: quietly, once the person allowed notifications on this device
    if (repo.kind === "supabase" && pushSupported() && Notification.permission === "granted") void subscribeStaff(repo, restaurant.id, branchId, staff.id, "radio");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff?.id, staff?.name, restaurant?.id, role, repo, roster]);

  // links written as Planet paths inside toasts (<a href="/app/walkie?…">) open in the app without a reload
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const href = a.getAttribute("href") || "";
      if (!href.startsWith(`${base}/walkie`)) return;
      e.preventDefault();
      nav(href.slice(base.length));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [base, nav]);

  if (!staff || !restaurant) return null;
  if (embedded) return <Toaster position="top-center" toastOptions={{ style: { direction: "rtl", fontFamily: "inherit", fontWeight: 700, borderRadius: 16 } }} containerStyle={{ zIndex: 100000 }} />;
  return (
    <>
      <Toaster position="top-center" toastOptions={{ style: { direction: "rtl", fontFamily: "inherit", fontWeight: 700, borderRadius: 16 } }} containerStyle={{ zIndex: 100000 }} />
      <PttAlertEngine />
      {/* live voice on every other page (the walkie page runs its own) */}
      {!onWalkie && <PttLiveListener key={staff.id} />}
    </>
  );
}
