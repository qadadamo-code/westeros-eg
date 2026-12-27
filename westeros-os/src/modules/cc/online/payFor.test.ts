import { describe, expect, it } from "vitest";
import { payFor, payMOf } from "./shopKit";
import { DEFAULT_ONLINE } from "./setup";
import type { OnlineSetup } from "@/data/productionTypes";

const o = (p: Partial<OnlineSetup>): OnlineSetup => ({ ...DEFAULT_ONLINE, ...p });
const rule = (on: boolean, modes: ("delivery" | "takeaway" | "dine")[], branches: string[] = []) => ({ on, modes, branches });

describe("payFor", () => {
  const s = o({
    pay: { cash: true, card: false, wallet: true, vfNo: "010", instaLink: "https://ipn.eg/x" },
    payM: { cash: rule(true, ["delivery"]), wallet: rule(true, ["delivery", "dine"]), insta: rule(true, ["takeaway"], ["b2"]), gateway: rule(false, []) },
  });
  it("delivery: cash + wallet only", () => { const p = payFor(s, "b1", "delivery"); expect(p.cash).toBe(true); expect(p.vfNo).toBe("010"); expect(p.instaLink).toBeUndefined(); });
  it("insta only in its branch", () => { expect(payFor(s, "b2", "takeaway").instaLink).toBeTruthy(); expect(payFor(s, "b1", "takeaway").instaLink).toBeUndefined(); });
  it("nothing shown falls back to cash", () => expect(payFor(s, "b1", "takeaway").cash).toBe(true));
  it("old settings map without payM", () => { const m = payMOf(o({ pay: { cash: true, card: true, wallet: true, vfNo: "1" } })); expect(m.wallet.on).toBe(true); expect(m.insta.on).toBe(false); });
});
