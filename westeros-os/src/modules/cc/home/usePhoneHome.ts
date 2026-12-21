import { opensHome } from "@/lib/phoneHome";
import { isTouchOs } from "@/lib/pwa";
import { useIsMobile } from "@/ui";
import { useThisDevice } from "@/modules/cc/devices/model";

/**
 * Does this device open the phone home first? (Saqr 2026-12-15) A restaurant device registered in
 * إعدادات التشغيل keeps its work screens; the employee's own phone (not registered, phone-size screen, or any Android / iOS tablet)
 * opens the home. The switch on the home page overrides it for this device.
 */
export function usePhoneHome(): { on: boolean; ready: boolean } {
  // تابلت أندرويد وآيباد زي الموبايل (Saqr 2026-12-21): any Android / iOS screen that isn't a registered restaurant device
  const phone = useIsMobile() || isTouchOs();
  const device = useThisDevice();
  return { on: opensHome({ phone, restaurantDevice: device.active }), ready: !device.loading };
}
