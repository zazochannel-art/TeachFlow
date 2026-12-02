import { createClient } from "@/lib/supabase/server";
import { isTopicStatus, type StudentTopic } from "@/lib/topics";
import { demoTopics } from "./demo-extras";

export type TopicRow = StudentTopic & { created_at: string };

const COLS = "id, student_id, course_id, topic, status, note, created_at, updated_at";

function clean(rows: unknown[] | null): TopicRow[] {
  return ((rows ?? []) as TopicRow[]).filter(r => isTopicStatus(r.status));
}

/**
 * Topic progress (migration 0039) for these students: the teacher's own rows, or what a
 * student / parent may read (RLS decides). `ready: false` before the migration.
 */
export async function loadTopics(studentIds: string[] | "all", demo = false): Promise<{ ready: boolean; rows: TopicRow[] }> {
  if (demo) {
    const rows = demoTopics();
    return { ready: true, rows: studentIds === "all" ? rows : rows.filter(r => studentIds.includes(r.student_id)) };
  }
  if (studentIds !== "all" && !studentIds.length) return { ready: true, rows: [] };
  const db = await createClient();
  if (!db) return { ready: false, rows: [] };
  let q = db.from("student_topics").select(COLS).order("created_at").limit(10_000);
  if (studentIds !== "all") q = q.in("student_id", studentIds.slice(0, 200));
  const { data, error } = await q;
  if (error) return { ready: false, rows: [] };
  return { ready: true, rows: clean(data) };
}
