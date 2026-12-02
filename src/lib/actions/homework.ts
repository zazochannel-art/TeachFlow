"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { zonedToUtc } from "@/lib/time";
import { MAX_FILES, parseFileRefs, storedFiles, type FileRef } from "@/lib/files";
import { notifyHomeworkAssigned, notifyHomeworkReviewed } from "@/lib/push/notify";
import { DEMO_STATE, type FormState, optId, optText, parseForm, refresh, teacherCtx, teacherTimezone, dbError } from "./common";

const homeworkSchema = z.object({
  id: optId,
  title: z.string().trim().min(1, "Adaugă un titlu.").max(160),
  description: optText(4000),
  course_id: optId,
  student_id: optId,
  lesson_id: optId,
  due: z.string().optional().transform(v => (v ? v : null)).refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dată invalidă.")
});

/** Creates one row per student: for a course, every active student enrolled in it. */
export async function saveHomework(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(homeworkSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;

  let due_at: string | null = null;
  if (v.due) {
    const tz = await teacherTimezone(ctx);
    const [y, m, d] = v.due.split("-").map(Number);
    due_at = zonedToUtc(y, m, d, 23, 59, tz).toISOString();
  }
  const fields: Record<string, unknown> = { title: v.title, description: v.description, course_id: v.course_id, lesson_id: v.lesson_id, due_at };
  // Attachments only when the form has the picker (migration 0010 applied); only the teacher's own folder.
  if (formData.has("attachments")) {
    const raw = formData.get("attachments");
    const files: FileRef[] = [...parseFileRefs(raw, `hw/${ctx.userId}/`), ...parseFileRefs(raw, `lib/${ctx.userId}/`)];
    // Materials picked from the library (migration 0013): their files join the attachments.
    const libIds = formData.getAll("lib_items").map(String).filter(Boolean).slice(0, MAX_FILES);
    if (libIds.length) {
      const { data } = await ctx.supabase.from("library_items").select("file").eq("teacher_id", ctx.userId).eq("kind", "file").in("id", libIds);
      for (const f of storedFiles((data ?? []).map(r => r.file))) if (f.path.startsWith(`lib/${ctx.userId}/`)) files.push(f);
    }
    fields.attachments = files.filter((f, i) => files.findIndex(x => x.path === f.path) === i).slice(0, MAX_FILES);
  }

  // "Save as template" (migration 0037): same title updates the template; an error never blocks the homework.
  if (formData.get("save_template") === "on") {
    await ctx.supabase.from("homework_templates").upsert({
      teacher_id: ctx.userId, title: v.title, description: v.description, course_id: v.course_id,
      attachments: Array.isArray(fields.attachments) ? fields.attachments : []
    }, { onConflict: "teacher_id,title" });
  }

  if (v.id) {
    const { error } = await ctx.supabase.from("homework").update(fields).eq("id", v.id).eq("teacher_id", ctx.userId);
    if (error) return { error: dbError(error) };
  } else {
    let studentIds: string[] = [];
    if (v.student_id) studentIds = [v.student_id];
    else if (v.course_id) {
      const { data } = await ctx.supabase.from("course_enrollments").select("student_id").eq("course_id", v.course_id).eq("status", "active");
      studentIds = (data ?? []).map(r => r.student_id as string);
    }
    if (!studentIds.length) return { error: "Alege un elev sau un curs cu elevi înscriși." };
    const { error } = await ctx.supabase.from("homework").insert(studentIds.map(student_id => ({ ...fields, student_id, teacher_id: ctx.userId })));
    if (error) return { error: dbError(error) };
    notifyHomeworkAssigned(studentIds, v.title);
  }
  refresh();
  redirect("/homework");
}

const reviewSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["assigned", "submitted", "reviewed"]),
  grade: optText(20),
  feedback: optText(4000)
});

export async function reviewHomework(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(reviewSchema, formData);
  if ("error" in parsed) return parsed;
  const { id, ...fields } = parsed.data;
  const { error } = await ctx.supabase.from("homework").update(fields).eq("id", id).eq("teacher_id", ctx.userId);
  if (error) return { error: dbError(error) };
  if (fields.status === "reviewed") notifyHomeworkReviewed(id);
  refresh();
  redirect("/homework");
}

export async function markHomeworkSubmitted(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("homework").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

export async function deleteHomework(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("homework").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
  redirect("/homework");
}

export async function deleteHomeworkTemplate(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("homework_templates").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
