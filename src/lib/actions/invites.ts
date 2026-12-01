"use server";

import { z } from "zod";
import { DEMO_STATE, type FormState, parseForm, refresh, teacherCtx, dbError } from "./common";
import { revalidatePath } from "next/cache";
import { newInviteToken } from "@/lib/invite-token";
import { requestOrigin } from "@/lib/origin";

const MIGRATION_MSG = "Aplică migrarea 0003_student_portal.sql în Supabase ca să poți invita elevi.";

const origin = requestOrigin;

/** Creates a fresh invite link for a student (older pending links stop working). */
export async function createStudentInvite(_: FormState, formData: FormData): Promise<FormState & { link?: string }> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(z.object({ student_id: z.string().uuid("Elev invalid.") }), formData);
  if ("error" in parsed) return parsed;
  const studentId = parsed.data.student_id;

  const { data: student } = await ctx.supabase.from("students").select("id").eq("id", studentId).eq("teacher_id", ctx.userId).maybeSingle();
  if (!student) return { error: "Elevul nu a fost găsit." };

  const old = await ctx.supabase.from("student_invites").delete().eq("student_id", studentId).is("accepted_at", null);
  if (old.error) return { error: MIGRATION_MSG };

  const { token, hash } = newInviteToken();
  const { error } = await ctx.supabase.from("student_invites").insert({ teacher_id: ctx.userId, student_id: studentId, token_hash: hash });
  if (error) return { error: dbError(error) };
  return { ok: "Link creat. Valabil 14 zile, o singură folosire.", link: `${await origin()}/invite/${token}` };
}

/** Removes the student's portal access. Their account stays, but it no longer sees this teacher's data. */
export async function unlinkStudentAccount(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const id = String(formData.get("student_id") ?? "");
  await ctx.supabase.from("students").update({ user_id: null }).eq("id", id).eq("teacher_id", ctx.userId);
  await ctx.supabase.from("student_invites").delete().eq("student_id", id);
  refresh();
}

const PARENT_MIGRATION_MSG = "Aplică migrarea 0012 în Supabase ca să poți invita părinți.";

/** Creates a fresh parent invite link for a student (older pending parent links stop working). */
export async function createParentInvite(_: FormState, formData: FormData): Promise<FormState & { link?: string }> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(z.object({ student_id: z.string().uuid("Elev invalid.") }), formData);
  if ("error" in parsed) return parsed;
  const studentId = parsed.data.student_id;

  const { data: student } = await ctx.supabase.from("students").select("id").eq("id", studentId).eq("teacher_id", ctx.userId).maybeSingle();
  if (!student) return { error: "Elevul nu a fost găsit." };

  const old = await ctx.supabase.from("parent_invites").delete().eq("student_id", studentId).is("accepted_at", null);
  if (old.error) return { error: PARENT_MIGRATION_MSG };

  const { token, hash } = newInviteToken();
  const { error } = await ctx.supabase.from("parent_invites").insert({ teacher_id: ctx.userId, student_id: studentId, token_hash: hash });
  if (error) return { error: dbError(error) };
  return { ok: "Link creat. Valabil 14 zile, o singură folosire.", link: `${await origin()}/invite/parent/${token}` };
}

/** Removes one parent's access to a student. The parent account stays. */
export async function removeParentLink(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const id = String(formData.get("link_id") ?? "");
  if (!id) return;
  await ctx.supabase.from("parent_links").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

const JOIN_MIGRATION_MSG = "Aplică migrarea 0031 în Supabase ca să poți crea linkuri de înscriere.";

/**
 * Creates the course's shareable sign-up link, or a new one in its place (the old link stops working).
 * Anyone who opens it can create a student account and is enrolled in the course (migration 0031).
 */
export async function createCourseJoinLink(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(z.object({ course_id: z.string().uuid("Curs invalid.") }), formData);
  if ("error" in parsed) return parsed;
  const courseId = parsed.data.course_id;

  const { data: course } = await ctx.supabase.from("courses").select("id").eq("id", courseId).eq("teacher_id", ctx.userId).maybeSingle();
  if (!course) return { error: "Cursul nu a fost găsit." };

  const old = await ctx.supabase.from("course_join_links").delete().eq("course_id", courseId).eq("teacher_id", ctx.userId);
  if (old.error) return { error: JOIN_MIGRATION_MSG };
  const { token } = newInviteToken();
  const { error } = await ctx.supabase.from("course_join_links").insert({ teacher_id: ctx.userId, course_id: courseId, token });
  if (error) return { error: dbError(error) };
  revalidatePath("/courses");
  return { ok: "Link creat. Trimite-l elevilor: fiecare își face cont și intră direct în curs." };
}

/** Turns the course's sign-up link off (nobody new can join) or back on. */
export async function setCourseJoinLinkActive(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  const id = String(formData.get("course_id") ?? "");
  const active = formData.get("active") === "true";
  await ctx.supabase.from("course_join_links").update({ is_active: active }).eq("course_id", id).eq("teacher_id", ctx.userId);
  revalidatePath("/courses");
}
