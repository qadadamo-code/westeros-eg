import { describe, expect, it } from "vitest";
import { settleRows, type ImportMatch } from "./Import";

const match: ImportMatch = {
  known: [{ code: "101", name: "طماطم" }, { code: "102", name: "خيار" }],
  norm: (t) => t.replace(/^RAW-?/i, "").trim(),
  name: "الاسم",
  auto: (_r, taken) => String(Math.max(0, ...[...taken].map(Number)) + 1),
};
const rows = [
  { الكود: "", الاسم: "طماطم" }, // no code, name exists → 101
  { الكود: "", الاسم: "بصل" }, // no code, new → auto
  { الكود: "RAW-102", الاسم: "خيار" }, // known
  { الكود: "900", الاسم: "فلفل" }, // unknown → choice
  { الكود: "901", الاسم: "جزر" },
  { الكود: "902", الاسم: "ليمون" },
  { الكود: "903", الاسم: "x" },
  { الكود: "", الاسم: "بصل" }, // same new name → same code
];

describe("excel import without codes (Saqr 2026-12-22)", () => {
  it("finds by name, gives automatic codes and follows the choices", () => {
    const out = settleRows(rows, "الكود", match, [
      { code: "900", choice: "auto" },
      { code: "901", choice: "own" },
      { code: "902", choice: "link:102" },
      { code: "903", choice: "skip" },
    ]);
    expect(out.map((r) => r["الكود"])).toEqual(["101", "904", "RAW-102", "905", "901", "102", "", "904"]);
  });
});
