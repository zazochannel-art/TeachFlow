import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll, readByIds } from "@/lib/data/paged";
import { monthRange } from "@/lib/reports/monthly";
import { monthlyCharges, type BillingInput, type Charge } from "./monthly";

export interface MonthBilling {
  month: string;
  charges: Charge[];
  /** "student|course" of the bills already made for this month. */
  billed: Set<string>;
  /** false before migration 0035. */
  ready: boolean;
}

export const chargeKey = (c: { student_id: string; course_id: string | null }) => `${c.student_id}|${c.course_id ?? ""}`;

/**
 * One teacher's bills for a month, read through `db` (the teacher's own client, or the secret-key
 * client in the cron job; every query is limited to `teacherId`).
 */
export async function readMonthBilling(db: SupabaseClient, teacherId: string, month: string, tz: string): Promise<MonthBilling> {
  const { start, end } = monthRange(month, tz);
  // Packages first: a package that started before the month needs its earlier lessons counted too.
  const packages = await db.from("lesson_packages").select("student_id, course_id, starts_at, created_at, lessons_total").eq("teacher_id", teacherId)
    .lt("starts_at", end.toISOString()).order("starts_at").limit(5000);
  const firstPackage = packages.data?.[0]?.starts_at as string | undefined;
  const from = firstPackage && firstPackage < start.toISOString() ? firstPackage : start.toISOString();
  const [courses, enrollments, lessons, billed, notMonthly] = await Promise.all([
    readAll<BillingInput["courses"][number]>((a, b) => db.from("courses").select("id, price, currency").eq("teacher_id", teacherId).order("id").range(a, b), 5000),
    readAll<BillingInput["enrollments"][number]>((a, b) => db.from("course_enrollments").select("course_id, student_id, enrolled_at, status, id").eq("teacher_id", teacherId).order("id").range(a, b), 50_000),
    readAll<BillingInput["lessons"][number]>((a, b) => db.from("lessons").select("id, course_id, student_id, starts_at, status").eq("teacher_id", teacherId).eq("status", "completed")
      .gte("starts_at", from).lt("starts_at", end.toISOString()).order("id").range(a, b), 50_000),
    db.from("payments").select("student_id, course_id").eq("teacher_id", teacherId).eq("billing_month", month).limit(5000),
    // Students paid by package or by hand (migration 0042; nobody before it).
    db.from("students").select("id").eq("teacher_id", teacherId).neq("billing_mode", "monthly").limit(20_000)
  ]);
  const lessonIds = (lessons.data ?? []).map(l => l.id);
  const attendance = lessonIds.length
    ? await readByIds(lessonIds, chunk => db.from("lesson_attendance").select("lesson_id, student_id, present").in("lesson_id", chunk))
    : { data: [], error: null };
  const charges = monthlyCharges({
    courses: (courses.data ?? []).map(c => ({ ...c, price: c.price == null ? null : Number(c.price) })),
    enrollments: enrollments.data ?? [],
    lessons: lessons.data ?? [],
    attendance: (attendance.data ?? []) as BillingInput["attendance"],
    packages: (packages.data ?? []) as BillingInput["packages"],
    billFrom: start.toISOString(),
    notMonthly: notMonthly.error ? [] : (notMonthly.data ?? []).map(r => r.id as string)
  });
  return { month, charges, billed: new Set((billed.data ?? []).map(chargeKey)), ready: !billed.error };
}
