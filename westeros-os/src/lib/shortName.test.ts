import { describe, expect, it } from "vitest";
import { shortName } from "./shortName";

describe("shortName", () => {
  it("keeps the first two names", () => expect(shortName("محمد أحمد محمود علي")).toBe("محمد أحمد"));
  it("keeps compound names whole", () => {
    expect(shortName("محمد عبد الله حسن")).toBe("محمد عبد الله");
    expect(shortName("عبد الرحمن محمد علي")).toBe("عبد الرحمن محمد");
    expect(shortName("أحمد نور الدين سالم")).toBe("أحمد نور الدين");
  });
  it("leaves short names alone", () => {
    expect(shortName("شيف 1")).toBe("شيف 1");
    expect(shortName("Ali")).toBe("Ali");
    expect(shortName("")).toBe("");
  });
});
