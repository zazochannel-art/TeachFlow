"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { requireTeacher } from "@/lib/data/workspace";
import { effectivePlan, overStudentLimit, type Plan } from "@/lib/plans";
import { DEMO_STATE, type FormState, optId, optText, parseForm, refresh, teacherCtx, dbError } from "./common";

const studentSchema = z.object({
  id: optId,
  full_name: z.string().trim().min(2, "Numele este prea scurt.").max(120),
  email: z.string().trim().max(200).optional().transform(v => (v ? v : null)).refine(v => !v || /^\S+@\S+\.\S+$/.test(v), "Email invalid."),
  phone: optText(40),
  notes: optText(1000),
  status: z.enum(["active", "inactive"]).default("active"),
  course_id: optId,
  /** Migration 0042. */
  billing_mode: z.enum(["monthly", "package", "manual"]).optional()
});

const optEmail = z.string().trim().max(200).optional().transform(v => (v ? v : null)).refine(v => !v || /^\S+@\S+\.\S+$/.test(v), "Emailul părintelui este invalid.");

/** Profile fields from migration 0012; the form only sends them once the migration is applied. */
const profileSchema = z.object({
  birth_date: z.string().trim().optional().transform(v => (v ? v : null)).refine(v => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900-01-01" && v <= "2100-01-01"), "Data nașterii este invalidă."),
  grade_level: optText(60),
  goals: optText(1000),
  parent_name: optText(120),
  parent_phone: optText(40),
  parent_email: optEmail
});

async function limitMessage(plan: Plan) {
  return (await getT())("Planul {plan} permite {n} elevi activi. Treci la un plan superior din pagina Abonament sau marchează un elev ca inactiv.", { plan: plan.name, n: plan.studentLimit ?? 0 });
}

/** The database refuses a new active student over the plan limit (migration 0009); explain it like the check above. */
async function studentError(message: string) {
  if (!message.includes("student_limit_reached")) return dbError({ message });
  const { supabase, userId } = await requireTeacher();
  const { data: sub } = supabase && userId
    ? await supabase.from("subscriptions").select("plan_code, status, current_period_end").eq("teacher_id", userId).maybeSingle()
    : { data: null };
  return limitMessage(effectivePlan(sub));
}

export async function saveStudent(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(studentSchema, formData);
  if ("error" in parsed) return parsed;
  const { id, course_id, billing_mode: mode, ...rest } = parsed.data;
  const base = { ...rest, ...(mode ? { billing_mode: mode } : {}) };
  let fields: typeof base & Partial<z.infer<typeof profileSchema>> = base;
  if (formData.has("grade_level")) {
    const extra = parseForm(profileSchema, formData);
    if ("error" in extra) return extra;
    fields = { ...base, ...extra.data };
  }

  // Plan limit: only when a student becomes active (new, or re-activated). Admins are exempt.
  if (fields.status === "active" && !(await requireTeacher()).isAdmin) {
    const wasActive = id ? (await ctx.supabase.from("students").select("status").eq("id", id).maybeSingle()).data?.status === "active" : false;
    if (!wasActive) {
      const [{ data: sub }, { count }] = await Promise.all([
        ctx.supabase.from("subscriptions").select("plan_code, status, current_period_end").eq("teacher_id", ctx.userId).maybeSingle(),
        ctx.supabase.from("students").select("id", { count: "exact", head: true }).eq("teacher_id", ctx.userId).eq("status", "active")
      ]);
      const plan = effectivePlan(sub);
      if (overStudentLimit(plan, count ?? 0)) return { error: await limitMessage(plan) };
    }
  }

  // Before migration 0042 there is no billing_mode column: save the rest.
  const noMode = (e: { message: string } | null) => Boolean(e && /billing_mode/.test(e.message));
  const withoutMode = Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "billing_mode")) as typeof fields;
  if (id) {
    let { error } = await ctx.supabase.from("students").update(fields).eq("id", id).eq("teacher_id", ctx.userId);
    if (noMode(error)) ({ error } = await ctx.supabase.from("students").update(withoutMode).eq("id", id).eq("teacher_id", ctx.userId));
    if (error) return { error: await studentError(error.message) };
  } else {
    let res = await ctx.supabase.from("students").insert({ ...fields, teacher_id: ctx.userId }).select("id").single();
    if (noMode(res.error)) res = await ctx.supabase.from("students").insert({ ...withoutMode, teacher_id: ctx.userId }).select("id").single();
    const { data, error } = res;
    if (error) return { error: await studentError(error.message) };
    if (course_id) {
      const enr = await ctx.supabase.from("course_enrollments").insert({ teacher_id: ctx.userId, course_id, student_id: data.id });
      if (enr.error) return { error: (await getT())("Elevul a fost adăugat, dar nu și înscris: {reason}", { reason: (await getT())(dbError(enr.error)) }) };
    }
  }
  refresh();
  redirect("/students");
}

export async function deleteStudent(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("students").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
  redirect("/students");
}

export async function enrollStudent(formData: FormData) {
  const ctx = await teacherCtx();
  const student_id = String(formData.get("student_id") ?? "");
  const course_id = String(formData.get("course_id") ?? "");
  if (!ctx || !student_id || !course_id) return;
  // Re-activate an existing enrollment instead of failing on the unique constraint.
  const { data: existing } = await ctx.supabase.from("course_enrollments").select("id").eq("course_id", course_id).eq("student_id", student_id).maybeSingle();
  if (existing) await ctx.supabase.from("course_enrollments").update({ status: "active" }).eq("id", existing.id);
  else await ctx.supabase.from("course_enrollments").insert({ teacher_id: ctx.userId, course_id, student_id });
  refresh();
}

export async function setEnrollmentStatus(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  const status = z.enum(["active", "completed", "paused"]).safeParse(formData.get("status"));
  if (!ctx || !id || !status.success) return;
  await ctx.supabase.from("course_enrollments").update({ status: status.data }).eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

export async function removeEnrollment(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("course_enrollments").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
