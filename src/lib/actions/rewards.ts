"use server";

import { z } from "zod";
import { DEMO_STATE, type FormState, parseForm, refresh, teacherCtx, dbError } from "./common";

const rewardSchema = z.object({
  student_id: z.string().uuid(),
  points: z.string().trim().transform(v => Number(v)).refine(v => Number.isInteger(v) && v !== 0 && v >= -100 && v <= 100, "Punctele trebuie să fie între -100 și 100 (fără 0)."),
  reason: z.string().trim().min(1, "Scrie pentru ce sunt punctele.").max(120)
});

/** Bonus (or minus) points the teacher gives a student by hand (migration 0015). */
export async function giveReward(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(rewardSchema, formData);
  if ("error" in parsed) return parsed;
  const { error } = await ctx.supabase.from("student_rewards").insert({ ...parsed.data, teacher_id: ctx.userId });
  if (error) return { error: /student_rewards/.test(error.message) ? "Punctele nu sunt activate încă (lipsește migrarea 0015)." : dbError(error) };
  refresh();
  return { ok: "Punctele au fost adăugate." };
}

export async function deleteReward(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("student_rewards").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

/** Leaderboard on/off for the teacher's students (migration 0028). */
export async function setLeaderboard(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  await ctx.supabase.from("teacher_profiles").update({ leaderboard: formData.get("on") === "1" }).eq("user_id", ctx.userId);
  refresh();
}

/** Keeps one student off the leaderboard, or puts them back (migration 0028). */
export async function setLeaderboardHidden(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("student_id") ?? "");
  if (!ctx || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await ctx.supabase.from("students").update({ leaderboard_hidden: formData.get("hidden") === "1" }).eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
