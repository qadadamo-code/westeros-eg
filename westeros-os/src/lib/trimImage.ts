/**
 * قص الهوامش الزيادة حوالين اللوجو (Saqr 2026-12-26): بيشيل الخلفية الشفافة أو البيضا/الموحدة من الأطراف
 * عشان اللوجو يملا خانته في كل مكان. لو الصورة مالهاش خلفية موحدة في الأركان بترجع زي ما هي.
 */
import { useEffect, useState } from "react";

const cache = new Map<string, Promise<string>>();

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** حدود المحتوى في الصورة: null لو مفيش خلفية موحدة أو مفيش حاجة تتقص */
export function contentBox(d: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const px = (x: number, y: number) => { const o = (y * w + x) * 4; return [d[o], d[o + 1], d[o + 2], d[o + 3]] as const; };
  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
  const clear = corners.every((c) => c[3] < 24);
  const bg = corners[0];
  const near = (a: readonly number[], b: readonly number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]) < 48;
  if (!clear && !corners.every((c) => near(c, bg))) return null;
  const isBg = (o: number) => clear ? d[o + 3] < 24 : d[o + 3] < 24 || near([d[o], d[o + 1], d[o + 2], d[o + 3]], bg);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (isBg((y * w + x) * 4)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  const box = { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), w: 0, h: 0 };
  box.w = Math.min(w, x1 + pad + 1) - box.x; box.h = Math.min(h, y1 + pad + 1) - box.y;
  // أقل من 4% هامش: مش مستاهلة
  if (box.w * box.h > w * h * 0.92) return null;
  return box;
}

/** بيرجّع data URL مقصوص (PNG) بأقصى طول max؛ أي مشكلة (صورة من دومين تاني مثلاً) بيرجّع الأصل */
export function trimImage(src: string, max = 480): Promise<string> {
  const key = `${max}|${src}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      try {
        if (/^data:image\/svg/.test(src)) return src;
        const img = await load(src);
        const w = img.naturalWidth, h = img.naturalHeight;
        if (!w || !h) return src;
        const k0 = Math.min(1, 1200 / Math.max(w, h));
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(w * k0)); cv.height = Math.max(1, Math.round(h * k0));
        const g = cv.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, cv.width, cv.height);
        const box = contentBox(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
        if (!box) return src;
        const k = Math.min(1, max / Math.max(box.w, box.h));
        const out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(box.w * k)); out.height = Math.max(1, Math.round(box.h * k));
        out.getContext("2d")!.drawImage(cv, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
      } catch { return src; }
    })();
    cache.set(key, p);
  }
  return p;
}

/** نفس الصورة بعد قص هوامشها؛ لحد ما القص يخلص بيرجّع الأصل */
export function useTrimmed(src: string | null | undefined, max = 480): string | null {
  const [out, setOut] = useState<{ src: string; v: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let off = false;
    void trimImage(src, max).then((v) => { if (!off) setOut({ src, v }); });
    return () => { off = true; };
  }, [src, max]);
  if (!src) return null;
  return out?.src === src ? out.v : src;
}

const inkCache = new Map<string, Promise<string>>();
/**
 * لوجو فاتح على خلفية شفافة (زي لوجو دهبي معمول للخلفية السودا) بيطلع باهت أو مش باين على الورق الأبيض
 * (Saqr 2026-12-30: «اللوجو معروض غلط»). للطباعة بنلونه أسود بنفس شكله؛ أي لوجو تاني بيرجع زي ما هو.
 */
export function inkImage(src: string): Promise<string> {
  let p = inkCache.get(src);
  if (!p) {
    p = (async () => {
      try {
        if (/^data:image\/svg/.test(src)) return src;
        const img = await load(src);
        const w = img.naturalWidth, h = img.naturalHeight;
        if (!w || !h) return src;
        const k = Math.min(1, 900 / Math.max(w, h));
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
        const g = cv.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, cv.width, cv.height);
        const data = g.getImageData(0, 0, cv.width, cv.height);
        const d = data.data, W = cv.width, H = cv.height;
        const a = (x: number, y: number) => d[(y * W + x) * 4 + 3];
        if (![a(0, 0), a(W - 1, 0), a(0, H - 1), a(W - 1, H - 1)].every((v) => v < 24)) return src;
        let sum = 0, n = 0;
        for (let o = 0; o < d.length; o += 4) if (d[o + 3] > 128) { sum += (0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]) / 255; n++; }
        if (!n || sum / n < 0.55) return src;
        for (let o = 0; o < d.length; o += 4) { d[o] = 0; d[o + 1] = 0; d[o + 2] = 0; }
        g.putImageData(data, 0, 0);
        return cv.toDataURL("image/png");
      } catch { return src; }
    })();
    inkCache.set(src, p);
  }
  return p;
}

/** نسخة الطباعة على الورق الأبيض؛ لحد ما تخلص بيرجّع الأصل */
export function useInked(src: string | null | undefined): string | null {
  const [out, setOut] = useState<{ src: string; v: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let off = false;
    void inkImage(src).then((v) => { if (!off) setOut({ src, v }); });
    return () => { off = true; };
  }, [src]);
  if (!src) return null;
  return out?.src === src ? out.v : src;
}
