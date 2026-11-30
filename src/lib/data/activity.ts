import type { Homework, Lesson } from "@/types/database";
import { addDays, dateKey, startOfWeek } from "@/lib/time";

export interface ActivityDay { key: string; lessons: number; homework: number; total: number; future: boolean }

/**
 * GitHub-style activity grid of one student: `weeks` columns (Monday first) ending with the
 * current week. A day counts held lessons and homework the student handed in that day.
 * The teacher workspace only keeps lessons of the last 120 days, so 16 weeks fit safely.
 */
export function studentActivity(lessons: Pick<Lesson, "starts_at" | "status">[], homework: Pick<Homework, "submitted_at">[], now: Date, tz: string, weeks = 16): ActivityDay[][] {
  const lessonsBy = new Map<string, number>(), hwBy = new Map<string, number>();
  for (const l of lessons) if (l.status === "completed") { const k = dateKey(new Date(l.starts_at), tz); lessonsBy.set(k, (lessonsBy.get(k) ?? 0) + 1); }
  for (const h of homework) if (h.submitted_at) { const k = dateKey(new Date(h.submitted_at), tz); hwBy.set(k, (hwBy.get(k) ?? 0) + 1); }
  const today = dateKey(now, tz);
  const first = addDays(startOfWeek(today), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const key = addDays(first, w * 7 + d);
    const lessonsN = lessonsBy.get(key) ?? 0, hwN = hwBy.get(key) ?? 0;
    return { key, lessons: lessonsN, homework: hwN, total: lessonsN + hwN, future: key > today };
  }));
}

/** 0–4 shade of a day: 0 nothing, then 1, 2, 3 and 4+ activities. */
export const activityLevel = (n: number) => Math.min(4, n);
