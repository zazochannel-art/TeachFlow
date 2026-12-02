import type { SupabaseClient } from "@supabase/supabase-js";
import type { Charge } from "./monthly";

/** Due date of a month's bills: the 10th of the next month. */
export function billDueDate(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-10` : `${y}-${String(m + 1).padStart(2, "0")}-10`;
}

/**
 * Writes the bills as pending payments. The unique (teacher, student, course, month) key makes a
 * second run for the same month a no-op, also when the teacher and the cron job run at once.
 */
export async function insertMonthBills(db: SupabaseClient, teacherId: string, month: string, charges: Charge[]) {
  if (!charges.length) return { count: 0, error: null };
  const rows = charges.map(c => ({
    teacher_id: teacherId, student_id: c.student_id, course_id: c.course_id, amount: c.amount, currency: c.currency,
    status: "pending", due_date: billDueDate(month), billing_month: month,
    note: `${month}: ${c.lessons} × ${c.price} ${c.currency}`
  }));
  const { data, error } = await db.from("payments")
    .upsert(rows, { onConflict: "teacher_id,student_id,course_id,billing_month", ignoreDuplicates: true }).select("id");
  return { count: data?.length ?? 0, error };
}
