import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";

const FIRE = 90;

/** السحب لتحت بيحدّث الصفحة على شاشات اللمس (جهاز التصنيع ما فيه زر تحديث، Saqr 2027-01-02) */
export function PullRefresh() {
  const [d, setD] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches) return;
    const root = document.documentElement;
    const before = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "contain"; // بدل سحب المتصفح نفسه، عشان ما يحدّث مرتين
    let y0 = -1, dist = 0;
    const scrolled = (el: HTMLElement | null) => {
      for (let x = el; x && x !== document.body; x = x.parentElement) if (x.scrollTop > 0) return true;
      return (document.scrollingElement?.scrollTop ?? window.scrollY) > 0;
    };
    const start = (e: TouchEvent) => {
      const t = e.target as HTMLElement | null;
      y0 = e.touches.length === 1 && !scrolled(t) && !t?.closest("[role=dialog], input, textarea, select, [data-nopull]") ? e.touches[0].clientY : -1;
      dist = 0;
    };
    const move = (e: TouchEvent) => {
      if (y0 < 0) return;
      dist = e.touches[0].clientY - y0;
      setD(dist > 10 ? Math.min(dist, 140) : 0);
    };
    const end = () => {
      if (y0 >= 0 && dist > FIRE) { setD(140); window.location.reload(); }
      else setD(0);
      y0 = -1; dist = 0;
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      root.style.overscrollBehaviorY = before;
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, []);
  if (!d) return null;
  const ready = d > FIRE;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex justify-center" style={{ transform: `translateY(${Math.min(d, 120) * 0.6}px)` }}>
      <div className={cn("flex items-center gap-2 rounded-full border px-4 py-2 text-[13.5px] font-semibold shadow-lg", ready ? "border-brass bg-brass text-bg" : "border-line bg-surface text-ink-2")}>
        <RefreshCw className={cn("size-4", d >= 140 && "animate-spin")} style={{ transform: d < 140 ? `rotate(${d * 2.5}deg)` : undefined }} />
        {ready ? "سيب عشان يحدّث" : "اسحب لتحت للتحديث"}
      </div>
    </div>
  );
}
