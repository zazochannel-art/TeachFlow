import { describe, expect, it } from "vitest";
import { monthlyCharges, type BillingInput } from "@/lib/billing/monthly";
import { billDueDate } from "@/lib/billing/write";
import { currentPackages, packageState, remaining } from "@/lib/data/packages";
import type { LessonPackage } from "@/types/database";

const base: BillingInput = {
  courses: [{ id: "g", price: 200, currency: "MDL" }, { id: "solo", price: 350, currency: "MDL" }, { id: "free", price: null, currency: "MDL" }],
  enrollments: [
    { course_id: "g", student_id: "a", enrolled_at: "2026-01-01T00:00:00Z", status: "active" },
    { course_id: "g", student_id: "b", enrolled_at: "2026-01-01T00:00:00Z", status: "active" },
    { course_id: "g", student_id: "late", enrolled_at: "2026-11-20T00:00:00Z", status: "active" },
    { course_id: "g", student_id: "p", enrolled_at: "2026-01-01T00:00:00Z", status: "paused" }
  ],
  lessons: [
    { id: "l1", course_id: "g", student_id: null, starts_at: "2026-11-03T10:00:00Z", status: "completed" },
    { id: "l2", course_id: "g", student_id: null, starts_at: "2026-11-10T10:00:00Z", status: "completed" },
    { id: "l3", course_id: "g", student_id: null, starts_at: "2026-11-24T10:00:00Z", status: "completed" },
    { id: "l4", course_id: "g", student_id: null, starts_at: "2026-11-25T10:00:00Z", status: "cancelled" },
    { id: "s1", course_id: "solo", student_id: "c", starts_at: "2026-11-05T10:00:00Z", status: "completed" },
    { id: "f1", course_id: "free", student_id: "c", starts_at: "2026-11-06T10:00:00Z", status: "completed" }
  ],
  attendance: [
    { lesson_id: "l2", student_id: "a", present: true },
    { lesson_id: "l2", student_id: "b", present: false }
  ],
  packages: []
};

describe("monthly bills", () => {
  it("bills lessons attended × course price, per student and course", () => {
    const byKey = Object.fromEntries(monthlyCharges(base).map(c => [`${c.student_id}|${c.course_id}`, c]));
    expect(byKey["a|g"]).toMatchObject({ lessons: 3, amount: 600 });
    // Absent on l2 (attendance), so only l1 and l3.
    expect(byKey["b|g"]).toMatchObject({ lessons: 2, amount: 400 });
    // Enrolled on the 20th: only the lesson of the 24th.
    expect(byKey["late|g"]).toMatchObject({ lessons: 1, amount: 200 });
    expect(byKey["c|solo"]).toMatchObject({ lessons: 1, amount: 350 });
    expect(byKey["p|g"]).toBeUndefined();
    expect(byKey["c|free"]).toBeUndefined();
  });

  it("skips the lessons a package pays for, until the next package", () => {
    const charges = monthlyCharges({ ...base, packages: [{ student_id: "a", course_id: "g", starts_at: "2026-11-08T00:00:00Z", created_at: "2026-11-08T00:00:00Z", lessons_total: 8 }] });
    expect(charges.find(c => c.student_id === "a")).toMatchObject({ lessons: 1, amount: 200 });
    const all = monthlyCharges({ ...base, packages: [{ student_id: "b", course_id: null, starts_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z", lessons_total: 8 }] });
    expect(all.find(c => c.student_id === "b")).toBeUndefined();
  });

  it("bills the lessons after a package is used up", () => {
    const lessons = Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, course_id: "solo", student_id: "c", starts_at: `2026-11-1${i}T10:00:00Z`, status: "completed" as const }));
    const pk = { student_id: "c", course_id: "solo", starts_at: "2026-11-01T00:00:00Z", created_at: "2026-11-01T00:00:00Z", lessons_total: 4 };
    const charges = monthlyCharges({ ...base, lessons, packages: [pk] });
    expect(charges.find(c => c.student_id === "c")).toMatchObject({ lessons: 2, amount: 700 });
  });

  it("counts the package's lessons before the month, without billing them", () => {
    const oct = Array.from({ length: 3 }, (_, i) => ({ id: `o${i}`, course_id: "solo", student_id: "c", starts_at: `2026-10-1${i}T10:00:00Z`, status: "completed" as const }));
    const nov = Array.from({ length: 3 }, (_, i) => ({ id: `n${i}`, course_id: "solo", student_id: "c", starts_at: `2026-11-1${i}T10:00:00Z`, status: "completed" as const }));
    const pk = { student_id: "c", course_id: "solo", starts_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z", lessons_total: 4 };
    // 3 lessons in October + 1 in November use the package up; 2 November lessons are billed.
    const charges = monthlyCharges({ ...base, lessons: [...oct, ...nov], packages: [pk], billFrom: "2026-11-01T00:00:00Z" });
    expect(charges.find(c => c.student_id === "c")).toMatchObject({ lessons: 2, amount: 700 });
    // Nothing from October is billed, even with no package at all.
    const none = monthlyCharges({ ...base, lessons: oct, packages: [], billFrom: "2026-11-01T00:00:00Z" });
    expect(none).toEqual([]);
  });

  it("leaves out the students who pay by package or by hand", () => {
    const charges = monthlyCharges({ ...base, notMonthly: ["a", "c"] });
    expect(charges.map(c => c.student_id).sort()).toEqual(["b", "late"]);
  });

  it("makes the bills due on the 10th of the next month", () => {
    expect(billDueDate("2026-11")).toBe("2026-12-10");
    expect(billDueDate("2026-12")).toBe("2027-01-10");
  });
});

const pkg = (over: Partial<LessonPackage>): LessonPackage => ({
  id: "x", student_id: "a", course_id: "g", lessons_total: 8, price: null, currency: "MDL", starts_at: "2026-10-01T00:00:00Z",
  payment_id: null, note: null, created_at: "2026-10-01T00:00:00Z", lessons_used: 0, ...over
});

describe("lesson packages", () => {
  it("is low with two lessons left and done when used up", () => {
    expect(packageState(pkg({ lessons_used: 5 }))).toBe("ok");
    expect(packageState(pkg({ lessons_used: 6 }))).toBe("low");
    expect(packageState(pkg({ lessons_used: 9 }))).toBe("done");
    expect(remaining(pkg({ lessons_used: 9 }))).toBe(-1);
  });

  it("counts only the latest started package per student and course", () => {
    const list = [pkg({ id: "old" }), pkg({ id: "new", starts_at: "2026-11-01T00:00:00Z" }), pkg({ id: "future", starts_at: "2099-01-01T00:00:00Z" })];
    expect(currentPackages(list, new Date("2026-12-01T00:00:00Z")).map(p => p.id)).toEqual(["new"]);
  });
});
