/**
 * ستيكرات مرسومة بالكانفاس (Saqr 2026-12-17, iPad + Bluetooth sticker printer): iPad/iPhone browsers cannot read back a
 * page drawn through an SVG image (the canvas is "tainted"), so the stickers are drawn here with plain canvas text and
 * shapes, the same layout as BatchLabel / DailyLabel, straight into printer dots (8 dots per mm, 203 dpi).
 */
import type { MfgBatchOutput } from "@/data/types";
import { qrMatrix } from "@/lib/receipt/qr";
import { batchLink, d2, t2, TEMP, type LabelBatch, type LabelSize } from "@/modules/production/Label";
import type { DailySticker } from "@/modules/kitchen/daily/DailyLabel";
import { dayName, dm, hm, lifeText } from "@/modules/kitchen/daily/model";

const DOTS = 8; // per mm
const FONT = `Tajawal, "IBM Plex Sans Arabic", system-ui, -apple-system, sans-serif`;

type Ctx = CanvasRenderingContext2D;

function sheet(size: LabelSize): { c: HTMLCanvasElement; x: Ctx } {
  const c = document.createElement("canvas");
  c.width = Math.round(size.w * DOTS);
  c.height = Math.round(size.h * DOTS);
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#000";
  x.strokeStyle = "#000";
  x.textBaseline = "middle";
  return { c, x };
}

/** text in mm units: right-aligned (start in Arabic) at `right`, left-aligned at `left`, or centred at `center` */
function text(x: Ctx, s: string, o: { mm: number; weight?: number; at: number; y: number; align: "right" | "left" | "center"; max?: number; rtl?: boolean }) {
  let px = o.mm * DOTS;
  x.direction = o.rtl === false ? "ltr" : "rtl";
  x.textAlign = o.align;
  const set = () => (x.font = `${o.weight ?? 700} ${px}px ${FONT}`);
  set();
  const max = o.max ? o.max * DOTS : 0;
  let str = s;
  if (max) {
    // shrink a little first, then cut with an ellipsis
    while (x.measureText(str).width > max && px > o.mm * DOTS * 0.8) { px -= 1; set(); }
    while (str.length > 1 && x.measureText(str).width > max) str = str.slice(0, -2) + "…";
  }
  x.fillText(str, o.at * DOTS, o.y * DOTS);
  return x.measureText(str).width / DOTS;
}

function hline(x: Ctx, x1: number, x2: number, y: number, w: number) {
  x.fillRect(x1 * DOTS, y * DOTS, (x2 - x1) * DOTS, Math.max(1, w * DOTS));
}
function rrect(x: Ctx, l: number, t: number, w: number, h: number, r: number) {
  x.beginPath();
  const R = r * DOTS;
  const L = l * DOTS, T = t * DOTS, W = w * DOTS, H = h * DOTS;
  x.moveTo(L + R, T);
  x.arcTo(L + W, T, L + W, T + H, R);
  x.arcTo(L + W, T + H, L, T + H, R);
  x.arcTo(L, T + H, L, T, R);
  x.arcTo(L, T, L + W, T, R);
  x.closePath();
}
/** wraps Arabic text into at most `lines` lines that fit `max` mm */
function wrap(x: Ctx, s: string, mm: number, weight: number, max: number, lines: number): string[] {
  x.font = `${weight} ${mm * DOTS}px ${FONT}`;
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (x.measureText(next).width / DOTS <= max) cur = next;
    else { if (cur) out.push(cur); cur = w; }
    if (out.length === lines) break;
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && out.join(" ").length < s.length) out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, " …");
  return out;
}

/** the batch sticker (same layout as BatchLabel) */
export function drawBatchLabel(batch: LabelBatch, output: MfgBatchOutput, size: LabelSize, index: number, of: number, productCode?: string): HTMLCanvasElement {
  const { c, x } = sheet(size);
  const u = size.h / 40;
  const padX = 2 * u, padY = 1.2 * u;
  const L = padX, R = size.w - padX, W = R - L;
  let y = padY;
  // header: brand · storage
  const hh = 3.3 * u;
  text(x, "WESTEROS", { mm: 3 * u, weight: 800, at: L, y: y + hh / 2, align: "left", rtl: false });
  text(x, `${TEMP[output.storageTemp]}${output.storageMethod ? ` · ${output.storageMethod}` : ""}`, { mm: 2.9 * u, weight: 800, at: R, y: y + hh / 2, align: "right", max: W * 0.62 });
  y += hh + 0.5 * u;
  hline(x, L, R, y, 0.3 * u);
  y += 0.3 * u + 0.6 * u;
  // product name
  const nh = 4.3 * u * 1.15;
  text(x, output.name.ar, { mm: 4.3 * u, weight: 800, at: R, y: y + nh / 2, align: "right", max: W });
  y += nh + 0.4 * u;
  const ing = output.ingredientsText?.trim();
  if (ing) {
    const lh = 2.05 * u * 1.2;
    for (const line of wrap(x, `المكونات: ${ing}`, 2.05 * u, 600, W, 2)) {
      text(x, line, { mm: 2.05 * u, weight: 600, at: R, y: y + lh / 2, align: "right" });
      y += lh;
    }
    y += 0.5 * u;
  }
  // bottom: the lines on the right, the QR on the left
  const bottom = size.h - padY;
  const qrMm = Math.min(17 * u, bottom - y);
  const qr = qrMatrix(batchLink(batch.number, productCode && index ? { product: productCode, index } : undefined), "L");
  const qy = y + (bottom - y - qrMm) / 2;
  x.save();
  x.translate(L * DOTS, qy * DOTS);
  x.scale((qrMm * DOTS) / qr.size, (qrMm * DOTS) / qr.size);
  x.fill(new Path2D(qr.path));
  x.restore();
  const colL = L + qrMm + 2 * u;
  const qty = output.unit === "pc" ? `${output.count ?? 0} قطعة` : `${Math.round((output.weightKg ?? 0) * 1000) / 1000} كجم`;
  const rows: [string, string, boolean][] = [
    ["إنتاج", `${d2(batch.madeAt)} ${t2(batch.madeAt)}`, true],
    ["انتهاء", d2(output.expiresAt), true],
    ["الشيف", `${batch.chefName} (${batch.chefCode})`, false],
    ["الكمية", `${qty}${of > 1 ? ` · ${index}/${of}` : ""}`, true],
  ];
  const boxH = 3.6 * u * 1.1 + 0.75 * u + 0.6 * u;
  const rowsH = bottom - y - boxH - 0.3 * u;
  const step = rowsH / rows.length;
  rows.forEach(([k, v, big], i) => {
    const cy = y + step * (i + 0.5);
    const kw = text(x, k, { mm: 2.55 * u, weight: 500, at: R, y: cy, align: "right" });
    text(x, v, { mm: big ? 3.3 * u : 2.55 * u, weight: big ? 800 : 700, at: colL, y: cy, align: "left", rtl: /[\u0600-\u06ff]/.test(v), max: R - colL - kw - 1.2 * u });
  });
  // the batch number in a box
  const by = bottom - boxH;
  x.lineWidth = Math.max(1, 0.3 * u * DOTS);
  rrect(x, colL, by, R - colL, boxH, 0.8 * u);
  x.stroke();
  text(x, batch.number, { mm: 3.6 * u, weight: 800, at: (colL + R) / 2, y: by + boxH / 2 + 0.2 * u, align: "center", rtl: false, max: R - colL - 1 });
  return c;
}

/** ستيكر الأعمال اليومية (same two designs as DailyLabel) */
export function drawDailyLabel(s: DailySticker, size: LabelSize, design: 1 | 2): HTMLCanvasElement {
  const { c, x } = sheet(size);
  const k = Math.min(size.w / 50, size.h / 25);
  const nameSize = s.name.length > 14 ? 3.2 : 4;
  const made = s.afterOpen ? "اتفتح" : "اتعمل";
  if (design === 2) {
    const px = 1.6 * k, L = px, R = size.w - px, W = size.w;
    const bar = (t: number, h: number) => { x.fillStyle = "#000"; x.fillRect(0, t * DOTS, W * DOTS, h * DOTS); x.fillStyle = "#fff"; };
    bar(0, 6 * k);
    text(x, s.name, { mm: (nameSize - 0.2) * k, weight: 800, at: W / 2, y: 3 * k, align: "center", max: W - 2 * px });
    bar(6.5 * k, 5.6 * k);
    text(x, "ينتهي", { mm: 2.3 * k, weight: 700, at: R, y: 9.3 * k, align: "right" });
    text(x, `${dayName(s.expiresAt, true)} ${dm(s.expiresAt)} · ${hm(s.expiresAt)}`, { mm: 3.2 * k, weight: 900, at: L, y: 9.3 * k, align: "left", max: W - 12 * k });
    x.fillStyle = "#000";
    const midT = 12.1 * k, midB = size.h - 4 * k;
    const my = (midT + midB) / 2;
    text(x, `${made}:`, { mm: 2.6 * k, weight: 500, at: R, y: my, align: "right" });
    text(x, `${dayName(s.madeAt, true)} ${dm(s.madeAt)}/${new Date(s.madeAt).getFullYear()} · ${hm(s.madeAt)}`, { mm: 2.9 * k, weight: 800, at: L, y: my, align: "left", max: W - 12 * k });
    hline(x, 0, W, midB, 0.3 * k);
    const fy = midB + 2 * k;
    text(x, `المسؤول: ${s.by}`, { mm: 2.2 * k, weight: 600, at: R, y: fy, align: "right", max: W * 0.4 });
    text(x, lifeText(s.hours), { mm: 2.2 * k, weight: 600, at: W / 2, y: fy, align: "center" });
    text(x, "WESTEROS", { mm: 2.2 * k, weight: 800, at: L, y: fy, align: "left", rtl: false });
    return c;
  }
  const padY = 1.2 * k, padX = 1.6 * k;
  const R = size.w - padX, boxW = 11 * k, boxL = padX, colL = boxL + boxW + k;
  const W = R - colL;
  let y = padY;
  const nh = nameSize * k * 1.1;
  text(x, s.name, { mm: nameSize * k, weight: 800, at: R, y: y + nh / 2, align: "right", max: W });
  y += nh;
  const rh = 2.4 * k * 1.7;
  text(x, `${made}:`, { mm: 2.4 * k, weight: 500, at: R, y: y + rh / 2, align: "right" });
  text(x, `${dm(s.madeAt)} · ${hm(s.madeAt)}`, { mm: 2.4 * k, weight: 800, at: colL, y: y + rh / 2, align: "left" });
  y += rh + 0.6 * k;
  const ph = 2.9 * k * 1.25 + 0.4 * k;
  rrect(x, colL, y, W, ph, 0.8 * k);
  x.fill();
  x.fillStyle = "#fff";
  text(x, "ينتهي", { mm: 2.9 * k, weight: 800, at: R - k, y: y + ph / 2, align: "right" });
  text(x, `${dm(s.expiresAt)} · ${hm(s.expiresAt)}`, { mm: 2.9 * k, weight: 800, at: colL + k, y: y + ph / 2, align: "left" });
  x.fillStyle = "#000";
  y += ph + 0.6 * k;
  text(x, `المسؤول: ${s.by}`, { mm: 2.4 * k, weight: 600, at: R, y: y + rh / 2, align: "right", max: W * 0.55 });
  text(x, `صلاحية ${lifeText(s.hours)}`, { mm: 2.4 * k, weight: 600, at: colL, y: y + rh / 2, align: "left", max: W * 0.45 });
  // the expiry box on the left
  const bt = padY, bh = size.h - 2 * padY;
  x.lineWidth = Math.max(1, 0.5 * k * DOTS);
  rrect(x, boxL, bt, boxW, bh, 1.2 * k);
  x.stroke();
  const cx = boxL + boxW / 2, cy = bt + bh / 2;
  text(x, "ينتهي", { mm: 1.9 * k, weight: 600, at: cx, y: cy - 4 * k, align: "center" });
  text(x, dayName(s.expiresAt), { mm: 3 * k, weight: 900, at: cx, y: cy - 0.6 * k, align: "center", max: boxW - k });
  text(x, hm(s.expiresAt).replace(" ", ""), { mm: 2.4 * k, weight: 800, at: cx, y: cy + 3.2 * k, align: "center", max: boxW - k });
  return c;
}
