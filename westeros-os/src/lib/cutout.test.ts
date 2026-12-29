import { describe, expect, it } from "vitest";
import { bgMask } from "./cutout";

const img = (w: number, h: number, f: (x: number, y: number) => [number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); const o = (y * w + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; }
  return d;
};

describe("صورة الصنف من غير خلفية", () => {
  it("removes a plain white background around the item, keeping a white part inside it", () => {
    // white background, brown burger 20..80 with a white sesame spot in the middle (enclosed → stays)
    const d = img(100, 100, (x, y) => (x >= 20 && x < 80 && y >= 20 && y < 80 ? (x >= 45 && x < 55 && y >= 45 && y < 55 ? [250, 250, 250] : [140, 80, 30]) : [252, 252, 250]));
    const m = bgMask(d, 100, 100)!;
    expect(m).not.toBeNull();
    expect(m[5 * 100 + 5]).toBe(1);
    expect(m[30 * 100 + 30]).toBe(0);
    expect(m[50 * 100 + 50]).toBe(0);
  });
  it("leaves a real photo background alone", () => {
    const d = img(100, 100, (x, y) => [(x * 7 + y * 3) % 255, (x * 13) % 255, (y * 11) % 255]);
    expect(bgMask(d, 100, 100)).toBeNull();
  });
});
