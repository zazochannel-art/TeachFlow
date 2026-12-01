import { createClient } from "@/lib/supabase/server";
import { RECORDINGS_BUCKET, partPaths, type RecordingRow } from "@/lib/recording/model";

export interface RecordingView extends RecordingRow {
  /** Signed links of the parts, in order (3 hours). */
  urls: string[];
  lessonTitle?: string;
}

export interface LessonRecordings {
  /** false when migration 0029 is not applied yet (or in demo mode). */
  ready: boolean;
  list: RecordingView[];
}

const COLS = "id, lesson_id, mime, parts, duration_s, size_bytes, created_at, finished_at, expires_at";

async function sign(rows: RecordingRow[]): Promise<RecordingView[]> {
  const supabase = await createClient();
  if (!supabase || !rows.length) return rows.map(r => ({ ...r, urls: [] }));
  const paths = rows.flatMap(r => partPaths(r));
  const links = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await supabase.storage.from(RECORDINGS_BUCKET).createSignedUrls(paths.slice(i, i + 100), 3 * 3600);
    for (const row of data ?? []) if (row.path && row.signedUrl && !row.error) links.set(row.path, row.signedUrl);
  }
  return rows.map(r => ({ ...r, urls: partPaths(r).map(p => links.get(p)).filter((u): u is string => !!u) }));
}

/** Recordings of one lesson that have at least one uploaded part (RLS: the teacher and the lesson's students). */
export async function loadLessonRecordings(lessonId: string): Promise<LessonRecordings> {
  const supabase = await createClient();
  if (!supabase) return { ready: false, list: [] };
  const { data, error } = await supabase.from("lesson_recordings").select(COLS)
    .eq("lesson_id", lessonId).gt("parts", 0).order("created_at", { ascending: false }).limit(20);
  if (error) return { ready: false, list: [] };
  return { ready: true, list: await sign((data ?? []) as RecordingRow[]) };
}

/** The newest recordings the signed-in student can watch (for the portal home), without links. */
export async function loadMyRecordings(limit = 5): Promise<(RecordingRow & { lessonTitle: string })[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("lesson_recordings").select(`${COLS}, lessons(title)`)
    .gt("parts", 0).order("created_at", { ascending: false }).limit(limit);
  if (error) return [];
  return ((data ?? []) as unknown as (RecordingRow & { lessons: { title: string } | null })[])
    .map(({ lessons, ...r }) => ({ ...r, lessonTitle: lessons?.title ?? "" }));
}
