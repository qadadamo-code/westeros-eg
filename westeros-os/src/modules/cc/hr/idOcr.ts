/**
 * قراءة صورة البطاقة على الجهاز نفسه (مجاني، من غير أي خدمة مدفوعة): Tesseract.js بيتحمل أول مرة بس
 * (برنامج القراءة وملف اللغة العربي، حوالي 3 ميجا، والمتصفح بيحتفظ بيهم).
 * - البطاقة المصرية (الوش): الاسم (سطرين)، العنوان، الرقم القومي، والصورة الشخصية من مكانها الثابت شمال الكارت.
 * - جواز السفر: السطرين اللي تحت (MRZ) فيهم الاسم بالإنجليزي وتاريخ الميلاد والنوع ورقم الجواز.
 * The parsing helpers are pure so they are tested without a browser.
 */
import { asciiDigits, cardDigits, findEgId, repairEgId, type EgIdInfo, type Gender } from "./egId";

export interface CardRead {
  name: string;
  address: string;
  /** the national id (card) or passport number */
  number: string;
  id: EgIdInfo | null;
  birthDate: string | null;
  gender: Gender | null;
  /** the face cut from the card (jpeg data url) */
  face: string | null;
  /** the card itself, made smaller to keep (jpeg data url) */
  image: string;
  raw: string;
  /** ضهر البطاقة اتصور بدل الوش (Saqr 2026-12-23) */
  side?: "front" | "back";
}

const HEADER = /جمهورية|مصر العربية|بطاقة|تحقيق|الشخصية|الشخصيه|العربيه/;
const arabicShare = (s: string) => (s.match(/[ء-ي]/g)?.length ?? 0) / Math.max(1, s.replace(/\s/g, "").length);
const clean = (s: string) => s.replace(/[^ء-ي٠-٩0-9\s\-/]/g, " ").replace(/\s+/g, " ").trim();

/** card text → name (first two Arabic lines) and address (the next ones), id from any line */
export function parseEgCard(text: string, today?: string): { name: string; address: string; id: EgIdInfo | null } {
  const id = findEgId(text, today);
  const lines = text.split(/\n/).map(clean).filter((l) => l.length >= 2 && !HEADER.test(l));
  const words = lines.filter((l) => {
    const digits = asciiDigits(l).replace(/\D/g, "").length;
    return arabicShare(l) >= 0.6 && digits < 6 && l.replace(/\s/g, "").length >= 3;
  });
  // الاسم حروف بس (Saqr 2026-12-23: «الاسم حط فيه رقم»)، وكلمة من حرف واحد غالباً نقطة أو ضل اتقرا غلط
  const tidy = (l: string, keepDigits: boolean) => l.split(" ").map((w) => (keepDigits ? w : w.replace(/[0-9٠-٩\-/]/g, ""))).filter((w) => keepDigits ? !!w : w.length >= 2).join(" ");
  const name = words.slice(0, 2).map((l) => tidy(l, false)).filter(Boolean).join(" ").trim();
  const address = words.slice(2, 4).map((l) => tidy(l, true)).filter(Boolean).join(" - ").trim();
  return { name, address, id };
}

const mrzDate = (s: string, future: boolean): string | null => {
  if (!/^\d{6}$/.test(s)) return null;
  const yy = Number(s.slice(0, 2)), mm = s.slice(2, 4), dd = s.slice(4, 6);
  const nowYY = new Date().getFullYear() % 100;
  const y = future ? 2000 + yy : yy > nowYY ? 1900 + yy : 2000 + yy;
  return `${y}-${mm}-${dd}`;
};

/** passport MRZ (TD3, two lines of 44): P<EGYFAMILY<<GIVEN<NAMES / number, birth date, sex */
export function parseMrz(text: string): { name: string; number: string; birthDate: string | null; gender: Gender | null } | null {
  const lines = text.toUpperCase().replace(/[ «]/g, "<").split(/\n/).map((l) => l.replace(/[^A-Z0-9<]/g, "")).filter((l) => l.length >= 30);
  const i = lines.findIndex((l) => /^P[A-Z<]/.test(l));
  if (i < 0 || !lines[i + 1]) return null;
  const l1 = lines[i], l2 = lines[i + 1];
  const [family = "", given = ""] = l1.slice(5).split("<<");
  const name = [given.replace(/<+/g, " ").trim(), family.replace(/<+/g, " ").trim()].filter(Boolean).join(" ");
  const number = l2.slice(0, 9).replace(/<+/g, "");
  const birthDate = mrzDate(l2.slice(13, 19).replace(/O/g, "0"), false);
  const sex = l2[20];
  return { name, number, birthDate, gender: sex === "M" ? "male" : sex === "F" ? "female" : null };
}

/* ---------- browser side ---------- */

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

type Box = [number, number, number, number];
function canvasOf(img: CanvasImageSource, sw: number, sh: number, box: Box, width: number): HTMLCanvasElement {
  const [x, y, w, h] = box;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round((width * h * sh) / (w * sw)));
  c.getContext("2d")!.drawImage(img, x * sw, y * sh, w * sw, h * sh, 0, 0, c.width, c.height);
  return c;
}

/**
 * black text on white: each pixel divided by its neighbourhood brightness (removes the card's coloured pattern
 * and uneven light), then a fixed cut. Returns the ink map too, for finding the text lines.
 */
function binarize(src: HTMLCanvasElement): { canvas: HTMLCanvasElement; ink: Uint8Array } {
  const { width: w, height: h } = src;
  const g = src.getContext("2d")!;
  const px = g.getImageData(0, 0, w, h);
  const gray = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * px.data[i * 4] + 0.587 * px.data[i * 4 + 1] + 0.114 * px.data[i * 4 + 2];
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const r = Math.max(8, Math.round(w / 45));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = (gray[y * w + x] / (mean + 1)) * 255;
      const on = v < 170 ? 1 : 0;
      ink[y * w + x] = on;
      const o = (y * w + x) * 4;
      px.data[o] = px.data[o + 1] = px.data[o + 2] = on ? 0 : 255;
      px.data[o + 3] = 255;
    }
  }
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.putImageData(px, 0, 0);
  return { canvas: c, ink };
}

/** horizontal text lines from the ink map (rows with ink; small gaps such as dots above letters are merged) */
function lineBands(ink: Uint8Array, w: number, h: number): [number, number][] {
  const minInk = Math.max(2, Math.round(w / 400));
  const bands: [number, number][] = [];
  let start = -1;
  for (let y = 0; y <= h; y++) {
    let n = 0;
    if (y < h) for (let x = 0; x < w; x++) n += ink[y * w + x];
    if (y < h && n > minInk) { if (start < 0) start = y; }
    else if (start >= 0) { bands.push([start, y]); start = -1; }
  }
  const gap = Math.round(h / 60), minH = Math.round(h / 45);
  const merged: [number, number][] = [];
  for (const b of bands) {
    const last = merged[merged.length - 1];
    if (last && b[0] - last[1] < gap) last[1] = b[1]; else merged.push([b[0], b[1]]);
  }
  return merged.filter(([a, b]) => b - a >= minH);
}

/** one text line cut out with a white margin, sized so its letters are about 32 px high (what Tesseract reads best) */
function bandImage(bin: HTMLCanvasElement, [a, b]: [number, number], target: number): HTMLCanvasElement {
  const pad = Math.round((b - a) * 0.15);
  const y0 = Math.max(0, a - pad), y1 = Math.min(bin.height, b + pad);
  const s = target / (b - a);
  const c = document.createElement("canvas");
  const m = 16;
  c.width = Math.round(bin.width * s) + 2 * m; c.height = Math.round((y1 - y0) * s) + 2 * m;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(bin, 0, y0, bin.width, y1 - y0, m, m, c.width - 2 * m, c.height - 2 * m);
  return c;
}

/** the card image made smaller to keep in the employee file */
export async function shrinkImage(file: Blob, max = 1100): Promise<string> {
  const img = await loadImage(file);
  const w = Math.min(max, img.naturalWidth);
  return canvasOf(img, img.naturalWidth, img.naturalHeight, [0, 0, 1, 1], w).toDataURL("image/jpeg", 0.82);
}

export type Progress = (p: { step: string; pct: number }) => void;
type TWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;

async function worker(lang: "ara" | "eng" | "ara_number", onProgress?: Progress): Promise<TWorker> {
  const { createWorker } = await import("tesseract.js");
  const logger = (m: { status: string; progress: number }) => onProgress?.({ step: /load|init/.test(m.status) ? "بنحمّل برنامج القراءة (أول مرة بس)" : "بنقرا البطاقة", pct: Math.round((m.progress ?? 0) * 100) });
  // the digits model is an old-style (legacy engine) model we host ourselves: /app/ocr/ara_number.traineddata
  if (lang === "ara_number") return createWorker("ara_number", 0, { logger, langPath: `${location.origin}${import.meta.env.BASE_URL}ocr`, gzip: false });
  return createWorker(lang, 1, { logger });
}

/** read one card photo: kind "national" = Egyptian national id (front), "passport" = the passport photo page */
export async function readCard(file: Blob, kind: "national" | "passport", onProgress?: Progress): Promise<CardRead> {
  const img = await loadImage(file);
  // صورة مقلوبة أو بالطول (Saqr 2026-12-23): the card is read upright first; when nothing sensible comes out the
  // picture is turned and read again
  const tall = img.naturalHeight > img.naturalWidth;
  const turns = tall ? [90, 270] : [0, 180];
  let best: CardRead | null = null;
  for (const deg of turns) {
    const r = await readTurned(turned(img, deg), kind, onProgress);
    if (!best || score(r) > score(best)) best = r;
    if (score(best) >= 2) break;
  }
  return best!;
}

/** how much of a read makes sense: a valid id / passport number counts most */
const score = (r: CardRead) => (r.number ? 2 : 0) + (r.name.trim().split(/\s+/).length >= 2 ? 1 : 0);

/** the picture turned by 0/90/180/270 degrees clockwise */
function turned(img: HTMLImageElement, deg: number): HTMLCanvasElement {
  const w = img.naturalWidth, h = img.naturalHeight;
  const side = deg % 180 !== 0;
  const c = document.createElement("canvas");
  c.width = side ? h : w; c.height = side ? w : h;
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2);
  g.rotate((deg * Math.PI) / 180);
  g.drawImage(img, -w / 2, -h / 2);
  return c;
}

async function readTurned(img: HTMLCanvasElement, kind: "national" | "passport", onProgress?: Progress): Promise<CardRead> {
  const W = img.width, H = img.height;
  const image = canvasOf(img, W, H, [0, 0, 1, 1], Math.min(1100, W)).toDataURL("image/jpeg", 0.82);
  if (kind === "passport") {
    const face = canvasOf(img, W, H, [0.03, 0.22, 0.3, 0.5], 360).toDataURL("image/jpeg", 0.85);
    // MRZ = the bottom part of the photo page
    const bin = binarize(canvasOf(img, W, H, [0, 0.68, 1, 0.32], 1600));
    const w = await worker("eng", onProgress);
    let text = "";
    try {
      await w.setParameters({ tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<", tessedit_pageseg_mode: "7" as never });
      for (const b of lineBands(bin.ink, bin.canvas.width, bin.canvas.height)) text += (await w.recognize(bandImage(bin.canvas, b, 30))).data.text.trim() + "\n";
    } finally { await w.terminate(); }
    const mrz = parseMrz(text);
    return { name: mrz?.name ?? "", address: "", number: mrz?.number ?? "", id: null, birthDate: mrz?.birthDate ?? null, gender: mrz?.gender ?? null, face, image, raw: text };
  }
  // Egyptian card front: photo on the left, name / address / number on the right
  const face = canvasOf(img, W, H, [0.025, 0.13, 0.29, 0.62], 360).toDataURL("image/jpeg", 0.85);
  const bin = binarize(canvasOf(img, W, H, [0.3, 0.16, 0.7, 0.82], 1100));
  const bands = lineBands(bin.ink, bin.canvas.width, bin.canvas.height);
  const ara = await worker("ara", onProgress);
  const lines: string[] = [];
  try {
    await ara.setParameters({ tessedit_pageseg_mode: "7" as never });
    // a line that reads empty or unsure is read again at other sizes (bold lines often need a smaller size)
    for (const b of bands) {
      let best = { text: "", conf: -1 };
      for (const t of [32, 24, 40]) {
        const { data } = await ara.recognize(bandImage(bin.canvas, b, t));
        const text = data.text.trim();
        if (text && data.confidence > best.conf) best = { text, conf: data.confidence };
        if (best.conf >= 70) break;
      }
      lines.push(cardDigits(best.text));
    }
  } finally { await ara.terminate(); }
  const text = lines.join("\n");
  let { name, address, id } = parseEgCard(text);
  // ضهر البطاقة (المهنة، الديانة، الحالة، «سارية حتى»): الرقم القومي فوق، ومفيش اسم ولا عنوان
  const back = BACK.test(text) && !/محافظ|قسم|مركز|ش /.test(address);
  if (back) { name = ""; address = ""; }
  // the number line: the one with most digits, else the lowest line; read again with the digits model at 3 sizes
  const digitsIn = (s: string) => asciiDigits(s).replace(/\D/g, "").length;
  let k = lines.reduce((best, l, i) => (digitsIn(l) > digitsIn(lines[best] ?? "") ? i : best), -1);
  if (k < 0 || digitsIn(lines[k]) < 6) k = bands.length - 1;
  {
    const num = await worker("ara_number", onProgress);
    const reads: string[] = [];
    try {
      await num.setParameters({ tessedit_pageseg_mode: "7" as never });
      if (!back && k >= 0) for (const t of [28, 36, 48]) reads.push((await num.recognize(bandImage(bin.canvas, bands[k], t))).data.text);
      // the number's own place on the card (Saqr 2026-12-23: the line finder missed it on a clear photo): a few
      // windows around where it is printed, each read at a few sizes; the reads vote
      for (const z of back ? BACK_ZONES : FRONT_ZONES) for (const t of [48, 56, 64]) reads.push((await num.recognize(zoneImage(img, W, H, z, t))).data.text);
    } finally { await num.terminate(); }
    id = repairEgId([...reads.map(cardDigits), lines[k] ?? ""]) ?? id;
  }
  return { name, address, number: id?.id ?? "", id, birthDate: id?.birthDate ?? null, gender: id?.gender ?? null, face: back ? null : face, image, raw: text, side: back ? "back" : "front" };
}

const BACK = /سارية|ساريه|متزوج|اعزب|أعزب|مطلق|ارمل|أرمل|مسلم|مسيحي|حاصل|دبلوم|بكالوريوس|ليسانس/;
/** where the national id is printed: bottom right of the front, top middle of the back ([x, y, w, h] of the card) */
const FRONT_ZONES: Box[] = [[0.38, 0.68, 0.6, 0.15], [0.4, 0.72, 0.58, 0.14], [0.4, 0.76, 0.58, 0.14]];
const BACK_ZONES: Box[] = [[0.47, 0.03, 0.36, 0.1], [0.49, 0.05, 0.32, 0.09], [0.47, 0.08, 0.36, 0.1]];

/** a part of the card in grey with more contrast, `tall` pixels high (the digits model likes ~56px lines) */
function zoneImage(img: CanvasImageSource, W: number, H: number, [x, y, w, h]: Box, tall: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const s = tall / (h * H);
  c.width = Math.max(1, Math.round(w * W * s)); c.height = tall;
  const g = c.getContext("2d")!;
  g.filter = "grayscale(1) contrast(1.6)";
  g.drawImage(img, x * W, y * H, w * W, h * H, 0, 0, c.width, c.height);
  return c;
}
