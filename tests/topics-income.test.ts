import { describe, expect, it } from "vitest";
import { cleanTopic, nextStatus, sortTopics, topicColumns, topicSummary } from "@/lib/topics";
import { incomeStats } from "@/lib/income";
import { correctedFiles } from "@/lib/data/corrections";

describe("topics", () => {
  it("cycles not started → in progress → mastered → to revise → not started", () => {
    expect(nextStatus("todo")).toBe("learning");
    expect(nextStatus("learning")).toBe("mastered");
    expect(nextStatus("mastered")).toBe("review");
    expect(nextStatus("review")).toBe("todo");
  });
  it("cleans names and summarises", () => {
    expect(cleanTopic("  Present   Perfect ")).toBe("Present Perfect");
    expect(cleanTopic(5)).toBe("");
    const s = topicSummary([{ status: "mastered" }, { status: "review" }, { status: "mastered" }, { status: "todo" }]);
    expect(s.counts.mastered).toBe(2);
    expect(s.mastered).toBe(0.5);
    expect(topicSummary([]).mastered).toBeNull();
  });
  it("puts topics to revise first and keeps the course order for columns", () => {
    expect(sortTopics([{ topic: "B", status: "mastered" }, { topic: "A", status: "review" }]).map(x => x.topic)).toEqual(["A", "B"]);
    expect(topicColumns([
      { topic: "Logaritmi", created_at: "2026-02-01" }, { topic: "Ecuații", created_at: "2026-01-01" }, { topic: "Logaritmi", created_at: "2026-01-15" }
    ])).toEqual(["Ecuații", "Logaritmi"]);
  });
});

describe("incomeStats", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const paid = (student_id: string, amount: number, at: string) => ({ student_id, amount, currency: "MDL" as const, status: "paid" as const, paid_at: at, due_date: null });
  const base = {
    payments: [
      paid("a", 1000, "2026-09-05T10:00:00Z"), paid("a", 1000, "2026-10-05T10:00:00Z"), paid("b", 500, "2026-11-05T10:00:00Z"),
      paid("a", 1000, "2026-11-06T10:00:00Z"), paid("b", 400, "2026-12-02T10:00:00Z"), paid("c", 9999, "2025-01-01T10:00:00Z"),
      { student_id: "b", amount: 300, currency: "MDL" as const, status: "pending" as const, paid_at: null, due_date: "2026-12-20" }
    ],
    lessons: [
      { course_id: "g", starts_at: "2027-01-10T10:00:00Z", status: "scheduled" as const },
      { course_id: "i", starts_at: "2027-01-11T10:00:00Z", status: "scheduled" as const },
      { course_id: "i", starts_at: "2026-12-20T10:00:00Z", status: "scheduled" as const }
    ],
    courses: [{ id: "g", price: 200, currency: "MDL" as const, format: "group" as const }, { id: "i", price: 350, currency: "MDL" as const, format: "individual" as const }],
    enrollments: [{ course_id: "g", status: "active" as const }, { course_id: "g", status: "active" as const }, { course_id: "g", status: "paused" as const }]
  };

  it("sums the last 12 months and ranks students", () => {
    const s = incomeStats(base, now, "Europe/Chisinau");
    expect(s.months).toHaveLength(12);
    expect(s.months[11]).toEqual({ key: "2026-12", paid: 400 });
    expect(s.total12).toBe(3900);
    expect(s.top[0]).toMatchObject({ studentId: "a", amount: 3000 });
    expect(s.top.map(x => x.studentId)).not.toContain("c");
    expect(s.best?.key).toBe("2026-11");
    expect(s.avg3).toBe(1166.67);
    expect(s.change).toBe(50);
    expect(s.thisMonth).toEqual({ paid: 400, pending: 300, expected: 700 });
  });

  it("forecasts next month from scheduled lessons, else from the average", () => {
    const s = incomeStats(base, now, "Europe/Chisinau");
    expect(s.next).toMatchObject({ key: "2027-01", lessons: 2, scheduled: 750, forecast: 750 });
    const none = incomeStats({ ...base, lessons: [] }, now, "Europe/Chisinau");
    expect(none.next.forecast).toBe(none.avg3);
  });
});

describe("correctedFiles", () => {
  it("keeps the source photo of each corrected copy", () => {
    expect(correctedFiles([{ path: "hw/t/x.jpg", name: "x.jpg", size: 3, type: "image/jpeg", source: "sub/u/h/a.jpg" }, { bad: 1 }]))
      .toEqual([{ path: "hw/t/x.jpg", name: "x.jpg", size: 3, type: "image/jpeg", source: "sub/u/h/a.jpg" }]);
  });
});
