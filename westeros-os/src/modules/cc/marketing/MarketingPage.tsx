/** التسويق (المرحلة الأولى، 2026-12-11): لوحة، العروض والخصومات، الكوبونات، كروت الهدايا. الولاء بالنقاط في المرحلة التانية. */
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BadgePercent, Coins, Gift, Globe, LayoutDashboard, Megaphone, Monitor, Presentation, Star, Ticket, TicketPercent, UserRoundCheck, Users } from "lucide-react";
import { PageHeader } from "@/shell/PageHeader";
import { Skeleton } from "@/ui";
import { RouteTabs } from "@/modules/marketing/ui";
import { AreaGate, useArea, useTabs } from "../useAccess";
import Dashboard from "./Dashboard";
import GiftCards from "./GiftCards";
import Margin from "./Margin";
import { RatePoints } from "./RatePoints";
import { DraftScope } from "../Drafts";

const PromotionsPage = lazy(() => import("@/modules/marketing/PromotionsPage"));
const LoyaltyPage = lazy(() => import("@/modules/marketing/LoyaltyPage"));
const Customers = lazy(() => import("./Customers"));
const Ratings = lazy(() => import("../ratings/RatingsPage"));
const PointsCodes = lazy(() => import("./PointsCodes"));
const AdsSettings = lazy(() => import("../online/AdsSettings"));
const ScreenSettings = lazy(() => import("../online/ScreenSettings"));
const StaffBuyReport = lazy(() => import("../staffbuy/StaffBuyReport").then((m) => ({ default: m.StaffBuyReport })));

function Loyalty() {
  const a = useArea();
  return <DraftScope tables={["loyaltyPrograms", "mfgSettings"]}><div className="grid gap-4"><RatePoints readOnly={!a.edit} /><LoyaltyPage canEdit={a.edit} noStamps /></div></DraftScope>;
}

/** الإعلانات (Saqr 2026-12-29): إعلانات الموقع (اتنقلت من إعدادات التشغيل) + إعلانات الشاشات في المطعم */
function Ads() {
  const a = useArea();
  const sub = [
    { to: "/marketing/ads", end: true, label: "إعلانات الموقع", icon: <Globe /> },
    { to: "/marketing/ads/screens", label: "إعلانات الشاشات", icon: <Monitor /> },
  ];
  return (
    <DraftScope tables={["mfgSettings"]}>
      <div className="grid gap-4">
        <RouteTabs label="أنواع الإعلانات" items={sub} />
        <Suspense fallback={<Skeleton className="h-40" />}>
          <Routes>
            <Route index element={<AdsSettings readOnly={!a.edit} />} />
            <Route path="screens" element={<ScreenSettings readOnly={!a.edit} />} />
            <Route path="*" element={<Navigate to="/marketing/ads" replace />} />
          </Routes>
        </Suspense>
      </div>
    </DraftScope>
  );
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
  { to: "/marketing/ads", area: "marketing.ads", label: "الإعلانات", icon: <Presentation /> },
  { to: "/marketing/customers", area: "marketing.customers", label: "الزبائن والنقاط", icon: <Users /> },
  { to: "/marketing/ratings", area: "marketing.ratings", label: "تقييمات الزبائن", icon: <Star /> },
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
          <Route path="ratings" element={gate("marketing.ratings", <Ratings />)} />
          {/* نقلت لاعدادات التشغيل (Saqr 12-27) */}
          <Route path="online" element={<Navigate to="/ops-settings?part=online&sub=site" replace />} />
          <Route path="site-ads" element={<Navigate to="/marketing/ads" replace />} />
          <Route path="ads/*" element={gate("marketing.ads", <Ads />)} />
          <Route path="build-your-own" element={<Navigate to="/ops-settings?part=online&sub=byo" replace />} />
          <Route path="staff" element={gate("marketing.staff", <StaffBuyReport />)} />
          <Route path="*" element={<Navigate to="/marketing" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
