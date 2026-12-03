"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEMO_STATE, type FormState, dbError, optId, parseForm, refresh, teacherCtx } from "./common";

const NOT_READY = "Acordurile nu sunt activate încă. Aplică supabase/migrations/0040_parent_agreements.sql în Supabase SQL Editor.";
const missing = (e: { message?: string; code?: string } | null) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache/i.test(e.message ?? "")));

const schema = z.object({
  id: optId,
  course_id: optId,
  title: z.string().trim().min(2, "Scrie un titlu pentru acord.").max(120, "Titlul este prea lung."),
  rules: z.string().trim().max(6000, "Regulile sunt prea lungi (maximum 6000 de caractere)."),
  price_terms: z.string().trim().max(3000, "Textul despre preț este prea lung."),
  cancellation: z.string().trim().max(3000, "Textul despre anulări este prea lung."),
  is_active: z.string().optional()
}).refine(v => v.rules || v.price_terms || v.cancellation, "Scrie cel puțin regulile, prețul sau anulările.");

/** The teacher writes or edits an agreement: the general one, or one for a course (migration 0040). */
export async function saveAgreement(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(schema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  const row = { title: v.title, rules: v.rules, price_terms: v.price_terms, cancellation: v.cancellation, is_active: v.is_active === "on" };

  const { error } = v.id
    ? await ctx.supabase.from("agreement_templates").update(row).eq("id", v.id).eq("teacher_id", ctx.userId)
    : await ctx.supabase.from("agreement_templates").insert({ ...row, teacher_id: ctx.userId, course_id: v.course_id });
  if (missing(error)) return { error: NOT_READY };
  if (error?.code === "23505") return { error: v.course_id ? "Cursul are deja un acord. Editează-l pe acela." : "Ai deja un acord general. Editează-l pe acela." };
  if (error) return { error: dbError(error) };
  refresh();
  return { ok: v.id ? "Acord salvat. Dacă ai schimbat textul, părinții îl vor accepta din nou." : "Acord creat. Părinții și elevii îl văd în contul lor și îl acceptă cu un clic." };
}

/** Deletes an agreement. Acceptances already given stay, with a copy of the text. */
export async function deleteAgreement(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("agreement_templates").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

const acceptSchema = z.object({
  student_id: z.string().uuid("Elev invalid."),
  template_id: z.string().uuid("Acord invalid."),
  version: z.coerce.number().int().min(1),
  agree: z.literal("on", { message: "Bifează că ai citit și ești de acord." })
});

/** A parent (or the student) accepts the agreement with one click. */
export async function acceptAgreement(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createClient();
  if (!supabase) return { error: "Mod demonstrativ: acordul nu se poate accepta." };
  const parsed = acceptSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Date invalide." };
  const v = parsed.data;
  const { error } = await supabase.rpc("accept_agreement", { p_student_id: v.student_id, p_template_id: v.template_id, p_version: v.version });
  if (error) {
    if (missing(error)) return { error: "Acordurile nu sunt activate încă. Anunță profesorul." };
    if (error.message.includes("agreement_changed")) return { error: "Profesorul tocmai a schimbat textul. Reîncarcă pagina și citește varianta nouă." };
    if (error.message.includes("not_allowed") || error.message.includes("agreement_not_found")) return { error: "Nu poți accepta acest acord." };
    return { error: dbError(error) };
  }
  revalidatePath("/parent", "layout");
  revalidatePath("/student", "layout");
  return { ok: "Mulțumim! Acordul a fost acceptat." };
}
