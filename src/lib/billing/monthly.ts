import type { Course, Currency, Enrollment, Lesson, LessonAttendance, LessonPackage } from "@/types/database";

/** One bill for one student and course: the lessons they attended in the month × the course price. */
export interface Charge {
  student_id: string;
  course_id: string;
  lessons: number;
  price: number;
  amount: number;
  currency: Currency;
}

export interface BillingInput {
  courses: Pick<Course, "id" | "price" | "currency">[];
  enrollments: Pick<Enrollment, "course_id" | "student_id" | "enrolled_at" | "status">[];
  /**
   * Completed lessons to look at. Lessons before `billFrom` are only counted against the packages
   * (so a package that ran out earlier is known to be used up); only the others are billed.
   */
  lessons: Pick<Lesson, "id" | "course_id" | "student_id" | "starts_at" | "status">[];
  attendance: LessonAttendance[];
  packages: Pick<LessonPackage, "student_id" | "course_id" | "starts_at" | "created_at" | "lessons_total">[];
  /** ISO start of the billed month; lessons before it are not billed. Default: bill every lesson given. */
  billFrom?: string;
  /** Students who do not get monthly bills (billing_mode "package" or "manual", migration 0042). */
  notMonthly?: readonly string[];
}

/**
 * Package windows: a package pays for its student's lessons from its start until the next package
 * of the same student and course, and at most `lessons_total` of them. Lessons after that are billed.
 */
function packageWindows(packages: BillingInput["packages"]) {
  const byKey = new Map<string, BillingInput["packages"]>();
  for (const p of packages) {
    const key = `${p.student_id}|${p.course_id ?? ""}`;
    byKey.set(key, [...(byKey.get(key) ?? []), p]);
  }
  const windows: Array<{ student_id: string; course_id: string | null; from: string; to: string | null; left: number }> = [];
  for (const list of byKey.values()) {
    list.sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.created_at.localeCompare(b.created_at));
    list.forEach((p, i) => windows.push({
      student_id: p.student_id, course_id: p.course_id, from: p.starts_at, to: list[i + 1]?.starts_at ?? null,
      left: Math.max(0, Number(p.lessons_total) || 0)
    }));
  }
  return windows;
}

/** Who a completed lesson bills: its attendance when it was taken, else its student or the course's students. */
export function billedStudents(l: BillingInput["lessons"][number], input: Pick<BillingInput, "attendance" | "enrollments">): string[] {
  const rows = input.attendance.filter(a => a.lesson_id === l.id);
  if (rows.length) return rows.filter(a => a.present).map(a => a.student_id);
  if (l.student_id) return [l.student_id];
  return input.enrollments
    .filter(e => e.course_id === l.course_id && e.status !== "paused" && e.enrolled_at <= l.starts_at)
    .map(e => e.student_id);
}

/**
 * The month's bills: every completed lesson with a priced course, per student who attended it,
 * except lessons a lesson package already pays for. Sorted by amount, largest first.
 */
export function monthlyCharges(input: BillingInput): Charge[] {
  const course = new Map(input.courses.map(c => [c.id, c]));
  const windows = packageWindows(input.packages);
  // Uses up one lesson of the package that pays for it; false when no package (or none left) covers it.
  const cover = (studentId: string, courseId: string, at: string) => {
    const w = windows.find(w => w.student_id === studentId && (w.course_id === null || w.course_id === courseId)
      && w.from <= at && (w.to === null || at < w.to) && w.left > 0);
    if (!w) return false;
    w.left--;
    return true;
  };
  const skip = new Set(input.notMonthly ?? []);
  const out = new Map<string, Charge>();
  // Oldest first, so the package's lessons are the first ones after it starts.
  const lessons = [...input.lessons].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));
  for (const l of lessons) {
    if (l.status !== "completed" || !l.course_id) continue;
    const c = course.get(l.course_id);
    const billed = !input.billFrom || l.starts_at >= input.billFrom;
    for (const sid of new Set(billedStudents(l, input))) {
      // Counted against the package like on the package card, also when the course has no price.
      if (cover(sid, l.course_id, l.starts_at) || !billed || skip.has(sid)) continue;
      if (!c || c.price == null || c.price <= 0) continue;
      const key = `${sid}|${c.id}`;
      const cur = out.get(key) ?? { student_id: sid, course_id: c.id, lessons: 0, price: Number(c.price), amount: 0, currency: c.currency };
      cur.lessons++;
      cur.amount = Math.round(cur.lessons * cur.price * 100) / 100;
      out.set(key, cur);
    }
  }
  return [...out.values()].sort((a, b) => b.amount - a.amount);
}
