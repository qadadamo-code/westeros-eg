import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useLive } from "@/data/hooks";
import { ShieldOff } from "lucide-react";
import { useSession } from "@/auth/session";
import { ROLE_LABEL } from "@/auth/roles";
import type { Permission } from "@/auth/permissions";
import { useT } from "@/i18n/i18n";
import { EmptyState, LinkButton } from "@/ui";
import { homeFor } from "@/modules/registry";
import { lastScreenOf } from "@/auth/lastScreen";
import { usePhoneHome } from "@/modules/cc/home/usePhoneHome";
import { DEVICE_HOME, useThisDevice } from "@/modules/cc/devices/model";
import { setViewBranch } from "@/auth/viewBranch";
import { DRIVER, driverOf } from "@/modules/cc/finance/delivery";
import { screenAllowed } from "@/modules/screens";
import { useScreenAccess } from "@/shell/useScreenAccess";
import { Mark } from "@/shell/Logo";
import { useSettled } from "@/pages/NotFound";

export function BootScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <Mark className="size-14 animate-pulse" />
      </div>
    </div>
  );
}

/** Needs an acting staff member; otherwise PIN screen (paired device) or email login. */
export function RequireStaff({ children }: { children: ReactNode }) {
  const s = useSession();
  const loc = useLocation();
  if (s.status === "booting") return <BootScreen />;
  // a device that isn't linked opens on the PIN screen too: an employee links it there with the restaurant code
  if (!s.staff) return <Navigate to="/login/pin" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}

export function RequirePermission({ permission, screen, children }: { permission?: Permission; /** module id, for the user type's screens checklist */ screen?: string; children: ReactNode }) {
  const s = useSession();
  const { t, loc } = useT();
  const loc_ = useLocation();
  useScreenAccess();
  const settled = useSettled();
  const types = useLive("mfgSettings");
  if ((!permission || s.can(permission)) && (!screen || screenAllowed(screen))) return <>{children}</>;
  if (!settled || types.loading) return null;
  // شاشة مش من صلاحياته (Saqr 2026-12-15 16:00): يروح لحاله على أول شاشة متاحة له بدل رسالة «مش ليك»
  const home = homeFor(s.role);
  if (home !== loc_.pathname) return <Navigate to={home} replace />;
  return (
    <EmptyState
      icon={<ShieldOff />}
      title={t("forbidden.title")}
      body={t("forbidden.body", { role: s.role ? loc(ROLE_LABEL[s.role]) : "—" })}
      action={<LinkButton to={homeFor(s.role)} variant="secondary">{t("soon.home")}</LinkButton>}
    />
  );
}

export function RoleHome() {
  const { role, staff } = useSession();
  useScreenAccess();
  // جوال الموظف الشخصي بيفتح على الشاشة الرئيسية (Saqr 2026-12-15); أجهزة المطعم على شاشات الشغل
  const home = usePhoneHome();
  // نستنى أنواع المستخدمين تحمل، وإلا الشاشات كلها بتبان مسموحة ويروح على شاشة مش ليه (Saqr 2026-12-15 16:00)
  const types = useLive("mfgSettings");
  const device = useThisDevice();
  const drivers = useLive("finDocs", { where: { kind: DRIVER } });
  if (!home.ready || types.loading || drivers.loading) return null;
  // جهاز المندوب بيفتح على شاشة المندوب على طول (Saqr 2026-12-26 21:28)
  if (staff && drivers.data.some((d) => d.kind === DRIVER && driverOf(d).memberId === staff.id && driverOf(d).role === "driver")) return <Navigate to="/driver" replace />;
  // جهاز المطبخ المركزي (Saqr 2026-12-22): بيفتح على التصنيع على فرعه
  const fixed = device.active && device.data ? DEVICE_HOME[device.data.deviceKind] : undefined;
  if (fixed) {
    if (device.row?.branchId) setViewBranch(device.row.branchId);
    return <Navigate to={fixed} replace />;
  }
  const last = lastScreenOf(staff?.id);
  return <Navigate to={home.on ? "/home" : last ?? homeFor(role)} replace />;
}
