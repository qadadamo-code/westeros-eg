import { UpdateWatch } from "@/shell/UpdateWatch";
import { StaffDeviceGate } from "@/modules/cc/devices/StaffDeviceGate";
import { PolicyGate } from "@/modules/cc/hr/PolicyGate";
// صلاحيات المستخدم فوق دوره: perms.ts registers the overlay userTypeOf applies
import "@/modules/cc/perms";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { isOrderSite, routerBase } from "@/lib/site";
import { createRepo } from "@/data";
import type { Repo } from "@/data/repo";
import { DataProvider } from "@/data/hooks";
import { SessionProvider, useSession } from "@/auth/session";
import { ApprovalProvider } from "@/auth/approval";
import { LangProvider, useT } from "@/i18n/i18n";
import { ThemeProvider } from "@/theme/theme";
import { CommandProvider, ToastProvider } from "@/ui";
import { modules } from "@/modules/registry";
import type { ModuleDef, ModuleRoute } from "@/modules/types";
import { AppShell, BareLayout } from "@/shell/AppShell";
import { KeyboardHide } from "@/shell/KeyboardHide";
import { LockOverlay } from "@/shell/LockOverlay";
import { Welcome } from "@/shell/Welcome";
import { BioOffer } from "@/shell/BioOffer";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { RecoveryRedirect } from "@/pages/RecoveryRedirect";
import { ComingSoon } from "@/shell/ComingSoon";
import { ModuleCtx } from "@/shell/ModuleContext";
import { ErrorBoundary } from "@/shell/ErrorBoundary";
import { LoginPage } from "@/pages/LoginPage";
import { PinLoginPage } from "@/pages/PinLoginPage";
import { NotFound } from "@/pages/NotFound";
import { BootScreen, RequirePermission, RequireStaff, RoleHome } from "./guards";

function ModuleElement({ module, route }: { module: ModuleDef; route: ModuleRoute }) {
  const El = route.element;
  const body = El ? <El /> : <ComingSoon />;
  return (
    <ModuleCtx.Provider value={{ module, route }}>
      {route.layout === "guest" ? <Suspense fallback={<BootScreen />}>{body}</Suspense> : <RequirePermission permission={route.permission ?? module.permission} screen={module.id}>{body}</RequirePermission>}
    </ModuleCtx.Provider>
  );
}

const routesFor = (layout: "shell" | "bare" | "guest") =>
  modules.flatMap((m) => m.routes.filter((r) => (r.layout ?? "shell") === layout).map((r) => <Route key={`${m.id}:${r.path}`} path={r.path} element={<ModuleElement module={m} route={r} />} />));

/** آخر مطعم الزبون فتحه على موقع الطلب (ShopPage بيحفظه) */
export const LAST_SHOP_KEY = "westeros.online.last";
function lastShop(): string {
  try {
    const v = localStorage.getItem(LAST_SHOP_KEY);
    if (v) return v;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (k.startsWith("westeros.online.brand.")) return k.slice("westeros.online.brand.".length);
    }
  } catch {
    /* private mode */
  }
  return "";
}

/** موقع الطلب من غير رابط مطعم (/order/ أو أي صفحة سيستم): يروح على صفحة المطعم، عمره ما يطلب PIN أو دخول موظف
 *  (Saqr 2026-12-26 18:01 «لسا الموقع بطلب مني رمز الدخول») */
function OrderHome() {
  const { restaurant, status } = useSession();
  const slug = lastShop() || restaurant?.slug || "";
  if (slug) return <Navigate to={`/r/${slug}`} replace />;
  if (status === "booting") return <BootScreen />;
  return (
    <div dir="rtl" className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="text-lg font-bold">افتح رابط المطعم عشان تطلب</p>
        <p className="mt-1 text-sm text-muted">Open the restaurant's link to order</p>
      </div>
    </div>
  );
}

function AppRoutes() {
  if (isOrderSite())
    return (
      <Routes>
        {routesFor("guest")}
        <Route path="*" element={<OrderHome />} />
      </Routes>
    );
  return (
    <>
    <RecoveryRedirect />
    <KeyboardHide />
    <Routes>
      <Route path="/login" element={<>{/* شاشة الدخول من رابط قديم بتتحدث لحالها (Saqr 2027-01-01) */}<UpdateWatch /><LoginPage /></>} />
      <Route path="/login/pin" element={<>{/* شاشة الدخول من رابط قديم بتتحدث لحالها (Saqr 2027-01-01) */}<UpdateWatch /><PinLoginPage /></>} />
      <Route path="/login/reset" element={<>{/* شاشة الدخول من رابط قديم بتتحدث لحالها (Saqr 2027-01-01) */}<UpdateWatch /><ResetPasswordPage /></>} />
      {routesFor("guest")}
      <Route
        element={
          <RequireStaff>
            <BareLayout />
          </RequireStaff>
        }
      >
        {routesFor("bare")}
      </Route>
      <Route
        element={
          <RequireStaff>
            <AppShell />
          </RequireStaff>
        }
      >
        <Route index element={<RoleHome />} />
        {routesFor("shell")}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </>
  );
}


function Boot({ children }: { children: (repo: Repo) => ReactNode }) {
  const [repo, setRepo] = useState<Repo | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  useEffect(() => {
    createRepo().then(setRepo, setErr);
  }, []);
  if (err) throw err;
  return repo ? <>{children(repo)}</> : <BootScreen />;
}

function Root() {
  const { lang } = useT();
  return (
    <ErrorBoundary lang={lang}>
      <Boot>
        {(repo) => (
          <DataProvider repo={repo}>
            <SessionProvider>
              <ApprovalProvider>
                <CommandProvider>
                  <AppRoutes />
                  {/* موقع الطلب للزباين (Saqr 2026-12-26 «بيطلب PIN»): قفل الموظف وشاشاته مش بتظهر عليه حتى لو الجهاز عليه دخول للنظام */}
                  {isOrderSite() ? null : (
                    <>
                      <LockOverlay />
                      <Welcome />
                      <BioOffer />
                      <StaffDeviceGate />
                      <PolicyGate />
                    </>
                  )}
                </CommandProvider>
              </ApprovalProvider>
            </SessionProvider>
          </DataProvider>
        )}
      </Boot>
    </ErrorBoundary>
  );
}

export function App() {
  return (
    <BrowserRouter basename={routerBase()}>
      <ThemeProvider>
        <LangProvider>
          <ToastProvider>
            <Root />
          </ToastProvider>
        </LangProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
