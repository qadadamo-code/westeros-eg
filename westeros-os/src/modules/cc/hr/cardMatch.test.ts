import { describe, expect, it } from "vitest";
import { matchCard, nameScore } from "./cardMatch";

const people = [
  { id: "a", names: ["أحمد محمد علي"], numbers: ["29001011234567"] },
  { id: "b", names: ["احمد محمود حسن"], numbers: [] },
  { id: "c", names: ["محمد أحمد علي"], numbers: ["A1234567"] },
];

describe("matchCard", () => {
  it("matches by the national id first", () => {
    expect(matchCard({ number: "٢٩٠٠١٠١١٢٣٤٥٦٧", name: "" }, people)).toEqual({ id: "a", by: "number" });
    expect(matchCard({ number: "a1234567", name: "" }, people)).toEqual({ id: "c", by: "number" });
  });
  it("matches by the name when it is clear", () => {
    expect(matchCard({ number: "", name: "احمد محمد على عبد الله" }, people)).toEqual({ id: "a", by: "name" });
  });
  it("leaves unclear cards for the user", () => {
    expect(matchCard({ number: "", name: "احمد" }, people)).toBeNull();
    expect(matchCard({ number: "", name: "سامي فؤاد" }, people)).toBeNull();
  });
  it("needs the same first name", () => {
    expect(nameScore("محمد أحمد علي", "أحمد محمد علي")).toBeLessThan(0.5);
  });
});
