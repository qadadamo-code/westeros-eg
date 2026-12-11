/** التسويق (المرحلة الأولى، 2026-12-11): لوحة، العروض والخصومات، الكوبونات، كروت الهدايا. الولاء بالنقاط في المرحلة التانية. */
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BadgePercent, Gift, LayoutDashboard, Megaphone, Ticket } from "lucide-react";
import { PageHeader } from "@/shell/PageHeader";
import { Skeleton } from "@/ui";
import { RouteTabs } from "@/modules/marketing/ui";
import { AreaGate, useArea, useTabs } from "../useAccess";
import Dashboard from "./Dashboard";
import GiftCards from "./GiftCards";
import Margin from "./Margin";

const PromotionsPage = lazy(() => import("@/modules/marketing/PromotionsPage"));

function Promos({ kind }: { kind: "auto" | "coupon" }) {
  const a = useArea();
  return <PromotionsPage kind={kind} canEdit={a.add || a.edit} Extra={Margin} />;
}

const TABS = [
  { to: "/marketing", area: "marketing.dashboard", end: true, label: "لوحة التسويق", icon: <LayoutDashboard /> },
  { to: "/marketing/offers", area: "marketing.offers", label: "العروض والخصومات", icon: <BadgePercent /> },
  { to: "/marketing/coupons", area: "marketing.coupons", label: "الكوبونات", icon: <Ticket /> },
  { to: "/marketing/gift-cards", area: "marketing.giftcards", label: "كروت الهدايا", icon: <Gift /> },
];

export default function MarketingPage() {
  const { tabs, first } = useTabs(TABS);
  const gate = (area: string, el: JSX.Element) => <AreaGate id={area} fallback={first === "/marketing" ? null : first}>{el}</AreaGate>;
  return (
    <div className="grid gap-5">
      <PageHeader icon={<Megaphone />} title="التسويق" subtitle="عروض وخصومات، كوبونات، وكروت هدايا تتباع من الكاشير" />
      <RouteTabs label="أقسام التسويق" items={tabs} />
      <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[20px]" />}>
        <Routes>
          <Route index element={gate("marketing.dashboard", <Dashboard />)} />
          <Route path="offers" element={gate("marketing.offers", <Promos kind="auto" />)} />
          <Route path="coupons" element={gate("marketing.coupons", <Promos kind="coupon" />)} />
          <Route path="gift-cards" element={gate("marketing.giftcards", <GiftCards />)} />
          <Route path="*" element={<Navigate to="/marketing" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
