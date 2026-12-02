import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TZ } from "@/lib/time";
import { buildDemoWorkspace } from "./demo";
import { oldestFirst } from "./rows";
import { getT } from "@/lib/i18n/server";
import { pendingInviteToken, pendingJoinToken } from "@/lib/invite-token";
import type { Course, Homework, Lesson, LessonAttendance, LessonPackage, LessonRequest, Message, Payment } from "@/types/database";
import { demoAttendance } from "./demo";
import { demoRequests, readRequests } from "./requests";
import { demoPackages, readPackages } from "./packages";

export const PORTAL_LESSON_COLS = "id, course_id, student_id, title, description, starts_at, ends_at, status, meeting_url";

/** One teacher relationship of the signed-in student (a students row linked to their account). */
export interface StudentLink { studentId: string; teacherId: string; teacherName: string; studentName: string; phone?: string | null }

export interface StudentPortal {
  mode: "live" | "demo";
  /** Auth user id (live mode); the student's own Storage folder is sub/<userId>/. */
  userId: string | null;
  name: string;
  /** Own profile photo (profiles.avatar_url). */
  avatarUrl: string | null;
  timezone: string;
  links: StudentLink[];
  courses: Course[];
  lessons: Lesson[];
  homework: Homework[];
  messages: Message[];
  payments: Payment[];
  /** The student's own attendance rows (migration 0033). */
  attendance: LessonAttendance[];
  /** Lesson packages with their used lessons (migration 0034). */
  packages: LessonPackage[];
  /** Requests to move a lesson (migration 0036). */
  requests: LessonRequest[];
}

/**
 * Loads everything a student may see. RLS (migration 0003) limits every query to rows of the
 * students records linked to this account; teachers are sent to their dashboard.
 */
export const loadStudentPortal = cache(async (): Promise<StudentPortal> => {
  const supabase = await createClient();
  if (!supabase) return demoPortal();

  const tr = await getT();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) redirect("/login?next=/student");

  // The role lookup runs in the same parallel batch as the data (one round trip); RLS already
  // limits the data, and the role is enforced before anything is returned.
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [role, profile, students, courses, lessons, homework, messages, payments] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("full_name, timezone, avatar_url").eq("id", userId).maybeSingle(),
    // Own students rows without the teacher's notes (migration 0016); before it, the table directly.
    supabase.rpc("my_student_records").then(r => r.error ? supabase.from("students").select("id, teacher_id, full_name, phone").eq("user_id", userId) : r),
    supabase.from("courses").select("id, title, description, subject, level, format, price, currency, is_active, created_at, color").order("title"),
    // summary comes with migration 0033; before it, the lessons without it.
    supabase.from("lessons").select(`${PORTAL_LESSON_COLS}, summary`).gte("starts_at", since).order("starts_at").limit(500)
      .then(r => r.error ? supabase.from("lessons").select(PORTAL_LESSON_COLS).gte("starts_at", since).order("starts_at").limit(500) : r),
    supabase.from("homework").select("id, student_id, course_id, lesson_id, title, description, due_at, status, submitted_at, grade, feedback, created_at, submission, attachments, submission_files").order("created_at", { ascending: false }).limit(300),
    supabase.from("messages").select("id, student_id, direction, body, read_at, created_at").order("created_at", { ascending: false }).limit(1000),
    supabase.from("payments").select("id, student_id, course_id, amount, currency, status, due_date, paid_at, method, note, created_at").order("created_at", { ascending: false }).limit(300)
  ]);

  if (role.data?.role === "parent") redirect("/parent");
  // Attendance (0033) and packages (0034); both come back empty before their migrations.
  const [attendance, packages, requests] = await Promise.all([supabase.from("lesson_attendance").select("lesson_id, student_id, present").gte("created_at", since).limit(1000), readPackages(supabase), readRequests(supabase)]);
  if (role.data?.role !== "student") redirect("/dashboard");

  type Row = { id: string; teacher_id: string; full_name: string; phone: string | null };
  let rows = (students.data ?? []) as Row[];

  // Signed up from an invite but not linked yet: link now instead of showing an empty portal.
  // The rows are read again here instead of redirecting to /student: the invite token stays in the
  // account's metadata forever, so after a teacher unlinks the account (the RPC then succeeds without
  // linking anything) a redirect would send the browser round in circles.
  const inviteToken = pendingInviteToken(data?.claims);
  const joinToken = pendingJoinToken(data?.claims);
  if (!rows.length && (inviteToken || joinToken)) {
    const accepted = inviteToken
      ? await supabase.rpc("accept_student_invite", { p_token: inviteToken })
      : await supabase.rpc("join_course", { p_token: joinToken });
    if (!accepted.error) {
      const again = await supabase.rpc("my_student_records");
      if (!again.error && Array.isArray(again.data)) rows = again.data as Row[];
    }
  }
  const teacherIds = [...new Set(rows.map(r => r.teacher_id))];
  const { data: teachers } = teacherIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", teacherIds)
    : { data: [] as Array<{ id: string; full_name: string }> };
  const teacherName = new Map((teachers ?? []).map(t => [t.id, t.full_name || tr("Profesor")]));

  const p = profile.data as { full_name: string; timezone: string; avatar_url: string | null } | null;
  return {
    mode: "live",
    userId,
    name: p?.full_name || (typeof data?.claims?.email === "string" ? data.claims.email.split("@")[0] : tr("Elev")),
    avatarUrl: p?.avatar_url ?? null,
    timezone: p?.timezone || DEFAULT_TZ,
    links: rows.map(r => ({ studentId: r.id, teacherId: r.teacher_id, teacherName: teacherName.get(r.teacher_id) ?? tr("Profesor"), studentName: r.full_name, phone: r.phone })),
    courses: (courses.data as Course[] | null) ?? [],
    lessons: (lessons.data as Lesson[] | null) ?? [],
    homework: (homework.data as Homework[] | null) ?? [],
    messages: oldestFirst(messages.data as Message[] | null),
    payments: ((payments.data as Payment[] | null) ?? []).map(x => ({ ...x, amount: Number(x.amount) })),
    attendance: attendance.error ? [] : ((attendance.data ?? []) as LessonAttendance[]),
    packages,
    requests
  };
});

/** Labelled demo shown only when Supabase is not configured: the portal of the first demo student. */
function demoPortal(): StudentPortal {
  const ws = buildDemoWorkspace();
  const me = ws.students[0];
  const courseIds = new Set(ws.enrollments.filter(e => e.student_id === me.id && e.status === "active").map(e => e.course_id));
  return {
    mode: "demo",
    userId: null,
    name: me.full_name,
    avatarUrl: null,
    timezone: ws.timezone,
    links: [{ studentId: me.id, teacherId: "demo", teacherName: "Profesor Demo", studentName: me.full_name }],
    courses: ws.courses.filter(c => courseIds.has(c.id)),
    lessons: ws.lessons.filter(l => l.student_id === me.id || (!l.student_id && l.course_id && courseIds.has(l.course_id))),
    homework: ws.homework.filter(h => h.student_id === me.id),
    messages: ws.messages.filter(m => m.student_id === me.id),
    payments: ws.payments.filter(p => p.student_id === me.id),
    attendance: demoAttendance().filter(a => a.student_id === me.id),
    packages: demoPackages().filter(x => x.student_id === me.id),
    requests: demoRequests().filter(x => x.student_id === me.id)
  };
}
