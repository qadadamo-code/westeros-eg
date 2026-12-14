/**
 * Draws a ticket (any React node: the receipt, the kitchen ticket, the sticker) into a picture `dots` wide, so the
 * print station can send it to a network printer. The node is laid out off-screen, its computed styles are copied
 * inline, and the copy is drawn through an SVG foreignObject (Chrome on the station PC). No extra library.
 */
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

// heights are left to the layout: fixed pixel heights made lines overlap when a font differed (Saqr 2026-11-25)
const SKIP = new Set(["height", "block-size", "min-height", "min-block-size"]);
/**
 * تعليق الكاشير (Saqr 2026-12-14): every property of every element (~350 each) was copied into the picture, so each
 * ticket was a huge string the tablet chewed on for seconds. Only what differs from the browser's own default for that
 * tag is copied now (the defaults come from a blank page, which is what the picture is drawn in).
 */
let blank: Document | null = null;
const defaults = new Map<string, Map<string, string>>();
function defaultsOf(tag: string): Map<string, string> | null {
  const hit = defaults.get(tag);
  if (hit) return hit;
  try {
    if (!blank) {
      const f = document.createElement("iframe");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;left:-20000px;top:0;width:10px;height:10px;border:0;visibility:hidden";
      document.body.appendChild(f);
      blank = f.contentDocument;
      if (!blank) return null;
      blank.open();
      blank.write("<!doctype html><html><head></head><body></body></html>");
      blank.close();
    }
    const el = blank.createElement(tag);
    blank.body.appendChild(el);
    const cs = blank.defaultView!.getComputedStyle(el);
    const m = new Map<string, string>();
    for (let i = 0; i < cs.length; i++) m.set(cs[i], cs.getPropertyValue(cs[i]));
    el.remove();
    defaults.set(tag, m);
    return m;
  } catch {
    return null;
  }
}
function inlineStyles(src: Element, dst: Element, parent: CSSStyleDeclaration | null = null) {
  const cs = getComputedStyle(src);
  const def = defaultsOf(src.tagName.toLowerCase());
  let css = "";
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i];
    if (SKIP.has(p)) continue;
    const v = cs.getPropertyValue(p);
    // the default is left out only when the parent has it too (otherwise the copy would inherit the parent's value)
    // widths stay: a border's computed width is 0 while its style is none, so a copied style alone drew borders
    if (def && !p.endsWith("width") && def.get(p) === v && (!parent || parent.getPropertyValue(p) === v)) continue;
    css += `${p}:${v};`;
  }
  (dst as HTMLElement).setAttribute("style", css);
  const a = src.children;
  const b = dst.children;
  for (let i = 0; i < a.length; i++) if (b[i]) inlineStyles(a[i], b[i], cs);
}

/**
 * A picture drawn from an SVG can't load the page's web fonts, so the text fell back to another font and overlapped.
 * The fonts of the page's Google Fonts link (Arabic and Latin parts) are fetched once and embedded as data URLs.
 */
let fontCache: Promise<string> | null = null;
const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });
export function embeddedFonts(): Promise<string> {
  if (fontCache) return fontCache;
  fontCache = (async () => {
    const href = (document.querySelector('link[href*="fonts.googleapis.com/css"]') as HTMLLinkElement | null)?.href;
    if (!href) return "";
    const css = await (await fetch(href)).text();
    const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)].filter((m) => m[1] === "arabic" || m[1] === "latin").map((m) => m[2]);
    const out = await Promise.all(blocks.map(async (b) => {
      const url = b.match(/url\(([^)]+)\)/)?.[1]?.replace(/["']/g, "");
      if (!url) return "";
      try {
        return b.replace(/url\([^)]+\)/, `url(${await toDataUrl(await (await fetch(url)).blob())})`);
      } catch {
        return "";
      }
    }));
    return out.join("\n");
  })().catch(() => {
    fontCache = null;
    return "";
  });
  return fontCache;
}

/** the embedded fonts, URL-encoded once (they are most of every drawing: encoding them each time slowed printing) */
let fontsEncCache: Promise<string> | null = null;
const encodedFonts = () => (fontsEncCache ??= embeddedFonts().then((f) => { if (!f) fontsEncCache = null; return f ? encodeURIComponent(`<defs><style>${f}</style></defs>`) : ""; }));

/** lays the node out at `widthCss` (e.g. "72mm") and returns a canvas `dots` wide (white background) */
export async function nodeToCanvas(node: ReactNode, dots: number, widthCss?: string): Promise<HTMLCanvasElement> {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;background:#fff;${widthCss ? `width:${widthCss};` : ""}`;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<>{node}</>));
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
    const el = (host.firstElementChild as HTMLElement | null) ?? host;
    const r = el.getBoundingClientRect();
    const w = Math.max(1, Math.ceil(r.width));
    const h = Math.max(1, Math.ceil(r.height));
    const clone = el.cloneNode(true) as HTMLElement;
    inlineStyles(el, clone);
    clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    const xhtml = new XMLSerializer().serializeToString(clone);
    const fontsEnc = await encodedFonts();
    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`)}${fontsEnc}${encodeURIComponent(`<foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`)}`;
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("render_failed"));
      img.src = svgUrl;
    });
    const scale = dots / w;
    const c = document.createElement("canvas");
    c.width = dots;
    c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    root.unmount();
    host.remove();
  }
}

export const pixelsOf = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
