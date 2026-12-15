/** ألعاب شاشة الزبون: canvas بمقاس افتراضي ثابت بيتكبّر على عرض الموبايل (حاد على الشاشات عالية الدقة) */
import { useEffect, useRef } from "react";

export type Draw = (ctx: CanvasRenderingContext2D, dt: number, t: number) => boolean | void;

/** runs `frame` every animation frame until it returns false; the canvas is W×H virtual units */
export function useLoop(W: number, H: number, frame: React.MutableRefObject<Draw>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    let raf = 0;
    let last = performance.now();
    const t0 = last;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (frame.current(ctx, dt, (now - t0) / 1000) === false) return;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [W, H, frame]);
  return ref;
}

/** pointer position in virtual units */
export function toVirtual(c: HTMLCanvasElement, W: number, H: number, clientX: number, clientY: number) {
  const r = c.getBoundingClientRect();
  return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const GOLD = "#d4b46a";
export const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
