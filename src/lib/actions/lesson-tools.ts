"use server";

import { revalidatePath } from "next/cache";
import { teacherCtx } from "./common";
import { notifyBoardPdf } from "@/lib/push/notify";
import { isUuid } from "@/lib/lesson/live";

/** The teacher sent the lesson's whiteboard as a PDF: tell the students (push), if it is really their lesson. */
export async function announceBoardPdf(lessonId: string) {
  const ctx = await teacherCtx();
  if (!ctx || !isUuid(lessonId)) return;
  const { data } = await ctx.supabase.from("lesson_live").select("board_pdf").eq("lesson_id", lessonId).eq("teacher_id", ctx.userId).maybeSingle();
  if (!data?.board_pdf) return;
  notifyBoardPdf(lessonId);
  revalidatePath("/student/materials");
}
