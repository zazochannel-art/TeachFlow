import { createClient } from "@/lib/supabase/server";
import type { Workspace } from "./workspace";
import { DEMO_TEMPLATES } from "./demo";
import type { HomeworkTemplate } from "@/types/database";

/** The signed-in teacher's homework templates (migration 0037), latest used first; [] before it. */
export async function loadHomeworkTemplates(ws: Workspace): Promise<HomeworkTemplate[]> {
  if (ws.mode === "demo") return DEMO_TEMPLATES;
  const db = await createClient();
  if (!db || !ws.userId) return [];
  const { data, error } = await db.from("homework_templates").select("id, course_id, title, description, attachments, updated_at")
    .eq("teacher_id", ws.userId).order("updated_at", { ascending: false }).limit(100);
  return error ? [] : ((data ?? []) as HomeworkTemplate[]);
}
