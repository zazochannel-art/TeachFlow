import { describe, expect, it } from "vitest";
import { activityLevel, studentActivity } from "@/lib/data/activity";

describe("studentActivity", () => {
  const now = new Date("2026-11-30T12:00:00Z"); // Monday
  it("builds Monday-first weeks ending with the current week", () => {
    const grid = studentActivity([], [], now, "Europe/Chisinau", 4);
    expect(grid).toHaveLength(4);
    expect(grid[3][0].key).toBe("2026-11-30");
    expect(grid[0][0].key).toBe("2026-11-09");
    expect(grid[3][1].future).toBe(true);
    expect(grid[3][0].future).toBe(false);
  });
  it("counts held lessons and handed-in homework per local day", () => {
    const grid = studentActivity(
      [{ starts_at: "2026-11-27T22:30:00Z", status: "completed" }, { starts_at: "2026-11-27T10:00:00Z", status: "completed" }, { starts_at: "2026-11-26T10:00:00Z", status: "cancelled" }],
      [{ submitted_at: "2026-11-28T08:00:00Z" }, { submitted_at: null }],
      now, "Europe/Chisinau", 2);
    const days = grid.flat();
    expect(days.find(d => d.key === "2026-11-28")).toMatchObject({ lessons: 1, homework: 1, total: 2 }); // 22:30 UTC is the 28th in Chișinău
    expect(days.find(d => d.key === "2026-11-27")).toMatchObject({ lessons: 1, total: 1 });
    expect(days.find(d => d.key === "2026-11-26")?.total).toBe(0);
  });
  it("caps the shade at 4", () => {
    expect([0, 1, 3, 9].map(activityLevel)).toEqual([0, 1, 3, 4]);
  });
});
