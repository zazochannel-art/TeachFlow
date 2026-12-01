import type { SupabaseClient } from "@supabase/supabase-js";
import { buildLeaderboard, studentView, type BoardInput, type BoardPeriod, type BoardRow, type BoardStudent } from "@/lib/leaderboard";
import { serviceClient } from "@/lib/push/server";
import { requireTeacher } from "./workspace";
import { readAll } from "./paged";
import type { StudentLink } from "./student";

// Class leaderboard (migration 0028). The teacher's own client reads their rows (RLS); for students
// the server key reads the classmates' rows and only ranked short names and points leave the server.

type Raw = Omit<BoardInput, "timezone" | "now">;

async function fetchInput(db: SupabaseClient, teacherId: string): Promise<Raw | null> {
  const [students, homework, quizzes, lessons, enrollments, rewards] = await Promise.all([
    readAll((a, b) => db.from("students").select("id, full_name, leaderboard_hidden").eq("teacher_id", teacherId).eq("status", "active").order("id").range(a, b), 5000),
    readAll((a, b) => db.from("homework").select("student_id, title, status, due_at, submitted_at, grade").eq("teacher_id", teacherId).neq("status", "assigned").order("id").range(a, b), 50_000),
    readAll((a, b) => db.from("quiz_assignments").select("student_id, title, status, score, max_score, submitted_at").eq("teacher_id", teacherId).eq("status", "submitted").order("id").range(a, b), 50_000),
    readAll((a, b) => db.from("lessons").select("student_id, course_id, title, status, starts_at").eq("teacher_id", teacherId).eq("status", "completed").order("id").range(a, b), 50_000),
    readAll((a, b) => db.from("course_enrollments").select("student_id, course_id, enrolled_at").eq("teacher_id", teacherId).order("id").range(a, b), 20_000),
    readAll((a, b) => db.from("student_rewards").select("student_id, points, reason, created_at").eq("teacher_id", teacherId).order("id").range(a, b), 50_000)
  ]);
  if (students.error || rewards.error) return null;
  return {
    students: (students.data ?? []).map(s => ({ id: s.id as string, full_name: s.full_name as string, hidden: Boolean(s.leaderboard_hidden) })),
    homework: (homework.data ?? []) as Raw["homework"],
    quizzes: (quizzes.data ?? []).map(q => ({ ...q, score: q.score == null ? null : Number(q.score), max_score: q.max_score == null ? null : Number(q.max_score) })) as Raw["quizzes"],
    lessons: (lessons.data ?? []) as Raw["lessons"],
    enrollments: (enrollments.data ?? []) as Raw["enrollments"],
    rewards: (rewards.data ?? []) as Raw["rewards"]
  };
}

export interface TeacherBoard { ready: boolean; enabled: boolean; gamification: boolean; month: BoardRow[]; all: BoardRow[]; hidden: BoardStudent[] }

/** The teacher's full leaderboard (real names), both periods. `ready: false` before migration 0028. */
export async function loadTeacherLeaderboard(timezone: string): Promise<TeacherBoard> {
  const { supabase, userId } = await requireTeacher();
  if (!supabase || !userId) return demoTeacherBoard();
  const { data: tp, error } = await supabase.from("teacher_profiles").select("leaderboard, gamification").eq("user_id", userId).maybeSingle();
  if (error || !tp) return { ready: false, enabled: false, gamification: true, month: [], all: [], hidden: [] };
  const raw = await fetchInput(supabase, userId);
  if (!raw) return { ready: false, enabled: false, gamification: true, month: [], all: [], hidden: [] };
  const input = { ...raw, timezone, now: new Date() };
  return {
    ready: true, enabled: Boolean(tp.leaderboard), gamification: Boolean(tp.gamification),
    month: buildLeaderboard(input, "month"), all: buildLeaderboard(input, "all"),
    hidden: raw.students.filter(s => s.hidden)
  };
}

export interface StudentBoard { teacherId: string; teacherName: string; period: BoardPeriod; rows: Array<BoardRow & { me: boolean }>; total: number }

/** Leaderboards of the signed-in student's teachers that switched them on (needs the server key). */
export async function loadStudentLeaderboards(links: StudentLink[], timezone: string, period: BoardPeriod): Promise<StudentBoard[]> {
  const db = serviceClient();
  if (!db || !links.length) return [];
  const teacherIds = [...new Set(links.map(l => l.teacherId))];
  const { data: on, error } = await db.from("teacher_profiles").select("user_id").in("user_id", teacherIds).eq("leaderboard", true).eq("gamification", true);
  if (error || !on?.length) return [];
  const out: StudentBoard[] = [];
  for (const { user_id: teacherId } of on) {
    const raw = await fetchInput(db, teacherId as string);
    if (!raw) continue;
    const rows = buildLeaderboard({ ...raw, timezone, now: new Date() }, period);
    const mine = new Set(links.filter(l => l.teacherId === teacherId).map(l => l.studentId));
    // Fewer than 3 classmates: nothing to compare with.
    if (rows.length < 3) continue;
    out.push({ teacherId: teacherId as string, teacherName: links.find(l => l.teacherId === teacherId)?.teacherName ?? "", period, rows: studentView(rows, mine), total: rows.length });
  }
  return out;
}

const DEMO_NAMES = ["Maria Ciobanu", "Andrei Rusu", "Elena Moraru", "Daniel Popa", "Irina Lungu", "Victor Turcanu"];

/** Demo mode: a small class with made-up points (the demo student is "Daniel Popa"). */
export function demoRows(period: BoardPeriod): BoardRow[] {
  const pts = [[420, 95, 6], [380, 70, 3], [355, 110, 9], [290, 60, 2], [210, 35, 0], [150, 20, 1]] as const;
  const rows = DEMO_NAMES.map((name, i) => ({ studentId: `demo-${i}`, name, points: pts[i][0], monthPoints: pts[i][1], level: pts[i][0] >= 300 ? 4 : 3, streak: pts[i][2], rank: 0 }));
  const score = (r: BoardRow) => (period === "month" ? r.monthPoints : r.points);
  rows.sort((a, b) => score(b) - score(a));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

function demoTeacherBoard(): TeacherBoard {
  return { ready: true, enabled: true, gamification: true, month: demoRows("month"), all: demoRows("all"), hidden: [] };
}

export function demoStudentBoard(period: BoardPeriod): StudentBoard {
  const rows = demoRows(period);
  return { teacherId: "demo", teacherName: "Profesor Demo", period, rows: studentView(rows, "demo-3"), total: rows.length };
}
