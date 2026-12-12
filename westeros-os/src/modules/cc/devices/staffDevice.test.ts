import { describe, expect, it } from "vitest";
import type { StaffRequest } from "@/data/types";
import { deviceLabel, samePhone, standOf } from "./staffDevice";

const row = (id: string, memberId: string, deviceId: string, status: StaffRequest["status"], at = "2026-12-12T10:00:00Z") =>
  ({ id, memberId, kind: "userdevice", status, data: { deviceId, label: "x" }, createdAt: at }) as unknown as StaffRequest;

describe("staff device", () => {
  it("reads the device kind", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A) AppleWebKit Chrome/120 Mobile Safari/537.36")).toBe("Android · SM-A536E · Chrome");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
  });
  it("matches phones in any form", () => {
    expect(samePhone("٠١١٠٨٥٦٨٩٠٨", "+20 110 856 8908")).toBe(true);
    expect(samePhone("01108568907", "01108568908")).toBe(false);
  });
  it("tells where a member stands on a device", () => {
    const rows = [row("a", "m1", "d1", "active"), row("b", "m1", "d2", "pending"), row("c", "m2", "d3", "declined")];
    expect(standOf(rows, "m1", "d1").stand).toBe("ok");
    expect(standOf(rows, "m1", "d2").stand).toBe("pending");
    expect(standOf(rows, "m1", "d9").stand).toBe("other");
    expect(standOf(rows, "m2", "d3").stand).toBe("declined");
    expect(standOf(rows, "m2", "d4").stand).toBe("new");
  });
});
