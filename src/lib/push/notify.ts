import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clip, pushConfigured, pushToUsers, serviceClient } from "./server";
import { formatDate, formatTime, DEFAULT_TZ } from "@/lib/time";
import type { T } from "@/lib/i18n/core";
import { eachLimit } from "@/lib/concurrency";
import { currentPackages, readPackages, remaining } from "@/lib/data/packages";

/**
 * Push notifications for app events. Each helper runs after the response is sent (next/server
 * `after`), so a slow push service never delays the page, and does nothing when push is not
 * configured. Recipients are looked up with the secret key; ids come from rows the caller
 * already wrote through RLS.
 */
function later(job: (db: SupabaseClient) => Promise<unknown>) {
  if (!pushConfigured()) return;
  const db = serviceClient();
  if (!db) return;
  const run = () => job(db).catch(e => console.error("notify failed", e instanceof Error ? e.message : e));
  try { after(run); } catch { void run(); }
}

async function studentUsers(db: SupabaseClient, studentIds: string[]) {
  if (!studentIds.length) return [];
  const { data } = await db.from("students").select("user_id").in("id", studentIds);
  return (data ?? []).map(r => r.user_id as string | null);
}

async function parentUsers(db: SupabaseClient, studentIds: string[]) {
  if (!studentIds.length) return [];
  const { data } = await db.from("parent_links").select("user_id").in("student_id", studentIds);
  return (data ?? []).map(r => r.user_id as string);
}

async function teacherTz(db: SupabaseClient, teacherId: string) {
  const { data } = await db.from("profiles").select("timezone").eq("id", teacherId).maybeSingle();
  return (data?.timezone as string | undefined) || DEFAULT_TZ;
}

/** New homework for these students. */
export function notifyHomeworkAssigned(studentIds: string[], title: string) {
  later(async db => pushToUsers(db, await studentUsers(db, studentIds), t => ({
    title: t("Temă nouă"), body: clip(title), url: "/student#teme", tag: "homework"
  })));
}

/** A student handed in homework: tell the teacher. */
export function notifyHomeworkSubmitted(homeworkId: string) {
  later(async db => {
    const { data: h } = await db.from("homework").select("teacher_id, title, student_id").eq("id", homeworkId).maybeSingle();
    if (!h) return;
    const { data: s } = await db.from("students").select("full_name").eq("id", h.student_id).maybeSingle();
    return pushToUsers(db, [h.teacher_id], t => ({
      title: t("Temă predată"), body: clip(`${s?.full_name ?? t("Elev")} · ${h.title}`), url: "/homework?status=submitted", tag: "homework-review"
    }));
  });
}

/** The teacher reviewed homework: tell the student. */
export function notifyHomeworkReviewed(homeworkId: string) {
  later(async db => {
    const { data: h } = await db.from("homework").select("title, student_id, grade, status").eq("id", homeworkId).maybeSingle();
    if (!h || h.status !== "reviewed") return;
    return pushToUsers(db, await studentUsers(db, [h.student_id]), t => ({
      title: t("Tema ta a fost verificată"), body: clip(h.grade ? `${h.title} · ${t("Nota: {grade}", { grade: h.grade })}` : h.title), url: "/student#teme", tag: "homework"
    }));
  });
}

/** The teacher corrected a photo of the homework: tell the student. */
export function notifyHomeworkCorrected(homeworkId: string) {
  later(async db => {
    const { data: h } = await db.from("homework").select("title, student_id").eq("id", homeworkId).maybeSingle();
    if (!h) return;
    return pushToUsers(db, await studentUsers(db, [h.student_id]), t => ({
      title: t("Profesorul ți-a corectat tema pe poză"), body: clip(h.title), url: "/student#teme", tag: "homework"
    }));
  });
}

/** A parent or student wrote (or changed) a review: the teacher approves it. */
export function notifyNewReview(teacherId: string, author: string) {
  later(async db => pushToUsers(db, [teacherId], t => ({
    title: t("Recenzie nouă"), body: clip(t("{name} a scris o recenzie. Aprob-o ca să apară pe pagina ta.", { name: author })), url: "/public-page#recenzii", tag: "review"
  })));
}

/** A message in a conversation; `from` says who wrote it. */
export function notifyMessage(m: { studentId: string; from: "teacher" | "student" | "parent"; channel: "student" | "parent"; body: string }) {
  later(async db => {
    const { data: s } = await db.from("students").select("teacher_id, full_name, user_id").eq("id", m.studentId).maybeSingle();
    if (!s) return;
    if (m.from === "teacher") {
      const { data: p } = await db.from("profiles").select("full_name").eq("id", s.teacher_id).maybeSingle();
      const recipients = m.channel === "parent" ? await parentUsers(db, [m.studentId]) : [s.user_id as string | null];
      const url = m.channel === "parent" ? "/parent/messages" : "/student/messages";
      return pushToUsers(db, recipients, t => ({ title: p?.full_name || t("Profesor"), body: clip(m.body), url, tag: `msg-${m.studentId}` }));
    }
    const url = `/messages?student=${m.studentId}${m.channel === "parent" ? "&with=parent" : ""}`;
    return pushToUsers(db, [s.teacher_id], t => ({
      title: m.from === "parent" ? t("Părintele lui {name}", { name: s.full_name }) : s.full_name,
      body: clip(m.body), url, tag: `msg-${m.studentId}-${m.channel}`
    }));
  });
}

/** New quiz for these students. */
export function notifyQuizAssigned(studentIds: string[], title: string) {
  later(async db => pushToUsers(db, await studentUsers(db, studentIds), t => ({
    title: t("Test nou"), body: clip(title), url: "/student/quizzes", tag: "quiz"
  })));
}

/** A student finished a quiz: tell the teacher the score. */
export function notifyQuizSubmitted(assignmentId: string) {
  later(async db => {
    const { data: a } = await db.from("quiz_assignments").select("teacher_id, title, student_id, score, max_score, quiz_id").eq("id", assignmentId).maybeSingle();
    if (!a) return;
    const { data: s } = await db.from("students").select("full_name").eq("id", a.student_id).maybeSingle();
    return pushToUsers(db, [a.teacher_id], t => ({
      title: t("Test rezolvat"), body: clip(`${s?.full_name ?? t("Elev")} · ${a.title} · ${Number(a.score)}/${Number(a.max_score)}`), url: `/quizzes/${a.quiz_id}`, tag: "quiz-result"
    }));
  });
}

/** Lessons were scheduled, changed or cancelled: tell their students (group lessons: the course's students). */
export function notifyLessons(lessonIds: string[], kind: "new" | "cancelled") {
  later(async db => {
    if (!lessonIds.length) return;
    const { data: lessons } = await db.from("lessons").select("id, teacher_id, title, starts_at, student_id, course_id").in("id", lessonIds).order("starts_at");
    if (!lessons?.length) return;
    const first = lessons[0];
    const tz = await teacherTz(db, first.teacher_id);
    const studentIds = new Set<string>();
    for (const l of lessons) if (l.student_id) studentIds.add(l.student_id);
    const courseIds = [...new Set(lessons.filter(l => !l.student_id && l.course_id).map(l => l.course_id as string))];
    if (courseIds.length) {
      const { data: en } = await db.from("course_enrollments").select("student_id").in("course_id", courseIds).eq("status", "active");
      for (const e of en ?? []) studentIds.add(e.student_id as string);
    }
    const build = (url: string) => (t: T) => {
      const when = `${formatDate(first.starts_at, tz, t.locale)}, ${formatTime(first.starts_at, tz, t.locale)}`;
      const more = lessons.length > 1 ? ` · ${t.n("+{n} lecție|+{n} lecții|+{n} de lecții", lessons.length - 1)}` : "";
      return kind === "new"
        ? { title: t("Lecție programată"), body: clip(`${first.title} · ${when}${more}`), url, tag: "lesson" }
        : { title: t("Lecție anulată"), body: clip(`${first.title} · ${when}`), url, tag: "lesson" };
    };
    const ids = [...studentIds];
    await pushToUsers(db, await studentUsers(db, ids), build("/student"));
    return pushToUsers(db, await parentUsers(db, ids), build("/parent"));
  });
}

/**
 * After a lesson is closed: when a student's lesson package (migration 0034) has just one lesson
 * left or is used up, tell the student and their parents, so the next payment is no surprise.
 */
export function notifyPackageLow(lessonId: string) {
  later(async db => {
    const { data: l } = await db.from("lessons").select("student_id, course_id, status").eq("id", lessonId).maybeSingle();
    if (!l || l.status !== "completed") return;
    let ids: string[] = l.student_id ? [l.student_id as string] : [];
    if (!l.student_id && l.course_id) {
      const { data: en } = await db.from("course_enrollments").select("student_id").eq("course_id", l.course_id).eq("status", "active");
      ids = (en ?? []).map(e => e.student_id as string);
    }
    const ending = currentPackages(await readPackages(db, ids)).filter(p => remaining(p) === 1 || remaining(p) === 0);
    for (const p of ending) {
      const left = remaining(p);
      const msg = (t: T) => ({
        title: t("Pachet de lecții"),
        body: left === 1 ? t("Rămâne o singură lecție din pachet.") : t("Lecțiile din pachet s-au terminat."),
        tag: `package-${p.id}`
      });
      await pushToUsers(db, await studentUsers(db, [p.student_id]), t => ({ ...msg(t), url: "/student" }));
      await pushToUsers(db, await parentUsers(db, [p.student_id]), t => ({ ...msg(t), url: "/parent" }));
    }
  });
}

/** A student or parent asked to move a lesson (migration 0036): tell the teacher. */
export function notifyLessonRequest(requestId: string) {
  later(async db => {
    const { data: r } = await db.from("lesson_requests").select("teacher_id, student_id, proposed_starts_at, from_parent").eq("id", requestId).maybeSingle();
    if (!r) return;
    const [{ data: s }, tz] = await Promise.all([db.from("students").select("full_name").eq("id", r.student_id).maybeSingle(), teacherTz(db, r.teacher_id)]);
    return pushToUsers(db, [r.teacher_id], t => ({
      title: r.from_parent ? t("Părintele lui {name}", { name: s?.full_name ?? t("Elev") }) : (s?.full_name ?? t("Elev")),
      body: clip(t("Cere mutarea lecției pe {when}", { when: `${formatDate(r.proposed_starts_at, tz, t.locale)}, ${formatTime(r.proposed_starts_at, tz, t.locale)}` })),
      url: "/calendar#cereri", tag: `move-${requestId}`
    }));
  });
}

/** The teacher answered a request to move a lesson: tell the student or parent who asked. */
export function notifyLessonRequestAnswered(requestId: string) {
  later(async db => {
    const { data: r } = await db.from("lesson_requests").select("teacher_id, requested_by, from_parent, status, proposed_starts_at").eq("id", requestId).maybeSingle();
    if (!r || r.status === "pending") return;
    const tz = await teacherTz(db, r.teacher_id);
    return pushToUsers(db, [r.requested_by], t => ({
      title: r.status === "accepted" ? t("Lecția a fost mutată") : t("Profesorul nu poate muta lecția"),
      body: clip(`${formatDate(r.proposed_starts_at, tz, t.locale)}, ${formatTime(r.proposed_starts_at, tz, t.locale)}`),
      url: r.from_parent ? "/parent" : "/student", tag: `move-${requestId}`
    }));
  });
}

/** The whiteboard of a lesson was sent to its students as a PDF (lesson tools, migration 0038). */
export function notifyBoardPdf(lessonId: string) {
  later(async db => {
    const { data: l } = await db.from("lessons").select("id, title, student_id, course_id").eq("id", lessonId).maybeSingle();
    if (!l) return;
    let ids: string[] = l.student_id ? [l.student_id as string] : [];
    if (!l.student_id && l.course_id) {
      const { data: en } = await db.from("course_enrollments").select("student_id").eq("course_id", l.course_id).eq("status", "active");
      ids = (en ?? []).map(e => e.student_id as string);
    }
    return pushToUsers(db, await studentUsers(db, ids), t => ({
      title: t("Tabla lecției, în PDF"), body: clip(`${l.title} · ${t("o găsești la Materiale")}`), url: "/student/materials", tag: "board-pdf"
    }));
  });
}

/**
 * The teacher saved a period off (migration 0043): every active student and their parents hear
 * about it, with how many of their own lessons were cancelled or moved (and the first new time).
 */
export function notifyTimeOff(teacherId: string, timeOffId: string, changes: { moved: Array<{ id: string; from: string; to: string }>; cancelled: string[] }) {
  later(async db => {
    const { data: off } = await db.from("teacher_time_off").select("starts_on, ends_on, note").eq("id", timeOffId).maybeSingle();
    if (!off) return;
    const tz = await teacherTz(db, teacherId);
    const [{ data: students }, { data: parents }] = await Promise.all([
      db.from("students").select("id, user_id").eq("teacher_id", teacherId).eq("status", "active").limit(2000),
      db.from("parent_links").select("student_id, user_id").eq("teacher_id", teacherId).limit(4000)
    ]);
    const ids = [...changes.moved.map(m => m.id), ...changes.cancelled];
    const { data: lessons } = ids.length ? await db.from("lessons").select("id, student_id, course_id").in("id", ids) : { data: [] };
    const courseIds = [...new Set((lessons ?? []).filter(l => !l.student_id && l.course_id).map(l => l.course_id as string))];
    const { data: en } = courseIds.length
      ? await db.from("course_enrollments").select("course_id, student_id").in("course_id", courseIds).eq("status", "active")
      : { data: [] };
    const movedTo = new Map(changes.moved.map(m => [m.id, m.to]));
    const mine = new Map<string, { moved: string[]; cancelled: number }>();
    const add = (sid: string, lessonId: string) => {
      const e = mine.get(sid) ?? { moved: [], cancelled: 0 };
      const to = movedTo.get(lessonId);
      if (to) e.moved.push(to); else e.cancelled++;
      mine.set(sid, e);
    };
    for (const l of lessons ?? []) {
      if (l.student_id) add(l.student_id as string, l.id as string);
      else for (const e of en ?? []) if (e.course_id === l.course_id) add(e.student_id as string, l.id as string);
    }
    const build = (sid: string, url: string) => (t: T) => {
      const span = off.starts_on === off.ends_on ? fmtDay(off.starts_on, t) : `${fmtDay(off.starts_on, t)} – ${fmtDay(off.ends_on, t)}`;
      const e = mine.get(sid);
      const parts = [off.note ? clip(off.note as string, 60) : ""];
      if (e?.cancelled) parts.push(t.n("{n} lecție anulată|{n} lecții anulate|{n} de lecții anulate", e.cancelled));
      if (e?.moved.length) {
        const first = [...e.moved].sort()[0];
        parts.push(t.n("{n} lecție mutată|{n} lecții mutate|{n} de lecții mutate", e.moved.length)
          + ` (${formatDate(first, tz, t.locale)}, ${formatTime(first, tz, t.locale)}${e.moved.length > 1 ? "…" : ""})`);
      }
      return { title: t("Profesorul nu predă: {span}", { span }), body: clip(parts.filter(Boolean).join(" · ") || t("Lecțiile reîncep după această perioadă.")), url, tag: `time-off-${timeOffId}` };
    };
    const parentsOf = new Map<string, string[]>();
    for (const p of parents ?? []) parentsOf.set(p.student_id as string, [...(parentsOf.get(p.student_id as string) ?? []), p.user_id as string]);
    await eachLimit(students ?? [], 6, async s => {
      const sid = s.id as string;
      await pushToUsers(db, [s.user_id as string | null], build(sid, "/student"));
      await pushToUsers(db, parentsOf.get(sid) ?? [], build(sid, "/parent"));
    });
  });
}

const fmtDay = (key: string, t: T) => formatDate(`${key}T12:00:00Z`, "UTC", t.locale);
