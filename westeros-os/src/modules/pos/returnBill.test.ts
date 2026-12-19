import { describe, expect, it } from "vitest";
import { fromAmount } from "@/lib/money";
import type { ReceiptBill, Settings } from "@/data/types";
import { returnBill } from "./sale";

const tax = { vatRegistered: true, vatRate: 1400, vatCode: { type: "T1", subType: "V009" }, serviceRate: 1200, serviceModes: ["dine_in"], vatOnService: true, serviceCode: { type: "T9", subType: "SC01" }, priceMode: "inclusive", vatOnDelivery: true, taxDecimals: 2 };
const line = (id: string, p: number) => ({ id, itemId: null, name: { ar: id, en: id }, modifiers: [], notes: "", qty: 1, unitPrice: p, category: "food", vatExempt: false, gross: p, discountTotal: 0, net: p, service: 0, vat: 0, total: p });
// Saqr 2026-12-11: فاتورة توصيل 355 + 35 من غير ضريبة؛ المرتجع كان بيطلع 394.90
const sale: ReceiptBill = { mode: "delivery", lines: [line("a", 18500), line("b", 17000)], gross: 35500, discount: 0, net: 35500, service: 0, vat: 0, deliveryFee: 3500, deliveryVat: 0, total: 39000, payable: 39000, rounding: 0 };

describe("returnBill", () => {
  it("full return mirrors the sale (no VAT added on delivery)", () => {
    const b = returnBill(sale, { tax } as unknown as Settings, [{ lineId: "a", qty: 1 }, { lineId: "b", qty: 1 }]);
    expect(fromAmount(b.payable)).toBe(39000);
  });
  it("partial return can include the delivery fee", () => {
    const b = returnBill(sale, { tax } as unknown as Settings, [{ lineId: "a", qty: 1 }], { delivery: true });
    expect(fromAmount(b.payable)).toBe(22000);
    expect(fromAmount(returnBill(sale, { tax } as unknown as Settings, [{ lineId: "a", qty: 1 }]).payable)).toBe(18500);
  });
});

import { modKey, modMax, modsBack } from "./sale";
// Saqr 2026-12-19: إرجاع إضافة ليها سعر لوحدها، ومن غير ما ترجع مرتين لو الصنف اترجع بعدين
describe("add-on returns", () => {
  const burger = { ...line("a", 20000), qty: 2, gross: 40000, net: 40000, total: 40000, modifiers: [{ ar: "جبنة", en: "Cheese" }, { ar: "بدون بصل", en: "No onion" }], modPrices: [3000, 0] };
  const s2: ReceiptBill = { ...sale, lines: [burger], gross: 40000, net: 40000, deliveryFee: 0, total: 40000, payable: 40000 };
  const S = { tax } as unknown as Settings;
  it("refunds one priced add-on alone", () => {
    expect(fromAmount(returnBill(s2, S, [{ lineId: modKey("a", 0), qty: 1 }]).payable)).toBe(3000);
  });
  it("a later full return of the item deducts the add-on already refunded", () => {
    const r1 = { bill: { ...s2, lines: [{ ...burger, id: modKey("a", 0), qty: 1 }] }, createdAt: "2026-12-19T10:00:00Z", seq: 1 };
    const back = modsBack({ bill: s2 }, [r1] as never);
    expect(back.get("a")).toEqual([1]);
    expect(fromAmount(returnBill(s2, S, [{ lineId: "a", qty: 2 }], { back }).payable)).toBe(37000);
    expect(modMax(2, 0, 1, 1)).toBe(1);
    expect(modMax(2, 1, 1, 1)).toBe(1);
    expect(modMax(2, 2, 1, 1)).toBe(0);
  });
});
