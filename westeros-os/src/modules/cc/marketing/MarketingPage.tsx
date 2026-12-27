/** التسويق (المرحلة الأولى، 2026-12-11): لوحة، العروض والخصومات، الكوبونات، كروت الهدايا. الولاء بالنقاط في المرحلة التانية. */
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BadgePercent, Coins, Gift, Globe, Layers, LayoutDashboard, Megaphone, Ticket, TicketPercent, UserRoundCheck, Users } from "lucide-react";
import { PageHeader } from "@/shell/PageHeader";
import { Skeleton } from "@/ui";
import { RouteTabs } from "@/modules/marketing/ui";
import { AreaGate, useArea, useTabs } from "../useAccess";
import Dashboard from "./Dashboard";
import GiftCards from "./GiftCards";
import Margin from "./Margin";

const PromotionsPage = lazy(() => import("@/modules/marketing/PromotionsPage"));
const LoyaltyPage = lazy(() => import("@/modules/marketing/LoyaltyPage"));
const Customers = lazy(() => import("./Customers"));
const PointsCodes = lazy(() => import("./PointsCodes"));
const OnlineSettings = lazy(() => import("../online/OnlineSettings"));
const AdsSettings = lazy(() => import("../online/AdsSettings"));
const ByoSettings = lazy(() => import("../online/ByoSettings"));
const StaffBuyReport = lazy(() => import("../staffbuy/StaffBuyReport").then((m) => ({ default: m.StaffBuyReport })));

function Loyalty() {
  const a = useArea();
  return <LoyaltyPage canEdit={a.edit} noStamps />;
}

function Online() {
  const a = useArea();
  return <OnlineSettings readOnly={!a.edit} />;
}

function Ads() {
  const a = useArea();
  return <AdsSettings readOnly={!a.edit} />;
}

function Byo() {
  const a = useArea();
  return <ByoSettings readOnly={!a.edit} />;
}

function Promos({ kind }: { kind: "auto" | "coupon" }) {
  const a = useArea();
  return <PromotionsPage kind={kind} canEdit={a.add || a.edit} Extra={Margin} />;
}

const TABS = [
  { to: "/marketing", area: "marketing.dashboard", end: true, label: "لوحة التسويق", icon: <LayoutDashboard /> },
  { to: "/marketing/offers", area: "marketing.offers", label: "العروض والخصومات", icon: <BadgePercent /> },
  { to: "/marketing/coupons", area: "marketing.coupons", label: "الكوبونات", icon: <Ticket /> },
  { to: "/marketing/gift-cards", area: "marketing.giftcards", label: "كروت الهدايا", icon: <Gift /> },
  { to: "/marketing/loyalty", area: "marketing.loyalty", label: "الولاء", icon: <Coins /> },
  { to: "/marketing/points-codes", area: "marketing.loyalty", label: "أكواد النقاط", icon: <TicketPercent /> },
  { to: "/marketing/customers", area: "marketing.customers", label: "الزبائن والنقاط", icon: <Users /> },
  { to: "/marketing/online", area: "marketing.online", label: "الطلب أونلاين", icon: <Globe /> },
  { to: "/marketing/site-ads", area: "marketing.online", label: "إعلانات الموقع", icon: <Megaphone /> },
  { to: "/marketing/build-your-own", area: "marketing.online", label: "ركّب صنفك بنفسك", icon: <Layers /> },
  { to: "/marketing/staff", area: "marketing.staff", label: "خصومات ووجبات الموظفين", icon: <UserRoundCheck /> },
];

export default function MarketingPage() {
  const { tabs, first } = useTabs(TABS);
  const gate = (area: string, el: JSX.Element) => <AreaGate id={area} fallback={first === "/marketing" ? null : first}>{el}</AreaGate>;
  return (
    <div className="grid gap-5">
      <PageHeader icon={<Megaphone />} title="التسويق" subtitle="عروض وخصومات، كوبونات، كروت هدايا، ونقاط الولاء للزباين والموظفين" />
      <RouteTabs label="أقسام التسويق" items={tabs} />
      <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[20px]" />}>
        <Routes>
          <Route index element={gate("marketing.dashboard", <Dashboard />)} />
          <Route path="offers" element={gate("marketing.offers", <Promos kind="auto" />)} />
          <Route path="coupons" element={gate("marketing.coupons", <Promos kind="coupon" />)} />
          <Route path="gift-cards" element={gate("marketing.giftcards", <GiftCards />)} />
          <Route path="loyalty" element={gate("marketing.loyalty", <Loyalty />)} />
          <Route path="points-codes" element={gate("marketing.loyalty", <PointsCodes />)} />
          <Route path="customers" element={gate("marketing.customers", <Customers />)} />
          <Route path="online" element={gate("marketing.online", <Online />)} />
          <Route path="site-ads" element={gate("marketing.online", <Ads />)} />
          <Route path="build-your-own" element={gate("marketing.online", <Byo />)} />
          <Route path="staff" element={gate("marketing.staff", <StaffBuyReport />)} />
          <Route path="*" element={<Navigate to="/marketing" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
