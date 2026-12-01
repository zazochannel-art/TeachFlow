import { createClient } from "@/lib/supabase/server";

export type CourseJoinLink = { course_id: string; token: string; is_active: boolean; joins: number };

/**
 * The teacher's course sign-up links (migration 0031). RLS returns only the signed-in teacher's own.
 * `ready` is false while the migration is missing, so the page can say so instead of failing.
 */
export async function loadCourseJoinLinks(): Promise<{ ready: boolean; links: CourseJoinLink[] }> {
  const supabase = await createClient();
  if (!supabase) return { ready: false, links: [] };
  const { data, error } = await supabase.from("course_join_links").select("course_id, token, is_active, joins");
  if (error) return { ready: false, links: [] };
  return { ready: true, links: (data ?? []) as CourseJoinLink[] };
}
