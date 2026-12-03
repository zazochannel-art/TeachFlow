import { describe, expect, it } from "vitest";
import { FEATURES, hiddenFeatures, hiddenHrefs } from "@/lib/features";

describe("active features", () => {
  it("keeps only known modules from the profile", () => {
    expect(hiddenFeatures(["quizzes", "nope", 3, "leaderboard"])).toEqual(["quizzes", "leaderboard"]);
    expect(hiddenFeatures(null)).toEqual([]);
  });
  it("maps hidden modules to their menu links", () => {
    expect(hiddenHrefs(["quizzes", "topics"])).toEqual(["/quizzes", "/students/topics"]);
    expect(new Set(FEATURES.map(f => f.key)).size).toBe(FEATURES.length);
  });
});
