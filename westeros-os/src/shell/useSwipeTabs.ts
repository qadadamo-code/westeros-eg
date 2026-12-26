/**
 * التنقل بين الخانات بالسوايب في النظام كله (Saqr 2026-12-26): على شاشات اللمس، سحبة يمين/شمال على محتوى الصفحة
 * بتنقل للخانة اللي بعدها/قبلها في شريط الخانات اللي فوق المكان اللي لمسته (أقرب شريط [data-swipetabs] فوقه).
 * مش بتشتغل جوا خانة كتابة، خريطة/رسم، نافذة مفتوحة، شريط الخانات نفسه، أو أي عنصر عليه data-noswipe.
 * جدول بيتمرر بالعرض: السحبة بتمرّره هو الأول، ولما يوصل لآخره السحبة اللي بعدها بتنقل الخانة.
 */
import { useEffect } from "react";

const MIN_DX = 70;
const MAX_MS = 700;

function blocked(el: Element | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches("input, textarea, select, [contenteditable=''], [contenteditable='true'], canvas, video, [role=dialog], [role=slider], [data-noswipe], .leaflet-container, .maplibregl-map, [data-swipetabs]")) return true;
  }
  return false;
}

/** الحاجات اللي بتتمرر بالعرض حوالين نقطة اللمس، بمكانها وقت ما السحبة بدأت */
function scrollers(el: Element | null): [Element, number][] {
  const out: [Element, number][] = [];
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 4) out.push([n, n.scrollLeft]);
  }
  return out;
}

/** شريط الخانات اللي بيتحكم في المكان ده: آخر شريط ظاهر فوق نقطة اللمس */
function barFor(y: number, root: Element): HTMLElement | null {
  const bars = [...root.querySelectorAll<HTMLElement>("[data-swipetabs]")].filter((b) => b.offsetParent && b.getBoundingClientRect().bottom <= y + 1);
  return bars.length ? bars.reduce((a, b) => (b.getBoundingClientRect().bottom >= a.getBoundingClientRect().bottom ? b : a)) : null;
}

export function swipeTabs(bar: HTMLElement, dir: 1 | -1) {
  const tabs = [...bar.querySelectorAll<HTMLElement>("a[href], [role=tab]")].filter((t) => !t.hasAttribute("disabled"));
  const i = tabs.findIndex((t) => t.getAttribute("aria-current") === "page" || t.getAttribute("aria-selected") === "true");
  const next = tabs[i + dir];
  if (i < 0 || !next) return false;
  next.click();
  next.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  return true;
}

export function useSwipeTabs() {
  useEffect(() => {
    if (!("ontouchstart" in window) && !navigator.maxTouchPoints) return;
    let s: { x: number; y: number; t: number; ok: boolean; sc: [Element, number][] } | null = null;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) { s = null; return; }
      const p = e.touches[0];
      const t = e.target as Element;
      const ok = !blocked(t);
      s = { x: p.clientX, y: p.clientY, t: Date.now(), ok, sc: ok ? scrollers(t) : [] };
    };
    const end = (e: TouchEvent) => {
      if (!s?.ok) { s = null; return; }
      const p = e.changedTouches[0];
      const dx = p.clientX - s.x, dy = p.clientY - s.y, dt = Date.now() - s.t;
      const y0 = s.y;
      // جدول اتمرر بالسحبة دي: يبقى السحبة كانت له
      const moved = s.sc.some(([n, left]) => Math.abs(n.scrollLeft - left) > 2);
      s = null;
      if (moved) return;
      if (dt > MAX_MS || Math.abs(dx) < MIN_DX || Math.abs(dy) > Math.abs(dx) * 0.5) return;
      if (window.getSelection()?.toString()) return;
      const main = document.getElementById("main");
      const bar = main && barFor(y0, main);
      if (!bar) return;
      const rtl = getComputedStyle(bar).direction === "rtl";
      // عربي: السحب ناحية اليمين = الخانة اللي بعدها (اللي على الشمال)
      swipeTabs(bar, (dx > 0) === rtl ? 1 : -1);
    };
    const cancel = () => { s = null; };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", cancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", cancel);
    };
  }, []);
}
