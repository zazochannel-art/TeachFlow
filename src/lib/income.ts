import type { Course, Enrollment, Lesson, Payment } from "@/types/database";
import { dateKey } from "@/lib/time";

export interface IncomeMonth { key: string; paid: number }
export interface TopStudent { studentId: string; amount: number; share: number; payments: number }
export interface IncomeStats {
  currency: string;
  /** Other currencies were left out of the figures. */
  otherCurrencies: boolean;
  months: IncomeMonth[];
  total12: number;
  /** Average of the last 3 full months (this month is not over yet). */
  avg3: number;
  best: IncomeMonth | null;
  thisMonth: { paid: number; pending: number; expected: number };
  next: { key: string; lessons: number; scheduled: number; trend: number; forecast: number };
  top: TopStudent[];
  /** Average money per paying student per month, over the last 3 full months. */
  perStudent: number | null;
  /** Change of the last full month against the one before, in percent. */
  change: number | null;
}

const shift = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/**
 * Income figures for the Finance page: money received per month (last 12), the students who bring
 * the most, and a forecast for next month. The forecast is the value of the lessons already
 * scheduled next month (course price × students), or, when nothing is scheduled yet, the
 * average of the last 3 months. Only the main currency (the one used most) is counted.
 */
export function incomeStats(
  input: {
    payments: Pick<Payment, "student_id" | "amount" | "currency" | "status" | "paid_at" | "due_date">[];
    lessons: Pick<Lesson, "course_id" | "starts_at" | "status">[];
    courses: Pick<Course, "id" | "price" | "currency" | "format">[];
    enrollments: Pick<Enrollment, "course_id" | "status">[];
  },
  now: Date, tz: string, fallbackCurrency = "MDL"
): IncomeStats {
  const byCur = new Map<string, number>();
  for (const p of input.payments) if (p.status !== "cancelled") byCur.set(p.currency, (byCur.get(p.currency) ?? 0) + 1);
  const currency = [...byCur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallbackCurrency;
  const thisKey = dateKey(now, tz).slice(0, 7);
  const keys = Array.from({ length: 12 }, (_, i) => shift(thisKey, i - 11));
  const paid = new Map<string, number>(keys.map(k => [k, 0]));
  const perStudent = new Map<string, { amount: number; n: number }>();
  const last3 = new Set([shift(thisKey, -1), shift(thisKey, -2), shift(thisKey, -3)]);
  const payers3 = new Set<string>();
  let pendingThis = 0;

  for (const p of input.payments) {
    if (p.currency !== currency) continue;
    if (p.status === "paid" && p.paid_at) {
      const k = dateKey(new Date(p.paid_at), tz).slice(0, 7);
      if (!paid.has(k)) continue;
      paid.set(k, paid.get(k)! + p.amount);
      const s = perStudent.get(p.student_id) ?? { amount: 0, n: 0 };
      perStudent.set(p.student_id, { amount: s.amount + p.amount, n: s.n + 1 });
      if (last3.has(k)) payers3.add(p.student_id);
    } else if (p.status === "pending" && (p.due_date ?? thisKey) <= `${thisKey}-31`) {
      pendingThis += p.amount;
    }
  }

  const months = keys.map(key => ({ key, paid: round(paid.get(key)!) }));
  const total12 = round(months.reduce((a, m) => a + m.paid, 0));
  const full = months.slice(-4, -1);
  const avg3 = round(full.reduce((a, m) => a + m.paid, 0) / 3);
  const best = months.reduce<IncomeMonth | null>((b, m) => (m.paid > 0 && (!b || m.paid > b.paid) ? m : b), null);
  const [prev, last] = [months[9].paid, months[10].paid];

  // Value of the lessons scheduled next month, like "Valoarea lecțiilor ținute" on the same page.
  const seats = new Map<string, number>();
  for (const e of input.enrollments) if (e.status === "active") seats.set(e.course_id, (seats.get(e.course_id) ?? 0) + 1);
  const course = new Map(input.courses.map(c => [c.id, c]));
  const nextKey = shift(thisKey, 1);
  let scheduled = 0, nextLessons = 0;
  for (const l of input.lessons) {
    if (l.status !== "scheduled" || dateKey(new Date(l.starts_at), tz).slice(0, 7) !== nextKey) continue;
    nextLessons++;
    const c = l.course_id ? course.get(l.course_id) : undefined;
    if (!c || c.price == null || c.currency !== currency) continue;
    scheduled += c.price * (c.format === "group" ? Math.max(1, seats.get(c.id) ?? 0) : 1);
  }

  const total = [...perStudent.values()].reduce((a, s) => a + s.amount, 0);
  const top = [...perStudent.entries()]
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 5)
    .map(([studentId, s]) => ({ studentId, amount: round(s.amount), payments: s.n, share: total ? s.amount / total : 0 }));

  const paidThis = months[11].paid;
  return {
    currency,
    otherCurrencies: byCur.size > 1,
    months, total12, avg3, best,
    thisMonth: { paid: paidThis, pending: round(pendingThis), expected: round(paidThis + pendingThis) },
    next: { key: nextKey, lessons: nextLessons, scheduled: round(scheduled), trend: avg3, forecast: round(scheduled > 0 ? scheduled : avg3) },
    top,
    perStudent: payers3.size ? round(full.reduce((a, m) => a + m.paid, 0) / 3 / payers3.size) : null,
    change: prev > 0 ? Math.round(((last - prev) / prev) * 100) : null
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
