/** ربط طابعة ستيكرات بلوتوث بالجهاز ده (Saqr 2026-12-17): shown where stickers are printed. */
import { useState } from "react";
import { Bluetooth, BluetoothOff } from "lucide-react";
import { Button, useToast } from "@/ui";
import { btForget, btPick, btSupported, isApple, useBtPrinter } from "./bluetooth";

export function BtPrinter() {
  const { name, on } = useBtPrinter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (!btSupported()) {
    return isApple() ? (
      <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
        <Bluetooth className="size-4 shrink-0" />
        طابعة بلوتوث؟ افتح النظام من تطبيق Bluefy على الآيباد (سفاري مابيدعمش البلوتوث)
      </p>
    ) : null;
  }
  const pick = async () => {
    setBusy(true);
    try {
      const n = await btPick();
      toast({ tone: "success", title: `اتربطت ${n}`, duration: 2000 });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (!/cancel|chosen|NotFoundError/i.test(m + String((e as Error)?.name))) toast({ tone: "error", title: "ماقدرناش نربط الطابعة", description: m });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
      <Bluetooth className={on ? "size-4.5 text-success" : "size-4.5 text-muted"} />
      <span className="min-w-0 flex-1 text-[13px]">
        {name ? <>طابعة بلوتوث: <b>{name}</b> <span className="text-muted">{on ? "· متصلة" : "· بتتوصل وقت الطباعة"}</span></> : "الستيكرات بتطلع على الطابعة العادية"}
      </span>
      {name ? (
        <Button size="sm" variant="ghost" icon={<BluetoothOff className="size-4" />} onClick={btForget}>فك الربط</Button>
      ) : (
        <Button size="sm" variant="secondary" icon={<Bluetooth className="size-4" />} loading={busy} onClick={() => void pick()}>اربط طابعة بلوتوث</Button>
      )}
    </div>
  );
}
