import { Maximize2, Minimize2, Minus, Plus, ZoomIn } from "lucide-react";
import { Button, Popover } from "@/ui";
import { resetZoom, setWide, stepZoom } from "./posView";

/** عرض كامل + تكبير وتصغير (Saqr 2026-12-09); رمز عدسة يفتح الخيارات (Saqr 2026-12-10). بيتحفظ على الجهاز ده */
export function ScreenSize({ wide, zoom, noWide }: { wide?: boolean; zoom: number; noWide?: boolean }) {
  const btn = "grid h-9 min-w-9 place-items-center rounded-full px-2 text-[14px] font-bold text-ink-2 hover:bg-surface-2 disabled:opacity-40";
  return (
    <Popover align="end" width="w-auto" trigger={({ props }) => (
      <button type="button" {...props} title="حجم الشاشة" aria-label="حجم الشاشة" className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-2 hover:bg-surface-2"><ZoomIn className="size-4" /></button>
    )}>
      <div className="grid gap-2 p-1">
        <b className="text-[13px]">حجم الشاشة</b>
        <div className="flex items-center rounded-full border border-line bg-surface" dir="ltr">
          <button type="button" className={btn} aria-label="تصغير" title="تصغير" onClick={() => stepZoom(-1)} disabled={zoom <= 0.7}><Minus className="size-4" /></button>
          <button type="button" className={`${btn} num`} title="الحجم العادي" onClick={resetZoom}>{Math.round(zoom * 100)}%</button>
          <button type="button" className={btn} aria-label="تكبير" title="تكبير" onClick={() => stepZoom(1)} disabled={zoom >= 1.5}><Plus className="size-4" /></button>
        </div>
        {noWide ? null : <Button size="sm" variant="secondary" icon={wide ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />} onClick={() => setWide(!wide)}>{wide ? "رجوع للشكل العادي" : "عرض كامل"}</Button>}
      </div>
    </Popover>
  );
}
