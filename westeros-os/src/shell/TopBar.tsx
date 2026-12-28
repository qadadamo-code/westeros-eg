import { ChevronRight, House, Languages, Menu, Moon, RotateCw, Search, Sun } from "lucide-react";
import { hardReload } from "./ErrorBoundary";
import { openMobileMenu } from "./Sidebar";
import { useT } from "@/i18n/i18n";
import { useTheme } from "@/theme/theme";
import { IconButton, Kbd, MOD_LABEL, useCommandPalette } from "@/ui";
import { Mark } from "./Logo";
import { NotificationsBell } from "./Notifications";
import { CenterBell } from "@/modules/cc/alerts/AlertBell";
import { FULL_SYSTEM } from "@/costControl";
import { SyncIndicator } from "./SyncIndicator";
import { UserMenu } from "./UserMenu";
import { ScreenSize } from "./ScreenSize";
import { pageZoomed, usePosZoom } from "./posView";
import { InstallApp } from "./InstallApp";
import { OpsTopBarPtt } from "@/modules/ops/shell";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import { modules } from "@/modules/registry";
import { useBranch } from "@/auth/session";
import { PlanetTopButtons } from "./PlanetLayout";

export function TopBar({ title }: { title?: string }) {
  const { t, loc, toggleLang } = useT();
  const theme = useTheme();
  const palette = useCommandPalette();
  const branch = useBranch();
  const zoom = usePosZoom();
  // زر رجوع + زر الرئيسية على كل الجوالات (Saqr 2026-12-23): تطبيق الآيفون ما فيه زر رجوع للنظام
  const nav = useNavigate();
  const loc2 = useLocation();
  const atHome = loc2.pathname === "/home" || loc2.pathname === "/";
  const back = () => (loc2.key !== "default" && window.history.length > 1 ? nav(-1) : nav("/home"));
  return (
    <header className="sticky top-0 z-40 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] md:px-5">
      <div className="sf-glass flex h-[60px] items-center gap-2 rounded-[22px] px-3 md:px-5">
        {/* phone: brand + branch */}
        <div className="flex min-w-0 items-center gap-2.5 md:hidden">
          {atHome ? null : (
            <IconButton label="رجوع" onClick={back} className="-ms-1">
              <ChevronRight className="ltr:rotate-180" />
            </IconButton>
          )}
          {atHome ? null : (
            <IconButton label="الرئيسية" onClick={() => nav("/home")}>
              <House />
            </IconButton>
          )}
          <IconButton label="القائمة" onClick={openMobileMenu} className={atHome ? "-ms-1" : undefined}>
            <Menu />
          </IconButton>
          {atHome ? <Mark className="hidden size-8 min-[400px]:block" /> : null}
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[15px] font-bold">{title}</p>
            {branch ? <p className="truncate text-[11.5px] text-muted">{loc(branch.name)}</p> : null}
          </div>
        </div>
        {/* desktop: title + search */}
        <h1 className="hidden min-w-0 truncate font-display text-[19px] md:block">{title}</h1>
        <button
          type="button"
          onClick={() => palette.setOpen(true)}
          className="ms-4 hidden h-10 w-full max-w-sm items-center gap-2.5 rounded-full border border-line bg-surface/60 px-4 text-[14px] text-faint transition-colors hover:border-line-strong hover:text-muted lg:flex"
        >
          <Search className="size-4" aria-hidden />
          <span className="flex-1 truncate text-start">{t("shell.search")}</span>
          <span className="flex gap-1" dir="ltr">
            <Kbd>{MOD_LABEL}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        <div className="ms-auto flex items-center gap-1">
          {/* desktop push-to-talk (phones get the floating button) — src/modules/ops */}
          <OpsTopBarPtt />
          {/* Planet CRM: turn this page into a bubble · split screen */}
          <PlanetTopButtons />
          <IconButton label={t("common.search")} onClick={() => palette.setOpen(true)} className="lg:hidden">
            <Search />
          </IconButton>
          <SyncIndicator compact className="me-1 md:hidden" />
          <IconButton label={t("shell.langLabel")} onClick={toggleLang} className="hidden sm:inline-flex">
            <Languages />
          </IconButton>
          <IconButton label={t("shell.theme")} onClick={theme.toggle} className="hidden sm:inline-flex">
            {theme.dark ? <Sun /> : <Moon />}
          </IconButton>
          {/* تحديث الشاشة (Saqr 2026-12-22): السحب لتحت اتقفل، فالتحديث من الزرار ده */}
          <IconButton label={loc({ ar: "تحديث الشاشة", en: "Refresh" })} onClick={() => hardReload()}>
            <RotateCw />
          </IconButton>
          <InstallApp />
          {FULL_SYSTEM ? <NotificationsBell /> : <CenterBell />}
          <div className="ms-1 md:hidden">
            {pageZoomed() ? <ScreenSize zoom={zoom} noWide /> : null}
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  );
}

/** Title of the screen at the current URL (the top bar sits outside the module's own tree). */
export function useShellTitle() {
  const { pathname } = useLocation();
  const { loc } = useT();
  for (const m of modules)
    for (const r of m.routes)
      if (matchPath({ path: r.path, end: true }, pathname)) return r.title && m.tabs ? `${loc(m.title)} · ${loc(r.title)}` : loc(m.title);
  return "";
}
