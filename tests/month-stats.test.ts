import { describe, expect, it } from "vitest";
import { change, monthStats } from "@/lib/data/month-stats";

describe("monthStats", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const tz = "Europe/Chisinau";
  it("sums this and last month in the main currency", () => {
    const s = monthStats({
      payments: [
        { amount: 1000, currency: "MDL", status: "paid", paid_at: "2026-11-03T10:00:00Z" },
        { amount: 500, currency: "MDL", status: "paid", paid_at: "2026-10-31T22:30:00Z" }, // 1 Nov in Chișinău
        { amount: 800, currency: "MDL", status: "paid", paid_at: "2026-10-10T10:00:00Z" },
        { amount: 300, currency: "MDL", status: "pending", paid_at: null },
        { amount: 50, currency: "EUR", status: "paid", paid_at: "2026-11-05T10:00:00Z" }
      ],
      lessons: [
        { starts_at: "2026-11-02T15:00:00Z", ends_at: "2026-11-02T16:30:00Z", status: "completed" },
        { starts_at: "2026-11-04T15:00:00Z", ends_at: "2026-11-04T16:00:00Z", status: "scheduled" },
        { starts_at: "2026-10-04T15:00:00Z", ends_at: "2026-10-04T16:00:00Z", status: "completed" }
      ],
      students: [
        { status: "active", created_at: "2026-11-20T10:00:00Z" },
        { status: "active", created_at: "2026-09-01T10:00:00Z" },
        { status: "inactive", created_at: "2026-11-21T10:00:00Z" }
      ]
    }, now, tz);
    expect(s).toEqual({ currency: "MDL", revenue: 1500, revenuePrev: 800, hours: 1.5, hoursPrev: 1, activeStudents: 2, newStudents: 1 });
  });
  it("change is null without a previous month", () => {
    expect(change(10, 0)).toBeNull();
    expect(change(150, 100)).toBe(50);
  });
});
