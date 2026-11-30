import { lazy } from "react";
import { ConciergeBell } from "lucide-react";
import { defineModule } from "../../types";

/** شاشة الهوست (Saqr 2026-11-29): في الخدمة الكاملة. */
export default defineModule({
  id: "cc-host",
  status: "ready",
  icon: ConciergeBell,
  title: { ar: "شاشة الهوست", en: "Host" },
  description: { ar: "الترابيزات وحالتها والحجوزات والنداءات", en: "Tables, status, reservations and calls" },
  permission: "service_calls.handle",
  hall: ["full"],
  nav: { path: "/host", group: "service", order: 11 },
  routes: [{ path: "/host", element: lazy(() => import("./HostPage")) }],
  keywords: ["هوست", "استقبال", "حجوزات", "host"],
});
