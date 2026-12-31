import { describe, expect, it } from "vitest";
import { customerOff, isCustomerDiscount, customerReason } from "./customerDiscount";

describe("customer standing discount", () => {
  it("takes the percent off, capped per bill", () => {
    expect(customerOff({ discountBp: 1000, discountCap: null }, 200_000)).toBe(20_000);
    expect(customerOff({ discountBp: 1000, discountCap: 5_000 }, 200_000)).toBe(5_000);
    expect(customerOff({ discountBp: 0, discountCap: 5_000 }, 200_000)).toBe(0);
    expect(customerOff(null, 200_000)).toBe(0);
    expect(customerOff({ discountBp: 1000 }, 0)).toBe(0);
  });
  it("recognises its own reason", () => {
    expect(isCustomerDiscount({ discountReason: customerReason({ name: "علي" }) })).toBe(true);
    expect(isCustomerDiscount({ discountReason: "موظف: علي" })).toBe(false);
  });
});
