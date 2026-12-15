import { lazy } from "react";
import { House } from "lucide-react";
import { defineModule } from "../../types";

/** الشاشة الرئيسية للجوال (Saqr 2026-12-15, designs 2 + 4): the screens this employee may open, as big colored buttons. No menu entry: it is the phone's home. */
export default defineModule({
  id: "cc-home",
  status: "ready",
  icon: House,
  title: { ar: "الرئيسية", en: "Home" },
  description: { ar: "كل الشاشات المفتوحة لك كأزرار كبيرة ملونة، والأكثر استخدام والمفضلة وشغلك المستني", en: "Your screens as big colored buttons, most used, favourites and what waits for you" },
  routes: [{ path: "/home", element: lazy(() => import("./HomePage")) }],
  keywords: ["home", "الرئيسية", "جوال", "أزرار"],
});
