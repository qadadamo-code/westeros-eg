import { lazy } from "react";
import { QrCode } from "lucide-react";
import { defineModule } from "../../types";

/** كرت المخزن (Saqr 2026-12-22): the screen the warehouse card's QR opens. Each tab checks its own permission. */
export default defineModule({
  id: "cc-whqr",
  status: "ready",
  icon: QrCode,
  title: { ar: "شاشة المخزن (QR)", en: "Warehouse QR" },
  description: { ar: "بتفتح من QR كرت المخزن: الحرارة والمحتويات والجرد الأعمى", en: "Opened from the warehouse card QR" },
  routes: [{ path: "/w/:id", element: lazy(() => import("./WarehouseQr")), layout: "bare", title: { ar: "شاشة المخزن", en: "Warehouse" } }],
});
