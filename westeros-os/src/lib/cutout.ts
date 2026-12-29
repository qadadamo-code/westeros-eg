/**
 * صور الأصناف من غير خلفية (Saqr 2026-12-29): على الجهاز نفسه ومن غير أي خدمة مدفوعة. الخلفية الموحدة (أبيض، لون سادة،
 * استوديو) بتتشال بالملء من أطراف الصورة لجوه، والصنف بيتقص على قده. لو الخلفية مش موحدة (صورة على ترابيزة مثلاً)
 * أو الصورة من دومين مش سامح، بترجع الصورة زي ما هي وبتتعرض كاملة من غير قص.
 */
import { useEffect, useState } from "react";

export type Cut = { src: string; cut: boolean };
const cache = new Map<string, Promise<Cut>>();

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** بيحسب قناع الخلفية: 1 = خلفية. null لو الأطراف مش لون واحد تقريباً */
export function bgMask(d: Uint8ClampedArray, w: number, h: number, tol = 62): Uint8Array | null {
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  // already transparent around the edges
  const clear = border.filter((p) => d[p * 4 + 3] < 24).length / border.length;
  let r = 0, g = 0, b = 0, n = 0;
  for (const p of border) { const o = p * 4; if (d[o + 3] < 24) continue; r += d[o]; g += d[o + 1]; b += d[o + 2]; n++; }
  if (clear < 0.9 && !n) return null;
  if (n) { r /= n; g /= n; b /= n; }
  const dist = (o: number) => Math.abs(d[o] - r) + Math.abs(d[o + 1] - g) + Math.abs(d[o + 2] - b);
  const isBg = (p: number) => d[p * 4 + 3] < 24 || (n > 0 && dist(p * 4) < tol);
  // the border must be mostly the same colour, else it's a photo on a real background
  if (border.filter(isBg).length / border.length < 0.82) return null;
  const m = new Uint8Array(w * h);
  const st: number[] = [];
  for (const p of border) if (isBg(p) && !m[p]) { m[p] = 1; st.push(p); }
  while (st.length) {
    const p = st.pop()!, x = p % w, y = (p / w) | 0;
    if (x > 0 && !m[p - 1] && isBg(p - 1)) { m[p - 1] = 1; st.push(p - 1); }
    if (x < w - 1 && !m[p + 1] && isBg(p + 1)) { m[p + 1] = 1; st.push(p + 1); }
    if (y > 0 && !m[p - w] && isBg(p - w)) { m[p - w] = 1; st.push(p - w); }
    if (y < h - 1 && !m[p + w] && isBg(p + w)) { m[p + w] = 1; st.push(p + w); }
  }
  let bgN = 0; for (let i = 0; i < m.length; i++) bgN += m[i];
  const f = bgN / m.length;
  // almost nothing to remove, or the "item" itself got eaten
  if (f < 0.04 || f > 0.93) return null;
  return m;
}

export function cutout(src: string, max = 520): Promise<Cut> {
  const key = `${max}|${src}`;
  let p = cache.get(key);
  if (!p) {
    p = (async (): Promise<Cut> => {
      try {
        if (/^data:image\/svg/.test(src) || /\.svg(\?|$)/i.test(src)) return { src, cut: false };
        const img = await load(src);
        const W = img.naturalWidth, H = img.naturalHeight;
        if (!W || !H) return { src, cut: false };
        const k0 = Math.min(1, 640 / Math.max(W, H));
        const w = Math.max(1, Math.round(W * k0)), h = Math.max(1, Math.round(H * k0));
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        const g = cv.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, w, h);
        const id = g.getImageData(0, 0, w, h);
        const d = id.data;
        const m = bgMask(d, w, h);
        if (!m) return { src, cut: false };
        // background → transparent; a soft one-pixel edge so the item doesn't look cut with scissors
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const q = y * w + x;
          if (m[q]) { d[q * 4 + 3] = 0; continue; }
          const edge = (x > 0 && m[q - 1]) || (x < w - 1 && m[q + 1]) || (y > 0 && m[q - w]) || (y < h - 1 && m[q + w]);
          if (edge) d[q * 4 + 3] = Math.min(d[q * 4 + 3], 150);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (x1 < 0) return { src, cut: false };
        g.putImageData(id, 0, 0);
        const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
        const bx = Math.max(0, x0 - pad), by = Math.max(0, y0 - pad);
        const bw = Math.min(w, x1 + pad + 1) - bx, bh = Math.min(h, y1 + pad + 1) - by;
        const k = Math.min(1, max / Math.max(bw, bh));
        const out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(bw * k)); out.height = Math.max(1, Math.round(bh * k));
        out.getContext("2d")!.drawImage(cv, bx, by, bw, bh, 0, 0, out.width, out.height);
        return { src: out.toDataURL("image/png"), cut: true };
      } catch {
        return { src, cut: false };
      }
    })();
    cache.set(key, p);
  }
  return p;
}

/** الصورة من غير خلفية لما يكون ينفع؛ لحد ما تخلص بيرجّع الأصل */
export function useCutout(src: string | null | undefined): Cut | null {
  const [out, setOut] = useState<{ from: string; v: Cut } | null>(null);
  useEffect(() => {
    if (!src) return;
    let off = false;
    void cutout(src).then((v) => { if (!off) setOut({ from: src, v }); });
    return () => { off = true; };
  }, [src]);
  if (!src) return null;
  return out?.from === src ? out.v : { src, cut: false };
}
