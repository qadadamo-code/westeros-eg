/**
 * كرت المخزن (Saqr 2026-12-22): كرت A6 لكل مخزن فيه بياناته و QR بيفتح شاشة المخزن (/w/<id>): تسجيل الحرارة،
 * المحتويات، والجرد الأعمى حسب صلاحيات الدور.
 */
import type { StorageLocation } from "@/data/types";
import { getBrand } from "@/lib/brand";
import { qrSvg } from "@/lib/receipt/qr";
import { esc, printDoc } from "../finance/ui";
import { storeTypeName } from "../lib";
import { coldKind, DEFAULT_RANGE } from "./temps";

export const warehouseQrUrl = (id: string) => `${location.origin}${import.meta.env.BASE_URL}w/${id}`;

export interface CardCtx {
  branchName: (id: string) => string;
  keeperName: (id: string | null | undefined) => string;
  ranges?: Record<string, { min: number; max: number }>;
}

const deg = (t: number) => `${t > 0 ? "+" : ""}${t}°`;

function cardHtml(l: StorageLocation, ctx: CardCtx): string {
  const brand = getBrand();
  const kind = coldKind(l);
  const range = kind ? ctx.ranges?.[l.id] ?? DEFAULT_RANGE[kind] : null;
  const rows: [string, string][] = [
    ["الفرع", esc(ctx.branchName(l.branchId))],
    ["النوع", storeTypeName(l.type)],
    ...(range ? [["الحرارة المسموحة", `<bdi dir="ltr" style="unicode-bidi:isolate;direction:ltr">${deg(range.min)} → ${deg(range.max)}</bdi>`] as [string, string]] : []),
    ["أمين المخزن", esc(ctx.keeperName(l.keeperId))],
    ...(l.address ? [["العنوان", esc(l.address)] as [string, string]] : []),
  ];
  return `<section class="card">
    <header>${brand.logo ? `<img src="${esc(brand.logo)}" alt="">` : ""}<div><small>${esc(brand.nameAr || "")}</small><h1>${esc(l.name.ar)}</h1><b dir="ltr">${esc(l.code ?? "")}</b></div></header>
    <div class="qr">${qrSvg(warehouseQrUrl(l.id), { level: "M" })}</div>
    <p class="scan">امسح لتسجيل حرارة المخزن<br>ولعرض محتوياته</p>
    <table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>
  </section>`;
}

const CSS = `
  @page{size:A6;margin:7mm}
  .card{page-break-after:always;break-after:page;border:2px solid #000;border-radius:10px;padding:5mm;height:calc(148mm - 15mm);box-sizing:border-box;display:flex;flex-direction:column;gap:3mm}
  .card:last-child{page-break-after:auto;break-after:auto}
  header{display:flex;align-items:center;gap:3mm;border-bottom:1.5px solid #000;padding-bottom:2.5mm}
  header img{height:13mm;width:13mm;object-fit:contain}
  header small{font-size:10px;color:#444}
  header h1{font-size:19px;text-align:start;margin:0;line-height:1.2}
  header b{font-size:12px;font-family:monospace}
  .qr{align-self:center;width:58mm;height:58mm}.qr svg{width:100%;height:100%}
  .scan{text-align:center;font-weight:700;font-size:13px;margin:0}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:auto}
  td{border-top:1px solid #bbb;padding:1.4mm 0}td:first-child{color:#444;width:34%}td:last-child{font-weight:700}
`;

/** prints one card per warehouse, each on its own A6 page */
export function printWarehouseCards(list: StorageLocation[], ctx: CardCtx) {
  if (!list.length) return;
  printDoc(list.length === 1 ? `كرت ${list[0].name.ar}` : "كروت المخازن", list.map((l) => cardHtml(l, ctx)).join(""), { page: "A6", noBrand: true, css: CSS });
}
