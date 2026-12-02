"use server";

import { z } from "zod";
import { notifyMessage } from "@/lib/push/notify";
import { DEMO_STATE, type FormState, parseForm, refresh, teacherCtx, dbError } from "./common";

const messageSchema = z.object({
  student_id: z.string().min(1),
  direction: z.enum(["outgoing", "incoming"]).default("outgoing"),
  channel: z.enum(["student", "parent"]).default("student"),
  body: z.string().trim().min(1, "Scrie un mesaj.").max(4000)
});

export async function addMessage(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(messageSchema, formData);
  if ("error" in parsed) return parsed;
  const { channel, ...v } = parsed.data;
  const { error } = await ctx.supabase.from("messages").insert({
    // The column exists only after migration 0012; the student channel is its default.
    ...(channel === "parent" ? { channel } : {}),
    // read_at of an outgoing message means "read by the student" (student portal badge), so it starts empty.
    // An incoming message the teacher logs by hand is already read by the teacher.
    ...v, teacher_id: ctx.userId, read_at: v.direction === "incoming" ? new Date().toISOString() : null
  });
  if (error) return { error: dbError(error) };
  if (v.direction === "outgoing") notifyMessage({ studentId: v.student_id, from: "teacher", channel, body: v.body });
  refresh();
  return { ok: "sent" };
}

/** Marks incoming messages as read when the conversation is opened (student or parents channel, migration 0012). */
export async function markConversationRead(studentId: string, channel?: "student" | "parent") {
  const ctx = await teacherCtx();
  if (!ctx || !studentId) return;
  const q = ctx.supabase.from("messages").update({ read_at: new Date().toISOString() })
    .eq("teacher_id", ctx.userId).eq("student_id", studentId).eq("direction", "incoming").is("read_at", null);
  await (channel ? q.eq("channel", channel) : q);
}

const groupSchema = z.object({
  course_id: z.string().uuid("Alege grupa."),
  to: z.enum(["students", "parents", "both"]).default("both"),
  body: z.string().trim().min(1, "Scrie un mesaj.").max(4000)
});

/**
 * One message to a whole group: it lands in each active student's conversation (and/or in the
 * parents' conversation), so every reply comes back to the usual place.
 */
export async function sendGroupMessage(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(groupSchema, formData);
  if ("error" in parsed) return parsed;
  const { course_id, to, body } = parsed.data;
  const { data: en, error: enError } = await ctx.supabase.from("course_enrollments").select("student_id")
    .eq("teacher_id", ctx.userId).eq("course_id", course_id).eq("status", "active").limit(500);
  if (enError) return { error: dbError(enError) };
  const ids = [...new Set((en ?? []).map(e => e.student_id as string))];
  if (!ids.length) return { error: "Grupa nu are elevi activi." };
  const channels: Array<"student" | "parent"> = to === "both" ? ["student", "parent"] : to === "parents" ? ["parent"] : ["student"];
  const rows = channels.flatMap(channel => ids.map(student_id => ({
    teacher_id: ctx.userId, student_id, direction: "outgoing", body, read_at: null, channel
  })));
  const { error } = await ctx.supabase.from("messages").insert(rows);
  if (error) return { error: dbError(error) };
  for (const channel of channels) for (const studentId of ids) notifyMessage({ studentId, from: "teacher", channel, body });
  refresh();
  return { ok: "Mesajul a fost trimis grupei." };
}
