"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { notifyNewReview } from "@/lib/push/notify";
import { type FormState, dbError, refresh, teacherCtx } from "./common";

const schema = z.object({
  student_id: z.string().uuid("Alege copilul."),
  rating: z.coerce.number().int().min(1, "Alege câte stele dai.").max(5, "Alege câte stele dai."),
  name: z.string().trim().min(2, "Scrie cum să apară numele tău (ex. Mama lui Andrei).").max(60, "Numele este prea lung."),
  body: z.string().trim().min(10, "Scrie câteva cuvinte (cel puțin 10 caractere).").max(1000, "Recenzia este prea lungă (maximum 1000 de caractere).")
});

/** A parent or a student writes or edits a review about the teacher (migration 0039). */
export async function submitReview(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Date invalide." };
  const supabase = await createClient();
  if (!supabase) return { error: "Mod demonstrativ: recenzia nu se poate trimite." };
  const v = parsed.data;
  const { error } = await supabase.rpc("submit_teacher_review", { p_student_id: v.student_id, p_rating: v.rating, p_body: v.body, p_name: v.name });
  if (error) {
    if (/submit_teacher_review/.test(error.message) && /does not exist|schema cache/i.test(error.message)) return { error: "Recenziile nu sunt activate încă (lipsește migrarea 0039)." };
    if (error.message.includes("not_allowed")) return { error: "Nu poți scrie o recenzie pentru acest profesor." };
    return { error: dbError(error) };
  }
  const { data: s } = await supabase.from("students").select("teacher_id").eq("id", v.student_id).maybeSingle();
  if (s?.teacher_id) notifyNewReview(s.teacher_id as string, v.name);
  revalidatePath("/student", "layout");
  revalidatePath("/parent", "layout");
  return { ok: "Mulțumim! Recenzia apare pe pagina profesorului după ce o aprobă." };
}

/** The teacher approves, hides or deletes a review. */
export async function moderateReview(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  const action = String(formData.get("do") ?? "");
  if (!ctx || !id) return;
  if (action === "delete") await ctx.supabase.from("teacher_reviews").delete().eq("id", id).eq("teacher_id", ctx.userId);
  else if (action === "approved" || action === "hidden") await ctx.supabase.from("teacher_reviews").update({ status: action }).eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
