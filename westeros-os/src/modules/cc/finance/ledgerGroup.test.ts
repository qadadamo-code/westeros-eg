import { describe, expect, it } from "vitest";
import { bucketOf } from "./Ledger";

describe("تجميع كشف الحساب", () => {
  it("كل 10 أيام والشهر ونص السنة", () => {
    expect(bucketOf("2026-02-25", "10d")).toEqual({ key: "2026-02-3", label: "21–28 فبراير 2026" });
    expect(bucketOf("2026-12-05", "10d").key).toBe("2026-12-1");
    expect(bucketOf("2026-12-14", "month")).toEqual({ key: "2026-12", label: "ديسمبر 2026" });
    expect(bucketOf("2026-07-01", "6m").key).toBe("2026-2");
    expect(bucketOf("2026-03-01", "year").key).toBe("2026");
  });
});
