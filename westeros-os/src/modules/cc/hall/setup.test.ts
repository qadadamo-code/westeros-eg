import { describe, expect, it } from "vitest";
import { busyPagers, hallOf, pickupStage } from "./setup";
import { parsePagers } from "./HallSettings";

describe("hall setup", () => {
  it("parses pager ranges and lists", () => {
    expect(parsePagers("1-3, 7،9 9")).toEqual(["1", "2", "3", "7", "9"]);
  });
  it("finds the pickup stage", () => {
    expect(pickupStage([])).toBe("received");
    expect(pickupStage([{ status: "new" }])).toBe("received");
    expect(pickupStage([{ status: "sent" }, { status: "ready" }])).toBe("preparing");
    expect(pickupStage([{ status: "ready" }, { status: "void" }])).toBe("ready");
    expect(pickupStage([{ status: "served" }])).toBe("picked");
  });
  it("keeps a pager busy until its order is handed over", () => {
    const orders = [{ id: "a", pager: "1", status: "open" }, { id: "b", pager: "2", status: "open" }, { id: "c", pager: "3", status: "void" }] as never;
    const items = [{ orderId: "a", status: "ready" }, { orderId: "b", status: "served" }] as never;
    expect([...busyPagers(orders, items)]).toEqual(["1"]);
    expect([...busyPagers(orders, items, "a")]).toEqual([]);
  });
  it("defaults to full service", () => {
    expect(hallOf(null).system).toBe("full");
    expect(hallOf({ printing: { hall: { system: "self", qr: { on: true } } } } as never).qr.survey.questions).toHaveLength(3);
  });
});
