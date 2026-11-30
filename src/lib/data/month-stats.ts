import type { Lesson, Payment, Student } from "@/types/database";
import { dateKey } from "@/lib/time";

export interface MonthStats {
  currency: string;
  revenue: number; revenuePrev: number;
  hours: number; hoursPrev: number;
  activeStudents: number; newStudents: number;
}

/**
 * Dashboard figures for the current calendar month (teacher's time zone) and the month before:
 * money received (main currency only), hours of held lessons, and active students.
 */
export function monthStats(
  ws: { payments: Pick<Payment, "amount" | "currency" | "status" | "paid_at">[]; lessons: Pick<Lesson, "starts_at" | "ends_at" | "status">[]; students: Pick<Student, "status" | "created_at">[] },
  now: Date, tz: string, fallbackCurrency = "MDL"
): MonthStats {
  const thisMonth = dateKey(now, tz).slice(0, 7);
  const [y, m] = thisMonth.split("-").map(Number);
  const prevMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const month = (iso: string) => dateKey(new Date(iso), tz).slice(0, 7);

  const byCur = new Map<string, number>();
  for (const p of ws.payments) byCur.set(p.currency, (byCur.get(p.currency) ?? 0) + 1);
  const currency = [...byCur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallbackCurrency;
  let revenue = 0, revenuePrev = 0, hours = 0, hoursPrev = 0;
  for (const p of ws.payments) {
    if (p.status !== "paid" || !p.paid_at || p.currency !== currency) continue;
    const k = month(p.paid_at);
    if (k === thisMonth) revenue += p.amount; else if (k === prevMonth) revenuePrev += p.amount;
  }
  for (const l of ws.lessons) {
    if (l.status !== "completed") continue;
    const h = Math.max(0, (Date.parse(l.ends_at) - Date.parse(l.starts_at)) / 3_600_000);
    const k = month(l.starts_at);
    if (k === thisMonth) hours += h; else if (k === prevMonth) hoursPrev += h;
  }
  const active = ws.students.filter(s => s.status === "active");
  return {
    currency, revenue, revenuePrev,
    hours: Math.round(hours * 10) / 10, hoursPrev: Math.round(hoursPrev * 10) / 10,
    activeStudents: active.length,
    newStudents: active.filter(s => month(s.created_at) === thisMonth).length
  };
}

/** Percent change from the previous month, or null when there is nothing to compare with. */
export const change = (now: number, prev: number) => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);
