"use server";

import { DEMO_STATE, type FormState, dbError, refresh, teacherCtx, teacherTimezone } from "./common";
import { SAMPLE_TAG } from "@/lib/sample";
import { getT } from "@/lib/i18n/server";
import { addDays, dateKey, startOfWeek, zonedToUtc } from "@/lib/time";

const STUDENTS = [
  { full_name: "Ana Popescu", grade_level: "Clasa a 7-a", goals: "Pregătire pentru olimpiadă" },
  { full_name: "Mihai Rusu", grade_level: "Clasa a 9-a", goals: "Examenul de capacitate" },
  { full_name: "Elena Ciobanu", grade_level: "Clasa a 11-a", goals: "Bacalaureat, nota 9+" },
  { full_name: "Daniel Munteanu", grade_level: "Clasa a 5-a", goals: "Vorbire fluentă" }
];

const COURSES = [
  { title: "Matematică · individual", subject: "Matematică", level: "Gimnaziu", format: "individual", price: 250, color: "#5269e8" },
  { title: "Engleză · grupa de seară", subject: "Engleză", level: "A2–B1", format: "group", price: 180, color: "#16a37b" },
  { title: "Pregătire BAC", subject: "Matematică", level: "Liceu", format: "individual", price: 300, color: "#f08c2e" }
] as const;

// Which course each sample student takes (indexes into COURSES).
const ENROL: Array<[number, number]> = [[0, 0], [1, 0], [2, 2], [3, 1], [0, 1], [1, 1]];

/** Fills the teacher's account with tagged sample students, courses, lessons, homework, messages and payments. */
export async function loadSampleData(): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  // Sample texts follow the teacher's language (Romanian source text, translated like the UI).
  const t = await getT();
  const { supabase, userId } = ctx;
  const tz = await teacherTimezone(ctx);

  const existing = await supabase.from("courses").select("id").eq("teacher_id", userId).like("description", `${SAMPLE_TAG}%`).limit(1);
  if (existing.data?.length) return { error: "Exemplele sunt deja în cont." };

  const courses = await supabase.from("courses").insert(COURSES.map(c => ({
    ...c, title: t(c.title), subject: t(c.subject), teacher_id: userId, currency: "MDL", is_active: true,
    description: `${SAMPLE_TAG} ${t("Curs de exemplu. Îl poți șterge oricând din Setări.")}`
  }))).select("id, title");
  if (courses.error || !courses.data) return { error: dbError(courses.error) };
  const courseIds = COURSES.map(c => courses.data.find(x => x.title === t(c.title))!.id);

  // One by one, so a full Free plan still gets the samples (as inactive students) instead of an error.
  const studentIds: string[] = [];
  for (const s of STUDENTS) {
    const row = { ...s, grade_level: t(s.grade_level), goals: t(s.goals), teacher_id: userId, notes: `${SAMPLE_TAG} ${t("Elev de exemplu, fără date reale de contact.")}` };
    let res = await supabase.from("students").insert({ ...row, status: "active" }).select("id").single();
    if (res.error?.message.includes("student_limit_reached")) res = await supabase.from("students").insert({ ...row, status: "inactive" }).select("id").single();
    if (res.error || !res.data) { await removeRows(ctx, courseIds, studentIds); return { error: dbError(res.error) }; }
    studentIds.push(res.data.id);
  }

  const fail = async (error: Parameters<typeof dbError>[0]) => { await removeRows(ctx, courseIds, studentIds); return { error: dbError(error) }; };

  const enr = await supabase.from("course_enrollments").insert(ENROL.map(([s, c]) => ({ teacher_id: userId, student_id: studentIds[s], course_id: courseIds[c] })));
  if (enr.error) return fail(enr.error);

  // Lessons: three weeks back (done) to next week (planned), at the same weekly slots.
  const today = dateKey(new Date(), tz);
  const monday = startOfWeek(today);
  const now = Date.now();
  const slots: Array<{ day: number; h: number; s: number | null; c: number; title: string }> = [
    { day: 0, h: 15, s: 0, c: 0, title: "Ecuații de gradul I" },
    { day: 1, h: 18, s: null, c: 1, title: "Present Perfect" },
    { day: 2, h: 16, s: 2, c: 2, title: "Funcții și grafice" },
    { day: 3, h: 15, s: 1, c: 0, title: "Fracții zecimale" },
    { day: 3, h: 18, s: null, c: 1, title: "Speaking club" },
    { day: 4, h: 17, s: 2, c: 2, title: "Test de antrenament BAC" }
  ];
  const lessons = [];
  for (let week = -3; week <= 1; week++) {
    for (const sl of slots) {
      const [y, m, d] = addDays(monday, week * 7 + sl.day).split("-").map(Number);
      const start = zonedToUtc(y, m, d, sl.h, 0, tz);
      const end = new Date(start.getTime() + 60 * 60_000);
      const past = end.getTime() < now;
      lessons.push({
        teacher_id: userId, course_id: courseIds[sl.c], student_id: sl.s == null ? null : studentIds[sl.s],
        title: t(sl.title), starts_at: start.toISOString(), ends_at: end.toISOString(),
        status: past ? (week === -2 && sl.day === 3 && sl.s != null ? "cancelled" : "completed") : "scheduled"
      });
    }
  }
  const les = await supabase.from("lessons").insert(lessons);
  if (les.error) return fail(les.error);

  const day = (n: number, h = 20) => { const [y, m, d] = addDays(today, n).split("-").map(Number); return zonedToUtc(y, m, d, h, 0, tz).toISOString(); };
  const hw = await supabase.from("homework").insert([
    { s: 0, c: 0, title: "Exercițiile 1–12, pagina 48", due: 2, status: "assigned" },
    { s: 1, c: 0, title: "Fișa cu fracții", due: -1, status: "submitted", submitted_at: day(-1, 19) },
    { s: 2, c: 2, title: "Varianta 3 BAC, subiectul I", due: -4, status: "reviewed", submitted_at: day(-5, 18), grade: "9", feedback: "Foarte bine! Atenție la semne la exercițiul 4." },
    { s: 3, c: 1, title: "Scrie 10 propoziții la Present Perfect", due: 4, status: "assigned" }
  ].map(h => ({
    teacher_id: userId, student_id: studentIds[h.s], course_id: courseIds[h.c], title: t(h.title), due_at: day(h.due),
    status: h.status, submitted_at: h.submitted_at ?? null, grade: h.grade ?? null, feedback: h.feedback ? t(h.feedback) : null
  })));
  if (hw.error) return fail(hw.error);

  const msg = await supabase.from("messages").insert([
    { s: 0, direction: "outgoing", body: "Bună, Ana! Mâine lucrăm la ecuații. Adu caietul de exerciții.", at: day(-1, 17), read: true },
    { s: 0, direction: "incoming", body: "Bine, mulțumesc! Am terminat și tema de săptămâna trecută.", at: day(-1, 18), read: true },
    { s: 2, direction: "incoming", body: "Putem muta lecția de vineri cu o oră mai târziu?", at: day(0, 9), read: false },
    { s: 3, direction: "outgoing", body: "Super lecție azi, Daniel! Nu uita de propoziții.", at: day(-2, 19), read: false }
  ].map(x => ({
    teacher_id: userId, student_id: studentIds[x.s], direction: x.direction, body: t(x.body), created_at: x.at,
    // Incoming: read_at = read by the teacher. Outgoing: read by the student.
    read_at: x.read ? x.at : null
  })));
  if (msg.error) return fail(msg.error);

  const month = (back: number, d = 5) => { const [y, m] = today.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - back, d, 10)).toISOString(); };
  const pays = [];
  for (let back = 4; back >= 1; back--) {
    pays.push({ s: 0, c: 0, amount: 1000, paid_at: month(back, 3) }, { s: 2, c: 2, amount: 1200, paid_at: month(back, 6) }, { s: 3, c: 1, amount: 720, paid_at: month(back, 10) });
    if (back <= 2) pays.push({ s: 1, c: 0, amount: 1000, paid_at: month(back, 8) });
  }
  pays.push({ s: 0, c: 0, amount: 1000, paid_at: month(0, 2) });
  const pay = await supabase.from("payments").insert([
    ...pays.map(p => ({ teacher_id: userId, student_id: studentIds[p.s], course_id: courseIds[p.c], amount: p.amount, currency: "MDL", status: "paid", paid_at: p.paid_at, method: "transfer", note: SAMPLE_TAG })),
    { teacher_id: userId, student_id: studentIds[1], course_id: courseIds[0], amount: 1000, currency: "MDL", status: "pending", due_date: addDays(today, 5), note: SAMPLE_TAG },
    { teacher_id: userId, student_id: studentIds[3], course_id: courseIds[1], amount: 720, currency: "MDL", status: "pending", due_date: addDays(today, -2), note: SAMPLE_TAG }
  ]);
  if (pay.error) return fail(pay.error);

  refresh();
  return { ok: "Am adăugat exemplele: 4 elevi, 3 cursuri, lecții, teme, mesaje și plăți." };
}

/** Deletes everything loadSampleData created (found by the tag); the teacher's own data is not touched. */
export async function removeSampleData(): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const [c, s] = await Promise.all([
    ctx.supabase.from("courses").select("id").eq("teacher_id", ctx.userId).like("description", `${SAMPLE_TAG}%`),
    ctx.supabase.from("students").select("id").eq("teacher_id", ctx.userId).like("notes", `${SAMPLE_TAG}%`)
  ]);
  if (c.error || s.error) return { error: dbError(c.error ?? s.error) };
  const error = await removeRows(ctx, (c.data ?? []).map(r => r.id), (s.data ?? []).map(r => r.id));
  if (error) return { error: dbError(error, "Nu am putut șterge exemplele. Încearcă din nou.") };
  refresh();
  return { ok: "Am șters exemplele. Datele tale au rămas neatinse." };
}

async function removeRows(ctx: NonNullable<Awaited<ReturnType<typeof teacherCtx>>>, courseIds: string[], studentIds: string[]) {
  const { supabase, userId } = ctx;
  // Lessons only lose their links when a course or student goes (on delete set null), which the
  // "course or student" check refuses, so they are deleted first.
  if (studentIds.length) {
    const r = await supabase.from("lessons").delete().eq("teacher_id", userId).in("student_id", studentIds);
    if (r.error) return r.error;
  }
  if (courseIds.length) {
    const r = await supabase.from("lessons").delete().eq("teacher_id", userId).in("course_id", courseIds);
    if (r.error) return r.error;
  }
  // Enrollments, homework, messages and payments of a student cascade with it.
  if (studentIds.length) {
    const r = await supabase.from("students").delete().eq("teacher_id", userId).in("id", studentIds);
    if (r.error) return r.error;
  }
  if (courseIds.length) {
    const r = await supabase.from("courses").delete().eq("teacher_id", userId).in("id", courseIds);
    if (r.error) return r.error;
  }
  return null;
}
