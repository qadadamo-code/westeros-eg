/**
 * كروت QR الترابيزة (Saqr 2026-12-18): 3 تصاميم بلوجو واسم النشاط من ملف الشركة، والكلام المكتوب بيتعدل من الإعدادات.
 * Pure: builds the HTML (inline CSS, mm sizes) that both the settings preview and the print window use.
 */
import type { HallSystem } from "@/data/productionTypes";
import { encodeQr, qrPath } from "@/modules/guest/qr/qrcode";

export type CardDesign = 1 | 2 | 3;
export interface CardTexts { head: string; sub: string; steps: string[]; foot: string }
/** لغة الكارت المطبوع (Saqr 12-27): عربي، إنجليزي، أو الاتنين */
export type CardLang = "ar" | "en" | "both";
export interface TableCardSetup { design: CardDesign; texts?: Partial<CardTexts>; lang?: CardLang }

export const DESIGN_LABEL: Record<CardDesign, string> = { 1: "كلاسيك أسود وذهبي", 2: "ملوّن بالخطوات", 3: "بسيط (ستيكر أو كوستر)" };

/** the default words: full service names the table and calls the waiter; self/semi share one code */
export function defaultTexts(design: CardDesign, system: HallSystem): CardTexts {
  const full = system === "full";
  const steps = full ? ["امسح الكود", "اختار أكلك", "نادي الجرسون يأكد", "الأكل جايلك"]
    : system === "semi" ? ["امسح الكود", "اختار أكلك", "ادفع أونلاين أو عند الكاشير", "الجرسون هيجيبلك الأكل"]
    : ["امسح الكود", "اختار أكلك", "ادفع أونلاين أو عند الكاشير", "استلم لما رقمك يظهر"];
  if (design === 1) return { head: "اطلب من ترابيزتك من غير ما تستنى", sub: "امسح الكود بكاميرا موبايلك", steps, foot: full ? "" : "اطلب · ادفع · استلم برقم طلبك" };
  if (design === 2) return { head: "جعان؟ اطلب من مكانك", sub: "", steps, foot: full ? "" : "من غير طابور" };
  return { head: "امسح واطلب", sub: full ? "المنيو كامل بالصور والأسعار. اطلب ونادي الجرسون من موبايلك." : "المنيو كامل بالصور والأسعار. اطلب وادفع، واستلم برقم طلبك.", steps, foot: "" };
}

/** the English words (printed when the card is English or both) */
export function enTexts(design: CardDesign, system: HallSystem): CardTexts {
  const full = system === "full";
  const steps = full ? ["Scan the code", "Pick your food", "Call the waiter", "Food is on its way"]
    : system === "semi" ? ["Scan the code", "Pick your food", "Pay online or at the cashier", "The waiter brings your food"]
    : ["Scan the code", "Pick your food", "Pay online or at the cashier", "Pick up when your number shows"];
  if (design === 1) return { head: "Order from your table, no waiting", sub: "Scan with your phone camera", steps, foot: full ? "" : "Order · Pay · Pick up" };
  if (design === 2) return { head: "Hungry? Order from your seat", sub: "", steps, foot: full ? "" : "No queue" };
  return { head: "Scan & order", sub: full ? "Full menu with photos and prices. Order and call the waiter from your phone." : "Full menu with photos and prices. Order, pay and pick up by number.", steps, foot: "" };
}

export const textsOf = (c: TableCardSetup | undefined, system: HallSystem): CardTexts => {
  const design = c?.design ?? 1;
  const d = defaultTexts(design, system);
  const t = c?.texts ?? {};
  return { head: t.head?.trim() || d.head, sub: t.sub ?? d.sub, steps: d.steps.map((s, i) => t.steps?.[i]?.trim() || s), foot: t.foot ?? d.foot };
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function qrSvg(url: string, fg = "#000") {
  const qr = encodeQr(url, "M");
  const n = qr.size + 8;
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%"><rect width="${n}" height="${n}" fill="#fff"/><path d="${qrPath(qr, 4)}" fill="${fg}"/></svg>`;
}

export interface CardBrand { name: string; nameEn: string; logo: string | null }

const logoHtml = (b: CardBrand, size: string, dark: boolean) =>
  b.logo ? `<img src="${esc(b.logo)}" alt="" style="width:${size};height:${size};object-fit:contain"/>`
    : `<div style="width:${size};height:${size};border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:calc(${size} * .5);background:${dark ? "#F8BB18" : "#111"};color:${dark ? "#000" : "#F8BB18"}">${esc((b.name || "؟").slice(0, 1))}</div>`;

export const CARD_CSS = `
.tq{width:95mm;height:135mm;border-radius:6mm;box-sizing:border-box;font-family:Cairo,system-ui,sans-serif;direction:rtl;overflow:hidden;position:relative;break-inside:avoid;page-break-inside:avoid}
.tq *{box-sizing:border-box;margin:0}
.tq1{background:#0c0c0c;color:#fff;border:1mm solid #F8BB18;padding:6mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center}
.tq1 .n{font-size:8mm;font-weight:900;color:#F8BB18}.tq1 .h{font-size:3.6mm;color:#ccc}.tq1 .q{background:#fff;padding:3mm;border-radius:4mm;width:52mm;height:52mm}
.tq1 .tb{display:flex;align-items:center;gap:2.5mm;font-weight:900;font-size:5mm}.tq1 .tb b{background:#F8BB18;color:#000;border-radius:3mm;padding:0 4mm;font-size:8mm}
.tq1 .f{font-weight:900;font-size:4.4mm}
.tq2{background:linear-gradient(160deg,#F8BB18,#e08a00);color:#111;padding:6mm;display:flex;flex-direction:column;gap:3.5mm}
.tq2 .top{display:flex;align-items:center;gap:3mm}.tq2 .lg{background:#111;border-radius:3.5mm;padding:1.8mm}.tq2 .n{font-size:7mm;font-weight:900;line-height:1}.tq2 .ne{font-size:3.2mm;font-weight:700;opacity:.8}
.tq2 .h{font-size:7.6mm;font-weight:900;line-height:1.2}.tq2 .mid{display:flex;gap:3mm;align-items:center}.tq2 .q{background:#fff;padding:2.2mm;border-radius:3.5mm;width:42mm;height:42mm;flex-shrink:0}
.tq2 ol{list-style:none;padding:0;display:grid;gap:2mm;font-weight:700;font-size:3.4mm}.tq2 li{display:flex;gap:1.8mm;align-items:center}
.tq2 li span{background:#111;color:#F8BB18;border-radius:50%;width:6mm;height:6mm;display:grid;place-items:center;font-size:3.2mm;flex-shrink:0}
.tq2 .ft{margin-top:auto;display:flex;justify-content:space-between;align-items:center;background:#111;color:#fff;border-radius:3.5mm;padding:2.2mm 4mm;font-weight:900;font-size:4.4mm}.tq2 .ft b{color:#F8BB18;font-size:7mm}
.tq3{background:#faf7f0;color:#111;border:.3mm solid #ccc;padding:6mm;display:flex;flex-direction:column;align-items:center;gap:3.5mm;text-align:center}
.tq3 .n{font-size:6.5mm;font-weight:900;display:flex;gap:2.5mm;align-items:center}.tq3 .h{font-size:5.2mm;font-weight:900}
.tq3 .ring{border:.8mm solid #111;border-radius:10mm;padding:4.5mm;background:#fff;position:relative;width:60mm;height:60mm}
.tq3 .tr{position:absolute;bottom:-3.5mm;left:50%;transform:translateX(-50%);background:#111;color:#F8BB18;border-radius:99mm;padding:0 4mm;font-weight:900;font-size:4.6mm;white-space:nowrap}
.tq3 .s{font-size:3.4mm;color:#555;margin-top:2.5mm;line-height:1.6}.tq3 .f{margin-top:auto;font-size:3mm;color:#777;border-top:.3mm dashed #bbb;padding-top:2mm;width:100%}
`;

/** one card: table "" = the shared code (self / semi service) */
export function cardHtml(c: TableCardSetup | undefined, system: HallSystem, b: CardBrand, url: string, table: string): string {
  const design = c?.design ?? 1;
  const lang = c?.lang ?? "ar";
  const ar = textsOf(c, system);
  const en = enTexts(design, system);
  const pair = (x: string, y: string) => (lang === "en" ? y : lang === "both" && y && x !== y ? `${x} / ${y}` : x);
  const t: CardTexts = lang === "ar" ? ar : { head: pair(ar.head, en.head), sub: pair(ar.sub, en.sub), steps: ar.steps.map((x, i) => pair(x, en.steps[i] ?? "")), foot: pair(ar.foot, en.foot) };
  const name = esc(lang === "en" ? b.nameEn || b.name : b.name || b.nameEn);
  const tbl = table ? esc(table) : "";
  const tw = lang === "en" ? "Table" : lang === "both" ? "ترابيزة / Table" : "ترابيزة";
  if (design === 2) {
    return `<div class="tq tq2"${lang === "en" ? ' dir="ltr"' : ""}><div class="top"><div class="lg">${logoHtml(b, "13mm", true)}</div><div><div class="n">${name}</div>${b.nameEn && b.nameEn !== b.name ? `<div class="ne">${esc(b.nameEn)}</div>` : ""}</div></div>
<div class="h">${esc(t.head)}</div>${t.sub ? `<div style="font-size:3.4mm;font-weight:700">${esc(t.sub)}</div>` : ""}
<div class="mid"><div class="q">${qrSvg(url)}</div><ol>${t.steps.map((s, i) => `<li><span>${i + 1}</span>${esc(s)}</li>`).join("")}</ol></div>
<div class="ft">${tbl ? `${tw}<b>${tbl}</b>` : `<span>${esc(t.foot)}</span><b>⚡</b>`}</div></div>`;
  }
  if (design === 3) {
    return `<div class="tq tq3"${lang === "en" ? ' dir="ltr"' : ""}><div class="n">${logoHtml(b, "11mm", false)}${name}</div><div class="h">${esc(t.head)}</div>
<div class="ring">${qrSvg(url, "#111")}${tbl ? `<div class="tr">${tw} ${tbl}</div>` : t.foot ? `<div class="tr">${esc(t.foot)}</div>` : ""}</div>
${t.sub ? `<div class="s">${esc(t.sub)}</div>` : ""}</div>`;
  }
  return `<div class="tq tq1"${lang === "en" ? ' dir="ltr"' : ""}>${logoHtml(b, "24mm", true)}<div><div class="n">${name}</div><div class="h">${esc(t.head)}</div></div>
<div class="q">${qrSvg(url)}</div>${tbl ? `<div class="tb">${tw} <b>${tbl}</b></div>` : t.foot ? `<div class="f">${esc(t.foot)}</div>` : ""}${t.sub ? `<div class="h">${esc(t.sub)}</div>` : ""}</div>`;
}

/** the print window: 2 cards across an A4 page */
export const printPage = (cards: string[]) =>
  `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>QR الترابيزات</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet"><style>@page{size:A4;margin:8mm}body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.g{display:grid;grid-template-columns:repeat(2,95mm);gap:6mm;justify-content:center}${CARD_CSS}</style></head><body><div class="g">${cards.join("")}</div><script>document.fonts.ready.then(()=>setTimeout(()=>print(),300))</script></body></html>`;
