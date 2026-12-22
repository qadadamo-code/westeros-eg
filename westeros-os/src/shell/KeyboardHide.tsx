/**
 * زر «إخفاء الكيبورد» (Saqr 2026-12-22): التطبيق المتثبت بملء الشاشة بيخفي شريط أزرار أندرويد اللي فيه زرار إخفاء الكيبورد،
 * فعلى شاشات اللمس، طول ما فيه خانة كتابة مفتوحة، بيظهر زرار صغير فوق الكيبورد يقفله.
 */
import { useEffect, useState } from "react";
import { KeyboardOff } from "lucide-react";

const typing = (el: Element | null): el is HTMLElement =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "file", "submit", "color"].includes(el.type)) || (el as HTMLElement).isContentEditable);

export function KeyboardHide() {
  const [on, setOn] = useState(false);
  const [top, setTop] = useState(0);
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse)").matches && !(navigator.maxTouchPoints > 0)) return;
    const sync = () => setOn(typing(document.activeElement));
    const vv = window.visualViewport;
    const place = () => setTop(vv ? Math.max(0, vv.offsetTop) : 0);
    document.addEventListener("focusin", sync);
    const out = () => setTimeout(sync, 0);
    document.addEventListener("focusout", out);
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    return () => {
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", out);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
    };
  }, []);
  if (!on) return null;
  return (
    <button
      type="button"
      // mousedown/pointerdown would move the focus first: blur on press, without taking the focus
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        const el = document.activeElement as HTMLElement | null;
        el?.blur();
        setOn(false);
      }}
      aria-label="إخفاء الكيبورد"
      title="إخفاء الكيبورد"
      // Saqr 2026-12-22 (video): the tablet's floating keyboard doesn't shrink the viewport, so a button at the bottom sat
      // under it. Top centre is never covered by any keyboard (docked or floating).
      style={{ top: top + 8 }}
      className="fixed inset-x-0 z-[200] mx-auto flex h-10 w-fit items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13.5px] font-semibold text-ink shadow-lg"
    >
      <KeyboardOff className="size-5" />
      إخفاء الكيبورد
    </button>
  );
}
