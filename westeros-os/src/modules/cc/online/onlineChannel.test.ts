import { describe, expect, it } from "vitest";
import { defaultChannels } from "@/data/channels";
import { onlineChannelsPlan } from "./setup";

describe("online as its own sales channel", () => {
  it("adds hidden online channels copying the old price level and points the site at them", () => {
    const chs = defaultChannels(null).map((c) => (c.kind === "delivery" ? { ...c, level: 2 as const } : c));
    const p = onlineChannelsPlan(chs, { delivery: true, takeaway: true, deliveryChannelId: null, takeawayChannelId: null });
    expect(p.changed).toBe(true);
    const d = p.next.find((c) => c.id === "online_delivery")!;
    expect(d).toMatchObject({ kind: "delivery", level: 2, visible: false });
    expect(p.patch).toEqual({ deliveryChannelId: "online_delivery", takeawayChannelId: "online_takeaway" });
    expect(p.moved.map((m) => m.from)).toEqual(["delivery", "takeaway"]);
    const again = onlineChannelsPlan(p.next, { delivery: true, takeaway: true, ...p.patch } as never);
    expect(again.changed).toBe(false);
  });
  it("skips a mode the site does not take", () => {
    const p = onlineChannelsPlan(defaultChannels(null), { delivery: true, takeaway: false, deliveryChannelId: null, takeawayChannelId: null });
    expect(p.next.some((c) => c.id === "online_takeaway")).toBe(false);
  });
});
