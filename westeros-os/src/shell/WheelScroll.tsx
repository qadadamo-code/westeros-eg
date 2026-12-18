/**
 * عجلة الماوس على الشرايط (صقر 18-12-2026): a row that scrolls sideways with its scrollbar hidden (tabs, chips, filters)
 * could only be moved by touch. With a mouse, turning the wheel over it now slides it sideways.
 */
import { useEffect } from "react";

export function WheelScroll() {
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const el = (e.target as Element | null)?.closest?.(".no-scrollbar") as HTMLElement | null;
      if (!el || el.scrollWidth <= el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const before = el.scrollLeft;
      el.scrollLeft += rtl ? -e.deltaY : e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);
  return null;
}
