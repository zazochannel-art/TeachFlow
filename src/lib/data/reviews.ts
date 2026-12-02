import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { demoReviews, DEMO_PUBLIC_REVIEWS } from "./demo-extras";

export type ReviewStatus = "pending" | "approved" | "hidden";
export interface Review {
  id: string;
  student_id: string | null;
  author_name: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}
export interface PublicReviews {
  count: number;
  average: number | null;
  items: Array<{ name: string; rating: number; body: string; created_at: string }>;
}

const COLS = "id, student_id, author_name, rating, body, status, created_at, updated_at";

/** Reviews written about the signed-in teacher (migration 0039), newest first. */
export async function loadTeacherReviews(teacherId: string | null, demo = false): Promise<{ ready: boolean; reviews: Review[] }> {
  if (demo) return { ready: true, reviews: demoReviews() };
  const db = await createClient();
  if (!db || !teacherId) return { ready: false, reviews: [] };
  const { data, error } = await db.from("teacher_reviews").select(COLS).eq("teacher_id", teacherId).order("created_at", { ascending: false }).limit(300);
  return error ? { ready: false, reviews: [] } : { ready: true, reviews: (data ?? []) as Review[] };
}

/** The signed-in parent's / student's own review for each teacher, by teacher id. */
export async function loadMyReviews(userId: string | null, demo = false): Promise<{ ready: boolean; byTeacher: Record<string, Review> }> {
  if (demo || !userId) return { ready: demo, byTeacher: {} };
  const db = await createClient();
  if (!db) return { ready: false, byTeacher: {} };
  const { data, error } = await db.from("teacher_reviews").select(`${COLS}, teacher_id`).eq("author_id", userId).limit(50);
  if (error) return { ready: false, byTeacher: {} };
  return { ready: true, byTeacher: Object.fromEntries((data ?? []).map(r => [r.teacher_id as string, r as Review])) };
}

/** Approved reviews shown on a public page; null before the migration or when there are none. */
export const loadPublicReviews = cache(async (slug: string): Promise<PublicReviews | null> => {
  const db = await createClient();
  if (!db) return slug === "demo" ? DEMO_PUBLIC_REVIEWS : null;
  const { data, error } = await db.rpc("public_teacher_reviews", { p_slug: slug });
  if (error || !data || typeof data !== "object") return null;
  const r = data as PublicReviews;
  if (!r.count) return null;
  return { count: Number(r.count), average: r.average == null ? null : Number(r.average), items: Array.isArray(r.items) ? r.items : [] };
});
