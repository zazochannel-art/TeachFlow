import { computeProgress, type GHomework, type GLesson, type GQuiz, type GReward } from "@/lib/gamification";
import { dateKey } from "@/lib/time";

// Class leaderboard (migration 0028): every student of one teacher, ranked by the same points the
// student sees in "Realizări" (lib/gamification.ts). Pure, so it is tested without a database.

export interface BoardStudent { id: string; full_name: string; hidden?: boolean }
export interface BoardInput {
  students: BoardStudent[];
  homework: Array<GHomework & { student_id: string }>;
  quizzes: Array<GQuiz & { student_id: string }>;
  /** Completed lessons: individual (student_id) or group (course_id, student_id null). */
  lessons: Array<GLesson & { student_id: string | null; course_id: string | null }>;
  enrollments: Array<{ student_id: string; course_id: string; enrolled_at: string }>;
  rewards: Array<GReward & { student_id: string }>;
  timezone: string;
  now: Date;
}

export interface BoardRow {
  studentId: string;
  /** Full name for the teacher; "Ana P." for students. */
  name: string;
  points: number;
  monthPoints: number;
  level: number;
  streak: number;
  rank: number;
}

export type BoardPeriod = "month" | "all";

/** "Ana Maria Popescu" → "Ana P." (what other students see). */
export function shortName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

export function buildLeaderboard(input: BoardInput, period: BoardPeriod = "month"): BoardRow[] {
  const { timezone: tz, now } = input;
  const month = dateKey(now, tz).slice(0, 7);
  const by = <T extends { student_id: string | null }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) if (x.student_id) m.set(x.student_id, [...(m.get(x.student_id) ?? []), x]);
    return m;
  };
  const hw = by(input.homework), qz = by(input.quizzes), own = by(input.lessons), rw = by(input.rewards), en = by(input.enrollments);
  const group = input.lessons.filter(l => !l.student_id && l.course_id);

  const rows = input.students.filter(s => !s.hidden).map(s => {
    const joined = new Map<string, string>();
    for (const e of en.get(s.id) ?? []) {
      const prev = joined.get(e.course_id);
      if (!prev || e.enrolled_at < prev) joined.set(e.course_id, e.enrolled_at);
    }
    const lessons = [...(own.get(s.id) ?? []), ...group.filter(l => joined.has(l.course_id!) && l.starts_at >= joined.get(l.course_id!)!)];
    const p = computeProgress({ homework: hw.get(s.id) ?? [], quizzes: qz.get(s.id) ?? [], lessons, rewards: rw.get(s.id) ?? [], timezone: tz, now });
    const monthPoints = Math.max(0, p.events.filter(e => dateKey(new Date(e.at), tz).slice(0, 7) === month).reduce((sum, e) => sum + e.points, 0));
    return { studentId: s.id, name: s.full_name, points: p.points, monthPoints, level: p.level, streak: p.streak, rank: 0 };
  });

  const score = (r: BoardRow) => (period === "month" ? r.monthPoints : r.points);
  rows.sort((a, b) => score(b) - score(a) || b.streak - a.streak || a.name.localeCompare(b.name));
  // Equal scores share a rank (1, 2, 2, 4).
  rows.forEach((r, i) => { r.rank = i > 0 && score(rows[i - 1]) === score(r) ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** What a student sees: the top `top` rows plus their own, with short names. */
export function studentView(rows: BoardRow[], me: string | Set<string>, top = 10): Array<BoardRow & { me: boolean }> {
  const mine = typeof me === "string" ? new Set([me]) : me;
  return rows
    .map(r => ({ ...r, name: shortName(r.name), me: mine.has(r.studentId) }))
    .filter((r, i) => i < top || r.me);
}
