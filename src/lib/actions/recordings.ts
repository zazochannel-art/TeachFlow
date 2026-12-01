"use server";

import { revalidatePath } from "next/cache";
import { teacherCtx } from "./common";
import { RECORDINGS_BUCKET, partPaths, type RecordingRow } from "@/lib/recording/model";

/** The teacher deletes a recording: its files first, then the row. */
export async function deleteRecording(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !/^[0-9a-f-]{36}$/i.test(id)) return;
  const { data } = await ctx.supabase.from("lesson_recordings").select("id, lesson_id, parts, mime")
    .eq("id", id).eq("teacher_id", ctx.userId).maybeSingle();
  if (!data) return;
  const row = data as Pick<RecordingRow, "id" | "lesson_id" | "parts" | "mime">;
  // Parts of a recording that was still uploading may be one past the count.
  const paths = partPaths({ ...row, parts: row.parts + 1 });
  await ctx.supabase.storage.from(RECORDINGS_BUCKET).remove(paths);
  await ctx.supabase.from("lesson_recordings").delete().eq("id", id).eq("teacher_id", ctx.userId);
  revalidatePath(`/classroom/${row.lesson_id}`);
}
