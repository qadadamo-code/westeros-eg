/**
 * كرت المخزن (Saqr 2026-12-22): كرت A6 لكل مخزن فيه بياناته و QR بيفتح شاشة المخزن (/w/<id>): تسجيل الحرارة،
 * المحتويات، والجرد الأعمى حسب صلاحيات الدور.
 */
import { fmtCode } from "@/lib/codes";
import type { StorageLocation } from "@/data/types";
import { getBrand } from "@/lib/brand";
import { qrSvg } from "@/lib/receipt/qr";
import { esc, printDoc } from "../finance/ui";
import { storeTypeName } from "../lib";
import { coldKind, DEFAULT_RANGE, DEFAULT_TIMES, rangeText } from "./temps";

export const warehouseQrUrl = (id: string) => `${location.origin}${import.meta.env.BASE_URL}w/${id}`;

export interface CardCtx {
  branchName: (id: string) => string;
  keeperName: (id: string | null | undefined) => string;
  ranges?: Record<string, { min: number; max: number }>;
  times?: [string, string];
  /** وصف المخزن تحت اسمه (Saqr 2026-12-23) */
  note?: (id: string) => string;
}

const hm12 = (hm: string) => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`; };

function cardHtml(l: StorageLocation, ctx: CardCtx): string {
  const brand = getBrand();
  const kind = coldKind(l);
  const range = kind ? ctx.ranges?.[l.id] ?? DEFAULT_RANGE[kind] : null;
  const box = (k: string, v: string, wide = false) => `<div class="b${wide ? " w" : ""}"><span>${k}</span><b>${v}</b></div>`;
  return `<section class="card">
    <div class="ch">${brand.logo ? `<i><img src="${esc(brand.logo)}" alt=""></i>` : ""}<div><b>${esc(brand.nameAr || "المخازن")}</b><span>كرت مخزن</span></div></div>
    <div class="cn"><div class="nm">${esc(l.name.ar)}</div>${ctx.note?.(l.id) ? `<div class="ds">${esc(ctx.note(l.id))}</div>` : ""}${l.code ? `<div class="cd">كود المخزن ${esc(fmtCode("warehouse", l.code))}</div>` : ""}</div>
    <div class="qr">${qrSvg(warehouseQrUrl(l.id), { level: "M" })}</div>
    <div class="scan">امسح لتسجيل حرارة المخزن<small>ولعرض محتوياته</small></div>
    <div class="info">
      ${box("نوع المخزن", esc(storeTypeName(l.type)))}${range ? box("الحرارة المسموحة", rangeText(range)) : box("الفرع", esc(ctx.branchName(l.branchId)))}
      ${range ? box("الفرع", esc(ctx.branchName(l.branchId))) : ""}${box("أمين المخزن", esc(ctx.keeperName(l.keeperId)), !range)}
      ${l.address ? box("العنوان", esc(l.address), true) : ""}
    </div>
    ${range ? `<div class="cf">مواعيد قراية الحرارة: ${hm12((ctx.times ?? DEFAULT_TIMES)[0])} و${hm12((ctx.times ?? DEFAULT_TIMES)[1])}</div>` : ""}
  </section>`;
}

const CSS = `
  @page{size:A6;margin:5mm}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
  body{margin:0}
  .card{page-break-after:always;break-after:page;height:calc(148mm - 10.5mm);background:#fff;border:2px solid #111;border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
  .card:last-child{page-break-after:auto;break-after:auto}
  .ch{flex:none;background:#0d0d0d;color:#fff;padding:3mm 4mm;display:flex;align-items:center;gap:3mm}
  .ch i{display:grid;place-items:center;width:12mm;height:12mm;border-radius:2.6mm;background:#000;border:.3mm solid #3a3a3a;padding:.8mm;overflow:hidden;flex:none;box-sizing:border-box}
  .ch img{width:100%;height:100%;object-fit:contain}
  .ch b{display:block;font-size:16px;line-height:1.25}.ch span{display:block;font-size:11px;color:#f8bb18;font-weight:700}
  .cn{padding:3mm 4mm 1mm;text-align:center}
  .nm{font-size:23px;font-weight:900;line-height:1.25;overflow-wrap:anywhere}
  .ds{font-size:11.5px;color:#444;font-weight:600;line-height:1.35;margin-top:.5mm;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .cd{display:inline-block;margin-top:1.5mm;background:#f8bb18;color:#000;font-weight:800;padding:.6mm 4mm;border-radius:99px;font-size:12px}
  .qr{margin:2.5mm auto 2mm;flex:0 1 50mm;min-height:30mm;aspect-ratio:1/1;padding:1.5mm;border:2.5px solid #111;border-radius:3.5mm}.qr svg{display:block;width:100%;height:100%}
  .scan{text-align:center;font-weight:800;font-size:13px;line-height:1.35}.scan small{display:block;font-weight:600;color:#666;font-size:11px}
  .info{flex:none;margin:2.5mm 3.5mm 0;display:grid;grid-template-columns:1fr 1fr;gap:1.5mm}
  .b{background:#f4f2ec;border-radius:2mm;padding:1.2mm 2.5mm;font-size:10px;color:#666;line-height:1.35;min-width:0}
  .b.w{grid-column:span 2}.b span{display:block}.b b{display:block;color:#111;font-size:12px;overflow-wrap:anywhere}
  .cf{flex:none;margin-top:auto;border-top:1px dashed #bbb;padding:1.8mm 4mm;font-size:10px;color:#777;text-align:center}
`;

/** prints one card per warehouse, each on its own A6 page */
export function printWarehouseCards(list: StorageLocation[], ctx: CardCtx, paper: "A6" | "A4" = "A6") {
  if (!list.length) return;
  // ورق A4 (Saqr 2026-12-23): the same card, twice as big, filling the page
  const css = paper === "A4" ? `${CSS}@page{size:A4;margin:5mm}.card{zoom:2}` : CSS;
  printDoc(list.length === 1 ? `كرت ${list[0].name.ar}` : "كروت المخازن", list.map((l) => cardHtml(l, ctx)).join(""), { page: paper, noBrand: true, css });
}
