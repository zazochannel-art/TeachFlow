"use server";

import { z } from "zod";
import { readAll } from "@/lib/data/paged";
import { readTimeOff } from "@/lib/data/timeoff";
import { notifyTimeOff } from "@/lib/push/notify";
import { addDays, dateKey, dayRange } from "@/lib/time";
import { MAX_MOVE_WEEKS, MAX_TIME_OFF_DAYS, periodDays, planTimeOff } from "@/lib/timeoff";
import { DEMO_STATE, type FormState, dbError, optText, parseForm, refresh, teacherCtx, teacherTimezone } from "./common";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Alege datele perioadei.");
const timeOffSchema = z.object({
  starts_on: day,
  ends_on: day,
  note: optText(200),
  lesson_action: z.enum(["cancel", "move", "keep"]).default("cancel")
});

type LessonRow = { id: string; starts_at: string; ends_at: string; status: string };

/**
 * Saves a period off (migration 0043) and handles its lessons: cancels them, moves each to the same
 * weekday and hour after the holiday (cancelled when no free week is found), or leaves them. Only
 * lessons that have not started yet are touched. Students and parents get a notification.
 */
export async function saveTimeOff(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(timeOffSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  if (v.ends_on < v.starts_on) return { error: "Ultima zi nu poate fi înaintea primei zile." };
  if (periodDays(v) > MAX_TIME_OFF_DAYS) return { error: "Perioada poate avea cel mult 120 de zile." };
  const tz = await teacherTimezone(ctx);
  const now = new Date();
  if (v.ends_on < dateKey(now, tz)) return { error: "Perioada este deja în trecut." };

  const from = dayRange(v.starts_on, tz).start;
  const to = dayRange(v.ends_on, tz).end;
  const startFrom = new Date(Math.max(from.getTime(), now.getTime())).toISOString();
  const { data: inPeriod, error } = await readAll<LessonRow>((a, b) => ctx.supabase.from("lessons").select("id, starts_at, ends_at, status")
    .eq("teacher_id", ctx.userId).eq("status", "scheduled").gte("starts_at", startFrom).lt("starts_at", to.toISOString())
    .order("starts_at").order("id").range(a, b), 5000);
  if (error) return { error: dbError(error) };
  const lessons = inPeriod ?? [];

  let others: LessonRow[] = [];
  const existing = await readTimeOff(ctx.supabase, v.starts_on, ctx.userId);
  // Two periods over the same days would notify families twice and count the lessons twice.
  if (existing.some(p => p.starts_on <= v.ends_on)) return { error: "Ai deja o perioadă liberă în aceste zile. Șterge-o sau alege alte date." };
  if (v.lesson_action === "move" && lessons.length) {
    const until = dayRange(addDays(v.ends_on, (MAX_MOVE_WEEKS + 1) * 7), tz).end.toISOString();
    const res = await readAll<LessonRow>((a, b) => ctx.supabase.from("lessons").select("id, starts_at, ends_at, status")
      .eq("teacher_id", ctx.userId).eq("status", "scheduled").gte("ends_at", to.toISOString()).lt("starts_at", until)
      .order("starts_at").order("id").range(a, b), 20_000);
    if (res.error) return { error: dbError(res.error) };
    others = res.data ?? [];
  }
  const plan = planTimeOff(lessons, v, v.lesson_action, tz, others, existing);

  const { data: row, error: insError } = await ctx.supabase.from("teacher_time_off").insert({
    teacher_id: ctx.userId, starts_on: v.starts_on, ends_on: v.ends_on, note: v.note, lesson_action: v.lesson_action,
    lessons_affected: v.lesson_action === "keep" ? 0 : plan.length
  }).select("id").single();
  if (insError) return { error: /teacher_time_off/.test(insError.message ?? "") ? "Zilele libere au nevoie de actualizarea bazei de date (migrarea 0043)." : dbError(insError) };

  const moved = v.lesson_action === "move" ? plan.filter(p => p.to) : [];
  const cancelled = v.lesson_action === "keep" ? [] : plan.filter(p => !p.to).map(p => p.lesson.id);
  const results = await Promise.all([
    ...moved.map(p => ctx.supabase.from("lessons").update(p.to!).eq("id", p.lesson.id).eq("teacher_id", ctx.userId)),
    ...(cancelled.length ? [ctx.supabase.from("lessons").update({ status: "cancelled" }).in("id", cancelled).eq("teacher_id", ctx.userId)] : [])
  ]);
  const failed = results.find(r => r.error);
  if (failed?.error) return { error: dbError(failed.error) };

  notifyTimeOff(ctx.userId, row.id as string, {
    moved: moved.map(p => ({ id: p.lesson.id, from: p.lesson.starts_at, to: p.to!.starts_at })),
    cancelled
  });
  refresh();
  if (v.lesson_action === "keep" || !plan.length) return { ok: "Perioada liberă a fost salvată." };
  return { ok: moved.length && cancelled.length
    ? "Perioada liberă a fost salvată. Unele lecții au fost mutate, altele anulate (nu era o oră liberă)."
    : moved.length ? "Perioada liberă a fost salvată, iar lecțiile au fost mutate după vacanță." : "Perioada liberă a fost salvată, iar lecțiile din ea au fost anulate." };
}

/** Removes a period off. Lessons already cancelled or moved stay as they are. */
export async function deleteTimeOff(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("teacher_time_off").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
