import { opensHome } from "@/lib/phoneHome";
import { useIsMobile } from "@/ui";
import { useThisDevice } from "@/modules/cc/devices/model";

/**
 * Does this device open the phone home first? (Saqr 2026-12-15) A restaurant device registered in
 * إعدادات التشغيل keeps its work screens; the employee's own phone (not registered, phone-size screen)
 * opens the home. The switch on the home page overrides it for this device.
 */
export function usePhoneHome(): { on: boolean; ready: boolean } {
  const phone = useIsMobile();
  const device = useThisDevice();
  return { on: opensHome({ phone, restaurantDevice: device.active }), ready: !device.loading };
}
