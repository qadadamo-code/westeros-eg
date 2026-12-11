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
  routes: [{ path: "/marketing/*", element: lazy(() => import("./MarketingPage")) }],
  keywords: ["تسويق", "عرض", "عروض", "خصم", "كوبون", "كارت هدية", "marketing", "offer", "coupon", "gift card"],
});
