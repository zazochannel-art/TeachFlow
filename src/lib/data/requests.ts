import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { buildDemoWorkspace } from "./demo";
import type { Workspace } from "./workspace";
import type { LessonRequest } from "@/types/database";

const COLS = "id, lesson_id, student_id, from_parent, proposed_starts_at, message, status, created_at, decided_at";

/** Requests to move lessons that RLS lets this user see, newest first; [] before migration 0036. */
export async function readRequests(db: SupabaseClient, sinceDays = 60): Promise<LessonRequest[]> {
  const since = new Date(Date.now() - sinceDays * 86400000).toISOString();
  const { data, error } = await db.from("lesson_requests").select(COLS).gte("created_at", since).order("created_at", { ascending: false }).limit(300);
  return error ? [] : ((data ?? []) as LessonRequest[]);
}

/** The signed-in teacher's requests. */
export async function loadLessonRequests(ws: Workspace): Promise<LessonRequest[]> {
  if (ws.mode === "demo") return demoRequests();
  const db = await createClient();
  return db ? readRequests(db) : [];
}

/** Demo: Maria asks to move her next English lesson by one day. */
export function demoRequests(): LessonRequest[] {
  const ws = buildDemoWorkspace();
  const now = Date.now();
  const next = ws.lessons.find(l => l.course_id === "demo-c0" && l.status === "scheduled" && new Date(l.starts_at).getTime() > now + 86400000);
  if (!next) return [];
  return [{
    id: "demo-rq0", lesson_id: next.id, student_id: "demo-s0", from_parent: false,
    proposed_starts_at: new Date(new Date(next.starts_at).getTime() + 86400000).toISOString(),
    message: "Am concurs de șah în ziua aceea. Putem muta lecția pe a doua zi, la aceeași oră?",
    status: "pending", created_at: new Date(now - 3 * 3600000).toISOString(), decided_at: null
  }];
}
