import { lazy } from "react";
import { HandPlatter } from "lucide-react";
import { defineModule } from "../../types";

/** شاشة الباس/التسليم (Saqr 2026-12-12): بسيطة وخفيفة؛ الطلبات الجاهزة، نداء الزبون أو الويتر، وتسليم التوصيل للمندوب. بتظهر لمن الشاشة متعلمة على دوره. */
export default defineModule({
  id: "cc-pass",
  status: "ready",
  icon: HandPlatter,
  title: { ar: "شاشة الباس/التسليم", en: "Pass / handover" },
  description: { ar: "الطلبات الجاهزة: نداء الزبون أو الويتر وتسليم التوصيل للمندوب", en: "Ready orders: call the guest or waiter, hand delivery to the driver" },
  nav: { path: "/pass", group: "service", order: 12, mobile: true },
  routes: [{ path: "/pass", element: lazy(() => import("./PassPage")) }],
  keywords: ["باس", "تسليم", "pass", "expo", "handover"],
});
