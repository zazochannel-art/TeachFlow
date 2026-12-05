import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { addDays, dateKey } from "@/lib/time";
import type { TimeOff } from "@/lib/timeoff";
import type { Workspace } from "./workspace";

const COLS = "id, starts_on, ends_on, note, lesson_action, lessons_affected, created_at";

/**
 * Days off that RLS lets this user see (the teacher's own, or their teachers' for a student or a
 * parent), ending on or after `fromDay`, oldest first. [] before migration 0043.
 */
export async function readTimeOff(db: SupabaseClient, fromDay: string, teacherId?: string): Promise<Array<TimeOff & { teacher_id: string }>> {
  let q = db.from("teacher_time_off").select(`${COLS}, teacher_id`).gte("ends_on", fromDay);
  if (teacherId) q = q.eq("teacher_id", teacherId);
  const { data, error } = await q.order("starts_on").limit(200);
  return error ? [] : ((data ?? []) as Array<TimeOff & { teacher_id: string }>);
}

/** The signed-in teacher's days off from a week ago on (demo: the winter holiday). */
export async function loadTimeOff(ws: Workspace): Promise<TimeOff[]> {
  const today = dateKey(new Date(), ws.timezone);
  if (ws.mode === "demo") return demoTimeOff(today);
  const db = await createClient();
  return db && ws.userId ? readTimeOff(db, addDays(today, -7), ws.userId) : [];
}

/** Demo: a short holiday two weeks from today. */
export function demoTimeOff(today: string): TimeOff[] {
  return [{ id: "demo-off0", starts_on: addDays(today, 14), ends_on: addDays(today, 20), note: "Vacanța de iarnă", lesson_action: "move", lessons_affected: 3 }];
}

/** Student and parent portals: their teachers' days off from today to 60 days ahead. */
export async function loadPortalTimeOff(today: string, demo: boolean): Promise<Array<TimeOff & { teacher_id: string }>> {
  if (demo) return demoTimeOff(today).map(p => ({ ...p, teacher_id: "demo" }));
  const db = await createClient();
  if (!db) return [];
  const limit = addDays(today, 60);
  return (await readTimeOff(db, today)).filter(p => p.starts_on <= limit);
}
