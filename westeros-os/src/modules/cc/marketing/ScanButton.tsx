/** امسح QR بكاميرا الجهاز (أو قارئ USB في نفس الخانة): للكوبونات وكروت الهدايا وكارت الزبون في الكاشير. */
import { useState } from "react";
import { ScanLine } from "lucide-react";
import { Button, Dialog } from "@/ui";
import { Scanner } from "../Scanner";

export function ScanButton({ onScan, title = "امسح الكود" }: { onScan: (text: string) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" icon={<ScanLine className="size-4" />} onClick={() => setOpen(true)} aria-label={title}>امسح</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} description="وجّه الكاميرا على الـQR، أو امسحه بقارئ الباركود.">
        {open ? <Scanner onScan={(t) => { setOpen(false); onScan(t); }} /> : null}
      </Dialog>
    </>
  );
}
