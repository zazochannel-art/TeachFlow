"use server";

import { cleanTopic, isTopicStatus, nextStatus, type TopicStatus } from "@/lib/topics";
import { DEMO_STATE, type FormState, dbError, refresh, teacherCtx } from "./common";

const MISSING = "Progresul pe teme nu este activat încă (lipsește migrarea 0039).";
const missing = (e: { message?: string; code?: string }) => e.code === "42P01" || /student_topics/.test(e.message ?? "");

/**
 * Adds a topic for one student, or for every active student of a course (the grid's new column).
 * A topic the student already has keeps its status.
 */
export async function addTopic(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const topic = cleanTopic(formData.get("topic"));
  if (!topic) return { error: "Scrie numele temei." };
  const status: TopicStatus = isTopicStatus(formData.get("status")) ? formData.get("status") as TopicStatus : "todo";
  const studentId = String(formData.get("student_id") ?? "");
  const courseId = String(formData.get("course_id") ?? "") || null;
  let studentIds: string[] = [];
  if (studentId) studentIds = [studentId];
  else if (courseId) {
    const { data } = await ctx.supabase.from("course_enrollments").select("student_id").eq("course_id", courseId).eq("status", "active");
    studentIds = (data ?? []).map(r => r.student_id as string);
  }
  if (!studentIds.length) return { error: "Cursul nu are elevi activi." };
  const { error } = await ctx.supabase.from("student_topics").upsert(
    studentIds.map(student_id => ({ teacher_id: ctx.userId, student_id, course_id: courseId, topic, status })),
    { onConflict: "student_id,topic", ignoreDuplicates: true }
  );
  if (error) return { error: missing(error) ? MISSING : dbError(error) };
  refresh();
  return { ok: "Tema a fost adăugată." };
}

/** Sets a status, or moves to the next one when the grid cell is clicked (`cycle`). Creates the row if needed. */
export async function setTopicStatus(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const studentId = String(formData.get("student_id") ?? "");
  const topic = cleanTopic(formData.get("topic"));
  const courseId = String(formData.get("course_id") ?? "") || null;
  if (!studentId || !topic) return;
  const current = formData.get("current");
  const wanted = formData.get("status");
  const status: TopicStatus = isTopicStatus(wanted) ? wanted : nextStatus(isTopicStatus(current) ? current : "todo");
  await ctx.supabase.from("student_topics").upsert(
    { teacher_id: ctx.userId, student_id: studentId, topic, status, ...(courseId ? { course_id: courseId } : {}) },
    { onConflict: "student_id,topic" }
  );
  refresh();
}

/** Saves the short note on one topic of one student. */
export async function saveTopicNote(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  await ctx.supabase.from("student_topics").update({ note }).eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

/** Deletes one student's topic (`id`), or a whole column of the grid (`topic` + `course_id`). */
export async function deleteTopic(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const topic = cleanTopic(formData.get("topic"));
  const students = String(formData.get("students") ?? "").split(",").filter(Boolean).slice(0, 200);
  if (id) await ctx.supabase.from("student_topics").delete().eq("id", id).eq("teacher_id", ctx.userId);
  else if (topic && students.length) await ctx.supabase.from("student_topics").delete().eq("teacher_id", ctx.userId).eq("topic", topic).in("student_id", students);
  refresh();
}
