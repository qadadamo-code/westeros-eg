import { lazy } from "react";
import { Megaphone } from "lucide-react";
import { defineModule } from "../../types";

/** التسويق (مقترح التسويق، المرحلة الأولى): العروض والخصومات، الكوبونات، كروت الهدايا ولوحة التسويق. */
export default defineModule({
  id: "cc-marketing",
  status: "ready",
  icon: Megaphone,
  title: { ar: "التسويق", en: "Marketing" },
  description: { ar: "عروض وخصومات، كوبونات، كروت هدايا ولوحة التسويق", en: "Offers, coupons, gift cards and the marketing dashboard" },
  permission: "marketing.view",
  nav: { path: "/marketing", group: "service", order: 7.5 },
  routes: [
    { path: "/marketing/*", element: lazy(() => import("./MarketingPage")) },
    // كارت الولاء للزبون على موبايله (الاشتراك في النادي بنقاط ترحيب، ورصيده ومستواه)
    { path: "/r/:restaurantSlug/me", element: lazy(() => import("@/modules/marketing/guest/LoyaltyCardPage")), layout: "guest" },
    // لينك الطلب أونلاين ومتابعة الطلب
    { path: "/r/:restaurantSlug/o/:orderId", element: lazy(() => import("../online/TrackPage")), layout: "guest" },
    { path: "/r/:restaurantSlug/d/:orderId", element: lazy(() => import("../online/DeliveryTrackPage")), layout: "guest" },
    // شاشة عرض الإعلانات في المطعم (Saqr 2026-12-29)
    { path: "/r/:restaurantSlug/tv/:screenId", element: lazy(() => import("../online/ScreenPage")), layout: "guest" },
    { path: "/r/:restaurantSlug", element: lazy(() => import("../online/ShopPage")), layout: "guest" },
    // سياسة الخصوصية وحذف البيانات (مطلوبة لدخول الزبون بجوجل/فيسبوك)
    { path: "/privacy", element: lazy(() => import("../online/PrivacyPage")), layout: "guest" },
  ],
  keywords: ["تسويق", "عرض", "عروض", "خصم", "كوبون", "كارت هدية", "marketing", "offer", "coupon", "gift card"],
});
