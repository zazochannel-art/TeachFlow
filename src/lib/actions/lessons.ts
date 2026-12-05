"use server";

import { readAll } from "@/lib/data/paged";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addDays, dateKey, formatDate, formatTime, zonedToUtc } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { safeNext } from "@/lib/auth-errors";
import { notifyHomeworkAssigned, notifyLessonRequestAnswered, notifyLessons, notifyPackageLow } from "@/lib/push/notify";
import { DEMO_STATE, type FormState, optId, optText, optUrl, parseForm, refresh, teacherCtx, teacherTimezone, dbError } from "./common";

const lessonSchema = z.object({
  id: optId,
  title: optText(160),
  course_id: optId,
  student_id: optId,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Alege data."),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Alege ora."),
  duration: z.coerce.number().int().min(15, "Durata minimă este 15 minute.").max(480),
  meeting_url: optUrl,
  description: optText(2000),
  repeat: z.coerce.number().int().min(1).max(52).default(1),
  /** Editing a lesson of a weekly series: only this one, or this one and the later ones. */
  scope: z.enum(["one", "following"]).optional().default("one"),
  /** "1" when the teacher ticked "save anyway" on the overlap warning. */
  confirm: z.string().optional(),
  back: z.string().optional()
});

type Row = { id?: string; title: string; course_id: string | null; student_id: string | null; meeting_url: string | null; description: string | null; starts_at: string; ends_at: string };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export async function saveLesson(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(lessonSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  if (!v.course_id && !v.student_id) return { error: "Alege un curs sau un elev." };
  const t = await getT();

  let title = v.title;
  if (!title && v.course_id) {
    const { data } = await ctx.supabase.from("courses").select("title").eq("id", v.course_id).maybeSingle();
    title = data?.title ?? null;
  }
  if (!title && v.student_id) {
    const { data } = await ctx.supabase.from("students").select("full_name").eq("id", v.student_id).maybeSingle();
    title = data ? t("Lecție · {name}", { name: data.full_name }) : null;
  }
  if (!title) return { error: "Adaugă un titlu lecției." };

  const tz = await teacherTimezone(ctx);
  const [hh, mm] = v.time.split(":").map(Number);
  const rowOn = (day: string): Row => {
    const [y, m, d] = day.split("-").map(Number);
    const start = zonedToUtc(y, m, d, hh, mm, tz);
    return {
      title: title!, course_id: v.course_id, student_id: v.student_id, meeting_url: v.meeting_url, description: v.description,
      starts_at: start.toISOString(), ends_at: new Date(start.getTime() + v.duration * 60000).toISOString()
    };
  };

  // Which lessons this save writes: new ones (weekly repeats), one lesson, or the rest of its series.
  let rows: Row[];
  let seriesId: string | null = null;
  if (v.id) {
    const cur = (await ctx.supabase.from("lessons").select("id, starts_at, series_id").eq("id", v.id).eq("teacher_id", ctx.userId).maybeSingle()).data as { id: string; starts_at: string; series_id: string | null } | null;
    if (!cur) return { error: "Lecția nu a fost găsită." };
    rows = [{ id: cur.id, ...rowOn(v.date) }];
    if (v.scope === "following" && cur.series_id) {
      const shift = daysBetween(dateKey(new Date(cur.starts_at), tz), v.date);
      const { data: later } = await ctx.supabase.from("lessons").select("id, starts_at")
        .eq("series_id", cur.series_id).eq("teacher_id", ctx.userId).eq("status", "scheduled").gt("starts_at", cur.starts_at).order("starts_at");
      for (const l of later ?? []) rows.push({ id: l.id as string, ...rowOn(addDays(dateKey(new Date(l.starts_at as string), tz), shift)) });
    }
  } else {
    rows = Array.from({ length: v.repeat }, (_, i) => rowOn(addDays(v.date, i * 7)));
    if (rows.length > 1) seriesId = crypto.randomUUID();
  }

  // Warn about another scheduled lesson at the same time, unless the teacher confirmed.
  if (v.confirm !== "1") {
    const from = rows[0].starts_at;
    const to = rows[rows.length - 1].ends_at;
    const { data: others } = await readAll<{ id: string; title: string; starts_at: string; ends_at: string }>((a, b) => ctx.supabase.from("lessons").select("id, title, starts_at, ends_at")
      .eq("teacher_id", ctx.userId).eq("status", "scheduled").lt("starts_at", to).gt("ends_at", from).order("starts_at").order("id").range(a, b), 20_000);
    const own = new Set(rows.map(r => r.id).filter(Boolean));
    const ms = (iso: string) => new Date(iso).getTime();
    const clash = (others ?? []).find(o => !own.has(o.id as string) && rows.some(r => ms(o.starts_at as string) < ms(r.ends_at) && ms(o.ends_at as string) > ms(r.starts_at)));
    if (clash) {
      return { warn: t("Se suprapune cu „{title}” ({date}, {time}). Bifează „Salvează oricum” dacă vrei totuși două lecții în același timp.", {
        title: clash.title as string, date: formatDate(clash.starts_at as string, tz, t.locale), time: formatTime(clash.starts_at as string, tz, t.locale)
      }) };
    }
  }

  // A lesson on one of the teacher's days off (migration 0043): ask first, too.
  if (v.confirm !== "1") {
    const days = rows.map(r => dateKey(new Date(r.starts_at), tz)).sort();
    const { data: off } = await ctx.supabase.from("teacher_time_off").select("starts_on, ends_on")
      .eq("teacher_id", ctx.userId).lte("starts_on", days[days.length - 1]).gte("ends_on", days[0]).limit(50);
    const hit = days.find(d => (off ?? []).some(o => d >= (o.starts_on as string) && d <= (o.ends_on as string)));
    if (hit) return { warn: t("{date} este în zilele tale libere. Bifează „Salvează oricum” dacă vrei totuși lecția.", { date: formatDate(`${hit}T12:00:00Z`, "UTC", t.locale) }) };
  }

  let saved: Array<{ id: string }> = [];
  if (v.id) {
    const results = await Promise.all(rows.map(({ id, ...r }) => ctx.supabase.from("lessons").update(r).eq("id", id!).eq("teacher_id", ctx.userId)));
    const failed = results.find(r => r.error);
    if (failed?.error) return { error: dbError(failed.error) };
  } else {
    const res = await ctx.supabase.from("lessons")
      .insert(rows.map(r => ({ ...r, teacher_id: ctx.userId, ...(seriesId ? { series_id: seriesId } : {}) }))).select("id");
    if (res.error) return { error: dbError(res.error) };
    saved = (res.data ?? []) as Array<{ id: string }>;
    notifyLessons(saved.map(r => r.id), "new");
  }

  refresh();
  redirect(safeNext(v.back, `/calendar?date=${v.date}`));
}

const statusSchema = z.object({ id: z.string().min(1), status: z.enum(["scheduled", "completed", "cancelled", "no_show"]) });

export async function setLessonStatus(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { error } = await ctx.supabase.from("lessons").update({ status: parsed.data.status }).eq("id", parsed.data.id).eq("teacher_id", ctx.userId);
  if (!error && parsed.data.status === "cancelled") notifyLessons([parsed.data.id], "cancelled");
  if (!error && parsed.data.status === "completed") notifyPackageLow(parsed.data.id);
  refresh();
}

export async function setMeetingUrl(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(z.object({ id: z.string().min(1), meeting_url: optUrl }), formData);
  if ("error" in parsed) return parsed;
  const { error } = await ctx.supabase.from("lessons").update({ meeting_url: parsed.data.meeting_url }).eq("id", parsed.data.id).eq("teacher_id", ctx.userId);
  if (error) return { error: dbError(error) };
  refresh();
  return { ok: "Link salvat." };
}

export async function deleteLesson(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  if (formData.get("scope") === "following") {
    // This lesson and the later scheduled lessons of its weekly series (migration 0017).
    const { data: cur } = await ctx.supabase.from("lessons").select("starts_at, series_id").eq("id", id).eq("teacher_id", ctx.userId).maybeSingle();
    if (cur?.series_id) {
      await ctx.supabase.from("lessons").delete().eq("series_id", cur.series_id).eq("teacher_id", ctx.userId).eq("status", "scheduled").gt("starts_at", cur.starts_at);
    }
  }
  await ctx.supabase.from("lessons").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
  redirect("/calendar");
}

const closeSchema = z.object({
  id: z.string().uuid(),
  summary: optText(4000),
  hw_title: optText(160),
  hw_description: optText(4000),
  hw_due: z.string().optional().transform(v => (v ? v : null)).refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dată invalidă."),
  back: z.string().optional()
});

/**
 * Closes a lesson in one step: what was done (summary, migration 0033), who was there
 * (lesson_attendance) and, optionally, the homework for everybody in the lesson.
 * Nobody present marks the lesson "Absent"; editing a closed lesson rewrites the same rows.
 */
export async function closeLesson(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(closeSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;

  const { data: lesson } = await ctx.supabase.from("lessons").select("id, course_id, student_id, starts_at")
    .eq("id", v.id).eq("teacher_id", ctx.userId).maybeSingle();
  if (!lesson) return { error: "Lecția nu a fost găsită." };

  // Who belongs to the lesson: the student of a 1:1 lesson, or the active students of the course.
  let participants: string[] = [];
  if (lesson.student_id) participants = [lesson.student_id as string];
  else if (lesson.course_id) {
    const { data } = await ctx.supabase.from("course_enrollments").select("student_id").eq("course_id", lesson.course_id).eq("teacher_id", ctx.userId).eq("status", "active");
    participants = (data ?? []).map(r => r.student_id as string);
  }
  const ticked = new Set(formData.getAll("present").map(String));
  const present = participants.filter(id => ticked.has(id));
  const status = participants.length > 0 && present.length === 0 ? "no_show" : "completed";

  const res = await ctx.supabase.from("lessons").update({ status, summary: v.summary }).eq("id", v.id).eq("teacher_id", ctx.userId);
  if (res.error) return { error: dbError(res.error) };

  if (participants.length) {
    const rows = participants.map(student_id => ({ lesson_id: v.id, student_id, teacher_id: ctx.userId, present: ticked.has(student_id) }));
    const { error } = await ctx.supabase.from("lesson_attendance").upsert(rows, { onConflict: "lesson_id,student_id" });
    if (error && !/lesson_attendance/.test(error.message)) console.error("attendance", error.message);
  }

  if (v.hw_title && participants.length) {
    let due_at: string | null = null;
    if (v.hw_due) {
      const tz = await teacherTimezone(ctx);
      const [y, m, d] = v.hw_due.split("-").map(Number);
      due_at = zonedToUtc(y, m, d, 23, 59, tz).toISOString();
    }
    const { error } = await ctx.supabase.from("homework").insert(participants.map(student_id => ({
      teacher_id: ctx.userId, student_id, course_id: lesson.course_id, lesson_id: v.id, title: v.hw_title, description: v.hw_description, due_at
    })));
    if (error) return { error: dbError(error) };
    notifyHomeworkAssigned(participants, v.hw_title);
  }

  if (status === "completed") notifyPackageLow(v.id);
  refresh();
  redirect(safeNext(v.back, `/calendar?lesson=${v.id}`));
}

/**
 * Answer a request to move a lesson (migration 0036). Accepting moves the lesson to the asked time
 * (same length) and tells its students; either way the one who asked gets a notification.
 */
export async function answerLessonRequest(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const parsed = z.object({ id: z.string().uuid(), answer: z.enum(["accept", "decline"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { id, answer } = parsed.data;
  const { data: r } = await ctx.supabase.from("lesson_requests").select("lesson_id, proposed_starts_at, status").eq("id", id).eq("teacher_id", ctx.userId).maybeSingle();
  if (!r || r.status !== "pending") return refresh();
  if (answer === "accept") {
    const { data: l } = await ctx.supabase.from("lessons").select("starts_at, ends_at, status").eq("id", r.lesson_id).eq("teacher_id", ctx.userId).maybeSingle();
    if (!l || l.status !== "scheduled") return refresh();
    const length = new Date(l.ends_at).getTime() - new Date(l.starts_at).getTime();
    const starts = new Date(r.proposed_starts_at);
    const { error } = await ctx.supabase.from("lessons").update({ starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + length).toISOString() })
      .eq("id", r.lesson_id).eq("teacher_id", ctx.userId);
    if (error) return refresh();
    notifyLessons([r.lesson_id], "new");
  }
  await ctx.supabase.from("lesson_requests").update({ status: answer === "accept" ? "accepted" : "declined", decided_at: new Date().toISOString() }).eq("id", id).eq("teacher_id", ctx.userId);
  notifyLessonRequestAnswered(id);
  refresh();
}
