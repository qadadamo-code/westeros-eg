import { describe, expect, it } from "vitest";
import { contentBox } from "./trimImage";

const img = (w: number, h: number, fill: [number, number, number, number], box?: { x: number; y: number; w: number; h: number }) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inBox = box && x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
    d.set(inBox ? [200, 20, 20, 255] : fill, (y * w + x) * 4);
  }
  return d;
};
describe("logo margins (Saqr 2026-12-26)", () => {
  it("cuts a transparent margin", () => expect(contentBox(img(100, 100, [0, 0, 0, 0], { x: 30, y: 40, w: 40, h: 20 }), 100, 100)).toEqual({ x: 29, y: 39, w: 42, h: 22 }));
  it("cuts a white margin", () => expect(contentBox(img(100, 50, [255, 255, 255, 255], { x: 10, y: 10, w: 20, h: 20 }), 100, 50)).toEqual({ x: 9, y: 9, w: 22, h: 22 }));
  it("leaves a logo that already fills its box", () => expect(contentBox(img(50, 50, [255, 255, 255, 255], { x: 1, y: 1, w: 48, h: 48 }), 50, 50)).toBeNull());
  it("leaves a full photo", () => expect(contentBox(img(20, 20, [0, 0, 0, 0], { x: 0, y: 0, w: 20, h: 20 }), 20, 20)).toBeNull());
});
