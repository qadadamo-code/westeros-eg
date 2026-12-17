import { describe, expect, it } from "vitest";
import type { StaffRequest } from "@/data/types";
import { autoCloseDue, closesForDevice, openDayStart } from "./workDays";

const close = (day: string, fromAt: string, toAt: string) => ({ branchId: "b", data: { day, fromAt, toAt } }) as unknown as StaffRequest;

describe("day close", () => {
  it("the open day starts at the last close", () => {
    expect(openDayStart([close("2026-12-05", "2026-12-05T03:00:00.000Z", "2026-12-05T23:30:00.000Z")], Date.parse("2026-12-06T12:00:00Z"))).toEqual({ day: "2026-12-06", fromAt: "2026-12-05T23:30:00.000Z" });
    expect(openDayStart([], Date.parse("2026-12-06T00:00:00Z"))).toEqual({ day: "2026-12-05", fromAt: "2026-12-05T03:00:00.000Z" });
  });
  it("auto close: the hour at the end of the open day, never right after a close", () => {
    const open = { day: "2026-12-06", fromAt: "2026-12-05T23:30:00.000Z" };
    // 6 AM Cairo on the 6th = 04:00Z: only 4.5 h after the close → not due
    expect(autoCloseDue(6, open, Date.parse("2026-12-06T04:30:00Z"))).toBe(false);
    expect(autoCloseDue(6, open, Date.parse("2026-12-07T03:59:00Z"))).toBe(false);
    expect(autoCloseDue(6, open, Date.parse("2026-12-07T04:00:00Z"))).toBe(true);
    expect(autoCloseDue(null, open, Date.parse("2026-12-08T04:00:00Z"))).toBe(false);
  });
  it("each cashier device follows its own closes (and the older branch-wide ones)", () => {
    const mk = (day: string, toAt: string, device?: string) => ({ branchId: "b", data: { day, fromAt: "2026-12-10T03:00:00.000Z", toAt, ...(device ? { device } : {}) } }) as unknown as StaffRequest;
    const all = [mk("2026-12-09", "2026-12-09T22:00:00.000Z"), mk("2026-12-10", "2026-12-10T22:00:00.000Z", "POS1")];
    expect(closesForDevice(all, "pos2").length).toBe(1);
    expect(openDayStart(closesForDevice(all, "POS2"), Date.parse("2026-12-10T23:00:00Z")).day).toBe("2026-12-10");
    expect(openDayStart(closesForDevice(all, "pos1"), Date.parse("2026-12-10T23:00:00Z")).day).toBe("2026-12-11");
  });
});

describe("الإقفال اليدوي بيمنع التلقائي لنفس يوم الشغل (Saqr 2026-12-16)", () => {
  it("اتقفل يدوي الضهر: الساعة 3 الفجر اللي بعدها مش بتقفل تاني", () => {
    const toAt = "2026-12-16T10:00:00.000Z"; // 12 الضهر القاهرة
    const open = { day: "2026-12-17", fromAt: toAt };
    const last = { day: "2026-12-16", fromAt: "2026-12-15T03:00:00.000Z", toAt, auto: false } as never;
    // Saqr 2026-12-17: إقفال الضهر (غلط) ما بيمنعش إقفال الليل؛ بيمنعه بس إقفال يدوي آخر الليل (٨ ساعات قبل الميعاد)
    expect(autoCloseDue(3, open, Date.parse("2026-12-17T02:00:00.000Z"), last)).toBe(true);
    const lateManual = { ...(last as object), toAt: "2026-12-16T23:00:00.000Z" } as never; // 1 الفجر
    expect(autoCloseDue(3, { day: "2026-12-17", fromAt: "2026-12-16T23:00:00.000Z" }, Date.parse("2026-12-17T02:00:00.000Z"), lateManual)).toBe(false);
    expect(autoCloseDue(3, open, Date.parse("2026-12-18T01:30:00.000Z"), last)).toBe(true);
  });
  it("ميعاد فات من بدري: ما يقفلش في نص الشغل، يستنى الليلة", () => {
    const open = { day: "2026-12-17", fromAt: "2026-12-16T10:00:00.000Z" };
    expect(autoCloseDue(3, open, Date.parse("2026-12-17T17:30:00.000Z"))).toBe(false); // 7:30 مساء
    expect(autoCloseDue(3, open, Date.parse("2026-12-18T01:05:00.000Z"))).toBe(true); // 3:05 الفجر
  });
});

describe("daytime close (Saqr 2026-12-17)", () => {
  const row = (day: string, fromAt: string, toAt: string, auto = true) => ({ id: "r1", kind: "dayclose", data: { day, fromAt, toAt, auto, device: "POS2" } }) as never;
  it("the rest of the same day extends it instead of opening tomorrow", () => {
    const c = [row("2026-12-17", "2026-12-16T10:00:00.000Z", "2026-12-17T10:38:00.000Z")];
    expect(openDayStart(c, Date.parse("2026-12-17T18:28:00Z"))).toEqual({ day: "2026-12-17", fromAt: "2026-12-16T10:00:00.000Z", extend: "r1" });
  });
  it("a night close keeps opening the next day", () => {
    const c = [row("2026-12-17", "2026-12-16T22:00:00.000Z", "2026-12-17T21:30:00.000Z")];
    expect(openDayStart(c, Date.parse("2026-12-17T21:45:00Z")).day).toBe("2026-12-18");
    const d = [row("2026-12-17", "2026-12-16T22:00:00.000Z", "2026-12-18T00:30:00.000Z")];
    expect(openDayStart(d, Date.parse("2026-12-18T01:00:00Z"))).toEqual({ day: "2026-12-18", fromAt: "2026-12-18T00:30:00.000Z" });
  });
});
